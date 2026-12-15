-- Candidate AI — Phase 2 Conversation History Summarization
-- Adds summary storage on chat_conversations so long threads stay within context limits.

alter table public.chat_conversations
  add column if not exists summary text not null default '',
  add column if not exists summarized_message_count integer not null default 0;
