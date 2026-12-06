import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { SetupNotice } from "@/components/SetupNotice";
import { getAuthPageContext } from "@/lib/server/auth-context";

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const ctx = await getAuthPageContext();
  if (!ctx.configured) {
    return <SetupNotice />;
  }
  if (ctx.user) {
    redirect("/");
  }

  const params = await searchParams;
  const initialError =
    params.error === "auth_callback_failed"
      ? "Sign-in link expired or invalid. Please request a fresh OTP."
      : undefined;

  return <LoginForm initialError={initialError} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-[var(--text-muted)]">
          Loading sign-in...
        </div>
      }
    >
      <LoginContent searchParams={searchParams} />
    </Suspense>
  );
}
