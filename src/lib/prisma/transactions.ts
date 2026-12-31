import { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma/client";

const MAX_ATTEMPTS = 5;

// Callbacks must contain only rollback-safe database work. Never replay an unknown commit.
export async function withSerializableRetry<T>(
  operation: (transaction: Prisma.TransactionClient) => Promise<T>,
  options = { maxWait: 5_000, timeout: 15_000 },
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    try {
      const runTransaction = prisma.$transaction as unknown as (
        callback: (transaction: Prisma.TransactionClient) => Promise<T>,
        options: {
          isolationLevel: Prisma.TransactionIsolationLevel;
          maxWait: number;
          timeout: number;
        },
      ) => Promise<T>;
      return await runTransaction.call(prisma, operation, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        ...options,
      });
    } catch (error) {
      lastError = error;
      const retryable =
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034";

      if (!retryable || attempt === MAX_ATTEMPTS - 1) {
        throw error;
      }
      const delay = Math.floor(Math.random() * (25 * 2 ** attempt));
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}
