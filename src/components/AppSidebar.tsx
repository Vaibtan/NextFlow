import Link from "next/link";
import { UserButton } from "@clerk/nextjs";
import { Workflow } from "lucide-react";

/**
 * Authenticated-area left sidebar. Galaxy.ai-style chrome:
 * - Logo + product name pinned to the top
 * - Single "Workflows" nav item (only one section in this trial)
 * - UserButton (Clerk) at the bottom
 */
export function AppSidebar() {
  return (
    <aside className="flex h-screen w-60 shrink-0 flex-col border-r border-neutral-200 bg-white">
      <div className="flex items-center gap-2 px-5 py-5">
        <div className="flex h-7 w-7 items-center justify-center rounded-md bg-brand-600 text-white shadow-sm">
          <span className="text-sm font-bold leading-none">N</span>
        </div>
        <span className="text-base font-semibold tracking-tight text-neutral-900">
          NextFlow
        </span>
      </div>

      <nav className="flex-1 px-3 pt-2">
        <Link
          href="/workflows"
          className="flex items-center gap-2.5 rounded-lg bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700"
        >
          <Workflow className="h-4 w-4" aria-hidden="true" />
          Workflows
        </Link>
      </nav>

      <div className="flex items-center gap-2 border-t border-neutral-200 px-4 py-3">
        <UserButton
          appearance={{
            elements: {
              avatarBox: "h-7 w-7",
            },
          }}
        />
        <span className="text-xs text-neutral-500">Account</span>
      </div>
    </aside>
  );
}
