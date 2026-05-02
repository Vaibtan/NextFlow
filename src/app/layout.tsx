import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { LinkedInBeacon } from "@/components/LinkedInBeacon";
import { Toaster } from "@/components/Toaster";
import "./globals.css";

export const metadata: Metadata = {
  title: "NextFlow",
  description: "Visual LLM workflow builder powered by Trigger.dev + Gemini",
};

// Clerk's auth() + Prisma queries make every route inherently dynamic.
// Opt out of static prerendering at the root so child routes don't need
// to repeat this directive.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="en">
        <body className="min-h-screen bg-white text-neutral-900 antialiased">
          <LinkedInBeacon />
          {children}
          <Toaster />
        </body>
      </html>
    </ClerkProvider>
  );
}
