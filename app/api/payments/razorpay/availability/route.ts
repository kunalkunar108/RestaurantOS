import { NextRequest,NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
export const dynamic="force-dynamic";
export async function GET(request:NextRequest){
 const slug=request.nextUrl.searchParams.get("tenant_slug")||"";
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!service)return NextResponse.json({available:false});
 const db=createClient(url,service,{auth:{autoRefreshToken:false,persistSession:false}});
 const {data:tenant}=await db.from("tenants").select("id").eq("slug",slug).eq("is_active",true).maybeSingle();
 if(!tenant)return NextResponse.json({available:false});
 const feature=await db.rpc("tenant_feature_enabled",{p_tenant_id:tenant.id,p_feature_key:"integrations"});if(feature.error||feature.data!==true)return NextResponse.json({available:false});
 const [{data:settings},{data:credential}]=await Promise.all([
  db.from("tenant_integrations").select("payments_enabled").eq("tenant_id",tenant.id).maybeSingle(),
  db.from("tenant_provider_credentials").select("tenant_id").eq("tenant_id",tenant.id).eq("provider","razorpay").maybeSingle()
 ]);
 return NextResponse.json({available:!!settings?.payments_enabled&&!!credential},{headers:{"Cache-Control":"no-store"}});
}
