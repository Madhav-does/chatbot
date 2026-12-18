"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  FileText,
  LogOut,
  MessageSquare,
  Settings,
  User,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { createBrowserSupabaseClient } from "@/lib/supabase/client";
import { APP_NAME } from "@/lib/constants";

type AppShellProps = {
  children: React.ReactNode;
  planTier?: "guest" | "free" | "pro";
  userLabel?: string;
  isGuest?: boolean;
};

const NAV_ITEMS = [
  { href: "/", label: "Chat", icon: MessageSquare },
  { href: "/profile", label: "Profile", icon: User },
  { href: "/resumes", label: "Resumes", icon: FileText },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

export function AppShell({
  children,
  planTier = "free",
  userLabel,
  isGuest: isGuestProp,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const isGuest =
    Boolean(isGuestProp) ||
    Boolean(userLabel && userLabel.endsWith("@guest.candidateai.local"));
  const displayUserLabel = isGuest ? "Guest session" : userLabel;

  async function handleSignOut() {
    try {
      const supabase = createBrowserSupabaseClient();
      await supabase.auth.signOut();
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  const isChatHome = pathname === "/";

  return (
    <div
      className={`flex flex-col bg-[var(--bg)] text-[var(--text)] overflow-x-hidden ${
        isChatHome ? "h-dvh overflow-hidden" : "min-h-screen"
      }`}
    >
      {/* Top Header */}
      <header className="sticky top-0 z-30 shrink-0 border-b border-[var(--border)] bg-[var(--surface)]/95 backdrop-blur">
        <div
          className={`mx-auto flex h-13 items-center justify-between gap-2 px-3 sm:px-5 ${
            isChatHome ? "w-full" : "max-w-6xl"
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/"
              className="flex items-center gap-2 font-semibold text-base tracking-tight truncate"
            >
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-text)] text-xs font-bold">
                CA
              </span>
              <span className="truncate">{APP_NAME}</span>
            </Link>
            <span
              className="hidden sm:inline-flex shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-muted)] px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]"
              title="Current plan tier"
            >
              {planTier === "pro" ? "Pro" : "Free"}
            </span>
          </div>

          {/* Desktop Nav (Chat + supporting pages: Profile, Resumes, Reports, Settings) */}
          <nav aria-label="Main navigation" className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[var(--accent)] text-[var(--accent-text)]"
                      : "text-[var(--text-muted)] hover:bg-[var(--surface-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {isGuest ? (
              <Link
                href="/login?upgrade=1"
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 text-[11px] font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-200 transition-colors"
              >
                <span>Guest</span>
                <span className="hidden sm:inline">· Save account</span>
              </Link>
            ) : displayUserLabel ? (
              <span className="hidden lg:inline text-xs text-[var(--text-muted)] max-w-[160px] truncate">
                {displayUserLabel}
              </span>
            ) : null}
            <ThemeToggle />
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--text)] hover:bg-[var(--surface-muted)] transition-colors"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`flex flex-1 min-h-0 w-full flex-col ${
          isChatHome ? "pb-15 md:pb-0 overflow-hidden" : "mx-auto max-w-6xl pb-20 md:pb-6"
        }`}
      >
        {children}
      </main>

      {/* Mobile Bottom Navigation (fits cleanly at 400px width) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border)] bg-[var(--surface)]"
      >
        <div className="grid grid-cols-5 h-15">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                  active
                    ? "text-[var(--accent)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span className="truncate max-w-[72px]">{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
