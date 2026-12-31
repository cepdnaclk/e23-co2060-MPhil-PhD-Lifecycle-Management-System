import { ServiceUnavailable, withDeadline } from "@/lib/http/availability";

const denied = new Set([
  "auth/argument-error", "auth/invalid-id-token", "auth/id-token-expired", "auth/id-token-revoked",
  "auth/invalid-session-cookie", "auth/session-cookie-expired", "auth/session-cookie-revoked",
  "auth/user-disabled", "auth/user-not-found",
]);

export async function verifyIdentity<T>(operation: () => Promise<T>) {
  try {
    return await withDeadline(operation(), "auth", 8000);
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && denied.has(String(error.code))) {
      throw error;
    }
    // Unknown failures (including key fetch failures) cannot establish identity.
    throw new ServiceUnavailable("auth");
  }
}
