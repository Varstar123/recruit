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

create table if not exists public.response_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.responses enable row level security;
alter table public.response_admins enable row level security;
revoke all on public.response_admins from anon, authenticated;
grant select, insert, update on public.responses to authenticated;

create or replace function public.is_response_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.response_admins
    where user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_response_admin() from public, anon;
grant execute on function public.is_response_admin() to authenticated;

drop policy if exists "Participants and admins can read responses" on public.responses;
create policy "Participants and admins can read responses"
on public.responses for select to authenticated
using ((select auth.uid()) = participant_id or (select public.is_response_admin()));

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
