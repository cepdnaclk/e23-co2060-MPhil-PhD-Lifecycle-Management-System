import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { withAuth } from "@/lib/firebase/with-auth";
import { createServerErrorResponse } from "@/lib/http/errors";
import { RequestSecurityError, assertJsonRequest } from "@/lib/security/request";
import { APP_USER_ROLES, type AuthenticatedUserContext } from "@/types/auth";
import { AccountError } from "./service";

export function accountRoute(
  action: (request: NextRequest, auth: AuthenticatedUserContext) => Response | Promise<Response>,
) {
  const authorize = withAuth(async (request, { auth }) => {
    try {
      return await action(request, auth);
    } catch (error) {
      if (error instanceof AccountError || error instanceof RequestSecurityError) {
        return NextResponse.json({ error: error.message }, { status: error.status });
      }
      if (error instanceof z.ZodError) {
        return NextResponse.json({ error: "Check the values and try again." }, { status: 400 });
      }
      return createServerErrorResponse({
        error, message: "Your account request could not be completed.",
        route: request.nextUrl.pathname, method: request.method,
      });
    }
  }, [...APP_USER_ROLES]);

  return async (request: NextRequest) => {
    // Account endpoints are browser-session endpoints and always use cookie CSRF checks.
    const response = request.headers.has("authorization")
      ? NextResponse.json({ error: "An application session is required." }, { status: 401 })
      : await authorize(request);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.append("Vary", "Cookie");
    return response;
  };
}

export async function readAccountJson(request: Request, limit = 4096) {
  assertJsonRequest(request);
  const bytes = await readBoundedBody(request, limit);
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new AccountError("The request body is not valid JSON.", 400);
  }
}

export async function readBoundedBody(request: Pick<Request, "body" | "headers">, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new AccountError("The request body is required.", 400);
  if (Number(request.headers.get("content-length")) > limit) {
    await reader.cancel();
    throw new AccountError("The request is too large.", 413);
  }
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new AccountError("The request is too large.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, length);
}
