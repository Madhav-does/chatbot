"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";

export function DpdpConsentGate() {
  const router = useRouter();
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAccept() {
    if (!checked) {
      setError("Please tick the consent checkbox to continue.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const res = await fetch("/api/settings/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accepted: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not save consent. Please try again.");
        setSubmitting(false);
        return;
      }
      router.refresh();
    } catch {
      setError("Network error while saving consent. Please try again.");
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-8">
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7 shadow-sm space-y-5">
        <div className="flex items-start gap-3">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-muted)] text-[var(--accent)]">
            <ShieldCheck className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-lg font-semibold">Your Privacy & Data Consent (DPDP Act)</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Before we start, please review what Candidate AI stores and sends to our AI service.
            </p>
          </div>
        </div>

        <div className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-4 text-sm leading-relaxed">
          <p>
            <strong>1. What we collect:</strong> Only what you choose to share — your Candidate Profile
            (education, skills, projects, internships, career goals, languages), your chat messages,
            and files you upload in future phases.
          </p>
          <p>
            <strong>2. What is sent to the AI service:</strong> Your chat messages and relevant parts of
            your Candidate Profile are sent securely from our server to Google Gemini API to generate
            career help. Your data is never sold or shared with third-party advertisers.
          </p>
          <p>
            <strong>3. Your control:</strong> The AI will always ask your OK before saving details to
            your profile. You can download a copy of all your data or permanently delete your account
            and everything in it anytime from{" "}
            <Link href="/settings" className="underline font-medium text-[var(--accent)]">
              Settings
            </Link>
            .
          </p>
        </div>

        <label className="flex items-start gap-3 cursor-pointer text-sm">
          <input
            type="checkbox"
            checked={checked}
            onChange={(e) => {
              setChecked(e.target.checked);
              if (error) setError(null);
            }}
            className="mt-1 h-4 w-4 rounded border-[var(--border)] accent-[var(--accent)]"
          />
          <span>
            I understand what data is stored and sent to the AI service, and I consent to using
            Candidate AI.
          </span>
        </label>

        {error ? (
          <p role="alert" className="text-sm text-[var(--danger)] font-medium">
            {error}
          </p>
        ) : null}

        <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between pt-1">
          <button
            type="button"
            disabled={submitting}
            onClick={handleAccept}
            className="inline-flex items-center justify-center rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
          >
            {submitting ? "Saving..." : "I Agree & Continue"}
          </button>

          <Link
            href="/settings"
            className="text-xs text-[var(--text-muted)] underline hover:text-[var(--text)] text-center"
          >
            Go to Settings (or delete account)
          </Link>
        </div>
      </div>
    </div>
  );
}
