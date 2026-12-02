export type PasswordActionPurpose = "setup" | "reset";
export type EmailActionMode = "verifyEmail" | "recoverEmail";

export const AUTH_COMPLETION_PATHS = {
  setup: "/account-ready",
  reset: "/password-reset-success",
  verifyEmail: "/email-verified",
  recoverEmail: "/email-restored",
} as const;

export function trustedAuthOrigin(value: string) {
  const url = new URL(value);
  const local = process.env.NODE_ENV !== "production" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password ||
      (url.protocol !== "https:" && !(local && url.protocol === "http:"))) {
    throw new Error("Password action links require a trusted application URL.");
  }
  return url.origin;
}

export function buildAppPasswordActionLink(providerLink: string, appUrl: string, purpose: PasswordActionPurpose) {
  const provider = new URL(providerLink);
  const code = provider.searchParams.get("oobCode");
  if (provider.searchParams.get("mode") !== "resetPassword" || !code) {
    throw new Error("Unable to generate a password action link.");
  }
  const link = new URL(purpose === "setup" ? "/set-password" : "/reset-password", trustedAuthOrigin(appUrl));
  link.searchParams.set("mode", "resetPassword");
  link.searchParams.set("oobCode", code);
  return link.href;
}

// Also used when delivering welcome emails which were queued before custom
// password pages were deployed. Already-sent messages cannot be rewritten.
export function normalizeWelcomePasswordLink(value: string, appUrl: string) {
  const url = new URL(value);
  const hostedByFirebase = url.hostname.endsWith(".firebaseapp.com") || url.hostname.endsWith(".web.app");
  return hostedByFirebase && url.pathname === "/__/auth/action"
    ? buildAppPasswordActionLink(value, appUrl, "setup")
    : value;
}

export function emailActionDestination(params: URLSearchParams, appUrl: string): string | null {
  const mode = params.get("mode");
  const code = params.get("oobCode");
  if (!code || params.getAll("mode").length !== 1 || params.getAll("oobCode").length !== 1) return null;

  let path: string;
  if (mode === "resetPassword") {
    let setup = false;
    try {
      const continuation = new URL(params.get("continueUrl") ?? "");
      setup = continuation.origin === trustedAuthOrigin(appUrl) && continuation.pathname === AUTH_COMPLETION_PATHS.setup;
    } catch {
      // An untrusted or absent continuation never controls the destination.
    }
    path = setup ? "/set-password" : "/reset-password";
  } else if (mode === "verifyEmail") {
    path = "/verify-email";
  } else if (mode === "recoverEmail") {
    path = "/recover-email";
  } else {
    return null;
  }
  const query = new URLSearchParams({ mode, oobCode: code });
  return `${path}?${query}`;
}
