import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 10;

type NotificationJob = {
  id: string;
  tenant_id: string;
  subscription_id: string;
  event_type: string;
  attempts: number;
  recipient_email: string | null;
  tenant_name: string;
  plan_name: string;
  billing_cycle: string;
  scheduled_for: string;
  expiry_date: string | null;
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] || char);
}

function formatDate(value: string | null) {
  if (!value) return "the scheduled date";
  const date = new Date(`${value}T12:00:00+05:30`);
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata",
  }).format(date);
}

function notificationCopy(job: NotificationJob) {
  const date = formatDate(job.expiry_date);
  const copy: Record<string, { subject: string; heading: string; message: string }> = {
    trial_ending_7d: { subject: "Your RestaurantOS trial ends in 7 days", heading: "Your trial is ending soon", message: `Your ${job.plan_name} trial for ${job.tenant_name} is scheduled to end on ${date}.` },
    trial_ending_1d: { subject: "Your RestaurantOS trial ends tomorrow", heading: "Your trial ends tomorrow", message: `Your ${job.plan_name} trial for ${job.tenant_name} is scheduled to end on ${date}.` },
    trial_expired: { subject: "Your RestaurantOS trial period ends today", heading: "Your trial period ends today", message: `Your trial for ${job.tenant_name} reaches its end date today (${date}).` },
    renewal_7d: { subject: "RestaurantOS subscription renewal in 7 days", heading: "Renewal reminder", message: `Your ${job.plan_name} subscription for ${job.tenant_name} reaches its current validity end date on ${date}.` },
    renewal_3d: { subject: "RestaurantOS subscription renewal in 3 days", heading: "Renewal due in 3 days", message: `Your ${job.plan_name} subscription for ${job.tenant_name} reaches its current validity end date on ${date}.` },
    renewal_1d: { subject: "RestaurantOS subscription renewal is due tomorrow", heading: "Renewal due tomorrow", message: `Your ${job.plan_name} subscription for ${job.tenant_name} reaches its current validity end date on ${date}.` },
    subscription_expired: { subject: "Your RestaurantOS subscription validity ends today", heading: "Subscription validity ends today", message: `The current validity period for ${job.tenant_name} ends today (${date}).` },
    grace_ending_3d: { subject: "RestaurantOS payment grace period ends in 3 days", heading: "Payment required", message: `The payment grace period for ${job.tenant_name} is scheduled to end on ${date}. Please contact CURAKART to arrange renewal.` },
    grace_ending_1d: { subject: "RestaurantOS payment grace period ends tomorrow", heading: "Grace period ends tomorrow", message: `The payment grace period for ${job.tenant_name} is scheduled to end on ${date}. Please contact CURAKART to arrange renewal.` },
    grace_period_ended: { subject: "Your RestaurantOS payment grace period ends today", heading: "Grace period ends today", message: `The payment grace period for ${job.tenant_name} reaches its end date today (${date}).` },
  };
  return copy[job.event_type] || {
    subject: "RestaurantOS subscription update",
    heading: "Subscription update",
    message: `There is an update to the RestaurantOS subscription for ${job.tenant_name}.`,
  };
}

async function sendEmail(job: NotificationJob) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  if (!apiKey || !senderEmail) throw new Error("Brevo sender configuration is missing.");

  const copy = notificationCopy(job);
  const tenant = escapeHtml(job.tenant_name);
  const plan = escapeHtml(job.plan_name);
  const message = escapeHtml(copy.message);
  const htmlContent = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#172033;line-height:1.6"><div style="padding:24px 0;border-bottom:1px solid #e5e7eb"><strong style="font-size:20px">CURAKART</strong><div style="color:#667085;font-size:12px">RestaurantOS subscription notice</div></div><h2 style="margin:28px 0 12px">${escapeHtml(copy.heading)}</h2><p>${message}</p><p><strong>Workspace:</strong> ${tenant}<br/><strong>Plan:</strong> ${plan}<br/><strong>Billing cycle:</strong> ${escapeHtml(job.billing_cycle)}<br/><strong>Validity date:</strong> ${escapeHtml(formatDate(job.expiry_date))}</p><p>No payment is collected automatically by this email. Please contact CURAKART to arrange renewal or confirm a manual payment.</p><p style="color:#667085;font-size:12px;border-top:1px solid #e5e7eb;padding-top:16px">This is an automated service notice from CURAKART RestaurantOS.</p></div>`;
  const textContent = `${copy.heading}\n\n${copy.message}\n\nWorkspace: ${job.tenant_name}\nPlan: ${job.plan_name}\nBilling cycle: ${job.billing_cycle}\nValidity date: ${formatDate(job.expiry_date)}\n\nNo payment is collected automatically. Contact CURAKART to arrange renewal or confirm a manual payment.\n\nCURAKART RestaurantOS`;

  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": apiKey, "Content-Type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { name: process.env.BREVO_SENDER_NAME || "CURAKART", email: senderEmail },
      to: [{ email: job.recipient_email }],
      subject: copy.subject,
      htmlContent,
      textContent,
      tags: ["restaurantos-subscription"],
    }),
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(String(result?.message || `Brevo returned HTTP ${response.status}`).slice(0, 500));
  }
  return String(result?.messageId || "");
}

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET || process.env.NOTIFICATION_WORKER_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json({ error: "Subscription notification database worker is not configured." }, { status: 503 });
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: enqueued, error: enqueueError } = await supabase.rpc("enqueue_due_subscription_notifications");
  if (enqueueError) {
    return NextResponse.json({ error: "Could not enqueue due subscription notifications." }, { status: 500 });
  }
  if (!process.env.BREVO_API_KEY || !process.env.BREVO_SENDER_EMAIL) {
    return NextResponse.json({
      error: "Brevo delivery is not configured. Due notices have been queued and will remain pending.",
      enqueued: Number(enqueued || 0),
    }, { status: 503 });
  }

  const { data: jobs, error: claimError } = await supabase.rpc("claim_platform_subscription_notifications", { p_limit: 10 });
  if (claimError) return NextResponse.json({ error: "Could not claim subscription notifications." }, { status: 500 });

  const results = await Promise.all(((jobs || []) as NotificationJob[]).map(async (job) => {
    if (!job.recipient_email) {
      const { error } = await supabase.rpc("finish_platform_subscription_notification", {
        p_job_id: job.id, p_status: "skipped", p_error: "No active workspace owner email was found.",
      });
      return { id: job.id, status: error ? "finish_error" : "skipped" };
    }
    try {
      const providerReference = await sendEmail(job);
      const { error } = await supabase.rpc("finish_platform_subscription_notification", {
        p_job_id: job.id, p_status: "sent", p_provider_reference: providerReference || null,
      });
      return { id: job.id, status: error ? "sent_finish_error" : "sent" };
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown email delivery error.";
      const { error: finishError } = await supabase.rpc("finish_platform_subscription_notification", {
        p_job_id: job.id, p_status: "failed", p_error: message,
      });
      return { id: job.id, status: finishError ? "finish_error" : "failed" };
    }
  }));

  return NextResponse.json({
    enqueued: Number(enqueued || 0),
    claimed: (jobs || []).length,
    results,
  }, { headers: { "Cache-Control": "no-store" } });
}
