import { PrismaClient, Prisma } from "@prisma/client";

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const db: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log:
      process.env.NODE_ENV === "development"
        ? ["query", "error", "warn"]
        : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = db;
}

/**
 * Postgres unique-constraint violation code. The partial unique index
 * `Run(workflowId) WHERE status='running'` (see prisma/migrations) raises this
 * whenever a second run is launched while another is still in flight; the
 * `POST /api/runs` route catches it and returns 409 RUN_ALREADY_IN_FLIGHT.
 */
export const PG_UNIQUE_VIOLATION = "P2002";

export type RunLockConflict = {
  kind: "RUN_ALREADY_IN_FLIGHT";
  workflowId: string;
};

export function isRunLockConflict(err: unknown): err is Prisma.PrismaClientKnownRequestError {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === PG_UNIQUE_VIOLATION &&
    Array.isArray(err.meta?.target) &&
    (err.meta?.target as string[]).includes("workflowId")
  );
}
