import { NextResponse } from "next/server";
import { REQUIRED_INTEGRATION_ENV } from "@/lib/integrations/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const inspect = (keys: readonly string[]) => {
    const missing = keys.filter((key) => !process.env[key]?.trim());
    return { configured: missing.length === 0, missing };
  };
  return NextResponse.json({
    payment: { provider: "razorpay", ...inspect(REQUIRED_INTEGRATION_ENV.payment) },
    email: { provider: "brevo", ...inspect(REQUIRED_INTEGRATION_ENV.email) },
    whatsapp: { provider: "meta_cloud", ...inspect(REQUIRED_INTEGRATION_ENV.whatsapp) },
    mode: "readiness_only",
  }, { headers: { "Cache-Control": "no-store" } });
}
