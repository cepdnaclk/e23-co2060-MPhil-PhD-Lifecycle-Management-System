import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { AuthError, getCurrentUser } from "@/lib/firebase/auth";
import { readAccountAppearance } from "@/lib/account/appearance";
import { DASHBOARD_HELP_PATH } from "./contract";

// React cache only deduplicates the layout and page lookup within one render.
export const requireHelpSession = cache(async () => {
  const cookie = (await cookies()).toString();
  const auth = await getCurrentUser({ headers: new Headers({ cookie }) }).catch((error: unknown) => {
    if (error instanceof AuthError) return null;
    throw error;
  });
  if (!auth) redirect(`/login?next=${encodeURIComponent(DASHBOARD_HELP_PATH)}`);
  return { role: auth.role, appearance: readAccountAppearance(cookie) };
});
