import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";

/**
 * Server-side helper. Returns the Clerk userId or redirects to /sign-in.
 * Use from RSCs and route handlers; middleware already enforces auth on
 * non-public routes, so this is mostly belt-and-suspenders + a typed return.
 */
export async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) redirect("/sign-in");
  return userId;
}
