import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

type Job = {
  id: string;
  tenant_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  attempts: number;
};

function maskPhone(value: string) {
  const digits = value.replace(/\D/g, "");
  return digits.length < 4 ? "****" : `${"*".repeat(Math.max(0, digits.length - 4))}${digits.slice(-4)}`;
}

function eventLabel(event: string) {
  const labels: Record<string, string> = {
    reservation_requested: "received",
    reservation_confirmed: "confirmed",
    reservation_cancelled: "cancelled",
    reservation_seated: "marked as seated",
    reservation_completed: "completed",
  };
  return labels[event] || "updated";
}

async function sendWhatsApp(job: Job) {
  const phone = String(job.payload.guest_phone || "").replace(/[^\d]/g, "");
  if (!phone) return { status: "skipped" as const, reason: "Customer phone number is missing." };
  const token = process.env.META_WHATSAPP_TOKEN;
  const phoneNumberId = process.env.META_PHONE_NUMBER_ID;
  const template = process.env.META_WHATSAPP_TEMPLATE_NAME;
  const version = process.env.META_GRAPH_API_VERSION;
  if (!token || !phoneNumberId || !template || !version) {
    return { status: "skipped" as const, reason: "WhatsApp credentials, API version or approved template are not configured." };
  }

  const reservationDate = new Date(String(job.payload.reservation_at || ""));
  const timezone = String(job.payload.timezone || "Asia/Kolkata");
  const dateText = Number.isNaN(reservationDate.getTime())
    ? "your requested time"
    : new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(reservationDate);

  const response = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: phone,
      type: "template",
      template: {
        name: template,
        language: { code: process.env.META_WHATSAPP_TEMPLATE_LANGUAGE || "en" },
        components: [{
          type: "body",
          parameters: [
            { type: "text", text: String(job.payload.guest_name || "Guest") },
            { type: "text", text: String(job.payload.restaurant_name || "Restaurant") },
            { type: "text", text: eventLabel(job.event_type) },
            { type: "text", text: dateText },
            { type: "text", text: String(job.payload.party_size || "") },
          ],
        }],
      },
    }),
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || `Meta API returned HTTP ${response.status}`;
    throw new Error(String(message).slice(0, 500));
  }
  return { status: "sent" as const, reference: data?.messages?.[0]?.id || null };
}

async function processRequest(request: NextRequest) {
  const secret = process.env.CRON_SECRET || process.env.NOTIFICATION_WORKER_SECRET;
  const authorization = request.headers.get("authorization");
  if (!secret || authorization !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json({ error: "Notification worker is not configured." }, { status: 503 });
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: jobs, error: claimError } = await supabase.rpc("claim_reservation_notification_jobs", { p_limit: 20 });
  if (claimError) return NextResponse.json({ error: "Could not claim notification jobs." }, { status: 500 });

  const results: Array<{ id: string; status: string }> = [];
  for (const job of (jobs || []) as Job[]) {
    try {
      const { data: config, error: configError } = await supabase
        .from("tenant_integrations")
        .select("whatsapp_enabled")
        .eq("tenant_id", job.tenant_id)
        .maybeSingle();
      if (configError) throw new Error("Could not load tenant notification preferences.");

      if (!config?.whatsapp_enabled) {
        await supabase.rpc("finish_reservation_notification_job", {
          p_job_id: job.id, p_status: "skipped", p_error: "WhatsApp notifications are disabled for this workspace.",
          p_channel: "whatsapp",
        });
        results.push({ id: job.id, status: "skipped" });
        continue;
      }

      const delivery = await sendWhatsApp(job);
      await supabase.rpc("finish_reservation_notification_job", {
        p_job_id: job.id,
        p_status: delivery.status,
        p_error: delivery.status === "skipped" ? delivery.reason : null,
        p_provider_reference: delivery.status === "sent" ? delivery.reference : null,
        p_channel: "whatsapp",
        p_recipient_masked: job.payload.guest_phone ? maskPhone(String(job.payload.guest_phone)) : null,
      });
      results.push({ id: job.id, status: delivery.status });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown delivery error.";
      await supabase.rpc("finish_reservation_notification_job", {
        p_job_id: job.id, p_status: "failed", p_error: message,
        p_channel: "whatsapp",
        p_recipient_masked: job.payload.guest_phone ? maskPhone(String(job.payload.guest_phone)) : null,
      });
      results.push({ id: job.id, status: "failed" });
    }
  }

  return NextResponse.json({ claimed: (jobs || []).length, results }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) { return processRequest(request); }
export async function GET(request: NextRequest) { return processRequest(request); }
