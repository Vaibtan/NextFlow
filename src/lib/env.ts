import { z } from "zod";

/**
 * Server-side environment validation. Importing this module on the server
 * throws early on misconfigured deploys. Client code MUST NOT import this —
 * use `clientEnv` for `NEXT_PUBLIC_*` vars instead.
 */
const serverEnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  CLERK_SECRET_KEY: z.string().min(1),
  TRIGGER_SECRET_KEY: z.string().min(1).optional(),
  TRIGGER_PROJECT_REF: z.string().min(1).optional(),
  BLOB_READ_WRITE_TOKEN: z.string().min(1).optional(),
  TRANSLOADIT_AUTH_KEY: z.string().min(1).optional(),
  TRANSLOADIT_AUTH_SECRET: z.string().min(1).optional(),
  TRANSLOADIT_TEMPLATE_ID: z.string().min(1).optional(),
  GOOGLE_GENERATIVE_AI_API_KEY: z.string().min(1).optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

let cached: z.infer<typeof serverEnvSchema> | null = null;

export function serverEnv(): z.infer<typeof serverEnvSchema> {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid server environment variables:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

export const clientEnv = {
  candidateLinkedInUrl: process.env.NEXT_PUBLIC_CANDIDATE_LINKEDIN_URL,
} as const;
