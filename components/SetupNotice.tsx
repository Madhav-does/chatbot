import { AlertTriangle } from "lucide-react";

export function SetupNotice() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--bg)] text-[var(--text)]">
      <div className="max-w-lg w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 shadow-sm">
        <div className="flex items-center gap-3">
          <AlertTriangle className="h-6 w-6 text-amber-500 shrink-0" aria-hidden="true" />
          <h1 className="text-lg font-semibold">Candidate AI needs environment setup</h1>
        </div>
        <p className="text-sm text-[var(--text-muted)] leading-relaxed">
          Supabase keys are not configured yet. Copy{" "}
          <code className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-xs">.env.example</code>{" "}
          to{" "}
          <code className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-xs">.env.local</code>,
          add your Supabase and Gemini keys, run the SQL migration in{" "}
          <code className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-xs">
            supabase/migrations/001_phase1_init.sql
          </code>
          , and restart the dev server.
        </p>
      </div>
    </div>
  );
}
