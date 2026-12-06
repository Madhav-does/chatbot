"use client";

import { useState } from "react";
import { Check, UserCheck, X } from "lucide-react";
import type { ProfileProposal } from "@/lib/types/domain";

type ProposalCardProps = {
  proposal: ProfileProposal;
  onResolved?: (updated: ProfileProposal) => void;
};

export function ProposalCard({ proposal, onResolved }: ProposalCardProps) {
  const [status, setStatus] = useState(proposal.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const changes = proposal.proposed_changes;

  async function handleAction(action: "approve" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/profile/proposals/${proposal.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not process profile update.");
        return;
      }
      setStatus(json.proposal.status);
      onResolved?.(json.proposal);
    } catch {
      setError("Network error while saving approval.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--surface)] p-3.5 text-xs space-y-2.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-[var(--accent)]">
          <UserCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Proposed Profile Update</span>
        </div>
        <span className="rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] font-semibold uppercase">
          {status}
        </span>
      </div>

      {proposal.reason ? (
        <p className="text-[var(--text-muted)]">{proposal.reason}</p>
      ) : null}

      <div className="space-y-1.5 rounded-lg bg-[var(--surface-muted)] p-2.5 text-[11px] leading-relaxed">
        {changes.profile
          ? Object.entries(changes.profile).map(([key, value]) => {
              if (value === undefined) return null;
              const formatted = Array.isArray(value)
                ? value
                    .map((item) =>
                      typeof item === "string"
                        ? item
                        : `${(item as { language?: string }).language ?? ""} (${
                            (item as { proficiency?: string }).proficiency ?? ""
                          })`
                    )
                    .join(", ")
                : String(value);
              return (
                <div key={key}>
                  <span className="font-semibold capitalize">{key.replace(/_/g, " ")}:</span>{" "}
                  <span>{formatted}</span>
                </div>
              );
            })
          : null}

        {changes.add_education?.map((edu, idx) => (
          <div key={`edu-${idx}`}>
            <span className="font-semibold">+ Education:</span> {edu.degree}
            {edu.field_of_study ? ` (${edu.field_of_study})` : ""} at {edu.institution}
          </div>
        ))}

        {changes.add_skills && changes.add_skills.length > 0 ? (
          <div>
            <span className="font-semibold">+ Skills:</span>{" "}
            {changes.add_skills.map((s) => `${s.name} (${s.proficiency})`).join(", ")}
          </div>
        ) : null}

        {changes.add_experiences?.map((exp, idx) => (
          <div key={`exp-${idx}`}>
            <span className="font-semibold">+ {exp.kind}:</span> {exp.title} at {exp.organization}
          </div>
        ))}

        {changes.add_projects?.map((proj, idx) => (
          <div key={`proj-${idx}`}>
            <span className="font-semibold">+ Project:</span> {proj.title}
          </div>
        ))}
      </div>

      {error ? (
        <p role="alert" className="text-[var(--danger)] font-medium">
          {error}
        </p>
      ) : null}

      {status === "pending" ? (
        <div className="flex flex-wrap gap-2 pt-0.5">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("approve")}
            className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--accent-text)] hover:bg-[var(--accent-hover)] disabled:opacity-60 transition-colors"
          >
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{busy ? "Saving..." : "Approve & Save"}</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => handleAction("reject")}
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-3 py-1.5 font-medium hover:bg-[var(--surface-muted)] disabled:opacity-60 transition-colors"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dismiss</span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
