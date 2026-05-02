import { NextResponse } from "next/server";
import { ZodError } from "zod";

export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "CONFLICT",
  "RUN_ALREADY_IN_FLIGHT",
  "MISSING_UPSTREAM_OUTPUT",
  "INTERNAL",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ApiErrorBody {
  error: {
    code: ErrorCode;
    message: string;
    details?: unknown;
  };
}

const STATUS_FOR_CODE: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RUN_ALREADY_IN_FLIGHT: 409,
  MISSING_UPSTREAM_OUTPUT: 422,
  INTERNAL: 500,
};

export function apiError(
  code: ErrorCode,
  message: string,
  details?: unknown,
): NextResponse<ApiErrorBody> {
  const body: ApiErrorBody = { error: { code, message, ...(details !== undefined ? { details } : {}) } };
  return NextResponse.json(body, { status: STATUS_FOR_CODE[code] });
}

export function zodError(err: ZodError): NextResponse<ApiErrorBody> {
  return apiError("VALIDATION_ERROR", "Invalid request body", err.flatten());
}

/**
 * Wraps an async route handler so any thrown ZodError or unexpected error is
 * mapped to the uniform envelope. Use sparingly — prefer explicit error
 * returns in the handler body when possible.
 */
export async function safeHandle<T>(fn: () => Promise<T>): Promise<T | NextResponse<ApiErrorBody>> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ZodError) return zodError(err);
    console.error("[api] unhandled error", err);
    return apiError("INTERNAL", "Internal server error");
  }
}
