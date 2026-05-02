import { createHmac } from "node:crypto";

export interface SignedAssembly {
  params: string;
  signature: string;
}

interface TransloaditEnv {
  authKey: string;
  authSecret: string;
  templateId: string;
}

function readEnv(): TransloaditEnv {
  const authKey = process.env.TRANSLOADIT_AUTH_KEY;
  const authSecret = process.env.TRANSLOADIT_AUTH_SECRET;
  const templateId = process.env.TRANSLOADIT_TEMPLATE_ID;
  if (!authKey || !authSecret || !templateId) {
    throw new Error(
      "Transloadit env not configured — set TRANSLOADIT_AUTH_KEY, TRANSLOADIT_AUTH_SECRET, TRANSLOADIT_TEMPLATE_ID",
    );
  }
  return { authKey, authSecret, templateId };
}

/** Transloadit's expected expiry format: `YYYY/MM/DD HH:MM:SS+00:00` (UTC). */
function formatTransloaditExpiry(d: Date): string {
  const pad = (n: number): string => n.toString().padStart(2, "0");
  return (
    `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())} ` +
    `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}+00:00`
  );
}

/**
 * Builds + signs an Assembly request for direct-from-browser upload
 * (design-decisions §6: bytes never traverse our server).
 *
 * The browser submits multipart/form-data to api2.transloadit.com/assemblies
 * with `params`, `signature`, and the file. Transloadit verifies the HMAC,
 * runs the configured template, and returns a CDN URL for the result.
 *
 * Expiry is 1 hour from issuance — well above any sane upload duration.
 */
export function signTransloaditAssembly(options?: {
  /** Optional `userId` — embedded in `fields` for analytics correlation. */
  userId?: string;
  /** Override expiry window (ms). Default: 1 hour. */
  expiresInMs?: number;
}): SignedAssembly {
  const { authKey, authSecret, templateId } = readEnv();
  const expires = new Date(Date.now() + (options?.expiresInMs ?? 60 * 60 * 1000));

  const params = {
    auth: { key: authKey, expires: formatTransloaditExpiry(expires) },
    template_id: templateId,
    ...(options?.userId ? { fields: { userId: options.userId } } : {}),
  };

  const paramsJson = JSON.stringify(params);
  const hmac = createHmac("sha384", authSecret).update(paramsJson).digest("hex");
  return {
    params: paramsJson,
    // Modern Transloadit signatures are algorithm-prefixed.
    signature: `sha384:${hmac}`,
  };
}
