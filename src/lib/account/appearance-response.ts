import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import { buildCsrfCookieOptions } from "@/lib/security/request";
import { SESSION_ABSOLUTE_MAX_AGE_SECONDS, SESSION_INACTIVITY_TIMEOUT_SECONDS } from "@/lib/security/session";
import { ACCOUNT_APPEARANCE_KEY, ACCOUNT_APPEARANCE_OVERRIDE_KEY, ACCOUNT_HINT_KEY, readAppearanceMarker, serializeAccountAppearance } from "./appearance";
import type { AccountPreferences } from "./model";

export function startAccountAppearance(response: NextResponse, preferences: AccountPreferences) {
  const marker = randomUUID();
  response.cookies.set(ACCOUNT_HINT_KEY, marker, buildCsrfCookieOptions({ maxAge: SESSION_ABSOLUTE_MAX_AGE_SECONDS }));
  response.cookies.set(ACCOUNT_APPEARANCE_OVERRIDE_KEY, "", buildCsrfCookieOptions({ maxAge: 0 }));
  writeAccountAppearance(response, marker, preferences);
}

function writeAccountAppearance(response: NextResponse, marker: string, prefs: AccountPreferences) {
  response.cookies.set(ACCOUNT_APPEARANCE_KEY, serializeAccountAppearance(marker, prefs.theme, prefs.motion, prefs.sidebarExpanded),
    buildCsrfCookieOptions({ maxAge: SESSION_INACTIVITY_TIMEOUT_SECONDS }));
}

export function refreshAccountAppearance(request: Request, response: NextResponse, preferences: AccountPreferences) {
  const marker = readAppearanceMarker(request.headers.get("cookie") ?? "");
  if (marker) writeAccountAppearance(response, marker, preferences);
}

export function clearAccountAppearance(response: NextResponse) {
  for (const name of [ACCOUNT_HINT_KEY, ACCOUNT_APPEARANCE_KEY, ACCOUNT_APPEARANCE_OVERRIDE_KEY]) {
    response.cookies.set(name, "", buildCsrfCookieOptions({ maxAge: 0 }));
  }
}
