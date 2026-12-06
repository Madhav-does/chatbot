-- Candidate AI - Phase 1 Schema, RLS Policies, and Private Storage
-- Run this in Supabase Dashboard -> SQL Editor

create extension if not exists "pgcrypto";

-- Shared updated_at trigger helper
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. User Settings (DPDP consent, language, test-mode plan tier)
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  dpdp_consent_accepted boolean not null default false,
  dpdp_consent_accepted_at timestamptz,
  preferred_language text not null default 'en'
    check (preferred_language in ('en', 'ta', 'hi', 'te', 'tanglish', 'hinglish', 'tenglish')),
  plan_tier text not null default 'free'
    check (plan_tier in ('free', 'pro')),
  plan_updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

-- 2. Candidate Profiles (Master Record core)
create table if not exists public.candidate_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  full_name text not null default '',
  email text not null default '',
  phone text not null default '',
  city text not null default '',
  state text not null default 'Tamil Nadu',
  headline text not null default '',
  summary text not null default '',
  career_goals text not null default '',
  target_roles text[] not null default '{}',
  preferred_locations text[] not null default '{}',
  languages_known jsonb not null default '[]'::jsonb,
  qualifications text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_candidate_profiles_updated_at on public.candidate_profiles;
create trigger trg_candidate_profiles_updated_at
  before update on public.candidate_profiles
  for each row execute function public.set_updated_at();

-- 3. Candidate Education
create table if not exists public.candidate_education (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  degree text not null,
  field_of_study text not null default '',
  institution text not null,
  location text not null default '',
  start_year text not null default '',
  end_year text not null default '',
  is_current boolean not null default false,
  grade_or_cgpa text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_candidate_education_updated_at on public.candidate_education;
create trigger trg_candidate_education_updated_at
  before update on public.candidate_education
  for each row execute function public.set_updated_at();

-- 4. Candidate Skills
create table if not exists public.candidate_skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null default 'technical'
    check (category in ('technical', 'tool', 'soft', 'domain', 'language')),
  proficiency text not null default 'beginner'
    check (proficiency in ('beginner', 'intermediate', 'advanced')),
  source text not null default 'user'
    check (source in ('user', 'resume', 'assessment')),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- 5. Candidate Experiences (internships, work, apprenticeships, volunteering)
create table if not exists public.candidate_experiences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'internship'
    check (kind in ('internship', 'work', 'apprenticeship', 'volunteer')),
  title text not null,
  organization text not null,
  location text not null default '',
  start_date text not null default '',
  end_date text not null default '',
  is_current boolean not null default false,
  description text not null default '',
  highlights text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_candidate_experiences_updated_at on public.candidate_experiences;
create trigger trg_candidate_experiences_updated_at
  before update on public.candidate_experiences
  for each row execute function public.set_updated_at();

-- 6. Candidate Projects
create table if not exists public.candidate_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  role text not null default '',
  tech_stack text[] not null default '{}',
  summary text not null default '',
  highlights text[] not null default '{}',
  project_url text not null default '',
  start_date text not null default '',
  end_date text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_candidate_projects_updated_at on public.candidate_projects;
create trigger trg_candidate_projects_updated_at
  before update on public.candidate_projects
  for each row execute function public.set_updated_at();

-- 7. Chat Conversations
create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New career chat',
  active_module text not null default 'general',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_chat_conversations_updated_at on public.chat_conversations;
create trigger trg_chat_conversations_updated_at
  before update on public.chat_conversations
  for each row execute function public.set_updated_at();

-- 8. Chat Messages
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  module text not null default 'general',
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- 9. Profile Change Proposals (staged before user approval)
create table if not exists public.profile_change_proposals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.chat_conversations(id) on delete set null,
  message_id uuid references public.chat_messages(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected')),
  reason text not null default '',
  proposed_changes jsonb not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

-- 10. AI Usage Logs (per user per day cost tracking)
create table if not exists public.ai_usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default current_date,
  module text not null default 'general',
  model text not null default '',
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  total_tokens integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_ai_usage_logs_user_date
  on public.ai_usage_logs (user_id, usage_date);

create index if not exists idx_chat_messages_conversation_created
  on public.chat_messages (conversation_id, created_at);

create index if not exists idx_proposals_user_status
  on public.profile_change_proposals (user_id, status);

-- 11. Rate Limit Buckets (server-only via service role)
create table if not exists public.rate_limit_buckets (
  bucket_key text primary key,
  window_start timestamptz not null,
  request_count integer not null default 1
);

-- Enable Row Level Security (RLS) on ALL tables
alter table public.user_settings enable row level security;
alter table public.candidate_profiles enable row level security;
alter table public.candidate_education enable row level security;
alter table public.candidate_skills enable row level security;
alter table public.candidate_experiences enable row level security;
alter table public.candidate_projects enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.profile_change_proposals enable row level security;
alter table public.ai_usage_logs enable row level security;
alter table public.rate_limit_buckets enable row level security;

-- RLS Policies: Users can ONLY access their own rows
drop policy if exists "user_settings_own_all" on public.user_settings;
create policy "user_settings_own_all" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "candidate_profiles_own_all" on public.candidate_profiles;
create policy "candidate_profiles_own_all" on public.candidate_profiles
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "candidate_education_own_all" on public.candidate_education;
create policy "candidate_education_own_all" on public.candidate_education
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "candidate_skills_own_all" on public.candidate_skills;
create policy "candidate_skills_own_all" on public.candidate_skills
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "candidate_experiences_own_all" on public.candidate_experiences;
create policy "candidate_experiences_own_all" on public.candidate_experiences
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "candidate_projects_own_all" on public.candidate_projects;
create policy "candidate_projects_own_all" on public.candidate_projects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "chat_conversations_own_all" on public.chat_conversations;
create policy "chat_conversations_own_all" on public.chat_conversations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "chat_messages_own_all" on public.chat_messages;
create policy "chat_messages_own_all" on public.chat_messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "profile_change_proposals_own_all" on public.profile_change_proposals;
create policy "profile_change_proposals_own_all" on public.profile_change_proposals
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists "ai_usage_logs_own_select" on public.ai_usage_logs;
create policy "ai_usage_logs_own_select" on public.ai_usage_logs
  for select using (auth.uid() = user_id);

drop policy if exists "ai_usage_logs_own_insert" on public.ai_usage_logs;
create policy "ai_usage_logs_own_insert" on public.ai_usage_logs
  for insert with check (auth.uid() = user_id);

-- Auto-initialize settings & empty profile on new user sign-up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.candidate_profiles (user_id, email, phone)
  values (new.id, coalesce(new.email, ''), coalesce(new.phone, ''))
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Private storage bucket for candidate files (resumes, exports in later phases)
insert into storage.buckets (id, name, public, file_size_limit)
values ('candidate-files', 'candidate-files', false, 5242880)
on conflict (id) do update
  set public = false,
      file_size_limit = 5242880;

-- Storage RLS: users can only access objects inside their own <user_id>/ folder
drop policy if exists "candidate_files_select_own" on storage.objects;
create policy "candidate_files_select_own" on storage.objects
  for select using (
    bucket_id = 'candidate-files'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "candidate_files_insert_own" on storage.objects;
create policy "candidate_files_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'candidate-files'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "candidate_files_update_own" on storage.objects;
create policy "candidate_files_update_own" on storage.objects
  for update using (
    bucket_id = 'candidate-files'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "candidate_files_delete_own" on storage.objects;
create policy "candidate_files_delete_own" on storage.objects
  for delete using (
    bucket_id = 'candidate-files'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
