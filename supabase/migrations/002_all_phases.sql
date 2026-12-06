-- Candidate AI - Phases 2 to 6 Schema & RLS
-- Run this in Supabase Dashboard -> SQL Editor AFTER 001_phase1_init.sql

-- 1. Resumes (Module A)
create table if not exists public.resumes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  role_target text not null default 'General / Master',
  is_master boolean not null default false,
  content jsonb not null default '{}'::jsonb,
  raw_extracted_text text not null default '',
  source_file_path text not null default '',
  source_file_name text not null default '',
  source_file_mime text not null default '',
  ats_score integer,
  ats_feedback jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_resumes_updated_at on public.resumes;
create trigger trg_resumes_updated_at
  before update on public.resumes
  for each row execute function public.set_updated_at();

-- 2. Jobs (Module B & G - pluggable source: manual, csv, curated, partner_feed)
create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  source text not null default 'manual'
    check (source in ('manual', 'csv', 'curated', 'partner_feed')),
  kind text not null default 'job'
    check (kind in ('job', 'internship', 'apprenticeship', 'assignment')),
  title text not null,
  company text not null,
  location text not null default 'Chennai, Tamil Nadu',
  is_remote boolean not null default false,
  fresher_friendly boolean not null default true,
  min_qualification text not null default '',
  required_skills text[] not null default '{}',
  preferred_skills text[] not null default '{}',
  stipend_or_ctc text not null default '',
  description text not null default '',
  apply_url text not null default '',
  external_id text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_jobs_kind_fresher on public.jobs (kind, fresher_friendly);

-- 3. Job Applications / Drafts (Module B)
create table if not exists public.job_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  resume_id uuid references public.resumes(id) on delete set null,
  cover_note text not null default '',
  match_summary jsonb not null default '{}'::jsonb,
  status text not null default 'draft'
    check (status in ('draft', 'saved', 'applied')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_job_applications_updated_at on public.job_applications;
create trigger trg_job_applications_updated_at
  before update on public.job_applications
  for each row execute function public.set_updated_at();

-- 4. Career Roadmaps (Module C)
create table if not exists public.career_roadmaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_role text not null,
  current_gaps text[] not null default '{}',
  steps jsonb not null default '[]'::jsonb,
  industry_expectations text not null default '',
  progression_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_career_roadmaps_updated_at on public.career_roadmaps;
create trigger trg_career_roadmaps_updated_at
  before update on public.career_roadmaps
  for each row execute function public.set_updated_at();

-- 5. Interview Coach Sessions & Turns (Module D)
create table if not exists public.interview_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null default 'mixed'
    check (mode in ('hr', 'technical', 'mixed')),
  target_role text not null default 'Software Trainee',
  job_description text not null default '',
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  overall_score integer,
  summary_report jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create table if not exists public.interview_turns (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.interview_sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  turn_number integer not null,
  question text not null,
  answer text not null default '',
  wpm_estimate integer,
  filler_count integer,
  clarity_score integer,
  relevance_score integer,
  structure_score integer,
  weak_flags text[] not null default '{}',
  feedback text not null default '',
  better_structure text not null default '',
  follow_up_question text not null default '',
  created_at timestamptz not null default now()
);

-- 6. Communication Coach Sessions (Module E)
create table if not exists public.communication_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scenario text not null default 'self_intro'
    check (scenario in (
      'self_intro', 'manager', 'recruiter', 'meeting',
      'group_discussion', 'salary_negotiation', 'workplace'
    )),
  language text not null default 'en',
  prompt_given text not null,
  user_response text not null,
  improved_sentences jsonb not null default '[]'::jsonb,
  vocabulary_tips text[] not null default '{}',
  feedback text not null default '',
  created_at timestamptz not null default now()
);

-- 7. Skill Assessments & Practice Verification Records (Module F)
create table if not exists public.skill_assessments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category text not null default 'technical'
    check (category in ('aptitude', 'technical', 'programming', 'domain')),
  topic text not null,
  difficulty text not null default 'fresher',
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed')),
  questions jsonb not null default '[]'::jsonb,
  user_answers jsonb not null default '[]'::jsonb,
  score integer,
  max_score integer,
  strengths text[] not null default '{}',
  weaknesses text[] not null default '{}',
  improvement_areas text[] not null default '{}',
  verification_record jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

-- 8. Experience Builder Projects & Portfolio (Module G)
create table if not exists public.experience_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  goal_alignment text not null default '',
  skill_level text not null default 'beginner',
  criteria text[] not null default '{}',
  submission_notes text not null default '',
  submission_url text not null default '',
  documentation text not null default '',
  evaluation jsonb,
  status text not null default 'recommended'
    check (status in ('recommended', 'in_progress', 'evaluated', 'completed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_experience_projects_updated_at on public.experience_projects;
create trigger trg_experience_projects_updated_at
  before update on public.experience_projects
  for each row execute function public.set_updated_at();

-- 9. Payment Orders & Settings columns (Phase 6 Razorpay + Test Mode)
alter table public.user_settings
  add column if not exists payment_provider text not null default 'test_mode',
  add column if not exists last_payment_id text;

create table if not exists public.payment_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null default 'test_mode' check (provider in ('razorpay', 'test_mode')),
  order_id text not null,
  payment_id text not null default '',
  amount_inr integer not null default 199,
  plan_tier text not null default 'pro',
  status text not null default 'created' check (status in ('created', 'paid', 'failed')),
  created_at timestamptz not null default now()
);

-- Enable RLS on all new tables
alter table public.resumes enable row level security;
alter table public.jobs enable row level security;
alter table public.job_applications enable row level security;
alter table public.career_roadmaps enable row level security;
alter table public.interview_sessions enable row level security;
alter table public.interview_turns enable row level security;
alter table public.communication_sessions enable row level security;
alter table public.skill_assessments enable row level security;
alter table public.experience_projects enable row level security;
alter table public.payment_orders enable row level security;

-- RLS Policies
drop policy if exists "resumes_own_all" on public.resumes;
create policy "resumes_own_all" on public.resumes
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "jobs_select_visible" on public.jobs;
create policy "jobs_select_visible" on public.jobs
  for select using (user_id is null or auth.uid() = user_id);

drop policy if exists "jobs_insert_own" on public.jobs;
create policy "jobs_insert_own" on public.jobs
  for insert with check (auth.uid() = user_id);

drop policy if exists "jobs_update_own" on public.jobs;
create policy "jobs_update_own" on public.jobs
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "jobs_delete_own" on public.jobs;
create policy "jobs_delete_own" on public.jobs
  for delete using (auth.uid() = user_id);

drop policy if exists "job_applications_own_all" on public.job_applications;
create policy "job_applications_own_all" on public.job_applications
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "career_roadmaps_own_all" on public.career_roadmaps;
create policy "career_roadmaps_own_all" on public.career_roadmaps
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "interview_sessions_own_all" on public.interview_sessions;
create policy "interview_sessions_own_all" on public.interview_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "interview_turns_own_all" on public.interview_turns;
create policy "interview_turns_own_all" on public.interview_turns
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "communication_sessions_own_all" on public.communication_sessions;
create policy "communication_sessions_own_all" on public.communication_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "skill_assessments_own_all" on public.skill_assessments;
create policy "skill_assessments_own_all" on public.skill_assessments
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "experience_projects_own_all" on public.experience_projects;
create policy "experience_projects_own_all" on public.experience_projects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "payment_orders_own_all" on public.payment_orders;
create policy "payment_orders_own_all" on public.payment_orders
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Curated sample fresher roles (Tamil Nadu & India, transparent manual/curated feed)
insert into public.jobs (
  user_id, source, kind, title, company, location, is_remote, fresher_friendly,
  min_qualification, required_skills, preferred_skills, stipend_or_ctc, description, external_id
)
select
  null, 'curated', v.kind, v.title, v.company, v.location, v.is_remote, true,
  v.min_qualification, v.required_skills, v.preferred_skills, v.stipend_or_ctc, v.description, v.external_id
from (
  values
    (
      'job',
      'Junior Python / SQL Developer (Fresher)',
      'Chennai FinTech Labs (Sample)',
      'Chennai, Tamil Nadu',
      false,
      'B.E. / B.Tech / B.Sc CS / BCA (2025-2026)',
      array['Python', 'SQL', 'Git'],
      array['REST APIs', 'PostgreSQL'],
      '3.5 - 4.5 LPA (Sample benchmark)',
      'Entry-level backend developer role working on internal reporting scripts, SQL queries, and API bug fixes.',
      'seed-tn-1'
    ),
    (
      'internship',
      'Web Development Intern (React / Next.js)',
      'Coimbatore SaaS Studio (Sample)',
      'Coimbatore, Tamil Nadu',
      true,
      'Final-year student or recent graduate',
      array['HTML', 'CSS', 'JavaScript', 'React'],
      array['TypeScript', 'Tailwind CSS'],
      '12,000 / month stipend (Sample)',
      '3-month internship building responsive mobile UI screens and connecting REST endpoints.',
      'seed-tn-2'
    ),
    (
      'job',
      'Data Analyst Trainee',
      'Madurai Retail Analytics (Sample)',
      'Madurai, Tamil Nadu',
      false,
      'Any graduate with strong spreadsheet and SQL basics',
      array['Excel', 'SQL', 'Data Cleaning'],
      array['Power BI', 'Python'],
      '3.0 - 3.8 LPA (Sample benchmark)',
      'Clean weekly store sales sheets, write SQL queries, and prepare simple summary dashboards.',
      'seed-tn-3'
    ),
    (
      'apprenticeship',
      'IT Support & Cloud Operations Apprentice',
      'Trichy Tech Services (Sample)',
      'Tiruchirappalli, Tamil Nadu',
      false,
      'Diploma / B.Sc / B.E. fresher',
      array['Linux Basics', 'Networking', 'Communication'],
      array['AWS Basics', 'Ticketing Tools'],
      '15,000 / month (Sample)',
      '6-month NAPS-style apprenticeship handling basic troubleshooting, logs, and user support.',
      'seed-tn-4'
    ),
    (
      'assignment',
      'Build a Tamil Nadu Bus Route / Timetable Finder Micro-App',
      'Candidate AI Practice Assignment',
      'Remote',
      true,
      'Open to all learners',
      array['JavaScript', 'HTML', 'CSS'],
      array['React', 'JSON'],
      'Portfolio Project (Unpaid Practice)',
      'Create a mobile-friendly web tool that searches local bus stops and displays clean routes without sideways scroll.',
      'seed-tn-5'
    )
) as v(kind, title, company, location, is_remote, min_qualification, required_skills, preferred_skills, stipend_or_ctc, description, external_id)
where not exists (
  select 1 from public.jobs j where j.external_id = v.external_id
);
