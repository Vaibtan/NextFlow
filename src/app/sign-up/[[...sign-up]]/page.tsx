import { SignUp } from "@clerk/nextjs";

export default function SignUpPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-neutral-50 via-white to-brand-50 px-4 py-12">
      <SignUp
        appearance={{
          elements: {
            rootBox: "w-full max-w-sm",
            card: "shadow-xl border border-neutral-200/70 rounded-2xl",
          },
        }}
      />
    </main>
  );
}
