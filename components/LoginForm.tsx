"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Mail, Phone, Shield, Sparkles } from "lucide-react";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { ThemeToggle } from "@/components/ThemeToggle";

type AuthMode = "email" | "phone";

export function LoginForm({
  initialError,
  isGuestUpgrade = false,
}: {
  initialError?: string;
  isGuestUpgrade?: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("email");
  const [identifier, setIdentifier] = useState("");
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [guestLoading, setGuestLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (!isGuestUpgrade) return;
    fetch("/api/auth/guest/prepare-upgrade", { method: "POST" }).catch(() => {});
  }, [isGuestUpgrade]);

  async function handleContinueAsGuest() {
    if (guestLoading || loading) return;
    setGuestLoading(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/auth/guest", { method: "POST" });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError(
          json?.error ?? "Could not start Guest Mode right now. Try email sign-in instead."
        );
        setGuestLoading(false);
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while starting Guest Mode. Please try again.");
      setGuestLoading(false);
    }
  }

  function normalizePhone(input: string): string {
    const trimmed = input.replace(/\s+/g, "");
    if (/^\d{10}$/.test(trimmed)) {
      return `+91${trimmed}`;
    }
    return trimmed;
  }

  async function requestOtp() {
    setError(null);
    setInfo(null);

    const raw = mode === "email" ? identifier.trim().toLowerCase() : identifier.trim();
    if (!raw) {
      setError(
        mode === "email"
          ? "Please enter your email address."
          : "Please enter your mobile number (e.g. +919876543210)."
      );
      return;
    }

    if (mode === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw)) {
      setError("That does not look like a valid email address.");
      return;
    }

    const phone = mode === "phone" ? normalizePhone(raw) : "";
    if (mode === "phone" && !/^\+\d{10,15}$/.test(phone)) {
      setError("Enter a 10-digit Indian mobile number or include country code like +919876543210.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error: otpError } =
        mode === "email"
          ? await supabase.auth.signInWithOtp({
              email: raw,
            })
          : await supabase.auth.signInWithOtp({ phone });

      if (otpError) {
        setError(otpError.message);
        setLoading(false);
        return;
      }

      setIdentifier(mode === "phone" ? phone : raw);
      setOtp("");
      setOtpSent(true);
      setInfo(
        mode === "email"
          ? `We sent an OTP verification code to ${raw}. Enter all 6 to 8 digits from the newest email.`
          : `We sent an SMS OTP to ${phone}. Enter the digits below.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    await requestOtp();
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const token = otp.trim();
    if (!/^\d{6,8}$/.test(token)) {
      setError("Please enter the full 6-to-8-digit OTP code from your email or SMS.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createBrowserSupabaseClient();
      const { error: verifyErr } =
        mode === "email"
          ? await supabase.auth.verifyOtp({
              email: identifier.trim().toLowerCase(),
              token,
              type: "email",
            })
          : await supabase.auth.verifyOtp({
              phone: normalizePhone(identifier),
              token,
              type: "sms",
            });

      if (verifyErr) {
        setError(verifyErr.message);
        setLoading(false);
        return;
      }

      if (isGuestUpgrade) {
        await fetch("/api/auth/guest/migrate", { method: "POST" }).catch(() => {});
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not verify OTP.");
      setLoading(false);
    }
  }

  function switchMode(next: AuthMode) {
    setMode(next);
    setIdentifier("");
    setOtp("");
    setOtpSent(false);
    setError(null);
    setInfo(null);
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 bg-[var(--bg)] text-[var(--text)]">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[var(--accent)] text-[var(--accent-text)] text-sm font-bold">
              CA
            </span>
            <div>
              <h1 className="text-lg font-semibold leading-tight">{APP_NAME}</h1>
              <p className="text-xs text-[var(--text-muted)]">{APP_TAGLINE}</p>
            </div>
          </div>
          <ThemeToggle />
        </div>

        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-6 shadow-sm space-y-5">
          {isGuestUpgrade ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
              <div className="font-semibold">Save your Guest progress permanently</div>
              <p className="opacity-90">
                Verify your Email (or Phone) below. Your current guest chats, career profile details, and uploaded resumes will transfer automatically to your account.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 pb-4 border-b border-[var(--border)]">
              <button
                type="button"
                disabled={guestLoading || loading}
                onClick={handleContinueAsGuest}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{guestLoading ? "Starting Guest session..." : "Continue as Guest"}</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <p className="text-[11px] leading-relaxed text-[var(--text-muted)] text-center">
                Explore careers and chat right away with no sign-up required. Guest sessions are temporary (12 AI messages/day) — you can upgrade with an Email anytime to keep your progress.
              </p>
            </div>
          )}

          <div>
            <h2 className="text-base font-semibold">
              {isGuestUpgrade ? "Link an Email or Phone" : "Continue with Email or Phone"}
            </h2>
            <p className="text-xs text-[var(--text-muted)] mt-1">
              {isGuestUpgrade
                ? "Enter a one-time passcode to convert your guest session into a permanent account."
                : "Use a one-time passcode via Email or Indian mobile number to save chats across devices."}
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Sign-in method"
            className="grid grid-cols-2 gap-1 rounded-xl bg-[var(--surface-muted)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === "email"}
              onClick={() => switchMode("email")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors ${
                mode === "email"
                  ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Email OTP</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "phone"}
              onClick={() => switchMode("phone")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-medium transition-colors ${
                mode === "phone"
                  ? "bg-[var(--surface)] text-[var(--text)] shadow-sm"
                  : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              <Phone className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Phone OTP</span>
            </button>
          </div>

          {!otpSent ? (
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="auth-identifier" className="block text-xs font-medium">
                  {mode === "email" ? "Email address" : "Mobile number (+91)"}
                </label>
                <input
                  id="auth-identifier"
                  type={mode === "email" ? "email" : "tel"}
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder={mode === "email" ? "you@example.com" : "+919876543210"}
                  autoComplete={mode === "email" ? "email" : "tel"}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm"
                />
              </div>

              {error ? (
                <p role="alert" className="text-xs text-[var(--danger)] font-medium">
                  {error}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
              >
                {loading
                  ? "Sending OTP..."
                  : mode === "email"
                  ? "Send Email OTP"
                  : "Send SMS OTP"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              {info ? (
                <p className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3 text-xs leading-relaxed">
                  {info}
                </p>
              ) : null}

              <div className="space-y-1.5">
                <label htmlFor="otp-code" className="block text-xs font-medium">
                  OTP code (6–8 digits)
                </label>
                <input
                  id="otp-code"
                  type="text"
                  inputMode="numeric"
                  maxLength={8}
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                  placeholder="12345678"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-sm tracking-widest font-mono"
                />
              </div>

              {error ? (
                <p role="alert" className="text-xs text-[var(--danger)] font-medium">
                  {error}
                </p>
              ) : null}

              <div className="flex flex-col gap-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
                >
                  {loading ? "Verifying..." : "Verify & Sign In"}
                </button>
                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void requestOtp()}
                    className="text-xs text-[var(--accent)] underline hover:opacity-80 py-1 disabled:opacity-50"
                  >
                    Resend OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpSent(false);
                      setOtp("");
                      setError(null);
                    }}
                    className="text-xs text-[var(--text-muted)] underline hover:text-[var(--text)] py-1"
                  >
                    Use a different {mode === "email" ? "email" : "phone number"}
                  </button>
                </div>
              </div>
            </form>
          )}

          <div className="flex items-start gap-2 pt-2 border-t border-[var(--border)] text-[11px] text-[var(--text-muted)]">
            <Shield className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent)]" aria-hidden="true" />
            <span>
              After signing in, you will see our DPDP privacy screen before any data is sent to the AI.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
