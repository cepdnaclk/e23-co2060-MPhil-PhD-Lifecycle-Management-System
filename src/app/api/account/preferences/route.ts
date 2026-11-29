import { NextResponse } from "next/server";
import { refreshAccountAppearance } from "@/lib/account/appearance-response";
import { accountRoute, readAccountJson } from "@/lib/account/http";
import { DEFAULT_ACCOUNT_PREFERENCES } from "@/lib/account/model";
import { preferencePatchSchema } from "@/lib/account/schemas";
import { getAccountPreferences, saveAccountPreferences } from "@/lib/account/service";

export const GET = accountRoute(async (request, auth) => {
  const prefs = await getAccountPreferences(auth.userId, auth.role);
  const response = NextResponse.json(prefs);
  refreshAccountAppearance(request, response, prefs);
  return response;
});

export const PATCH = accountRoute(async (request, auth) => {
  const changes = preferencePatchSchema.parse(await readAccountJson(request));
  const prefs = await saveAccountPreferences(auth, changes);
  const response = NextResponse.json(prefs);
  refreshAccountAppearance(request, response, prefs);
  return response;
});

export const DELETE = accountRoute(async (request, auth) => {
  const prefs = await saveAccountPreferences(auth, DEFAULT_ACCOUNT_PREFERENCES);
  const response = NextResponse.json(prefs);
  refreshAccountAppearance(request, response, prefs);
  return response;
});
