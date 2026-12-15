# Candidate AI

Personal AI career manager chatbot built for job seekers and freshers in India (Tamil Nadu focus). One chat interface backed by a shared Candidate Profile and specialist career modules.

---

## Features

- **Single-Screen Career Chat:** SSE streaming assistant ([ChatWorkspace.tsx](components/ChatWorkspace.tsx)) with stop generation, inline retry on failed replies, thumbs up/down feedback, copy, and text-to-speech playback.
- **Orchestrated Specialist Modules ([orchestrator.ts](lib/ai/orchestrator.ts)):**
  - **Resume Assistant:** Upload PDF, DOCX, JPG/PNG, or TXT (magic-byte validated, 5 MB cap; rejects legacy `.doc`), extract facts into approval cards, run ATS/JD checks, generate master/role resumes, and export PDF & DOCX.
  - **Job Finder:** Pluggable job feed (sample Tamil Nadu roles + CSV/manual import), skill-gap analysis, side-by-side comparison, and tailored cover notes.
  - **Career Coach:** Personalized learning roadmaps with interactive step checklists.
  - **Interview Coach:** Mock HR & technical interviews with clarity/relevance/structure scoring and browser speech-to-text WPM/filler estimates.
  - **Communication Coach:** Spoken English and workplace role-plays in English, Tamil, Hindi, Telugu, and Romanized mixes (Tanglish, Hinglish, Tenglish).
  - **Skill Assessment:** 5-question practice tests with auto-grading and practice records (`"AI-generated practice assessment, not an official certificate"`).
  - **Experience Builder:** Portfolio project recommendations and submission evaluation.
  - **Profile Assistant:** Candidate Profile memory where AI changes require explicit user approval (`Approve & Save`) before saving.
- **DPDP Act Privacy & Security:** Mandatory consent gate, per-user & per-IP rate limiting (`15 req/min` user, `30 req/min` IP) with `Retry-After`, full JSON data export, recursive storage + account deletion, strict Supabase RLS, and untrusted input delimiter isolation.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack, `cacheComponents: true`) + React 19 + TypeScript
- **Styling:** Tailwind CSS v4 + Lucide icons (light/dark mode, mobile-first 400px layout)
- **Database, Auth & Storage:** Supabase (Email/Phone OTP auth, Postgres with Row Level Security, private `candidate-files` bucket)
- **AI SDK & Validation:** `@google/genai` (server-side only in `lib/ai/provider.ts`) + `zod` v4
- **Document Processing:** `mammoth` (DOCX parsing), `docx` & `pdf-lib` (resume export)
- **Testing & CI:** Vitest + ESLint + GitHub Actions

---

## Architecture Overview

```text
app/
  page.tsx                 Single-screen chat home (SSR + DPDP gate + SSE client)
  profile/, resumes/,
  reports/, settings/      Supporting profile, resume, assessment report, and DPDP settings pages
  api/
    chat/                  Streaming SSE chat + /feedback persistence
    resumes/upload         Magic-byte validated file upload -> private storage -> Gemini parse
    resumes/[id]/*         ATS analysis & PDF/DOCX export
    jobs/, career/,
    interviews/,
    assessments/,
    communication/,
    experience/            Module APIs with auth, DPDP check, rate limits, and Zod schemas
    account/{export,delete} DPDP full export and recursive account deletion
    health/                Public health check endpoint
lib/
  ai/
    provider.ts            Sole @google/genai wrapper (timeouts, backoff, jitter, fallback model, Zod retry)
    prompts.ts             Centralized system prompts, language rules, and safety directives
    history.ts             Recent turn capping and older-turn summarization
    orchestrator.ts        Tool-calling router and SSE event emitter
    guard.ts               Shared auth, consent, rate-limit, entitlement, and sanitized error guard
  security/                Magic-byte file validation, atomic rate limiting, untrusted prompt delimiters
  observability/           PII-redacted JSON logger and optional Sentry-ready error hook
supabase/migrations/       Incremental SQL schema, RLS policies, grants, rate-limit RPC, and feedback table
```

---

## Setup Steps

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env.local` and fill in your credentials:
   ```bash
   cp .env.example .env.local
   ```

3. **Run Supabase SQL migrations:**
   In the Supabase **SQL Editor**, run the migration files in order:
   - `supabase/migrations/001_phase1_init.sql`
   - `supabase/migrations/002_all_phases.sql`
   - `supabase/migrations/003_grants_fix.sql`
   - `supabase/migrations/004_phase1_security.sql`
   - `supabase/migrations/005_phase2_history_summary.sql`
   - `supabase/migrations/006_phase3_message_feedback.sql`

4. **Configure Supabase Authentication:**
   - Under **Authentication → URL Configuration**, set **Site URL** to `http://localhost:3000` (or your Vercel URL) and add `/auth/callback` to **Redirect URLs**.
   - For Email OTP codes, configure Custom SMTP and include `{{ .Token }}` in **Confirm signup** and **Magic Link** email templates.

5. **Run locally:**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Environment Variables

| Variable | Scope | Required | Description |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Public / Server | Yes | Base Supabase project URL (`https://<ref>.supabase.co`, no `/rest/v1` suffix) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public / Server | Yes | Supabase publishable / anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only | Yes | Supabase secret/service role key for atomic rate limiting and DPDP account wipe |
| `GEMINI_API_KEY` | Server only | Yes | Google Gemini API key |
| `GEMINI_MODEL` | Server only | No | Primary Gemini model (default: `gemini-3.8-flash`) |
| `GEMINI_FALLBACK_MODEL` | Server only | No | Fallback model on 503/transient failure (default: `gemini-3.5-flash`) |
| `RAZORPAY_KEY_ID` | Server only | No | Razorpay key ID (omit to use Test Mode plan upgrades) |
| `RAZORPAY_KEY_SECRET` | Server only | No | Razorpay key secret for payment signature verification |
| `NEXT_PUBLIC_RAZORPAY_KEY_ID` | Public | No | Public Razorpay checkout key |
| `SENTRY_DSN` | Server only | No | Optional Sentry DSN for error tracking (off by default) |

---

## Running Checks & Tests

```bash
npm run lint    # ESLint checks
npm test        # Vitest unit, API route, and fixture regression tests
npm run build   # Next.js TypeScript + production build
```

---

## Deployment Notes (Vercel)

- Set all environment variables from the table above in **Vercel → Project Settings → Environment Variables**.
- Keep `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, and `SENTRY_DSN` out of `NEXT_PUBLIC_*` variables.
- After deployment, verify `/api/health` returns `{ "ok": true, "status": "healthy" }` and add your production domain to Supabase **Authentication → URL Configuration**.
