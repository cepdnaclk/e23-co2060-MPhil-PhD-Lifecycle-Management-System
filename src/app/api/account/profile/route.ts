import { NextResponse } from "next/server";
import { accountRoute, readAccountJson } from "@/lib/account/http";
import { profilePatchSchema } from "@/lib/account/schemas";
import { savePreferredName } from "@/lib/account/service";

export const PATCH = accountRoute(async (request, auth) => {
  const { preferredName } = profilePatchSchema.parse(await readAccountJson(request));
  return NextResponse.json(await savePreferredName(auth, preferredName));
});
