import { NextResponse } from "next/server";
import { accountRoute } from "@/lib/account/http";
import { getAccountIdentity } from "@/lib/account/service";

export const GET = accountRoute(async (_request, auth) => {
  return NextResponse.json(await getAccountIdentity(auth));
});
