-- Candidate AI — Phase 1 Security Hardening
-- 1. Lock down internal rate_limit_buckets table to service_role only.
-- 2. Add atomic rate-limit check-and-increment RPC function.
-- 3. Ensure ai_usage_logs supports own-row deletion alongside cascade.

revoke all on table public.rate_limit_buckets from anon, authenticated;
grant select, insert, update, delete on table public.rate_limit_buckets to service_role;

drop policy if exists "ai_usage_logs_own_delete" on public.ai_usage_logs;
create policy "ai_usage_logs_own_delete" on public.ai_usage_logs
  for delete using (auth.uid() = user_id);

create or replace function public.consume_rate_limit(
  p_bucket_key text,
  p_max_requests integer,
  p_window_seconds integer
)
returns table (allowed boolean, retry_after_seconds integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_count integer;
  v_elapsed_seconds double precision;
begin
  insert into public.rate_limit_buckets (bucket_key, window_start, request_count)
  values (p_bucket_key, v_now, 1)
  on conflict (bucket_key) do update
    set
      window_start = case
        when extract(epoch from (v_now - public.rate_limit_buckets.window_start)) >= p_window_seconds
          then v_now
        else public.rate_limit_buckets.window_start
      end,
      request_count = case
        when extract(epoch from (v_now - public.rate_limit_buckets.window_start)) >= p_window_seconds
          then 1
        else public.rate_limit_buckets.request_count + 1
      end
  returning window_start, request_count
  into v_window_start, v_count;

  if v_count > p_max_requests then
    v_elapsed_seconds := extract(epoch from (v_now - v_window_start));
    return query select false, greatest(1, ceil(p_window_seconds - v_elapsed_seconds)::integer);
    return;
  end if;

  return query select true, 0;
end;
$$;

revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;
