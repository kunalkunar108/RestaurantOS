"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

const supabase:any=createClient();
type PublicInfo={tenant:{name:string;kind:string};branch:{id:string;name:string;slug:string;city:string|null;phone:string|null};max_party_size:number;total_capacity:number};

function localDate(offsetDays=0){
 const d=new Date();d.setDate(d.getDate()+offsetDays);
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
}
function localTimePlus(hours:number){
 const d=new Date(Date.now()+hours*3600000);
 return String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");
}

export default function PublicBookingPage(){
 const params=useParams<{slug:string}>();
 const slug=decodeURIComponent(params.slug);
 const [branchSlug,setBranchSlug]=useState<string|null>(null);
 const [info,setInfo]=useState<PublicInfo|null>(null);
 const [loading,setLoading]=useState(true);
 const [submitting,setSubmitting]=useState(false);
 const [error,setError]=useState("");
 const [success,setSuccess]=useState(false);
 const [name,setName]=useState("");
 const [phone,setPhone]=useState("");
 const [party,setParty]=useState("2");
 const [date,setDate]=useState(localDate());
 const [time,setTime]=useState(localTimePlus(2));
 const [duration,setDuration]=useState("90");
 const [notes,setNotes]=useState("");

 useEffect(()=>{setBranchSlug(new URLSearchParams(window.location.search).get("branch"));},[]);

 useEffect(()=>{
  let live=true;
  (async()=>{
   setLoading(true);
   const {data,error}=await supabase.rpc("get_public_reservation_info",{p_tenant_slug:slug,p_branch_slug:branchSlug});
   if(!live)return;
   if(error)setError(error.message);
   else if(!data)setError("Online booking is not available for this restaurant or branch.");
   else setInfo(data as PublicInfo);
   setLoading(false);
  })();
  return()=>{live=false};
 },[slug,branchSlug]);

 const minDate=useMemo(()=>localDate(),[]);
 const maxDate=useMemo(()=>localDate(60),[]);
 const minTime=useMemo(()=>date===minDate?localTimePlus(1):"00:00",[date,minDate]);
 const submit=async(e:FormEvent)=>{
  e.preventDefault();if(!info)return;
  setError("");
  const requestedAt=new Date(date+"T"+time);
  if(Number.isNaN(requestedAt.getTime())||requestedAt.getTime()<Date.now()+30*60000){setError("Choose a time at least 30 minutes from now.");return;}
  if(requestedAt.getTime()>Date.now()+60*24*60*60000){setError("Bookings are limited to the next 60 days.");return;}
  setSubmitting(true);
  try{
   const {data,error}=await supabase.rpc("create_public_reservation",{
    p_tenant_slug:slug,p_branch_slug:info.branch.slug,p_customer_name:name.trim(),
    p_customer_phone:phone.trim(),p_party_size:Number(party),p_reservation_at:requestedAt.toISOString(),
    p_duration_minutes:Number(duration),p_notes:notes.trim()||null
   });
   if(error)throw error;
   if(!data?.reservation_id)throw new Error("The booking request could not be confirmed. Please try again.");
   setSuccess(true);
  }catch(e:any){setError(e.message||"Could not submit your booking request.");}
  finally{setSubmitting(false);}
 };

 if(loading)return <main style={s.shell}><div style={s.loading}>Loading booking page…</div></main>;
 if(!info)return <main style={s.shell}><section style={s.card}><div style={s.brand}>Restaurant<span>OS</span></div><h1>Booking unavailable</h1><p>{error||"This restaurant is not accepting online booking requests."}</p></section></main>;
 if(info.total_capacity<1)return <main style={s.shell}><section style={s.card}><div style={s.brand}>Restaurant<span>OS</span></div><h1>Online booking unavailable</h1><p>This branch has not configured active dining tables for reservations yet. Please contact the restaurant directly.</p>{info.branch.phone&&<p><a href={"tel:"+info.branch.phone}>{info.branch.phone}</a></p>}</section></main>;
 if(success)return <main style={s.shell}><section style={s.success}><div style={s.check}>✓</div><p style={s.kicker}>REQUEST SUBMITTED</p><h1>Thank you, {name}.</h1><p>Your reservation request at <b>{info.tenant.name}</b> has been received.</p><div style={s.summary}><div><span>Branch</span><b>{info.branch.name}</b></div><div><span>Date</span><b>{new Date(date+"T12:00:00").toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short",year:"numeric"})}</b></div><div><span>Requested time</span><b>{time}</b></div><div><span>Guests</span><b>{party}</b></div></div><p style={s.small}>Your booking is pending. The restaurant will contact you on {phone} to confirm. This is not a confirmed reservation yet.</p><button style={s.button} onClick={()=>{setSuccess(false);setName("");setPhone("");setNotes("");}}>Make another request</button></section></main>;

 return <main style={s.shell}><section style={s.container}>
  <header style={s.header}><div><div style={s.brand}>Restaurant<span>OS</span></div><p style={s.kicker}>{info.tenant.kind==="cafe"?"CAFE RESERVATIONS":"TABLE RESERVATIONS"}</p><h1>{info.tenant.name}</h1><p style={s.subtitle}>{info.branch.name}{info.branch.city?" · "+info.branch.city:""}</p></div><span style={s.online}>Online booking</span></header>
  <section style={s.card}><h2>Request a table</h2><p style={s.small}>Share your details and preferred time. The restaurant will review and confirm your booking.</p>
   <form onSubmit={submit} style={s.form}>
    <label>Full name<input required minLength={2} maxLength={100} value={name} onChange={e=>setName(e.target.value)} placeholder="Your name"/></label>
    <label>Mobile number<input required type="tel" inputMode="tel" minLength={8} maxLength={20} value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+91 98765 43210"/></label>
    <div style={s.grid}><label>Number of guests<input required type="number" min="1" max={Math.max(1,info.total_capacity)} value={party} onChange={e=>setParty(e.target.value)}/></label><label>Duration<select value={duration} onChange={e=>setDuration(e.target.value)}><option value="60">1 hour</option><option value="90">1.5 hours</option><option value="120">2 hours</option><option value="180">3 hours</option></select></label></div>
    <div style={s.grid}><label>Preferred date<input required type="date" min={minDate} max={maxDate} value={date} onChange={e=>setDate(e.target.value)}/></label><label>Preferred time<input required type="time" min={date===minDate?minTime:undefined} value={time} onChange={e=>setTime(e.target.value)} /></label></div>
    <label>Special requests (optional)<textarea rows={3} maxLength={500} value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Birthday, seating preferences, accessibility needs…"/></label>
    {error&&<p style={s.error}>{error}</p>}
    <button style={s.button} disabled={submitting}>{submitting?"Sending request…":"Request reservation"}</button>
   </form>
   <p style={s.foot}>Submitting a request does not guarantee a table. Your reservation remains pending until the restaurant confirms it. No advance payment is collected here.</p>
  </section>
  {info.branch.phone&&<p style={s.contact}>Prefer to call? <a href={"tel:"+info.branch.phone}>{info.branch.phone}</a></p>}
  <footer style={s.footer}>Powered by RestaurantOS · CURAKART</footer>
 </section></main>;
}

const s:Record<string,any>={
 shell:{minHeight:"100vh",background:"#f4f7f5",padding:"34px 16px",fontFamily:"Arial,sans-serif",color:"#18231d"},
 container:{maxWidth:650,margin:"0 auto"},loading:{maxWidth:650,margin:"100px auto",textAlign:"center",color:"#66736b"},
 header:{display:"flex",justifyContent:"space-between",alignItems:"start",gap:14,flexWrap:"wrap",marginBottom:22},brand:{fontSize:14,fontWeight:900,letterSpacing:".4px"},brandSpan:{color:"#176b4b"},
 kicker:{fontSize:10,fontWeight:800,letterSpacing:1.5,color:"#176b4b",margin:"20px 0 8px"},online:{fontSize:11,fontWeight:700,color:"#216e4d",background:"#e7f2eb",padding:"8px 11px",borderRadius:20},
 subtitle:{color:"#66736b",fontSize:13},card:{background:"#fff",border:"1px solid #e1e9e3",borderRadius:16,padding:22,boxShadow:"0 8px 28px #1d3a280b"},
 form:{display:"grid",gap:14,marginTop:18},grid:{display:"grid",gridTemplateColumns:"repeat(2,minmax(0,1fr))",gap:12},button:{width:"100%",border:0,borderRadius:9,background:"#176b4b",color:"#fff",padding:"13px 16px",fontSize:13,fontWeight:800,cursor:"pointer"},
 small:{fontSize:12,color:"#718078",lineHeight:1.6},foot:{fontSize:10,color:"#718078",lineHeight:1.6,marginTop:14},error:{fontSize:12,color:"#b42318",background:"#fff0ef",padding:10,borderRadius:8},
 success:{maxWidth:480,margin:"55px auto",background:"#fff",padding:26,borderRadius:16,border:"1px solid #e1e9e3",textAlign:"center"},check:{width:48,height:48,borderRadius:24,background:"#e8f5ec",color:"#216e4d",fontSize:28,fontWeight:800,display:"grid",placeItems:"center",margin:"0 auto 15px"},summary:{background:"#f6f8f6",borderRadius:10,padding:14,textAlign:"left",display:"grid",gap:10,margin:"18px 0"},contact:{textAlign:"center",fontSize:12,color:"#66736b"},footer:{textAlign:"center",fontSize:10,color:"#9aa59e",marginTop:28}
};
