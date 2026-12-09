import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const slugify = (value: string) => value.toLowerCase().trim()
  .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 54);

export async function POST(request: NextRequest) {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !publishableKey) return NextResponse.json({ error: "Supabase public environment is not configured." }, { status: 503 });
    if (!serviceKey) return NextResponse.json({ error: "Workspace provisioning is not enabled yet. Add SUPABASE_SERVICE_ROLE_KEY as a server-only Vercel environment variable." }, { status: 503 });

    const authorization = request.headers.get("authorization") || "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    if (!token) return NextResponse.json({ error: "Sign in as a CURAKART platform owner." }, { status: 401 });

    const scoped = createClient(url, publishableKey, {
      auth: { autoRefreshToken: false, persistSession: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: authData, error: authError } = await scoped.auth.getUser(token);
    if (authError || !authData.user) return NextResponse.json({ error: "Your session is invalid or expired. Sign in again." }, { status: 401 });
    const { data: admin, error: adminError } = await scoped.from("platform_admins")
      .select("role").eq("user_id", authData.user.id).maybeSingle();
    if (adminError || admin?.role !== "owner") return NextResponse.json({ error: "Only a CURAKART platform owner can onboard a restaurant." }, { status: 403 });

    const body = await request.json();
    const name = String(body.name || "").trim();
    const slug = slugify(String(body.slug || name));
    const email = String(body.email || "").trim().toLowerCase();
    const businessKind = String(body.business_kind || "restaurant");
    const phone = String(body.phone || "").trim();
    const branchName = String(body.branch_name || "Main Branch").trim();
    const branchSlug = slugify(String(body.branch_slug || branchName));
    const city = String(body.city || "").trim();
    const existingOwnerId = String(body.owner_user_id || "").trim();
    const planId = String(body.plan_id || "").trim() || null;

    if (!name || !slug || !email || !branchName || !branchSlug) return NextResponse.json({ error: "Restaurant name, slug, owner email and first branch are required." }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid owner email address." }, { status: 400 });
    if (!["restaurant", "cafe"].includes(businessKind)) return NextResponse.json({ error: "Business type must be restaurant or cafe." }, { status: 400 });

    const adminClient = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: duplicateTenant, error: duplicateCheckError } = await adminClient.from("tenants").select("id").eq("slug", slug).maybeSingle();
    if (duplicateCheckError) return NextResponse.json({ error: duplicateCheckError.message }, { status: 400 });
    if (duplicateTenant) return NextResponse.json({ error: "That workspace slug is already in use. Choose another slug." }, { status: 409 });
    let ownerUserId = existingOwnerId;
    let invitationSent = false;
    if (ownerUserId) {
      const { data, error } = await adminClient.auth.admin.getUserById(ownerUserId);
      if (error || !data.user || (data.user.email || "").toLowerCase() !== email) {
        return NextResponse.json({ error: "The existing owner user ID was not found or does not match the owner email." }, { status: 400 });
      }
    } else {
      const { data, error } = await adminClient.auth.admin.inviteUserByEmail(email);
      if (error || !data.user) return NextResponse.json({ error: error?.message || "Could not send the owner invitation." }, { status: 400 });
      ownerUserId = data.user.id;
      invitationSent = true;
    }

    const { data: provisioned, error: provisionError } = await adminClient.rpc("provision_restaurant_workspace", {
      p_name: name,
      p_slug: slug,
      p_business_kind: businessKind,
      p_email: email,
      p_phone: phone || null,
      p_owner_user_id: ownerUserId,
      p_branch_name: branchName,
      p_branch_slug: branchSlug,
      p_city: city || null,
      p_plan_id: planId,
      p_subscription_status: "pending_activation",
    });
    if (provisionError) return NextResponse.json({
      error: provisionError.message,
      detail: invitationSent ? "The owner invitation was sent, but workspace creation failed. Reuse the invited owner's user ID on retry." : undefined,
      owner_user_id: ownerUserId,
    }, { status: 400 });

    return NextResponse.json({ success: true, invitation_sent: invitationSent, owner_user_id: ownerUserId, workspace: provisioned });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unexpected onboarding error." }, { status: 500 });
  }
}
