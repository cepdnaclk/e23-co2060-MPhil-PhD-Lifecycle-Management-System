// Bound how long callers wait for non-cancellable SDK reads. Never retry a mutation here.
export class ServiceUnavailable extends Error {
  constructor(readonly dependency: "auth" | "database" | "storage") {
    super("Service temporarily unavailable.");
  }
}

export async function withDeadline<T>(
  operation: PromiseLike<T>, dependency: ServiceUnavailable["dependency"], milliseconds: number,
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ServiceUnavailable(dependency)), milliseconds);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export function unavailableResponse(dependency: ServiceUnavailable["dependency"]) {
  console.warn(JSON.stringify({ event: "dependency.unavailable", dependency }));
  return Response.json(
    { error: "Service temporarily unavailable. Please try again later." },
    { status: 503, headers: { "Cache-Control": "private, no-store", "Retry-After": "5" } },
  );
}

export function databaseUnavailable(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? error.code : "errorCode" in error ? error.errorCode : null;
  return ["P1001", "P1002", "P1008", "P1017", "P2024", "P2037"].includes(String(code));
}
