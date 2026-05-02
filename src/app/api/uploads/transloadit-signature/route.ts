import { NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { signTransloaditAssembly } from "@/lib/transloadit";
import { apiError, safeHandle } from "@/lib/api-error";

export const dynamic = "force-dynamic";

/**
 * Mints a short-lived signed Assembly request for the calling user.
 * Direct-from-browser uploads use the returned `params` + `signature` in a
 * multipart/form-data POST to api2.transloadit.com/assemblies. Bytes never
 * traverse this server — only the signature does.
 */
export async function POST() {
  const { userId } = await auth();
  if (!userId) return apiError("UNAUTHORIZED", "Not signed in");

  return safeHandle(async () => {
    try {
      const signed = signTransloaditAssembly({ userId });
      return NextResponse.json(signed);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Signing failed";
      return apiError("INTERNAL", message);
    }
  });
}
