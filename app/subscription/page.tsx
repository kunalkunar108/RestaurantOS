"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const supabase: any = createClient();
const label = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, c => c.toUpperCase());
const money = (value: number, currency = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(value || 0));

export default function SubscriptionPage() {
  const [loading,setLoading]=useState(true);
  const [email,setEmail]=useState("");
  const [rows,setRows]=useState<any[]>([]);
  const [selected,setSelected]=useState("");
  const [payments,setPayments]=useState<any[]>([]);
  const [usage,setUsage]=useState<any>(null);
  const [error,setError]=useState("");
  useEffect(()=>{
    let mounted=true;
    (async()=>{
      const {data}=await supabase.auth.getSession();
      if(!mounted)return;
      if(!data.session){setLoading(false);return;}
      setEmail(data.session.user.email||"");
      const {data:members,error:memberError}=await supabase.from("tenant_memberships").select("tenant_id,role,tenants(id,name,slug)").eq("user_id",data.session.user.id).eq("is_active",true);
      if(memberError)throw memberError;
      const tenantList=(members||[]).map((m:any)=>({...m.tenants,role:m.role})).filter((t:any)=>t.id);
      if(!mounted)return;
      setRows(tenantList);
      if(tenantList.length)setSelected(tenantList[0].id);
      setLoading(false);
    })().catch((e:any)=>{if(mounted){setError(e.message||"Could not load subscriptions.");setLoading(false);}});
    return()=>{mounted=false;};
  },[]);
  useEffect(()=>{
    if(!selected)return;
    let mounted=true;
    (async()=>{
      const [subRes,payRes,usageRes]=await Promise.all([
        supabase.from("tenant_subscriptions").select("id,tenant_id,plan_id,status,billing_cycle,starts_at,ends_at,trial_ends_at,notes,subscription_plans(name,description,monthly_price,yearly_price,currency_code,limits,features)").eq("tenant_id",selected).order("created_at",{ascending:false}).limit(5),
        supabase.from("subscription_payments").select("id,amount,currency_code,payment_method,reference,paid_at,period_start,period_end").eq("tenant_id",selected).order("paid_at",{ascending:false}).limit(50),
        supabase.rpc("get_tenant_usage_snapshot",{p_tenant_id:selected})
      ]);
      if(subRes.error)throw subRes.error;if(payRes.error)throw payRes.error;if(usageRes.error)throw usageRes.error;
      if(mounted){setRows(old=>old.map(t=>t.id===selected?{...t,subscriptions:subRes.data||[]}:t));setPayments(payRes.data||[]);setUsage(usageRes.data||null);}
    })().catch((e:any)=>{if(mounted)setError(e.message||"Could not load subscription details.");});
    return()=>{mounted=false;};
  },[selected]);
  const currentTenant=rows.find(t=>t.id===selected);
  const current=(currentTenant?.subscriptions||[]).find((s:any)=>["pending_activation","trial","active","past_due","suspended"].includes(s.status));
  const plan=current?.subscription_plans;
  if(loading)return <div className="app"><main className="main"><div className="content">Loading subscription…</div></main></div>;
  if(!email)return <div className="app"><main className="main"><div className="content"><h1>Sign in required</h1><a className="btn primary" href="/">Go to RestaurantOS</a></div></main></div>;
  return <div className="app"><main className="main"><header className="topbar"><div className="crumb">Workspace <span>/</span><b>Subscription</b></div><div className="topright"><span className="date">{email}</span><a className="btn small" href="/">Back to RestaurantOS</a></div></header>
    <div className="content" style={{maxWidth:1000}}>
      <div className="pagehead"><div><div className="eyebrow">ACCOUNT & BILLING</div><h1>Subscription</h1><p>View your RestaurantOS plan, access status and CURAKART payment records.</p></div></div>
      {error&&<div className="toast" style={{background:"#fff0ed",color:"#a33"}}>{error}</div>}
      <section className="panel section-panel"><label>Workspace<select value={selected} onChange={e=>setSelected(e.target.value)}>{rows.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
        {current?<><div className="stats" style={{gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))"}}>
          <div className="stat"><div className="stathead">CURRENT PLAN</div><div className="statvalue" style={{fontSize:20}}>{plan?.name||"Unassigned"}</div><div className="trend">{current.billing_cycle==="complimentary"?"Complimentary":label(current.billing_cycle)}</div></div>
          <div className="stat"><div className="stathead">SUBSCRIPTION STATUS</div><div className="statvalue" style={{fontSize:20}}>{label(current.status)}</div><div className="trend">{currentTenant?.role==="owner"?"Workspace owner":"Workspace member"}</div></div>
          <div className="stat"><div className="stathead">VALID UNTIL</div><div className="statvalue" style={{fontSize:16}}>{current.ends_at?new Date(current.ends_at).toLocaleDateString():"Not specified"}</div><div className="trend">Contact CURAKART for renewal</div></div>
        </div>
        <div className="panel" style={{background:"var(--surface2)",marginTop:12}}><h2>{plan?.name||"Plan details"}</h2><p>{plan?.description||"Your workspace subscription is managed by CURAKART."}</p>
          <h3 style={{fontSize:12,marginTop:18}}>Included features</h3><div className="settings-list">{Object.entries(plan?.features||{}).map(([k,v])=><div key={k}><small>{label(k)}</small><b>{String(v)}</b></div>)}{!Object.keys(plan?.features||{}).length&&<div><b>Feature entitlements will appear here after plan configuration.</b></div>}</div>
          <h3 style={{fontSize:12,marginTop:18}}>Usage limits</h3><div className="settings-list">{Object.entries(plan?.limits||{}).map(([k,v])=><div key={k}><small>{label(k)}</small><b>{String(v)}</b></div>)}{!Object.keys(plan?.limits||{}).length&&<div><b>No usage caps configured for this workspace plan.</b></div>}</div>
        </div></>:<div className="empty">No subscription record has been assigned to this workspace yet. Contact CURAKART.</div>}
      </section>
      <section className="panel section-panel"><div className="panel-heading"><div><h2>Current usage</h2><p>Usage counters are compared with your plan limits. Counts refresh when this page loads.</p></div></div>
        <div className="settings-list">{["branches","staff","menu_items","monthly_orders","active_tables","monthly_reservations"].map(key=>{const used=Number(usage?.usage?.[key]||0);const limit=usage?.limits?.[key];const cap=limit===undefined||limit===null||Number(limit)<0?"No cap":Number(limit).toLocaleString("en-IN");return <div key={key}><small>{label(key)}</small><b>{used.toLocaleString("en-IN")} / {cap}</b></div>;})}</div>
        <h3 style={{fontSize:12,marginTop:18}}>Feature access</h3><div className="settings-list">{Object.entries(usage?.feature_access||{}).map(([key,value])=><div key={key}><small>{label(key)}</small><b>{value?"Included":"Not included"}</b></div>)}</div>
      </section>
      <section className="panel section-panel"><div className="panel-heading"><div><h2>Payment history</h2><p>Payments recorded by CURAKART for this workspace.</p></div></div><div className="table-scroll"><table><thead><tr><th>DATE</th><th>AMOUNT</th><th>METHOD</th><th>REFERENCE</th><th>PERIOD</th></tr></thead><tbody>
        {payments.map(p=><tr key={p.id}><td>{new Date(p.paid_at).toLocaleDateString()}</td><td><b>{money(p.amount,p.currency_code)}</b></td><td>{label(p.payment_method)}</td><td>{p.reference||"—"}</td><td>{p.period_start||"—"} – {p.period_end||"—"}</td></tr>)}
        {!payments.length&&<tr><td colSpan={5} className="empty">No payment records available.</td></tr>}
      </tbody></table></div></section>
      <div className="panel section-panel"><h2>Need to renew or change your plan?</h2><p>Subscription activation, renewals and payment confirmation are handled manually by CURAKART. Contact your CURAKART representative with your workspace name.</p><p className="muted">No online recurring charge or automatic payment is taken by this page.</p></div>
    </div>
  </main></div>;
}
