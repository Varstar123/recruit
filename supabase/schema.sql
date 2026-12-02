-- Run this in the Supabase SQL Editor for the project used by this site.
create extension if not exists pgcrypto;

create table if not exists public.responses (
  id uuid primary key default gen_random_uuid(),
  participant_id uuid not null references auth.users(id) on delete cascade,
  session_id uuid not null,
  question_no integer not null check (question_no >= 0),
  username text not null check (char_length(username) between 1 and 80),
  question text not null check (char_length(question) between 1 and 1000),
  typed_text text not null default '' check (char_length(typed_text) <= 10000),
  final_answer text,
  status text not null default 'typing' check (status in ('typing', 'submitted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz,
  constraint responses_one_question_per_session unique (participant_id, session_id, question_no),
  constraint responses_submission_timestamp check (
    (status = 'typing' and submitted_at is null) or
    (status = 'submitted' and submitted_at is not null)
  )
);

alter table public.responses enable row level security;
grant select, insert, update on public.responses to authenticated;
-- The server-only admin API uses Supabase's service_role, which bypasses RLS
-- but still needs SQL table privileges to read the archive.
grant select on table public.responses to service_role;

-- Remove objects from the earlier email-based admin setup if it was already applied.
drop policy if exists "Participants and admins can read responses" on public.responses;
drop function if exists public.is_response_admin();
drop table if exists public.response_admins;
drop policy if exists "Participants can read their own responses" on public.responses;
create policy "Participants can read their own responses"
on public.responses for select to authenticated
using ((select auth.uid()) = participant_id);

drop policy if exists "Participants can create their own drafts" on public.responses;
create policy "Participants can create their own drafts"
on public.responses for insert to authenticated
with check (
  (select auth.uid()) = participant_id
  and status = 'typing'
  and final_answer is null
  and submitted_at is null
);

drop policy if exists "Participants can update an unsubmitted response" on public.responses;
create policy "Participants can update an unsubmitted response"
on public.responses for update to authenticated
using ((select auth.uid()) = participant_id and status = 'typing')
with check (
  (select auth.uid()) = participant_id
  and (status = 'typing' or (status = 'submitted' and final_answer is not null))
);

create or replace function public.set_response_timestamps()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if new.status = 'submitted' and new.submitted_at is null then
    new.submitted_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists responses_set_timestamps on public.responses;
create trigger responses_set_timestamps
before insert or update on public.responses
for each row execute function public.set_response_timestamps();

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'responses'
  ) then
    alter publication supabase_realtime add table public.responses;
  end if;
end;
$$;

-- Server-only login throttling for the code-protected admin API.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.admin_login_rate_limits (
  ip_hash text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now(),
  blocked_until timestamptz
);
revoke all on private.admin_login_rate_limits from public, anon, authenticated;

create or replace function public.consume_admin_login_attempt(p_ip_hash text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_row private.admin_login_rate_limits%rowtype;
begin
  insert into private.admin_login_rate_limits (ip_hash)
  values (p_ip_hash)
  on conflict (ip_hash) do nothing;

  select * into current_row
  from private.admin_login_rate_limits
  where ip_hash = p_ip_hash
  for update;

  if current_row.blocked_until is not null and current_row.blocked_until > now() then
    return false;
  end if;

  if current_row.window_started_at < now() - interval '15 minutes' then
    update private.admin_login_rate_limits
    set attempts = 1, window_started_at = now(), blocked_until = null
    where ip_hash = p_ip_hash;
    return true;
  end if;

  if current_row.attempts >= 8 then
    update private.admin_login_rate_limits
    set blocked_until = now() + interval '15 minutes'
    where ip_hash = p_ip_hash;
    return false;
  end if;

  update private.admin_login_rate_limits
  set attempts = attempts + 1
  where ip_hash = p_ip_hash;
  return true;
end;
$$;

create or replace function public.clear_admin_login_attempt(p_ip_hash text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.admin_login_rate_limits where ip_hash = p_ip_hash;
$$;

revoke all on function public.consume_admin_login_attempt(text) from public, anon, authenticated;
revoke all on function public.clear_admin_login_attempt(text) from public, anon, authenticated;
grant execute on function public.consume_admin_login_attempt(text) to service_role;
grant execute on function public.clear_admin_login_attempt(text) to service_role;
