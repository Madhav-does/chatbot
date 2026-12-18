import { Suspense } from "react";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { SetupNotice } from "@/components/SetupNotice";
import { isGuestUser } from "@/lib/auth/guest";
import { getAuthPageContext } from "@/lib/server/auth-context";

async function LoginContent({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; upgrade?: string }>;
}) {
  const ctx = await getAuthPageContext();
  if (!ctx.configured) {
    return <SetupNotice />;
  }

  const params = await searchParams;
  const isGuest = isGuestUser(ctx.user);
  const isGuestUpgrade = Boolean(ctx.user && isGuest && params.upgrade === "1");

  if (ctx.user && !isGuestUpgrade) {
    redirect("/");
  }

  const initialError =
    params.error === "auth_callback_failed"
      ? "Sign-in link expired or invalid. Please request a fresh OTP."
      : undefined;

  return <LoginForm initialError={initialError} isGuestUpgrade={isGuestUpgrade} />;
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; upgrade?: string }>;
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
