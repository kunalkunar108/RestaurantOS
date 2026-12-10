import { NextRequest,NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { decryptCredential } from "@/lib/integrations/credential-vault";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Keys={key_id:string;key_secret:string;webhook_secret:string};
export async function POST(request:NextRequest){
 try{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const service=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!service)return NextResponse.json({error:"Payment service is not configured."},{status:503});
  const db=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});const body=await request.json();const orderId=String(body.order_id||"");const slug=String(body.tenant_slug||"");
  if(!/^[0-9a-f-]{36}$/i.test(orderId)||!slug)return NextResponse.json({error:"Invalid order."},{status:400});
  const {data:tenant}=await db.from("tenants").select("id,name,currency_code,is_active").eq("slug",slug).eq("is_active",true).maybeSingle();if(!tenant)return NextResponse.json({error:"Restaurant unavailable."},{status:404});
  if((tenant.currency_code||"INR")!=="INR")return NextResponse.json({error:"Online checkout is currently available only for INR workspaces."},{status:400});
  const feature=await db.rpc("tenant_feature_enabled",{p_tenant_id:tenant.id,p_feature_key:"integrations"});if(feature.error||feature.data!==true)return NextResponse.json({error:"Online payments are not available under this workspace plan."},{status:403});
  const {data:settings}=await db.from("tenant_integrations").select("payments_enabled").eq("tenant_id",tenant.id).maybeSingle();if(!settings?.payments_enabled)return NextResponse.json({error:"Online payments are not enabled by this restaurant."},{status:403});
  const {data:credential}=await db.from("tenant_provider_credentials").select("ciphertext,iv,auth_tag").eq("tenant_id",tenant.id).eq("provider","razorpay").maybeSingle();if(!credential)return NextResponse.json({error:"Restaurant payment credentials are not configured."},{status:503});
  const keys=decryptCredential<Keys>(credential);
  const {data:order}=await db.from("orders").select("id,tenant_id,branch_id,order_number,channel,status,total_amount").eq("id",orderId).eq("tenant_id",tenant.id).maybeSingle();
  if(!order||order.channel!=="qr"||order.status==="cancelled")return NextResponse.json({error:"This order cannot be paid online."},{status:400});
  const {data:paid}=await db.from("payments").select("amount").eq("tenant_id",tenant.id).eq("order_id",orderId).eq("status","recorded");const paidAmount=(paid||[]).reduce((n:any,p:any)=>n+Number(p.amount),0);const due=Math.max(0,Number(order.total_amount)-paidAmount);
  if(due<=0)return NextResponse.json({error:"This order is already paid."},{status:409});
  const amount=Math.round(due*100);if(!Number.isSafeInteger(amount)||amount<100)return NextResponse.json({error:"Payment amount must be at least ₹1."},{status:400});
  const recentCutoff=new Date(Date.now()-15*60*1000).toISOString();
  const {data:existing}=await db.from("payment_gateway_transactions").select("gateway_order_id,amount,currency_code,created_at").eq("tenant_id",tenant.id).eq("order_id",order.id).eq("provider","razorpay").eq("status","created").gt("created_at",recentCutoff).maybeSingle();
  if(existing)return NextResponse.json({key_id:keys.key_id,gateway_order_id:existing.gateway_order_id,amount:Math.round(Number(existing.amount)*100),currency:existing.currency_code,restaurant_name:tenant.name,order_number:order.order_number});
  await db.from("payment_gateway_transactions").update({status:"failed",updated_at:new Date().toISOString()}).eq("tenant_id",tenant.id).eq("order_id",order.id).eq("provider","razorpay").eq("status","created");

  const response=await fetch("https://api.razorpay.com/v1/orders",{method:"POST",headers:{Authorization:"Basic "+Buffer.from(keys.key_id+":"+keys.key_secret).toString("base64"),"Content-Type":"application/json"},body:JSON.stringify({amount,currency:tenant.currency_code||"INR",receipt:("ros_"+order.id.replace(/-/g,"")).slice(0,40),notes:{tenant_id:tenant.id,order_id:order.id,order_number:String(order.order_number)}}),cache:"no-store"});
  const result=await response.json().catch(()=>({}));if(!response.ok)throw new Error(result?.error?.description||"Razorpay could not create a checkout order.");
  const {error:insertError}=await db.from("payment_gateway_transactions").insert({tenant_id:tenant.id,order_id:order.id,provider:"razorpay",gateway_order_id:result.id,amount:due,currency_code:tenant.currency_code||"INR",status:"created"});if(insertError)throw insertError;
  return NextResponse.json({key_id:keys.key_id,gateway_order_id:result.id,amount:result.amount,currency:result.currency,restaurant_name:tenant.name,order_number:order.order_number});
 }catch(e:any){return NextResponse.json({error:e.message||"Could not start checkout."},{status:400});}
}
