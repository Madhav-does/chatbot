-- Candidate AI — Phase 3 Thumbs Up/Down Message Feedback
-- Stores user feedback ratings on assistant messages with strict RLS.

create table if not exists public.chat_message_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  message_id uuid not null references public.chat_messages(id) on delete cascade,
  rating text not null check (rating in ('up', 'down')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, message_id)
);

create index if not exists idx_chat_feedback_user_msg
  on public.chat_message_feedback (user_id, message_id);

drop trigger if exists trg_chat_feedback_updated on public.chat_message_feedback;
create trigger trg_chat_feedback_updated
  before update on public.chat_message_feedback
  for each row execute function public.set_updated_at();

alter table public.chat_message_feedback enable row level security;

drop policy if exists "chat_feedback_own_all" on public.chat_message_feedback;
create policy "chat_feedback_own_all" on public.chat_message_feedback
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

grant select, insert, update, delete on table public.chat_message_feedback
  to authenticated, service_role;
