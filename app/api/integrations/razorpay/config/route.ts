import { NextRequest,NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { encryptCredential } from "@/lib/integrations/credential-vault";
export const runtime="nodejs";
function admin(){const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!key)throw new Error("Server database configuration is missing.");return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});}
async function actor(request:NextRequest,db:any){const token=request.headers.get("authorization")?.replace(/^Bearer\s+/i,"");if(!token)throw new Error("Sign in is required.");const {data,error}=await db.auth.getUser(token);if(error||!data.user)throw new Error("Session is invalid.");return data.user;}
export async function GET(request:NextRequest){
 try{
  const db=admin();const user=await actor(request,db);const tenantId=request.nextUrl.searchParams.get("tenant_id")||"";
  const {data:member}=await db.from("tenant_memberships").select("role").eq("tenant_id",tenantId).eq("user_id",user.id).eq("is_active",true).maybeSingle();
  if(!member||!["owner","manager"].includes(member.role))return NextResponse.json({error:"Not allowed."},{status:403});
  const feature=await db.rpc("tenant_feature_enabled",{p_tenant_id:tenantId,p_feature_key:"integrations"});if(feature.error||feature.data!==true)return NextResponse.json({error:"Integrations are not included in the current plan."},{status:403});
  const {data}=await db.from("tenant_provider_credentials").select("ciphertext,iv,auth_tag").eq("tenant_id",tenantId).eq("provider","razorpay").maybeSingle();
  if(!data)return NextResponse.json({configured:false});
  const {decryptCredential}=await import("@/lib/integrations/credential-vault");
  const keys=decryptCredential<{key_id:string}>(data);
  return NextResponse.json({configured:true,key_id_hint:keys.key_id.slice(0,9)+"…",mode:keys.key_id.startsWith("rzp_test_")?"test":"live"});
 }catch(e:any){return NextResponse.json({error:e.message||"Could not read credential status."},{status:400});}
}
export async function POST(request:NextRequest){
 try{
  const db=admin();const user=await actor(request,db);const body=await request.json();
  const tenantId=String(body.tenant_id||"");const keyId=String(body.key_id||"").trim();const keySecret=String(body.key_secret||"");const webhookSecret=String(body.webhook_secret||"");
  if(!tenantId||!/^rzp_(test|live)_[A-Za-z0-9]+$/.test(keyId)||keySecret.length<8||webhookSecret.length<8)return NextResponse.json({error:"Enter a valid Razorpay key ID, key secret and webhook secret."},{status:400});
  const {data:member}=await db.from("tenant_memberships").select("role").eq("tenant_id",tenantId).eq("user_id",user.id).eq("is_active",true).maybeSingle();
  if(!member||!["owner","manager"].includes(member.role))return NextResponse.json({error:"Only workspace owners and managers can configure payment credentials."},{status:403});
  const feature=await db.rpc("tenant_feature_enabled",{p_tenant_id:tenantId,p_feature_key:"integrations"});if(feature.error||feature.data!==true)return NextResponse.json({error:"Integrations are not included in the current plan."},{status:403});
  const encrypted=encryptCredential({key_id:keyId,key_secret:keySecret,webhook_secret:webhookSecret});
  const {error}=await db.from("tenant_provider_credentials").upsert({tenant_id:tenantId,provider:"razorpay",...encrypted,updated_by:user.id,updated_at:new Date().toISOString()},{onConflict:"tenant_id,provider"});
  if(error)throw error;
  return NextResponse.json({saved:true,key_id_hint:keyId.slice(0,9)+"…",mode:keyId.startsWith("rzp_test_")?"test":"live"});
 }catch(e:any){return NextResponse.json({error:e.message||"Could not save payment credentials."},{status:400});}
}
