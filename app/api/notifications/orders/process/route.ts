import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {decryptCredential} from "@/lib/integrations/credential-vault";
export const runtime="nodejs";export const dynamic="force-dynamic";export const maxDuration=10;
type Job={id:string;tenant_id:string;event_type:string;channel:string;payload:Record<string,any>;attempts:number};
type Brevo={api_key:string;sender_email:string;sender_name:string};
type Meta={access_token:string;phone_number_id:string;waba_id:string;template_name:string;template_language:string;graph_api_version:string};
function escapeHtml(s:string){return s.replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]||c));}
const statusLabel:Record<string,string>={order_received:"received",order_accepted:"accepted",order_preparing:"being prepared",order_ready:"ready for collection",order_served:"served",order_completed:"completed",order_cancelled:"cancelled"};
async function sendEmail(job:Job,keys:Brevo){
 const email=String(job.payload.guest_email||"");if(!email)return {status:"skipped" as const,reason:"Guest email was not provided."};
 const restaurant=String(job.payload.restaurant_name||"Restaurant");const order=String(job.payload.order_number||"");const status=statusLabel[job.event_type]||"updated";
 const subject=job.event_type==="order_received"?"Order #"+order+" received at "+restaurant:"Update on your order #"+order;
 const message="Your order #"+order+" at "+restaurant+" has been "+status+".";
 const response=await fetch("https://api.brevo.com/v3/smtp/email",{method:"POST",headers:{"api-key":keys.api_key,"Content-Type":"application/json",accept:"application/json"},body:JSON.stringify({sender:{name:keys.sender_name,email:keys.sender_email},to:[{email}],subject,htmlContent:"<div style=\"font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033\"><h2>"+escapeHtml(restaurant)+"</h2><p>"+escapeHtml(message)+"</p><p>Order total: "+escapeHtml(String(job.payload.currency_code||"INR"))+" "+escapeHtml(String(job.payload.order_total||""))+"</p><p>Thank you.</p><small>Automated guest update powered by RestaurantOS.</small></div>",textContent:message+"\nOrder total: "+(job.payload.currency_code||"INR")+" "+(job.payload.order_total||"")}),cache:"no-store"});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(String(data?.message||"Brevo HTTP "+response.status).slice(0,500));
 return {status:"sent" as const,reference:String(data?.messageId||"")};
}
async function sendWhatsApp(job:Job,keys:Meta){
 if(job.payload.whatsapp_opt_in!==true)return {status:"skipped" as const,reason:"Guest did not opt in to WhatsApp updates."};
 let phone=String(job.payload.guest_phone||"").replace(/[^\d]/g,"");if(!phone)return {status:"skipped" as const,reason:"Guest phone number was not provided."};
 if(String(job.payload.guest_phone||"").trim().startsWith("+"))phone="+"+phone;
 const response=await fetch("https://graph.facebook.com/"+keys.graph_api_version+"/"+keys.phone_number_id+"/messages",{method:"POST",headers:{Authorization:"Bearer "+keys.access_token,"Content-Type":"application/json"},body:JSON.stringify({messaging_product:"whatsapp",recipient_type:"individual",to:phone,type:"template",template:{name:keys.template_name,language:{code:keys.template_language||"en"},components:[{type:"body",parameters:[
  {type:"text",text:String(job.payload.guest_name||"Guest")},
  {type:"text",text:String(job.payload.restaurant_name||"Restaurant")},
  {type:"text",text:String(job.payload.order_number||"")},
  {type:"text",text:statusLabel[job.event_type]||"updated"},
  {type:"text",text:String(job.payload.order_total||"")}
]}]}}),cache:"no-store"});
 const data=await response.json().catch(()=>({}));if(!response.ok)throw new Error(String(data?.error?.message||"Meta API HTTP "+response.status).slice(0,500));
 return {status:"sent" as const,reference:String(data?.messages?.[0]?.id||"")};
}
async function processRequest(request:NextRequest){
 const secret=process.env.CRON_SECRET||process.env.NOTIFICATION_WORKER_SECRET;if(!secret||request.headers.get("authorization")!=="Bearer "+secret)return NextResponse.json({error:"Unauthorized"},{status:401});
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const service=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!service)return NextResponse.json({error:"Notification worker is not configured."},{status:503});
 const db=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
 const {data:jobs,error}=await db.rpc("claim_order_notification_jobs",{p_limit:5});if(error)return NextResponse.json({error:"Could not claim guest notification jobs."},{status:500});
 const results:any[]=[];
 for(const job of (jobs||[]) as Job[]){
  try{
   const {data:enabled}=await db.from("tenant_integrations").select("email_enabled,whatsapp_enabled").eq("tenant_id",job.tenant_id).maybeSingle();
   if(!(job.channel==="email"?enabled?.email_enabled:enabled?.whatsapp_enabled)){await db.rpc("finish_order_notification_job",{p_job_id:job.id,p_status:"skipped",p_error:"This notification channel is disabled for the workspace."});results.push({id:job.id,status:"skipped"});continue;}
   const feature=await db.rpc("tenant_feature_enabled",{p_tenant_id:job.tenant_id,p_feature_key:"integrations"});if(feature.error||feature.data!==true){await db.rpc("finish_order_notification_job",{p_job_id:job.id,p_status:"skipped",p_error:"Integrations are not enabled for this workspace plan."});results.push({id:job.id,status:"skipped"});continue;}
   const provider=job.channel==="email"?"brevo":"meta_whatsapp";
   const {data:credential}=await db.from("tenant_provider_credentials").select("ciphertext,iv,auth_tag").eq("tenant_id",job.tenant_id).eq("provider",provider).maybeSingle();
   if(!credential){await db.rpc("finish_order_notification_job",{p_job_id:job.id,p_status:"skipped",p_error:"Provider credentials are not configured."});results.push({id:job.id,status:"skipped"});continue;}
   const delivery=job.channel==="email"?await sendEmail(job,decryptCredential<Brevo>(credential)):await sendWhatsApp(job,decryptCredential<Meta>(credential));
   await db.rpc("finish_order_notification_job",{p_job_id:job.id,p_status:delivery.status,p_error:delivery.status==="skipped"?delivery.reason:null,p_provider_reference:delivery.status==="sent"?delivery.reference:null});
   results.push({id:job.id,status:delivery.status});
  }catch(e:any){await db.rpc("finish_order_notification_job",{p_job_id:job.id,p_status:"failed",p_error:e.message||"Delivery failed."});results.push({id:job.id,status:"failed"});}
 }
 return NextResponse.json({claimed:(jobs||[]).length,results});
}

export async function POST(request: NextRequest) { return processRequest(request); }
export async function GET(request: NextRequest) { return processRequest(request); }
