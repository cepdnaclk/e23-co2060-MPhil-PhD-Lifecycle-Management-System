import { after, NextResponse } from "next/server";
import { z } from "zod";
import { readAccountJson } from "@/lib/account/http";
import { deliverPasswordRecovery, passwordRecoveryOrigin, reservePasswordRecovery } from "@/lib/account/recovery";
import { AccountError } from "@/lib/account/service";
import { assertSameOriginRequest, RequestSecurityError } from "@/lib/security/request";

const requestSchema = z.strictObject({ email: z.string().trim().max(320).email().toLowerCase() });

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    assertSameOriginRequest(request);
    const origin = passwordRecoveryOrigin();
    if (!origin) throw new AccountError("Online recovery is unavailable. Contact your postgraduate office.", 503);
    const { email } = requestSchema.parse(await readAccountJson(request));
    await reservePasswordRecovery(request, email);
    after(async () => {
      try {
        await deliverPasswordRecovery(email, origin);
      } catch {
        console.warn("Account recovery could not be processed.");
      }
    });
    return NextResponse.json({
      message: "If an eligible account uses this address, a reset link will be sent. Check your inbox and spam folder.",
    }, { status: 202, headers });
  } catch (error) {
    if (error instanceof RequestSecurityError || error instanceof AccountError) {
      return NextResponse.json({ error: error.message }, { status: error.status, headers });
    }
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400, headers });
    }
    return NextResponse.json({ error: "Recovery is temporarily unavailable. Try again later." }, { status: 503, headers });
  }
}
