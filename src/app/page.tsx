import { redirect } from "next/navigation";

// Root: signed-in users land on the dashboard; unauthenticated traffic
// is bounced to /sign-in by Clerk's middleware before this RSC runs.
export default function HomePage(): never {
  redirect("/workflows");
}
