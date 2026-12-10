import { NextRequest,NextResponse } from "next/server";
import { createHmac,timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { decryptCredential } from "@/lib/integrations/credential-vault";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Keys={key_id:string;key_secret:string;webhook_secret:string};
export async function POST(request:NextRequest){
 const raw=await request.text();const signature=request.headers.get("x-razorpay-signature")||"";
 try{
  const event=JSON.parse(raw);const entity=event?.payload?.payment?.entity;const gatewayOrderId=String(entity?.order_id||"");if(!gatewayOrderId)return NextResponse.json({received:true});
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const service=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!service)return NextResponse.json({error:"Webhook database unavailable."},{status:503});
  const db=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:tx}=await db.from("payment_gateway_transactions").select("id,tenant_id,order_id,amount,currency_code,status").eq("gateway_order_id",gatewayOrderId).maybeSingle();if(!tx)return NextResponse.json({error:"Unknown payment order."},{status:404});
  const {data:credential}=await db.from("tenant_provider_credentials").select("ciphertext,iv,auth_tag").eq("tenant_id",tx.tenant_id).eq("provider","razorpay").maybeSingle();if(!credential)return NextResponse.json({error:"Webhook secret unavailable."},{status:503});
  const keys=decryptCredential<Keys>(credential);const expected=createHmac("sha256",keys.webhook_secret).update(raw).digest("hex");
  const a=Buffer.from(expected,"hex");const b=Buffer.from(signature,"hex");if(a.length!==b.length||!timingSafeEqual(a,b))return NextResponse.json({error:"Invalid webhook signature."},{status:401});
  if(event.event==="payment.captured"){
   const paid=Number(entity.amount)/100;if(Math.abs(paid-Number(tx.amount))>0.009||String(entity.currency)!==tx.currency_code)return NextResponse.json({error:"Captured amount or currency does not match."},{status:409});
   if(tx.status!=="paid"){
    const {error}=await db.from("payments").insert({tenant_id:tx.tenant_id,order_id:tx.order_id,method:"razorpay",amount:paid,reference:String(entity.id),status:"recorded",recorded_by:null});
    if(error&& !String(error.message).toLowerCase().includes("duplicate"))throw error;
    await db.from("payment_gateway_transactions").update({gateway_payment_id:String(entity.id),status:"paid",updated_at:new Date().toISOString()}).eq("id",tx.id);
   }
  }else if(event.event==="payment.failed"&&tx.status==="created"){
   await db.from("payment_gateway_transactions").update({gateway_payment_id:String(entity.id||""),status:"failed",updated_at:new Date().toISOString()}).eq("id",tx.id);
  }
  return NextResponse.json({received:true});
 }catch(e:any){return NextResponse.json({error:e.message||"Webhook processing failed."},{status:400});}
}
