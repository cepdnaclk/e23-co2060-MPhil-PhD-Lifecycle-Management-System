import { cert, getApps, initializeApp } from "firebase-admin/app";
import {
  type ActionCodeSettings,
  type CreateRequest,
  type UpdateRequest,
  getAuth,
  type DecodedIdToken,
  type SessionCookieOptions,
  type UserRecord,
} from "firebase-admin/auth";

import {
  SESSION_ABSOLUTE_MAX_AGE_MS,
  SESSION_ABSOLUTE_MAX_AGE_SECONDS,
} from "@/lib/security/session";
import { isAppUserRole, type AppUserRole } from "@/types/auth";

const FIREBASE_ADMIN_APP_NAME = "pglms-firebase-admin";
export const SESSION_COOKIE_NAME =
  process.env.SESSION_COOKIE_NAME ?? "pglms_session";
export const SESSION_COOKIE_MAX_AGE_SECONDS = SESSION_ABSOLUTE_MAX_AGE_SECONDS;
export const SESSION_COOKIE_MAX_AGE_MS = SESSION_COOKIE_MAX_AGE_SECONDS * 1000;

function normalizePrivateKey(privateKey: string) {
  return privateKey.replace(/\\n/g, "\n");
}

function getRequiredFirebaseAdminConfig() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Missing Firebase Admin credentials. Set FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, and FIREBASE_PRIVATE_KEY.",
    );
  }

  return {
    projectId,
    clientEmail,
    privateKey: normalizePrivateKey(privateKey),
  };
}

export function getFirebaseAdminApp() {
  const existingApp = getApps().find((app) => app.name === FIREBASE_ADMIN_APP_NAME);

  if (existingApp) {
    return existingApp;
  }

  const config = getRequiredFirebaseAdminConfig();

  return initializeApp(
    {
      credential: cert({
        projectId: config.projectId,
        clientEmail: config.clientEmail,
        privateKey: config.privateKey,
      }),
    },
    FIREBASE_ADMIN_APP_NAME,
  );
}

export function getFirebaseAdminAuth() {
  return getAuth(getFirebaseAdminApp());
}


export type VerifiedFirebaseToken = DecodedIdToken & {
  role?: AppUserRole;
};

export async function setCustomClaimsForUser(
  uid: string,
  role: AppUserRole,
): Promise<void> {
  await getFirebaseAdminAuth().setCustomUserClaims(uid, { role });
}

export async function createFirebaseAuthUser(
  input: CreateRequest,
): Promise<UserRecord> {
  return getFirebaseAdminAuth().createUser(input);
}

export async function updateFirebaseAuthUser(
  uid: string,
  input: UpdateRequest,
): Promise<UserRecord> {
  return getFirebaseAdminAuth().updateUser(uid, input);
}

export async function deleteFirebaseAuthUser(uid: string): Promise<void> {
  await getFirebaseAdminAuth().deleteUser(uid);
}

export async function generateFirebasePasswordSetupLink(
  email: string,
  actionCodeSettings?: ActionCodeSettings,
  purpose: "setup" | "reset" = "setup",
): Promise<string> {
  const baseUrl = new URL(actionCodeSettings?.url ?? process.env.APP_BASE_URL ?? "http://localhost:3000");
  const local = process.env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(baseUrl.hostname);
  if (baseUrl.username || baseUrl.password ||
      (baseUrl.protocol !== "https:" && !(local && baseUrl.protocol === "http:"))) {
    throw new Error("Password action links require a trusted application URL.");
  }

  const providerLink = new URL(await getFirebaseAdminAuth().generatePasswordResetLink(
    email,
    actionCodeSettings,
  ));
  const code = providerLink.searchParams.get("oobCode");
  if (providerLink.searchParams.get("mode") !== "resetPassword" || !code) {
    throw new Error("Unable to generate a password action link.");
  }

  // ActionCodeSettings.url is only the continuation URL. Send the actual
  // one-time code to our handler so both email workflows use the branded pages.
  const actionLink = new URL(purpose === "setup" ? "/set-password" : "/reset-password", baseUrl.origin);
  actionLink.searchParams.set("mode", "resetPassword");
  actionLink.searchParams.set("oobCode", code);
  return actionLink.href;
}

export async function revokeFirebaseRefreshTokens(uid: string): Promise<void> {
  await getFirebaseAdminAuth().revokeRefreshTokens(uid);
}

export async function verifyFirebaseToken(
  token: string,
  checkRevoked = true,
): Promise<VerifiedFirebaseToken> {
  const decodedToken = await getFirebaseAdminAuth().verifyIdToken(
    token,
    checkRevoked,
  );

  return {
    ...decodedToken,
    role: isAppUserRole(decodedToken.role) ? decodedToken.role : undefined,
  };
}

export async function createSessionCookieFromIdToken(
  idToken: string,
  options: SessionCookieOptions = { expiresIn: SESSION_ABSOLUTE_MAX_AGE_MS },
) {
  return getFirebaseAdminAuth().createSessionCookie(idToken, options);
}

export async function verifyFirebaseSessionCookie(
  sessionCookie: string,
  checkRevoked = true,
): Promise<VerifiedFirebaseToken> {
  const decodedToken = await getFirebaseAdminAuth().verifySessionCookie(
    sessionCookie,
    checkRevoked,
  );

  return {
    ...decodedToken,
    role: isAppUserRole(decodedToken.role) ? decodedToken.role : undefined,
  };
}

export function buildSessionCookieOptions(overrides?: Partial<{
  maxAge: number;
}>): {
  httpOnly: true;
  secure: true;
  sameSite: "lax";
  path: "/";
  maxAge: number;
} {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: overrides?.maxAge ?? SESSION_COOKIE_MAX_AGE_SECONDS,
  };
}
