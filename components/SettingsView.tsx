"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Download, Globe, ShieldCheck, Sparkles, Trash2 } from "lucide-react";
import { SUPPORTED_LANGUAGES, type LanguageCode } from "@/lib/constants";
import type { UserSettings } from "@/lib/types/domain";
import type { EntitlementStatus } from "@/lib/entitlements";

type SettingsViewProps = {
  initialSettings: UserSettings;
  initialEntitlement: EntitlementStatus;
  todayTokens: {
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  isGuest?: boolean;
};

export function SettingsView({
  initialSettings,
  initialEntitlement,
  todayTokens,
  isGuest = false,
}: SettingsViewProps) {
  const router = useRouter();
  const [settings, setSettings] = useState(initialSettings);
  const [entitlement, setEntitlement] = useState(initialEntitlement);
  const [savingLang, setSavingLang] = useState(false);
  const [updatingPlan, setUpdatingPlan] = useState(false);
  const [payingRazorpay, setPayingRazorpay] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleLanguageChange(lang: LanguageCode) {
    setSavingLang(true);
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferred_language: lang }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not update language.");
        return;
      }
      setSettings(json.settings);
      setStatusMsg("Preferred response language saved.");
      router.refresh();
    } catch {
      setErrorMsg("Network error while saving language.");
    } finally {
      setSavingLang(false);
    }
  }

  async function handlePlanToggle() {
    const nextPlan = settings.plan_tier === "pro" ? "free" : "pro";
    setUpdatingPlan(true);
    setStatusMsg(null);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/settings/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan_tier: nextPlan }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not switch test-mode plan.");
        return;
      }
      setSettings(json.settings);
      setEntitlement((prev) => ({
        ...prev,
        plan: nextPlan,
        dailyLimit: nextPlan === "pro" ? 300 : 30,
      }));
      setStatusMsg(
        nextPlan === "pro"
          ? "Switched to Pro (Test Mode) — no real charge."
          : "Switched back to Free plan."
      );
      router.refresh();
    } catch {
      setErrorMsg("Network error while updating plan.");
    } finally {
      setUpdatingPlan(false);
    }
  }

  async function handleRazorpayCheckout() {
    setPayingRazorpay(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const orderRes = await fetch("/api/payments/razorpay/order", { method: "POST" });
      const orderJson = await orderRes.json();
      if (!orderRes.ok) {
        setErrorMsg(orderJson.error ?? "Razorpay checkout is not configured yet.");
        setPayingRazorpay(false);
        return;
      }

      await new Promise<void>((resolve, reject) => {
        const existing = document.getElementById("razorpay-checkout-js");
        if (existing) {
          resolve();
          return;
        }
        const script = document.createElement("script");
        script.id = "razorpay-checkout-js";
        script.src = "https://checkout.razorpay.com/v1/checkout.js";
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("Could not load Razorpay script."));
        document.body.appendChild(script);
      });

      const RazorpayCtor = (
        window as unknown as {
          Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
        }
      ).Razorpay;

      if (!RazorpayCtor) {
        setErrorMsg("Razorpay checkout failed to load.");
        setPayingRazorpay(false);
        return;
      }

      const rzp = new RazorpayCtor({
        key: orderJson.keyId,
        amount: orderJson.amountPaise,
        currency: orderJson.currency,
        name: "Candidate AI",
        description: "Pro Career Plan (Monthly)",
        order_id: orderJson.orderId,
        handler: async (resp: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          const verifyRes = await fetch("/api/payments/razorpay/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(resp),
          });
          const verifyJson = await verifyRes.json();
          if (verifyRes.ok && verifyJson.settings) {
            setSettings(verifyJson.settings);
            setEntitlement((prev) => ({ ...prev, plan: "pro", dailyLimit: 300 }));
            setStatusMsg("Payment verified! Your Pro plan is active.");
            router.refresh();
          } else {
            setErrorMsg(verifyJson.error ?? "Payment verification failed.");
          }
        },
      });
      rzp.open();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not start checkout.");
    } finally {
      setPayingRazorpay(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    if (deleteConfirm.trim() !== "DELETE") {
      setErrorMsg('Type "DELETE" in all caps to confirm account deletion.');
      return;
    }

    setDeleting(true);
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const res = await fetch("/api/account/delete", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMsg(json.error ?? "Could not delete account.");
        setDeleting(false);
        return;
      }
      router.push("/login");
      router.refresh();
    } catch {
      setErrorMsg("Network error while deleting account.");
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-3 sm:px-6 py-5 space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Settings & Privacy</h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          Manage your language, daily usage plan, and your data under India&apos;s DPDP Act.
        </p>
      </div>

      {statusMsg ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm font-medium"
        >
          {statusMsg}
        </div>
      ) : null}

      {errorMsg ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger)]/10 px-4 py-3 text-sm text-[var(--danger)] font-medium"
        >
          {errorMsg}
        </div>
      ) : null}

      {isGuest ? (
        <section className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-base font-semibold">Temporary Guest Session</h2>
            <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:text-amber-200">
              Upgrade anytime
            </span>
          </div>
          <p className="text-xs text-[var(--text-muted)] leading-relaxed">
            You are exploring Candidate AI in Guest Mode. Guest sessions are temporary and limited to {entitlement.dailyLimit} AI messages/day. Link an email address now to transfer your chats, profile details, and resumes permanently.
          </p>
          <Link
            href="/login?upgrade=1"
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            <span>Save progress with Email</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </section>
      ) : null}

      {/* Language Preference */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">Response Language</h2>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Candidate AI will answer in this language (including Roman-letter mixes).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {SUPPORTED_LANGUAGES.map((lang) => {
            const selected = settings.preferred_language === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                disabled={savingLang}
                onClick={() => handleLanguageChange(lang.code)}
                className={`text-left rounded-xl border px-3.5 py-2.5 transition-colors ${
                  selected
                    ? "border-[var(--accent)] bg-[var(--accent)]/10"
                    : "border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--surface-muted)]"
                }`}
              >
                <div className="text-sm font-medium">{lang.label}</div>
                <div className="text-xs text-[var(--text-muted)]">{lang.hint}</div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Plan & Cost Tracking */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-base font-semibold">Plan & Daily Usage</h2>
          </div>
          <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2.5 py-0.5 text-xs font-semibold uppercase">
            {entitlement.plan === "guest"
              ? "Guest (Temporary)"
              : entitlement.plan === "pro"
              ? "Pro (Test Mode)"
              : "Free Plan"}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
            <div className="text-xs text-[var(--text-muted)]">Messages today</div>
            <div className="font-semibold mt-0.5">
              {entitlement.usedToday} / {entitlement.dailyLimit}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3">
            <div className="text-xs text-[var(--text-muted)]">Tokens today</div>
            <div className="font-semibold mt-0.5">
              {todayTokens.totalTokens.toLocaleString()}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 col-span-2 sm:col-span-1">
            <div className="text-xs text-[var(--text-muted)]">Billing</div>
            <div className="font-semibold mt-0.5">Test mode (₹0)</div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <p className="text-xs text-[var(--text-muted)]">
            Pay with Razorpay (₹199/mo) when configured, or use Test Mode to verify Pro limits.
          </p>
          <div className="flex flex-wrap gap-2 shrink-0">
            {settings.plan_tier !== "pro" ? (
              <button
                type="button"
                disabled={payingRazorpay}
                onClick={() => void handleRazorpayCheckout()}
                className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
              >
                {payingRazorpay ? "Opening Razorpay..." : "Upgrade via Razorpay (₹199)"}
              </button>
            ) : null}
            <button
              type="button"
              disabled={updatingPlan}
              onClick={handlePlanToggle}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2 text-xs font-semibold hover:bg-[var(--border)]/50 disabled:opacity-60 transition-colors"
            >
              {updatingPlan
                ? "Updating..."
                : settings.plan_tier === "pro"
                ? "Switch to Free (Test Mode)"
                : "Test Mode Pro (₹0)"}
            </button>
          </div>
        </div>
      </section>

      {/* DPDP Consent & Data Download */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <h2 className="text-base font-semibold">DPDP Privacy & Data Export</h2>
        </div>

        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          Consent status:{" "}
          <strong>
            {settings.dpdp_consent_accepted
              ? `Accepted${
                  settings.dpdp_consent_accepted_at
                    ? ` on ${new Date(settings.dpdp_consent_accepted_at).toLocaleDateString("en-IN")}`
                    : ""
                }`
              : "Not yet accepted"}
          </strong>
          . Download a full JSON copy of your profile, chat history, proposals, and usage logs.
        </p>

        <a
          href="/api/account/export"
          className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-4 py-2.5 text-sm font-medium hover:bg-[var(--surface-muted)] transition-colors"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download All My Data (JSON)</span>
        </a>
      </section>

      {/* Danger Zone: Delete Everything */}
      <section className="rounded-2xl border border-[var(--danger)]/40 bg-[var(--surface)] p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2 text-[var(--danger)]">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          <h2 className="text-base font-semibold">Delete Everything & Close Account</h2>
        </div>
        <p className="text-xs text-[var(--text-muted)] leading-relaxed">
          This permanently deletes your account, Candidate Profile, chat history, stored files, and
          usage records. This action cannot be undone.
        </p>

        <form onSubmit={handleDeleteAccount} className="flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="delete-confirm" className="sr-only">
            Type DELETE to confirm account deletion
          </label>
          <input
            id="delete-confirm"
            type="text"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
            placeholder='Type "DELETE" to confirm'
            className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2 text-sm"
          />
          <button
            type="submit"
            disabled={deleting || deleteConfirm.trim() !== "DELETE"}
            className="rounded-xl bg-[var(--danger)] px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
          >
            {deleting ? "Deleting..." : "Delete Everything"}
          </button>
        </form>
      </section>
    </div>
  );
}
