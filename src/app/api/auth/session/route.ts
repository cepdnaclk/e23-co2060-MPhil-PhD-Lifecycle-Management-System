import { ServiceUnavailable, unavailableResponse } from "@/lib/http/availability";
import { verifyIdentity } from "@/lib/firebase/verification";
import { NextResponse } from "next/server";
import { z } from "zod";

import { createSessionRequestSchema } from "@/lib/auth/schemas";
import { clearAccountAppearance, refreshAccountAppearance, startAccountAppearance } from "@/lib/account/appearance-response";
import { DEFAULT_ACCOUNT_PREFERENCES } from "@/lib/account/model";
import { getAccountPreferences } from "@/lib/account/service";
import {
  SESSION_COOKIE_MAX_AGE_SECONDS,
  SESSION_COOKIE_NAME,
  buildSessionCookieOptions,
  createSessionCookieFromIdToken,
  revokeFirebaseRefreshTokens,
  verifyFirebaseSessionCookie,
  verifyFirebaseToken,
} from "@/lib/firebase/admin";
import { createServerErrorResponse } from "@/lib/http/errors";
import { withTrafficMetrics } from "@/lib/monitoring/with-traffic-metrics";
import { prisma } from "@/lib/prisma/client";
import {
  SESSION_ACTIVITY_COOKIE_NAME,
  SESSION_INACTIVITY_TIMEOUT_SECONDS,
  buildSessionActivityValue,
  hasSessionExpiredByInactivity,
} from "@/lib/security/session";
import {
  CSRF_COOKIE_NAME,
  RequestSecurityError,
  assertCookieMutationIsTrusted,
  assertSameOriginRequest,
  buildCsrfCookieOptions,
  createCsrfToken,
} from "@/lib/security/request";
import type { VerifiedFirebaseToken } from "@/lib/firebase/admin";

async function findAuthoritativeUser(decodedToken: VerifiedFirebaseToken) {
  const user = await prisma.user.findUnique({
    where: { firebaseUid: decodedToken.uid },
    select: {
      id: true,
      isActive: true,
      role: true,
      firebaseUid: true,
    },
  });

  if (!user?.firebaseUid) {
    return {
      error: NextResponse.json(
        { error: "User record is not linked to Firebase." },
        { status: 401 },
      ),
    };
  }

  if (!user.isActive) {
    return {
      error: NextResponse.json(
        { error: "Your account is inactive. Please contact an administrator." },
        { status: 403 },
      ),
    };
  }

  if (decodedToken.role !== user.role) {
    console.warn(JSON.stringify({ event: "auth.role_mismatch" }));
    await revokeFirebaseRefreshTokens(decodedToken.uid);

    return {
      error: NextResponse.json(
        { error: "Your account role is out of date. Please contact an administrator." },
        { status: 403 },
      ),
    };
  }

  return { user };
}

function setSessionActivityCookie(response: NextResponse) {
  response.cookies.set(SESSION_ACTIVITY_COOKIE_NAME, buildSessionActivityValue(), {
    ...buildSessionCookieOptions({
      maxAge: SESSION_INACTIVITY_TIMEOUT_SECONDS,
    }),
    httpOnly: true,
  });
}

function setSessionCookies(response: NextResponse, sessionCookie: string) {
  response.cookies.set(SESSION_COOKIE_NAME, sessionCookie, buildSessionCookieOptions());
  setSessionActivityCookie(response);
  response.cookies.set(
    CSRF_COOKIE_NAME,
    createCsrfToken(),
    buildCsrfCookieOptions({
      maxAge: SESSION_COOKIE_MAX_AGE_SECONDS,
    }),
  );
}

function clearSessionCookies(response: NextResponse) {
  clearAccountAppearance(response);
  response.cookies.set(
    SESSION_COOKIE_NAME,
    "",
    buildSessionCookieOptions({ maxAge: 0 }),
  );
  response.cookies.set(
    SESSION_ACTIVITY_COOKIE_NAME,
    "",
    buildSessionCookieOptions({ maxAge: 0 }),
  );
  response.cookies.set(
    CSRF_COOKIE_NAME,
    "",
    buildCsrfCookieOptions({ maxAge: 0 }),
  );
}

function requestSecurityErrorResponse(error: unknown) {
  if (error instanceof RequestSecurityError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }

  return null;
}

async function createSession(request: Request) {
  try {
    assertSameOriginRequest(request);
  } catch (error) {
    return (
      requestSecurityErrorResponse(error) ??
      NextResponse.json({ error: "Request security validation failed." }, { status: 403 })
    );
  }

  let body: z.infer<typeof createSessionRequestSchema>;

  try {
    body = createSessionRequestSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid session request." },
        { status: 400 },
      );
    }

    return createServerErrorResponse({
      error,
      message: "Unable to create a secure session.",
      route: "/api/auth/session",
      method: "POST",
    });
  }

  let decodedToken;

  try {
    decodedToken = await verifyIdentity(() => verifyFirebaseToken(body.idToken));
  } catch (error) {
    if (error instanceof ServiceUnavailable) return unavailableResponse("auth");
    return NextResponse.json(
      { error: "Invalid or expired Firebase token." },
      { status: 401 },
    );
  }

  try {
    const authoritativeUser = await findAuthoritativeUser(decodedToken);

    if ("error" in authoritativeUser && authoritativeUser.error) {
      return authoritativeUser.error;
    }

    const sessionCookie = await verifyIdentity(() => createSessionCookieFromIdToken(body.idToken));
    const prefs = await getAccountPreferences(authoritativeUser.user.id, authoritativeUser.user.role)
      .catch(() => DEFAULT_ACCOUNT_PREFERENCES);
    const response = NextResponse.json({
      ok: true,
      role: authoritativeUser.user.role,
      ...(prefs.landingPage ? { landingPage: prefs.landingPage } : {}),
    });

    setSessionCookies(response, sessionCookie);
    startAccountAppearance(response, prefs);

    return response;
  } catch (error) {
    return createServerErrorResponse({
      error,
      message: "Unable to create a secure session.",
      route: "/api/auth/session",
      method: "POST",
      metadata: {
        hasIdToken: true,
      },
    });
  }
}

async function refreshSession(request: Request) {
  try {
    assertCookieMutationIsTrusted(request);
  } catch (error) {
    return (
      requestSecurityErrorResponse(error) ??
      NextResponse.json({ error: "Request security validation failed." }, { status: 403 })
    );
  }

  const sessionCookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((segment) => segment.trim())
    .find((segment) => segment.startsWith(`${SESSION_COOKIE_NAME}=`))
    ?.slice(`${SESSION_COOKIE_NAME}=`.length);
  const activityCookie = request.headers
    .get("cookie")
    ?.split(";")
    .map((segment) => segment.trim())
    .find((segment) => segment.startsWith(`${SESSION_ACTIVITY_COOKIE_NAME}=`))
    ?.slice(`${SESSION_ACTIVITY_COOKIE_NAME}=`.length);

  if (!sessionCookie || hasSessionExpiredByInactivity(activityCookie)) {
    const response = NextResponse.json(
      { error: "Session expired due to inactivity." },
      { status: 401 },
    );
    clearSessionCookies(response);
    return response;
  }

  let decodedToken;
  try {
    decodedToken = await verifyIdentity(() => verifyFirebaseSessionCookie(sessionCookie));
  } catch (error) {
    if (error instanceof ServiceUnavailable) return unavailableResponse("auth");
    const response = NextResponse.json({ error: "Invalid or expired session." }, { status: 401 });
    clearSessionCookies(response);
    return response;
  }

  try {
    const authoritativeUser = await findAuthoritativeUser(decodedToken);

    if ("error" in authoritativeUser && authoritativeUser.error) {
      const response = authoritativeUser.error;
      clearSessionCookies(response);
      return response;
    }

    const response = NextResponse.json({
      ok: true,
      expiresInSeconds: SESSION_COOKIE_MAX_AGE_SECONDS,
      inactivityWindowSeconds: SESSION_INACTIVITY_TIMEOUT_SECONDS,
    });
    // Refresh activity without reissuing a cookie that may have been cleared by sign-out.
    setSessionActivityCookie(response);
    const prefs = await getAccountPreferences(authoritativeUser.user.id, authoritativeUser.user.role)
      .catch(() => null);
    if (prefs) refreshAccountAppearance(request, response, prefs);
    return response;
  } catch {
    return unavailableResponse("database");
  }
}

async function deleteSession(request: Request) {
  try {
    assertCookieMutationIsTrusted(request);
  } catch (error) {
    return (
      requestSecurityErrorResponse(error) ??
      NextResponse.json({ error: "Request security validation failed." }, { status: 403 })
    );
  }

  const response = NextResponse.json({ ok: true });

  clearSessionCookies(response);

  return response;
}

export const POST = withTrafficMetrics("AUTHENTICATION", createSession);
export const PATCH = withTrafficMetrics("AUTHENTICATION", refreshSession);
export const DELETE = withTrafficMetrics("AUTHENTICATION", deleteSession);
