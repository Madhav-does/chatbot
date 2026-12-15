-- Candidate AI — Role Grants Fix
-- Ensures Supabase API roles (`authenticated` and `service_role`) have schema
-- and table privileges on all `public` tables, while Row Level Security (RLS)
-- continues to isolate every user's own rows.

grant usage on schema public to anon, authenticated, service_role;

grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
grant execute on all functions in schema public to authenticated, service_role;

alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated, service_role;
alter default privileges in schema public
  grant usage, select on sequences to authenticated, service_role;
