"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const supabase: any = createClient();

export default function IntegrationsPage() {
  const [tenant,setTenant] = useState<any>(null);
  const [config,setConfig] = useState<any>(null);
  const [status,setStatus] = useState<any>(null);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(true);
  const [featureDenied,setFeatureDenied] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const {data:{user}} = await supabase.auth.getUser();
      if (!user) { if(live){setMessage("Sign in to manage integrations.");setBusy(false);} return; }
      const {data,error} = await supabase.from("tenant_memberships").select("tenant_id,role,tenants(name)").eq("user_id",user.id).eq("is_active",true).order("created_at").limit(1).maybeSingle();
      if(error || !data){if(live){setMessage(error?.message || "No active workspace found.");setBusy(false);}return;}
      if(!live)return;
      setTenant({id:data.tenant_id,name:data.tenants?.name,role:data.role});
      const {data:entitlement,error:entitlementError} = await supabase.rpc("get_tenant_usage_snapshot",{p_tenant_id:data.tenant_id});
      if(entitlementError){setMessage(entitlementError.message);setBusy(false);return;}
      if(entitlement?.feature_access?.integrations===false){setFeatureDenied(true);setBusy(false);return;}
      const {data:row,error:rowError} = await supabase.from("tenant_integrations").select("*").eq("tenant_id",data.tenant_id).maybeSingle();
      if(rowError){setMessage(rowError.message);setBusy(false);return;}
      setConfig(row || {tenant_id:data.tenant_id,payments_enabled:false,email_enabled:false,whatsapp_enabled:false,email_sender_name:"",email_sender_address:"",whatsapp_display_number:""});
      const response = await fetch("/api/integrations/status",{cache:"no-store"});
      if(response.ok)setStatus(await response.json());
      setBusy(false);
    })();
    return () => {live=false;};
  },[]);

  const save = async () => {
    if(!config || !tenant || !["owner","manager"].includes(tenant.role))return;
    setBusy(true);setMessage("");
    const {error} = await supabase.from("tenant_integrations").upsert(config,{onConflict:"tenant_id"});
    setMessage(error ? error.message : "Preferences saved. Providers are still disconnected until credentials and verification are completed.");
    setBusy(false);
  };

  if(busy && !config)return <main style={s.page}>Loading integration settings…</main>;
  if(featureDenied)return <main style={s.page}><a href="/">← Back to RestaurantOS</a><h1>Integrations</h1><p>Integrations are not included in the current workspace plan. Contact CURAKART to change your plan.</p></main>;
  if(!config)return <main style={s.page}><a href="/">← Back to RestaurantOS</a><h1>Integrations</h1><p>{message}</p></main>;

  const channels = [
    {id:"payment",title:"Online payments",provider:"Razorpay",enabled:"payments_enabled",info:status?.payment,required:"RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET"},
    {id:"email",title:"Email notifications",provider:"Brevo",enabled:"email_enabled",info:status?.email,required:"BREVO_API_KEY, BREVO_SENDER_EMAIL"},
    {id:"whatsapp",title:"WhatsApp notifications",provider:"Meta WhatsApp Cloud API",enabled:"whatsapp_enabled",info:status?.whatsapp,required:"META_WHATSAPP_TOKEN, META_PHONE_NUMBER_ID, META_WABA_ID, META_VERIFY_TOKEN, META_APP_SECRET"}
  ];

  return <main style={s.page}><div style={s.wrap}>
    <a href="/" style={s.back}>← Back to RestaurantOS</a>
    <header style={s.header}><div><small style={s.kicker}>WORKSPACE SETTINGS · {tenant?.name}</small><h1>Integrations</h1><p>Prepare the connections now. Add provider accounts and credentials later.</p></div><span style={s.tag}>Readiness only</span></header>
    <div style={s.warning}>No payment, email or WhatsApp account is connected. Nothing will be charged or sent from this screen.</div>
    {channels.map(c => <section key={c.id} style={s.card}>
      <div style={s.cardtop}><div><h2>{c.title}</h2><p>Planned provider: <b>{c.provider}</b></p></div><span style={s.badge}>{c.info?.configured ? "Credentials detected" : "Not connected"}</span></div>
      <label style={s.check}><input type="checkbox" checked={!!config[c.enabled]} disabled={!c.info?.configured || !["owner","manager"].includes(tenant?.role)} onChange={e=>setConfig((v:any)=>({...v,[c.enabled]:e.target.checked}))}/> Enable after credentials are added and provider verification is complete</label>
      {!c.info?.configured && <p style={s.missing}>Required later: {c.info?.missing?.join(", ") || c.required}</p>}
      {c.id==="email" && <div style={s.fields}><label>Sender name<input value={config.email_sender_name||""} onChange={e=>setConfig((v:any)=>({...v,email_sender_name:e.target.value}))} placeholder="Restaurant name"/></label><label>Sender email<input type="email" value={config.email_sender_address||""} onChange={e=>setConfig((v:any)=>({...v,email_sender_address:e.target.value}))} placeholder="orders@restaurant.com"/></label></div>}
      {c.id==="whatsapp" && <div style={s.fields}><label>WhatsApp business number<input value={config.whatsapp_display_number||""} onChange={e=>setConfig((v:any)=>({...v,whatsapp_display_number:e.target.value}))} placeholder="+91…"/></label></div>}
    </section>)}
    <button style={s.button} onClick={save} disabled={busy || !["owner","manager"].includes(tenant?.role)}>{busy?"Saving…":"Save preferences"}</button>
    {message && <p style={s.message}>{message}</p>}
    <p style={s.note}>Secrets must be added later in Vercel Environment Variables. Never paste API keys into this page or store them in the tenant database. Environment-variable presence is not proof of a working integration; sandbox and webhook verification will still be required.</p>
  </div></main>;
}

const s:Record<string,any> = {
 page:{minHeight:"100vh",background:"#f4f7f5",color:"#18231d",padding:"34px 18px",fontFamily:"Arial,sans-serif"},
 wrap:{maxWidth:880,margin:"0 auto"},back:{color:"#176b4b",fontWeight:700,textDecoration:"none",fontSize:13},
 header:{display:"flex",alignItems:"end",justifyContent:"space-between",gap:16,flexWrap:"wrap",margin:"26px 0 18px"},
 kicker:{color:"#176b4b",fontSize:10,fontWeight:800,letterSpacing:1.3},tag:{background:"#e8f3eb",color:"#216e4d",padding:"8px 11px",borderRadius:20,fontSize:11,fontWeight:700},
 warning:{background:"#fff7e8",border:"1px solid #f0dfb9",padding:14,borderRadius:10,fontSize:12,lineHeight:1.6,marginBottom:15},
 card:{background:"#fff",border:"1px solid #e1e9e3",borderRadius:13,padding:19,marginBottom:13},
 cardtop:{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"},badge:{background:"#fff2e3",color:"#915718",padding:"7px 9px",borderRadius:20,fontSize:10,fontWeight:800},
 check:{display:"flex",gap:9,alignItems:"center",fontSize:12,marginTop:16},missing:{fontSize:10,color:"#865a22",background:"#fff8ed",padding:10,borderRadius:8,overflowWrap:"anywhere"},
 fields:{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12,marginTop:15},button:{background:"#176b4b",color:"#fff",border:0,borderRadius:8,padding:"11px 16px",fontWeight:700,cursor:"pointer"},
 message:{fontSize:12,marginTop:12},note:{fontSize:11,color:"#718078",lineHeight:1.6,marginTop:18}
};
