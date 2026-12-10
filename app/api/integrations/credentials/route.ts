import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {encryptCredential} from "@/lib/integrations/credential-vault";
export const runtime="nodejs";
function admin(){const u=process.env.NEXT_PUBLIC_SUPABASE_URL,k=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!u||!k)throw new Error("Server database configuration is missing.");return createClient(u,k,{auth:{autoRefreshToken:false,persistSession:false}});}
export async function GET(request:NextRequest){
 try{
  const db=admin();const token=request.headers.get("authorization")?.replace(/^Bearer\s+/i,"");if(!token)throw new Error("Sign in is required.");
  const {data:{user},error}=await db.auth.getUser(token);if(error||!user)throw new Error("Session is invalid.");
  const tenantId=request.nextUrl.searchParams.get("tenant_id")||"";
  const {data:member}=await db.from("tenant_memberships").select("role").eq("tenant_id",tenantId).eq("user_id",user.id).eq("is_active",true).maybeSingle();
  if(!member||!["owner","manager"].includes(member.role))return NextResponse.json({error:"Not allowed."},{status:403});
  const feature=await db.rpc("tenant_feature_enabled",{p_tenant_id:tenantId,p_feature_key:"integrations"});if(feature.error||feature.data!==true)return NextResponse.json({error:"Integrations are not included in the current plan."},{status:403});
  const {data}=await db.from("tenant_provider_credentials").select("provider").eq("tenant_id",tenantId);
  const providers=new Set((data||[]).map((x:any)=>x.provider));
  return NextResponse.json({email:{configured:providers.has("brevo")},whatsapp:{configured:providers.has("meta_whatsapp")}});
 }catch(e:any){return NextResponse.json({error:e.message||"Could not read provider status."},{status:400});}
}
export async function POST(request:NextRequest){
 try{
  const db=admin();const token=request.headers.get("authorization")?.replace(/^Bearer\s+/i,"");if(!token)throw new Error("Sign in is required.");
  const {data:{user},error}=await db.auth.getUser(token);if(error||!user)throw new Error("Session is invalid.");
  const body=await request.json();const tenantId=String(body.tenant_id||"");const provider=String(body.provider||"");
  if(!tenantId||!["brevo","meta_whatsapp"].includes(provider))return NextResponse.json({error:"Invalid provider or workspace."},{status:400});
  const {data:member}=await db.from("tenant_memberships").select("role").eq("tenant_id",tenantId).eq("user_id",user.id).eq("is_active",true).maybeSingle();
  if(!member||!["owner","manager"].includes(member.role))return NextResponse.json({error:"Only workspace owners and managers can configure provider credentials."},{status:403});
  const feature=await db.rpc("tenant_feature_enabled",{p_tenant_id:tenantId,p_feature_key:"integrations"});if(feature.error||feature.data!==true)return NextResponse.json({error:"Integrations are not included in the current plan."},{status:403});
  let payload:any;
  if(provider==="brevo"){
   const api_key=String(body.api_key||"");const sender_email=String(body.sender_email||"").trim();const sender_name=String(body.sender_name||"").trim();
   if(api_key.length<20||! /^\S+@\S+\.\S+$/.test(sender_email)||!sender_name)return NextResponse.json({error:"Enter a Brevo API key, verified sender email and sender name."},{status:400});
   payload={api_key,sender_email,sender_name};
  }else{
   const access_token=String(body.access_token||"");const phone_number_id=String(body.phone_number_id||"").trim();const waba_id=String(body.waba_id||"").trim();const template_name=String(body.template_name||"").trim();const reservation_template_name=String(body.reservation_template_name||"restaurant_reservation_update").trim();const graph_api_version=String(body.graph_api_version||"v23.0").trim();
   if(access_token.length<20||! /^\d+$/.test(phone_number_id)||! /^\d+$/.test(waba_id)||! /^[_a-zA-Z0-9]+$/.test(template_name)||! /^[_a-zA-Z0-9]+$/.test(reservation_template_name)||! /^v\d+\.\d+$/.test(graph_api_version))return NextResponse.json({error:"Enter a valid Meta token, phone number ID, WABA ID, approved template name and Graph API version."},{status:400});
   payload={access_token,phone_number_id,waba_id,template_name,reservation_template_name,template_language:String(body.template_language||"en"),graph_api_version};
  }
  const encrypted=encryptCredential(payload);
  const {error:saveError}=await db.from("tenant_provider_credentials").upsert({tenant_id:tenantId,provider,...encrypted,updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:"tenant_id,provider"});
  if(saveError)throw saveError;
  return NextResponse.json({saved:true,provider});
 }catch(e:any){return NextResponse.json({error:e.message||"Could not save provider credentials."},{status:400});}
}
