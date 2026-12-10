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
  const [razorpayKeys,setRazorpayKeys]=useState({key_id:"",key_secret:"",webhook_secret:""});
  const [razorpayStatus,setRazorpayStatus]=useState<any>(null);
  const [brevoKeys,setBrevoKeys]=useState({api_key:"",sender_email:"",sender_name:""});
  const [metaKeys,setMetaKeys]=useState({access_token:"",phone_number_id:"",waba_id:"",template_name:"restaurant_order_update",reservation_template_name:"restaurant_reservation_update",template_language:"en",graph_api_version:"v23.0"});
  const [deliveryLogs,setDeliveryLogs]=useState<any[]>([]);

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
      const {data:logs}=await supabase.from("integration_delivery_logs").select("created_at,channel,event_type,recipient_masked,provider,status,error_code").eq("tenant_id",data.tenant_id).order("created_at",{ascending:false}).limit(30);if(live)setDeliveryLogs(logs||[]);
      const {data:{session}}=await supabase.auth.getSession();
      if(session?.access_token){const rp=await fetch("/api/integrations/razorpay/config?tenant_id="+encodeURIComponent(data.tenant_id),{headers:{Authorization:"Bearer "+session.access_token},cache:"no-store"});if(rp.ok)setRazorpayStatus(await rp.json());const providers=await fetch("/api/integrations/credentials?tenant_id="+encodeURIComponent(data.tenant_id),{headers:{Authorization:"Bearer "+session.access_token},cache:"no-store"});if(providers.ok){const ready=await providers.json();setStatus((old:any)=>({...old,email:{...old?.email,...ready.email},whatsapp:{...old?.whatsapp,...ready.whatsapp}}));}}
      const response = await fetch("/api/integrations/status",{cache:"no-store"});
      if(response.ok){const envStatus=await response.json();setStatus((old:any)=>({...envStatus,email:{...envStatus.email,...old?.email},whatsapp:{...envStatus.whatsapp,...old?.whatsapp}}));}
      setBusy(false);
    })();
    return () => {live=false;};
  },[]);

  const saveRazorpay = async () => {
    if(!tenant||!razorpayKeys.key_id||!razorpayKeys.key_secret||!razorpayKeys.webhook_secret)return;
    setBusy(true);setMessage("");
    try{const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error("Sign in again to continue.");
      const response=await fetch("/api/integrations/razorpay/config",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({tenant_id:tenant.id,...razorpayKeys})});
      const result=await response.json();if(!response.ok)throw new Error(result.error||"Could not save Razorpay credentials.");
      setRazorpayStatus(result);setRazorpayKeys({key_id:"",key_secret:"",webhook_secret:""});setMessage("Razorpay credentials encrypted and saved for this workspace. Configure the webhook URL in Razorpay before enabling payments.");
    }catch(e:any){setMessage(e.message||"Could not save Razorpay credentials.");}finally{setBusy(false);}
  };

  const saveProvider = async (provider:"brevo"|"meta_whatsapp") => {
    if(!tenant)return;setBusy(true);setMessage("");
    try{const {data:{session}}=await supabase.auth.getSession();if(!session?.access_token)throw new Error("Sign in again to continue.");
      const payload=provider==="brevo"?brevoKeys:metaKeys;
      const response=await fetch("/api/integrations/credentials",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.access_token},body:JSON.stringify({tenant_id:tenant.id,provider,...payload})});
      const result=await response.json();if(!response.ok)throw new Error(result.error||"Could not save provider credentials.");
      if(provider==="brevo")setBrevoKeys({api_key:"",sender_email:"",sender_name:""});else setMetaKeys(v=>({...v,access_token:""}));
      const channel=provider==="brevo"?"email":"whatsapp";setStatus((old:any)=>({...old,[channel]:{...old?.[channel],configured:true,missing:[]}}));
      setMessage(provider==="brevo"?"Brevo credentials encrypted and saved. Verify the sender address in Brevo before enabling email.":"Meta credentials encrypted and saved. Confirm the approved template matches the five body parameters before enabling WhatsApp.");
    }catch(e:any){setMessage(e.message||"Could not save credentials.");}finally{setBusy(false);}
  };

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
    {id:"payment",title:"Online payments",provider:"Razorpay",enabled:"payments_enabled",info:{configured:!!razorpayStatus?.configured,missing:razorpayStatus?.configured?[]:["Per-workspace Razorpay credentials"]},required:"RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET"},
    {id:"email",title:"Email notifications",provider:"Brevo",enabled:"email_enabled",info:status?.email,required:"BREVO_API_KEY, BREVO_SENDER_EMAIL"},
    {id:"whatsapp",title:"WhatsApp notifications",provider:"Meta WhatsApp Cloud API",enabled:"whatsapp_enabled",info:status?.whatsapp,required:"META_WHATSAPP_TOKEN, META_PHONE_NUMBER_ID, META_WABA_ID, META_VERIFY_TOKEN, META_APP_SECRET"}
  ];

  return <main style={s.page}><div style={s.wrap}>
    <a href="/" style={s.back}>← Back to RestaurantOS</a>
    <header style={s.header}><div><small style={s.kicker}>WORKSPACE SETTINGS · {tenant?.name}</small><h1>Integrations</h1><p>Prepare the connections now. Add provider accounts and credentials later.</p></div><span style={s.tag}>Readiness only</span></header>
    <div style={s.warning}>No payment, email or WhatsApp account is connected. Nothing will be charged or sent from this screen.</div>
    <section style={s.card}>
      <div style={s.cardtop}><div><h2>Razorpay account credentials</h2><p>Each restaurant connects its own Razorpay merchant account and settlement bank account.</p></div><span style={s.badge}>{razorpayStatus?.configured?("Saved · "+razorpayStatus.mode):"Not configured"}</span></div>
      {razorpayStatus?.configured&&<p style={s.missing}>Saved key: {razorpayStatus.key_id_hint}. Secret values are never displayed again.</p>}
      <div style={s.fields}><label>Razorpay Key ID<input value={razorpayKeys.key_id} onChange={e=>setRazorpayKeys(v=>({...v,key_id:e.target.value}))} placeholder="rzp_test_…"/></label><label>Razorpay Key Secret<input type="password" autoComplete="new-password" value={razorpayKeys.key_secret} onChange={e=>setRazorpayKeys(v=>({...v,key_secret:e.target.value}))} placeholder="Secret key"/></label><label>Webhook Secret<input type="password" autoComplete="new-password" value={razorpayKeys.webhook_secret} onChange={e=>setRazorpayKeys(v=>({...v,webhook_secret:e.target.value}))} placeholder="Webhook signing secret"/></label></div>
      <button style={s.button} onClick={saveRazorpay} disabled={busy||!razorpayKeys.key_id||!razorpayKeys.key_secret||!razorpayKeys.webhook_secret||!["owner","manager"].includes(tenant?.role)}>Save encrypted Razorpay credentials</button>
      <p style={s.note}>Webhook endpoint: /api/payments/razorpay/webhook. Subscribe to payment.captured and payment.failed. Use test keys for sandbox validation before live activation.</p>
    </section>
    <section style={s.card}>
      <div style={s.cardtop}><div><h2>Brevo guest email credentials</h2><p>Transactional guest order updates use this workspace’s own verified sender.</p></div></div>
      <div style={s.fields}><label>Brevo API key<input type="password" autoComplete="new-password" value={brevoKeys.api_key} onChange={e=>setBrevoKeys(v=>({...v,api_key:e.target.value}))} placeholder="xkeysib-…"/></label><label>Verified sender email<input type="email" value={brevoKeys.sender_email} onChange={e=>setBrevoKeys(v=>({...v,sender_email:e.target.value}))} placeholder="orders@restaurant.com"/></label><label>Sender name<input value={brevoKeys.sender_name} onChange={e=>setBrevoKeys(v=>({...v,sender_name:e.target.value}))} placeholder="Restaurant name"/></label></div>
      <button style={s.button} onClick={()=>void saveProvider("brevo")} disabled={busy||!brevoKeys.api_key||!brevoKeys.sender_email||!brevoKeys.sender_name||!["owner","manager"].includes(tenant?.role)}>Save encrypted Brevo credentials</button>
    </section>
    <section style={s.card}>
      <div style={s.cardtop}><div><h2>Meta WhatsApp Cloud API credentials</h2><p>Guest order updates use the restaurant’s own WhatsApp Business account.</p></div></div>
      <div style={s.fields}><label>Permanent access token<input type="password" autoComplete="new-password" value={metaKeys.access_token} onChange={e=>setMetaKeys(v=>({...v,access_token:e.target.value}))} placeholder="Meta access token"/></label><label>Phone number ID<input value={metaKeys.phone_number_id} onChange={e=>setMetaKeys(v=>({...v,phone_number_id:e.target.value}))} placeholder="WhatsApp phone number ID"/></label><label>WhatsApp Business Account ID<input value={metaKeys.waba_id} onChange={e=>setMetaKeys(v=>({...v,waba_id:e.target.value}))} placeholder="WABA ID"/></label><label>Approved message template<input value={metaKeys.template_name} onChange={e=>setMetaKeys(v=>({...v,template_name:e.target.value}))} placeholder="restaurant_order_update"/></label><label>Reservation template name<input value={metaKeys.reservation_template_name} onChange={e=>setMetaKeys(v=>({...v,reservation_template_name:e.target.value}))} placeholder="restaurant_reservation_update"/></label><label>Template language code<input value={metaKeys.template_language} onChange={e=>setMetaKeys(v=>({...v,template_language:e.target.value}))} placeholder="en"/></label><label>Graph API version<input value={metaKeys.graph_api_version} onChange={e=>setMetaKeys(v=>({...v,graph_api_version:e.target.value}))} placeholder="v23.0"/></label></div>
      <button style={s.button} onClick={()=>void saveProvider("meta_whatsapp")} disabled={busy||!metaKeys.access_token||!metaKeys.phone_number_id||!metaKeys.waba_id||!metaKeys.template_name||!["owner","manager"].includes(tenant?.role)}>Save encrypted WhatsApp credentials</button>
      <p style={s.note}>The approved template must contain five body placeholders in this order: guest name, restaurant name, order number, order status, order total.</p>
    </section>
    {channels.map(c => <section key={c.id} style={s.card}>
      <div style={s.cardtop}><div><h2>{c.title}</h2><p>Planned provider: <b>{c.provider}</b></p></div><span style={s.badge}>{c.info?.configured ? "Credentials detected" : "Not connected"}</span></div>
      <label style={s.check}><input type="checkbox" checked={!!config[c.enabled]} disabled={!c.info?.configured || !["owner","manager"].includes(tenant?.role)} onChange={e=>setConfig((v:any)=>({...v,[c.enabled]:e.target.checked}))}/> Enable after credentials are added and provider verification is complete</label>
      {!c.info?.configured && <p style={s.missing}>Required later: {c.info?.missing?.join(", ") || c.required}</p>}
      {c.id==="email" && <div style={s.fields}><label>Sender name<input value={config.email_sender_name||""} onChange={e=>setConfig((v:any)=>({...v,email_sender_name:e.target.value}))} placeholder="Restaurant name"/></label><label>Sender email<input type="email" value={config.email_sender_address||""} onChange={e=>setConfig((v:any)=>({...v,email_sender_address:e.target.value}))} placeholder="orders@restaurant.com"/></label></div>}
      {c.id==="whatsapp" && <div style={s.fields}><label>WhatsApp business number<input value={config.whatsapp_display_number||""} onChange={e=>setConfig((v:any)=>({...v,whatsapp_display_number:e.target.value}))} placeholder="+91…"/></label></div>}
    </section>)}
    <section style={s.card}>
      <div style={s.cardtop}><div><h2>Recent delivery activity</h2><p>Latest 30 guest and reservation notification outcomes. Recipients are masked.</p></div></div>
      <div style={{overflowX:"auto"}}><table style={{width:"100%",fontSize:12,borderCollapse:"collapse"}}><thead><tr><th align="left">TIME</th><th align="left">CHANNEL</th><th align="left">EVENT</th><th align="left">RECIPIENT</th><th align="left">STATUS</th><th align="left">DETAIL</th></tr></thead><tbody>
      {deliveryLogs.map((log,i)=><tr key={i}><td>{new Date(log.created_at).toLocaleString()}</td><td>{log.channel}</td><td>{log.event_type}</td><td>{log.recipient_masked||"—"}</td><td>{log.status}</td><td>{log.error_code||"—"}</td></tr>)}
      {!deliveryLogs.length&&<tr><td colSpan={6} style={{padding:12,color:"#718078"}}>No notification attempts recorded yet.</td></tr>}
      </tbody></table></div>
    </section>
    <button style={s.button} onClick={save} disabled={busy || !["owner","manager"].includes(tenant?.role)}>{busy?"Saving…":"Save preferences"}</button>
    {message && <p style={s.message}>{message}</p>}
    <p style={s.note}>Razorpay credentials are encrypted using AES-256-GCM with a server-only INTEGRATION_ENCRYPTION_KEY. Never paste Brevo or Meta API keys into this page or store them in plaintext. Environment-variable presence is not proof of a working integration; sandbox and webhook verification will still be required.</p>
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
