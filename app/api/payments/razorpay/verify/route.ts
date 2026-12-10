import { NextRequest,NextResponse } from "next/server";
import { createHmac,timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { decryptCredential } from "@/lib/integrations/credential-vault";
export const runtime="nodejs";export const dynamic="force-dynamic";
type Keys={key_id:string;key_secret:string;webhook_secret:string};
export async function POST(request:NextRequest){
 try{
  const body=await request.json();const gatewayOrderId=String(body.razorpay_order_id||"");const paymentId=String(body.razorpay_payment_id||"");const signature=String(body.razorpay_signature||"");
  if(!gatewayOrderId||!paymentId||!signature)return NextResponse.json({error:"Missing payment verification fields."},{status:400});
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const service=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!url||!service)return NextResponse.json({error:"Payment verification is unavailable."},{status:503});
  const db=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
  const {data:tx}=await db.from("payment_gateway_transactions").select("*").eq("gateway_order_id",gatewayOrderId).maybeSingle();if(!tx)return NextResponse.json({error:"Payment order not found."},{status:404});
  const {data:credential}=await db.from("tenant_provider_credentials").select("ciphertext,iv,auth_tag").eq("tenant_id",tx.tenant_id).eq("provider","razorpay").maybeSingle();if(!credential)return NextResponse.json({error:"Payment credentials unavailable."},{status:503});
  const keys=decryptCredential<Keys>(credential);const expected=createHmac("sha256",keys.key_secret).update(gatewayOrderId+"|"+paymentId).digest("hex");
  const a=Buffer.from(expected,"hex");const b=Buffer.from(signature,"hex");if(a.length!==b.length||!timingSafeEqual(a,b))return NextResponse.json({error:"Payment signature is invalid."},{status:401});
  const response=await fetch("https://api.razorpay.com/v1/payments/"+encodeURIComponent(paymentId),{headers:{Authorization:"Basic "+Buffer.from(keys.key_id+":"+keys.key_secret).toString("base64")},cache:"no-store"});
  const payment=await response.json().catch(()=>({}));if(!response.ok||payment.order_id!==gatewayOrderId||payment.status!=="captured")return NextResponse.json({error:"Payment has not been captured by Razorpay."},{status:409});
  const amount=Number(payment.amount)/100;if(Math.abs(amount-Number(tx.amount))>0.009||payment.currency!==tx.currency_code)return NextResponse.json({error:"Payment amount or currency does not match the order."},{status:409});
  if(tx.status!=="paid"){
   const {error}=await db.from("payments").insert({tenant_id:tx.tenant_id,order_id:tx.order_id,method:"razorpay",amount,reference:paymentId,status:"recorded",recorded_by:null});
   if(error&&error.code!=="23505")throw error;
   await db.from("payment_gateway_transactions").update({gateway_payment_id:paymentId,status:"paid",updated_at:new Date().toISOString()}).eq("id",tx.id);
  }
  return NextResponse.json({verified:true,status:"paid"});
 }catch(e:any){return NextResponse.json({error:e.message||"Could not verify payment."},{status:400});}
}
