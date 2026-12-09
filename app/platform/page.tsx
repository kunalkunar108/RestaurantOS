"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const supabase: any = createClient();
type Plan = { id: string; slug: string; name: string; description: string | null; monthly_price: number | null; yearly_price: number | null; currency_code: string; limits: Record<string, unknown>; features: Record<string, unknown>; is_active: boolean; is_public: boolean; sort_order: number };
type Tenant = { id: string; name: string; slug: string; phone: string | null; email: string | null; is_active: boolean; created_at: string };
type Subscription = { id: string; tenant_id: string; plan_id: string | null; status: string; billing_cycle: string; starts_at: string | null; ends_at: string | null; trial_ends_at: string | null; notes: string | null; created_at: string };
type Payment = { id: string; tenant_id: string; subscription_id: string; amount: number; payment_method: string; reference: string | null; paid_at: string; period_start: string | null; period_end: string | null; notes?: string | null };

const currentStatuses = ["pending_activation", "trial", "active", "past_due", "suspended"];
const statusLabel = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
const dateInput = (value?: string | null) => value ? new Date(value).toISOString().slice(0, 16) : "";
const money = (value: number | null, currency = "INR") => value == null ? "Not configured" : new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(value));

export default function PlatformPage() {
  const [session, setSession] = useState<any>(null);
  const [adminRole, setAdminRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [selectedTenant, setSelectedTenant] = useState("");
  const [editingPlan, setEditingPlan] = useState<string | null>(null);
  const [planName, setPlanName] = useState("");
  const [planSlug, setPlanSlug] = useState("");
  const [planDescription, setPlanDescription] = useState("");
  const [monthlyPrice, setMonthlyPrice] = useState("");
  const [yearlyPrice, setYearlyPrice] = useState("");
  const [planLimits, setPlanLimits] = useState("{}");
  const [planFeatures, setPlanFeatures] = useState("{}");
  const [planActive, setPlanActive] = useState(false);
  const [planPublic, setPlanPublic] = useState(true);
  const [subPlan, setSubPlan] = useState("");
  const [subStatus, setSubStatus] = useState("active");
  const [billingCycle, setBillingCycle] = useState("monthly");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [graceUntil, setGraceUntil] = useState("");
  const [subNotes, setSubNotes] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("upi");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentNotes, setPaymentNotes] = useState("");
  const [onboardName, setOnboardName] = useState("");
  const [onboardSlug, setOnboardSlug] = useState("");
  const [onboardEmail, setOnboardEmail] = useState("");
  const [onboardPhone, setOnboardPhone] = useState("");
  const [onboardKind, setOnboardKind] = useState("restaurant");
  const [onboardBranch, setOnboardBranch] = useState("Main Branch");
  const [onboardBranchSlug, setOnboardBranchSlug] = useState("main-branch");
  const [onboardCity, setOnboardCity] = useState("");
  const [onboardOwnerId, setOnboardOwnerId] = useState("");
  const [onboardPlan, setOnboardPlan] = useState("");
  const [platformAdmins, setPlatformAdmins] = useState<{user_id:string;role:string;created_at:string}[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [platformMetrics, setPlatformMetrics] = useState<any>(null);
  const [newAdminId, setNewAdminId] = useState("");
  const [newAdminRole, setNewAdminRole] = useState("support");

  const selectedSubscription = useMemo(() => subscriptions.find(s => s.tenant_id === selectedTenant && currentStatuses.includes(s.status)) || null, [subscriptions, selectedTenant]);

  const loadData = async () => {
    setLoading(true); setError("");
    try {
      const [planRes, tenantRes, subRes, payRes, adminRes, auditRes, metricsRes] = await Promise.all([
        supabase.from("subscription_plans").select("*").order("sort_order").order("name"),
        supabase.from("tenants").select("id,name,slug,phone,email,is_active,created_at").order("created_at", { ascending: false }),
        supabase.from("tenant_subscriptions").select("*").order("created_at", { ascending: false }),
        supabase.from("subscription_payments").select("*").order("paid_at", { ascending: false }).limit(200),
        supabase.from("platform_admins").select("user_id,role,created_at").order("created_at"),
        supabase.from("platform_audit_logs").select("id,tenant_id,actor_id,action,entity_type,entity_id,before_data,after_data,created_at").order("created_at",{ascending:false}).limit(100),
        supabase.rpc("get_platform_metrics"),
      ]);
      for (const result of [planRes,tenantRes,subRes,payRes,adminRes,auditRes,metricsRes]) if (result.error) throw result.error;
      setPlans(planRes.data || []); setTenants(tenantRes.data || []);
      setSubscriptions(subRes.data || []); setPayments(payRes.data || []);
      setPlatformAdmins(adminRes.data || []); setAuditLogs(auditRes.data || []); setPlatformMetrics(metricsRes.data || {});
      if (!selectedTenant && tenantRes.data?.length) setSelectedTenant(tenantRes.data[0].id);
    } catch (e: any) { setError(e.message || "Could not load platform data."); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!active) return;
      setSession(data.session);
      if (!data.session) { setLoading(false); return; }
      const { data: admin, error: adminError } = await supabase.from("platform_admins").select("role").eq("user_id", data.session.user.id).maybeSingle();
      if (!active) return;
      if (adminError) setError(adminError.message);
      if (!admin) { setLoading(false); return; }
      setAdminRole(admin.role);
      await loadData();
    })();
    return () => { active = false; };
  }, []);

  const submitOnboarding = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/platform/onboard", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` }, body: JSON.stringify({ name: onboardName, slug: onboardSlug, email: onboardEmail, phone: onboardPhone, business_kind: onboardKind, branch_name: onboardBranch, branch_slug: onboardBranchSlug, city: onboardCity, owner_user_id: onboardOwnerId || null, plan_id: onboardPlan || null }) });
      const result = await response.json();
      if (!response.ok) throw new Error([result.error, result.detail, result.owner_user_id ? "Owner user ID: " + result.owner_user_id : ""].filter(Boolean).join(" "));
      setNotice(result.invitation_sent ? "Workspace created. Owner invitation sent by email; subscription is pending activation." : "Workspace created for the existing owner account; subscription is pending activation.");
      setOnboardName(""); setOnboardSlug(""); setOnboardEmail(""); setOnboardPhone(""); setOnboardBranch("Main Branch"); setOnboardBranchSlug("main-branch"); setOnboardCity(""); setOnboardOwnerId(""); setOnboardPlan("");
      await loadData();
    } catch (e: any) { setError(e.message || "Could not onboard restaurant."); }
    finally { setSaving(false); }
  };

  const resetPlan = () => {
    setEditingPlan(null); setPlanName(""); setPlanSlug(""); setPlanDescription("");
    setMonthlyPrice(""); setYearlyPrice(""); setPlanLimits("{}"); setPlanFeatures("{}");
    setPlanActive(false); setPlanPublic(true);
  };

  const editPlan = (plan: Plan) => {
    setEditingPlan(plan.id); setPlanName(plan.name); setPlanSlug(plan.slug);
    setPlanDescription(plan.description || ""); setMonthlyPrice(plan.monthly_price == null ? "" : String(plan.monthly_price));
    setYearlyPrice(plan.yearly_price == null ? "" : String(plan.yearly_price));
    setPlanLimits(JSON.stringify(plan.limits || {}, null, 2)); setPlanFeatures(JSON.stringify(plan.features || {}, null, 2));
    setPlanActive(plan.is_active); setPlanPublic(plan.is_public);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const savePlan = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const limits = JSON.parse(planLimits); const features = JSON.parse(planFeatures);
      if (!limits || Array.isArray(limits) || typeof limits !== "object" || !features || Array.isArray(features) || typeof features !== "object") throw new Error("Limits and features must each be a JSON object.");
      const payload = {
        name: planName.trim(), slug: planSlug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-"),
        description: planDescription.trim() || null, monthly_price: monthlyPrice === "" ? null : Number(monthlyPrice),
        yearly_price: yearlyPrice === "" ? null : Number(yearlyPrice), limits, features,
        is_active: planActive, is_public: planPublic,
      };
      if (!payload.name || !payload.slug) throw new Error("Plan name and slug are required.");
      if ((payload.monthly_price != null && payload.monthly_price < 0) || (payload.yearly_price != null && payload.yearly_price < 0)) throw new Error("Plan prices cannot be negative.");
      const result = editingPlan
        ? await supabase.from("subscription_plans").update(payload).eq("id", editingPlan)
        : await supabase.from("subscription_plans").insert(payload);
      if (result.error) throw result.error;
      setNotice(editingPlan ? "Plan updated." : "Plan created."); resetPlan(); await loadData();
    } catch (e: any) { setError(e.message || "Could not save plan."); }
    finally { setSaving(false); }
  };

  const assignSubscription = async (event: React.FormEvent) => {
    event.preventDefault(); if (!selectedTenant || !subPlan) { setError("Select a restaurant and a plan."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      if (selectedSubscription) {
        const { error: closeError } = await supabase.from("tenant_subscriptions").update({ status: "cancelled", updated_by: session.user.id, notes: [selectedSubscription.notes, "Replaced by a new subscription assignment."].filter(Boolean).join("\n") }).eq("id", selectedSubscription.id);
        if (closeError) throw closeError;
      }
      const { error: insertError } = await supabase.from("tenant_subscriptions").insert({
        tenant_id: selectedTenant, plan_id: subPlan, status: subStatus, billing_cycle: billingCycle,
        starts_at: startsAt ? new Date(startsAt).toISOString() : new Date().toISOString(),
        ends_at: endsAt ? new Date(endsAt).toISOString() : null,
        trial_ends_at: subStatus === "trial" && endsAt ? new Date(endsAt).toISOString() : null,
        grace_until: subStatus === "past_due" && graceUntil ? new Date(graceUntil).toISOString() : null,
        notes: subNotes.trim() || null, created_by: session.user.id, updated_by: session.user.id,
      });
      if (insertError) throw insertError;
      setNotice("Subscription assigned. Existing payment records were preserved."); setSubNotes(""); await loadData();
    } catch (e: any) { setError(e.message || "Could not assign subscription."); }
    finally { setSaving(false); }
  };

  const recordPayment = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSubscription) { setError("Assign a current subscription before recording payment."); return; }
    const amount = Number(paymentAmount);
    if (!Number.isFinite(amount) || amount <= 0) { setError("Enter a valid payment amount."); return; }
    setSaving(true); setError(""); setNotice("");
    try {
      const { error: insertError } = await supabase.from("subscription_payments").insert({
        tenant_id: selectedTenant, subscription_id: selectedSubscription.id, amount,
        payment_method: paymentMethod, reference: paymentReference.trim() || null,
        notes: paymentNotes.trim() || null, recorded_by: session.user.id,
      });
      if (insertError) throw insertError;
      setPaymentAmount(""); setPaymentReference(""); setPaymentNotes("");
      setNotice("Manual payment record saved. Subscription dates are not changed automatically."); await loadData();
    } catch (e: any) { setError(e.message || "Could not record payment."); }
    finally { setSaving(false); }
  };

  const savePlatformAdmin = async (event: React.FormEvent) => {
    event.preventDefault(); setSaving(true); setError(""); setNotice("");
    try {
      const userId = newAdminId.trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) throw new Error("Enter a valid Supabase Auth user UUID.");
      const { error: saveError } = await supabase.from("platform_admins").insert({user_id:userId,role:newAdminRole});
      if (saveError) throw saveError;
      setNewAdminId(""); setNewAdminRole("support"); setNotice("Platform administrator added."); await loadData();
    } catch(e:any) { setError(e.message || "Could not add administrator."); }
    finally { setSaving(false); }
  };

  const updatePlatformAdminRole = async (userId:string, role:string) => {
    if (userId===session.user.id && role!=="owner") { setError("You cannot demote your own active session. Another owner must manage this account."); return; }
    setSaving(true); setError(""); setNotice("");
    const {error:updateError}=await supabase.from("platform_admins").update({role}).eq("user_id",userId);
    if(updateError) setError(updateError.message); else {setNotice("Administrator role updated."); await loadData();}
    setSaving(false);
  };

  const removePlatformAdmin = async (userId:string) => {
    if(userId===session.user.id) {setError("You cannot remove your own active session."); return;}
    if(!window.confirm("Remove this platform administrator? Their restaurant account and data will not be deleted.")) return;
    setSaving(true); setError(""); setNotice("");
    const {error:deleteError}=await supabase.from("platform_admins").delete().eq("user_id",userId);
    if(deleteError) setError(deleteError.message); else {setNotice("Platform administrator removed."); await loadData();}
    setSaving(false);
  };

  const toggleTenant = async (tenant: Tenant) => {
    setSaving(true); setError(""); setNotice("");
    const { error: updateError } = await supabase.from("tenants").update({ is_active: !tenant.is_active }).eq("id", tenant.id);
    if (updateError) setError(updateError.message);
    else { setNotice(tenant.is_active ? "Workspace access disabled." : "Workspace access restored."); await loadData(); }
    setSaving(false);
  };

  if (loading) return <div className="app"><main className="main"><div className="content">Loading CURAKART platform console…</div></main></div>;
  if (!session) return <div className="app"><main className="main"><div className="content"><h1>CURAKART Platform Console</h1><p>Sign in to RestaurantOS first, then open this page.</p><a className="btn primary" href="/">Go to sign in</a></div></main></div>;
  if (!adminRole) return <div className="app"><main className="main"><div className="content" style={{ maxWidth: 760 }}>
    <div className="pagehead"><div><div className="eyebrow">CURAKART · INTERNAL</div><h1>Platform access not configured</h1><p>This account is not yet registered as a platform administrator.</p></div></div>
    <section className="panel section-panel"><h2>One-time owner setup</h2><p>Run this SQL once in the Supabase SQL Editor after replacing the email with the CURAKART owner's RestaurantOS login email:</p>
      <pre style={{ whiteSpace: "pre-wrap", overflowX: "auto", padding: 14, borderRadius: 8, background: "var(--surface2)", fontSize: 11 }}>insert into public.platform_admins(user_id, role) select id, 'owner' from auth.users where lower(email)=lower('YOUR_LOGIN_EMAIL') on conflict (user_id) do update set role='owner';</pre>
      <p className="muted">Only an existing authenticated account should be promoted. Do not expose this console or add restaurant users as platform admins.</p>
      <a className="btn" href="/">Return to RestaurantOS</a>
    </section>
  </div></main></div>;

  if (adminRole !== "owner") return <div className="app"><main className="main"><div className="content" style={{maxWidth:760}}><div className="eyebrow">CURAKART · INTERNAL</div><h1>Platform support access</h1><p>This account has read-only support access. Subscription, pricing, payment and workspace suspension changes require a platform owner.</p><a className="btn" href="/">Return to RestaurantOS</a></div></main></div>;

  const currentPlan = plans.find(p => p.id === selectedSubscription?.plan_id);
  const selectedTenantRecord = tenants.find(t => t.id === selectedTenant);
  const tenantPayments = payments.filter(p => p.tenant_id === selectedTenant);

  return <div className="app"><main className="main"><header className="topbar"><div className="crumb">CURAKART <span>/</span> <b>Platform console</b></div><div className="topright"><span className="date">{session.user.email}</span><a className="btn small" href="/">RestaurantOS</a><button className="btn small" onClick={() => void supabase.auth.signOut()}>Sign out</button></div></header>
    <div className="content">
      <div className="pagehead"><div><div className="eyebrow">SAAS OPERATIONS</div><h1>Platform management</h1><p>Manage plans, restaurant subscriptions and manually collected payments.</p></div><div className="headactions"><span className="live-pill">Administrator · {statusLabel(adminRole)}</span></div></div>
      {error && <div className="toast" style={{ background: "#fff0ed", color: "#a33" }}>{error}<button onClick={() => setError("")}>×</button></div>}
      {notice && <div className="toast">{notice}<button onClick={() => setNotice("")}>×</button></div>}
      <div className="stats">
        <div className="stat"><div className="stathead">RESTAURANT WORKSPACES</div><div className="statvalue">{tenants.length}</div><div className="trend">Tenant accounts registered</div></div>
        <div className="stat"><div className="stathead">ACTIVE SUBSCRIPTIONS</div><div className="statvalue">{subscriptions.filter(s => s.status === "active").length}</div><div className="trend">Currently marked active</div></div>
        <div className="stat"><div className="stathead">PENDING ACTIVATION</div><div className="statvalue">{subscriptions.filter(s => s.status === "pending_activation").length}</div><div className="trend">Awaiting plan assignment</div></div>
        <div className="stat"><div className="stathead">PAYMENT RECORDS</div><div className="statvalue">{payments.length}</div><div className="trend">Manual collections recorded</div></div>
      </div>
      <div className="stats">
        <div className="stat"><div className="stathead">RECORDED COLLECTIONS · ALL TIME</div><div className="statvalue">{money(Number(platformMetrics?.recorded_collections || 0))}</div><div className="trend">{Number(platformMetrics?.payment_record_count || 0)} payment records</div></div>
        <div className="stat"><div className="stathead">MONTHLY PLAN VALUE ESTIMATE</div><div className="statvalue">{money(Number(platformMetrics?.monthly_plan_value_estimate || 0))}</div><div className="trend">Active paid-plan price equivalent; not cash revenue</div></div>
        <div className="stat"><div className="stathead">WORKSPACES ENABLED</div><div className="statvalue">{Number(platformMetrics?.workspace_active || 0)}</div><div className="trend">{Number(platformMetrics?.workspace_suspended || 0)} suspended</div></div>
        <div className="stat"><div className="stathead">PAST-DUE SUBSCRIPTIONS</div><div className="statvalue">{Number(platformMetrics?.subscription_past_due || 0)}</div><div className="trend">{Number(platformMetrics?.subscription_trial || 0)} trials · {Number(platformMetrics?.subscription_pending || 0)} pending</div></div>
      </div>
      <section className="panel section-panel">
        <div className="panel-heading"><div><h2>Platform administrators</h2><p>Grant internal console access using an existing Supabase Auth user UUID. Support is read-only; owners can manage platform operations.</p></div></div>
        <form onSubmit={savePlatformAdmin} style={{display:"grid",gridTemplateColumns:"minmax(240px,1fr) 180px auto",gap:12,marginTop:14}}>
          <label>Auth user UUID<input required value={newAdminId} onChange={e=>setNewAdminId(e.target.value)} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"/></label>
          <label>Role<select value={newAdminRole} onChange={e=>setNewAdminRole(e.target.value)}><option value="support">Support · read only</option><option value="owner">Owner · full control</option></select></label>
          <div style={{display:"flex",alignItems:"end"}}><button className="btn primary" disabled={saving}>Add administrator</button></div>
        </form>
        <div className="table-scroll" style={{marginTop:14}}><table><thead><tr><th>AUTH USER ID</th><th>ROLE</th><th>ADDED</th><th>ACTIONS</th></tr></thead><tbody>
          {platformAdmins.map(a=><tr key={a.user_id}><td><code>{a.user_id}</code>{a.user_id===session.user.id?" · You":""}</td><td><select value={a.role} disabled={saving || a.user_id===session.user.id} onChange={e=>void updatePlatformAdminRole(a.user_id,e.target.value)}><option value="owner">Owner</option><option value="support">Support</option></select></td><td>{new Date(a.created_at).toLocaleDateString()}</td><td><button className="btn small" disabled={saving || a.user_id===session.user.id} onClick={()=>void removePlatformAdmin(a.user_id)}>Remove</button></td></tr>)}
          {!platformAdmins.length&&<tr><td colSpan={4} className="empty">No platform administrators found.</td></tr>}
        </tbody></table></div>
        <p className="muted">The database prevents removing or demoting the last owner. The Auth user itself is never deleted here.</p>
      </section>
      <section className="panel section-panel">
        <div className="panel-heading"><div><h2>Onboard a restaurant</h2><p>Create an isolated workspace, invite its owner, create the first branch and leave subscription pending activation.</p></div></div>
        <form onSubmit={submitOnboarding} style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12,marginTop:16 }}>
          <label>Restaurant / café name<input required value={onboardName} onChange={e=>{setOnboardName(e.target.value);setOnboardSlug(e.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""));}} placeholder="Example Bistro"/></label>
          <label>Workspace slug<input required value={onboardSlug} onChange={e=>setOnboardSlug(e.target.value)} placeholder="example-bistro"/></label>
          <label>Owner email<input type="email" required value={onboardEmail} onChange={e=>setOnboardEmail(e.target.value)} placeholder="owner@example.com"/></label>
          <label>Owner phone<input value={onboardPhone} onChange={e=>setOnboardPhone(e.target.value)} placeholder="+91…"/></label>
          <label>Business type<select value={onboardKind} onChange={e=>setOnboardKind(e.target.value)}><option value="restaurant">Restaurant</option><option value="cafe">Café</option></select></label>
          <label>First branch name<input required value={onboardBranch} onChange={e=>{setOnboardBranch(e.target.value);setOnboardBranchSlug(e.target.value.toLowerCase().trim().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,""));}}/></label>
          <label>Branch slug<input required value={onboardBranchSlug} onChange={e=>setOnboardBranchSlug(e.target.value)}/></label>
          <label>City<input value={onboardCity} onChange={e=>setOnboardCity(e.target.value)} placeholder="City"/></label>
          <label>Initial plan (optional)<select value={onboardPlan} onChange={e=>setOnboardPlan(e.target.value)}><option value="">No plan — pending activation</option>{plans.filter(p=>p.is_active && p.slug !== "legacy").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label style={{gridColumn:"1 / -1"}}>Existing Supabase Auth user ID (optional)<input value={onboardOwnerId} onChange={e=>setOnboardOwnerId(e.target.value)} placeholder="Leave blank to send an owner invitation"/></label>
          <div style={{gridColumn:"1 / -1"}}><button className="btn primary" disabled={saving || !onboardName.trim() || !onboardEmail.trim()}>{saving?"Creating workspace…":"Create workspace and invite owner"}</button></div>
        </form>
        <p className="muted" style={{marginTop:10}}>Invitations require Supabase email delivery to be configured. Existing owner IDs must belong to the entered email. The new workspace remains pending activation; no customer payment or recurring charge is created.</p>
      </section>
      <section className="panel section-panel">
        <div className="panel-heading"><div><h2>{editingPlan ? "Edit subscription plan" : "Create subscription plan"}</h2><p>Prices and entitlements are configurable; plans stay unpublished until activated.</p></div>{editingPlan && <button className="btn small" onClick={resetPlan}>Cancel edit</button>}</div>
        <form onSubmit={savePlan} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(190px,1fr))", gap: 12, marginTop: 16 }}>
          <label>Plan name<input required value={planName} onChange={e=>setPlanName(e.target.value)} placeholder="Basic"/></label>
          <label>Plan slug<input required value={planSlug} onChange={e=>setPlanSlug(e.target.value)} placeholder="basic"/></label>
          <label>Monthly price (INR)<input type="number" min="0" step="0.01" value={monthlyPrice} onChange={e=>setMonthlyPrice(e.target.value)} placeholder="Not set"/></label>
          <label>Yearly price (INR)<input type="number" min="0" step="0.01" value={yearlyPrice} onChange={e=>setYearlyPrice(e.target.value)} placeholder="Not set"/></label>
          <label style={{ gridColumn: "1 / -1" }}>Description<input value={planDescription} onChange={e=>setPlanDescription(e.target.value)} placeholder="Who this plan is for"/></label>
          <label style={{ gridColumn: "1 / -1" }}>Usage limits · JSON<textarea rows={4} value={planLimits} onChange={e=>setPlanLimits(e.target.value)} spellCheck={false}/></label>
          <label style={{ gridColumn: "1 / -1" }}>Feature entitlements · JSON<textarea rows={4} value={planFeatures} onChange={e=>setPlanFeatures(e.target.value)} spellCheck={false}/></label>
          <label style={{ display:"flex",alignItems:"center",gap:8 }}><input type="checkbox" checked={planActive} onChange={e=>setPlanActive(e.target.checked)}/> Active / available for assignment</label>
          <label style={{ display:"flex",alignItems:"center",gap:8 }}><input type="checkbox" checked={planPublic} onChange={e=>setPlanPublic(e.target.checked)}/> Show in public plan catalogue</label>
          <div style={{ display:"flex",alignItems:"end",gap:8 }}><button className="btn primary" disabled={saving}>{saving?"Saving…":editingPlan?"Save plan":"Create plan"}</button></div>
        </form>
      </section>
      <section className="panel section-panel"><div className="panel-heading"><div><h2>Plan catalogue</h2><p>Use JSON keys branches, staff, menu_items and monthly_orders for usage caps. Missing caps mean unlimited.</p></div></div>
        <div className="table-scroll"><table><thead><tr><th>PLAN</th><th>MONTHLY</th><th>YEARLY</th><th>LIMITS</th><th>STATUS</th><th></th></tr></thead><tbody>
          {plans.map(p=><tr key={p.id}><td><b>{p.name}</b><br/><small>{p.slug}</small></td><td>{money(p.monthly_price,p.currency_code)}</td><td>{money(p.yearly_price,p.currency_code)}</td><td>{Object.keys(p.limits||{}).length?Object.entries(p.limits).map(([k,v])=>k+": "+String(v)).join(" · "):"No caps configured"}</td><td><span className="status">{p.is_active?"Active":"Draft"}{p.is_public?" · Public":" · Internal"}</span></td><td><button className="btn small" onClick={()=>editPlan(p)}>Edit</button></td></tr>)}
        </tbody></table></div>
      </section>
      <section className="panel section-panel"><div className="panel-heading"><div><h2>Restaurant subscriptions</h2><p>Assign a plan, set the validity period and suspend or reactivate workspace access.</p></div></div>
        <div style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:12,marginTop:14 }}>
          <label>Restaurant workspace<select value={selectedTenant} onChange={e=>setSelectedTenant(e.target.value)}><option value="">Select restaurant</option>{tenants.map(t=><option key={t.id} value={t.id}>{t.name} · {t.slug}</option>)}</select></label>
          <div><small className="muted">WORKSPACE STATUS</small><div style={{marginTop:8}}><b>{selectedTenantRecord?.is_active?"Enabled":"Disabled"}</b> {selectedTenantRecord && <button className="btn small" disabled={saving} onClick={()=>void toggleTenant(selectedTenantRecord)}>{selectedTenantRecord.is_active?"Suspend workspace":"Restore workspace"}</button>}</div></div>
        </div>
        {selectedTenantRecord && <div className="settings-list" style={{marginTop:12}}><div><small>CONTACT</small><b>{selectedTenantRecord.email || "No email"} · {selectedTenantRecord.phone || "No phone"}</b></div><div><small>CURRENT PLAN</small><b>{currentPlan?.name || "No plan assigned"} · {selectedSubscription?statusLabel(selectedSubscription.status):"Unassigned"}</b></div><div><small>VALIDITY</small><b>{selectedSubscription?.ends_at?new Date(selectedSubscription.ends_at).toLocaleString():"No expiry set"}</b></div></div>}
        <form onSubmit={assignSubscription} style={{ display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:12,marginTop:16 }}>
          <label>Plan<select required value={subPlan} onChange={e=>setSubPlan(e.target.value)}><option value="">Choose plan</option>{plans.filter(p=>p.is_active && p.slug !== "legacy").map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>Status<select value={subStatus} onChange={e=>setSubStatus(e.target.value)}>{["active","trial","past_due","suspended","pending_activation"].map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select></label>
          <label>Billing cycle<select value={billingCycle} onChange={e=>setBillingCycle(e.target.value)}>{["monthly","yearly","custom","complimentary"].map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select></label>
          <label>Starts at<input type="datetime-local" value={startsAt} onChange={e=>setStartsAt(e.target.value)}/></label>
          <label>Expires at<input type="datetime-local" value={endsAt} onChange={e=>setEndsAt(e.target.value)}/></label>
          {subStatus === "past_due" && <label>Grace period ends<input type="datetime-local" value={graceUntil} onChange={e=>setGraceUntil(e.target.value)}/></label>}
          <label style={{gridColumn:"1 / -1"}}>Internal notes<input value={subNotes} onChange={e=>setSubNotes(e.target.value)} placeholder="Activation details or agreement"/></label>
          <div><button className="btn primary" disabled={saving || !selectedTenant || !subPlan}>{saving?"Saving…":"Assign / replace subscription"}</button></div>
        </form>
      </section>
      <section className="panel section-panel"><div className="panel-heading"><div><h2>Record manual payment</h2><p>Cash, UPI, bank transfer or other offline collections. Recording a payment does not automatically extend expiry.</p></div></div>
        <form onSubmit={recordPayment} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:12,marginTop:14}}>
          <label>Amount (INR)<input type="number" min="0.01" step="0.01" required value={paymentAmount} onChange={e=>setPaymentAmount(e.target.value)}/></label>
          <label>Method<select value={paymentMethod} onChange={e=>setPaymentMethod(e.target.value)}>{["upi","cash","bank_transfer","cheque","other"].map(s=><option key={s} value={s}>{statusLabel(s)}</option>)}</select></label>
          <label>Reference / transaction ID<input value={paymentReference} onChange={e=>setPaymentReference(e.target.value)}/></label>
          <label>Notes<input value={paymentNotes} onChange={e=>setPaymentNotes(e.target.value)}/></label>
          <div><button className="btn primary" disabled={saving || !selectedSubscription}>Record payment</button></div>
        </form>
        <div className="table-scroll" style={{marginTop:14}}><table><thead><tr><th>PAID AT</th><th>AMOUNT</th><th>METHOD</th><th>REFERENCE</th><th>NOTES</th></tr></thead><tbody>
          {tenantPayments.map(p=><tr key={p.id}><td>{new Date(p.paid_at).toLocaleString()}</td><td><b>{money(p.amount)}</b></td><td>{statusLabel(p.payment_method)}</td><td>{p.reference||"—"}</td><td>{p.notes||"—"}</td></tr>)}
          {!tenantPayments.length&&<tr><td colSpan={5} className="empty">No payments recorded for this workspace.</td></tr>}
        </tbody></table></div>
      </section>
      <section className="panel section-panel"><div className="panel-heading"><div><h2>All workspaces</h2><p>Platform-level tenant metadata only. Restaurant orders, customers and operational records are not exposed here.</p></div></div>
        <div className="table-scroll"><table><thead><tr><th>RESTAURANT</th><th>CREATED</th><th>SUBSCRIPTION</th><th>ACCOUNT</th><th></th></tr></thead><tbody>
          {tenants.map(t=>{const s=subscriptions.find(x=>x.tenant_id===t.id&&currentStatuses.includes(x.status));const p=plans.find(x=>x.id===s?.plan_id);return <tr key={t.id}><td><b>{t.name}</b><br/><small>{t.slug}</small></td><td>{new Date(t.created_at).toLocaleDateString()}</td><td>{p?.name||"Unassigned"} · {s?statusLabel(s.status):"No record"}</td><td><span className="status">{t.is_active?"Enabled":"Disabled"}</span></td><td><button className="btn small" onClick={()=>{setSelectedTenant(t.id);window.scrollTo({top:document.body.scrollHeight,behavior:"smooth"});}}>Manage</button></td></tr>})}
        </tbody></table></div>
      </section>
      <section className="panel section-panel">
        <div className="panel-heading"><div><h2>Platform audit log</h2><p>Latest 100 changes to platform admins, plans, subscriptions, manual payments and workspace access. Audit rows are database-generated and read-only here.</p></div></div>
        <div className="table-scroll"><table><thead><tr><th>TIME</th><th>ACTION</th><th>ENTITY</th><th>ENTITY ID</th><th>ACTOR</th><th>CHANGE</th></tr></thead><tbody>
          {auditLogs.map(log=><tr key={log.id}><td>{new Date(log.created_at).toLocaleString()}</td><td><b>{statusLabel(log.action)}</b></td><td>{statusLabel(log.entity_type)}</td><td><code>{log.entity_id||"—"}</code></td><td><code>{log.actor_id||"System"}</code></td><td><small>{log.before_data?JSON.stringify(log.before_data):"—"} → {log.after_data?JSON.stringify(log.after_data):"—"}</small></td></tr>)}
          {!auditLogs.length&&<tr><td colSpan={6} className="empty">No platform actions have been recorded yet.</td></tr>}
        </tbody></table></div>
      </section>
      <p className="muted" style={{marginTop:18}}>Signed in as platform {adminRole}. Plan prices are not prefilled. Only configure and activate a plan after CURAKART has decided its commercial terms.</p>
    </div>
  </main></div>;
}
