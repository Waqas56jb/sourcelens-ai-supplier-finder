-- SourceLens database. Run once in Supabase > SQL Editor. Safe to run again.
-- It creates or changes only objects whose name starts with sourcelens_.
-- Everything is prefixed sourcelens_ because the project may be shared, and
-- every policy checks the owner table, so other users of the same project
-- cannot read or write anything here.

-- 1. Who may use the app ---------------------------------------------------------
create table if not exists public.sourcelens_owner (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.sourcelens_owner enable row level security;
-- No policies on purpose: the table can only be changed from the SQL editor.

create or replace function public.sourcelens_is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.sourcelens_owner where user_id = (select auth.uid()));
$$;
revoke all on function public.sourcelens_is_owner() from public, anon;
grant execute on function public.sourcelens_is_owner() to authenticated;

-- 2. Tables -------------------------------------------------------------------
create table if not exists public.sourcelens_searches (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  image_url    text not null,              -- path inside the sourcelens_uploads bucket
  image_hash   text not null,              -- sha256 of the uploaded file
  product_name text,
  category     text,
  attributes   jsonb not null default '{}'::jsonb, -- material, colour, brand, matching terms
  keywords_en  text,
  keywords_zh  text,
  confidence   integer,
  result_count integer not null default 0,
  lowest_price numeric,                    -- USD
  status       jsonb not null default '{}'::jsonb, -- per-source outcome and notice shown in the app
  created_at   timestamptz not null default now()
);
create index if not exists sourcelens_searches_recent on public.sourcelens_searches (user_id, created_at desc);
create index if not exists sourcelens_searches_hash on public.sourcelens_searches (user_id, image_hash, created_at desc);

create table if not exists public.sourcelens_results (
  id        uuid primary key default gen_random_uuid(),
  search_id uuid not null references public.sourcelens_searches (id) on delete cascade,
  supplier  jsonb not null,
  price_min numeric,                       -- USD
  price_max numeric,                       -- USD
  moq       integer,
  position  integer not null
);
create index if not exists sourcelens_results_search on public.sourcelens_results (search_id, position);

create table if not exists public.sourcelens_saved (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  supplier_key text not null,
  supplier     jsonb not null,
  note         text,
  created_at   timestamptz not null default now(),
  unique (user_id, supplier_key)
);

create table if not exists public.sourcelens_messages (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  supplier_key  text not null,
  supplier_name text,
  supplier      jsonb,                     -- snapshot, so the listing can be reopened later
  language      text not null check (language in ('en', 'zh')),
  body          text not null,
  status        text not null default 'prepared' check (status in ('prepared', 'sending', 'sent', 'failed')),
  sent_to       text,                      -- email address, only for messages sent from the app
  sent_at       timestamptz,
  created_at    timestamptz not null default now()
);
create index if not exists sourcelens_messages_recent on public.sourcelens_messages (user_id, created_at desc);

create table if not exists public.sourcelens_usage (
  date           date primary key,
  searches       integer not null default 0, -- searches that used marketplace data
  vision_calls   integer not null default 0,
  provider_calls integer not null default 0,
  text_calls     integer not null default 0, -- message translations
  emails         integer not null default 0
);
-- Estimated cost in USD, added up from the published prices of each call
alter table public.sourcelens_usage add column if not exists ai_cost   numeric not null default 0;
alter table public.sourcelens_usage add column if not exists data_cost numeric not null default 0;

-- Result of comparing one listing photo with one uploaded photo, so it is paid for only once
create table if not exists public.sourcelens_checks (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  photo_hash  text not null,               -- sha256 of the uploaded file
  listing_key text not null,
  result      jsonb not null,              -- score, match, difference, other_colour
  created_at  timestamptz not null default now(),
  primary key (user_id, photo_hash, listing_key)
);

-- 3. Row level security -------------------------------------------------------
alter table public.sourcelens_searches enable row level security;
alter table public.sourcelens_results  enable row level security;
alter table public.sourcelens_saved    enable row level security;
alter table public.sourcelens_messages enable row level security;
alter table public.sourcelens_usage    enable row level security;
alter table public.sourcelens_checks   enable row level security;

drop policy if exists sourcelens_searches_owner on public.sourcelens_searches;
create policy sourcelens_searches_owner on public.sourcelens_searches for all to authenticated
  using ((select public.sourcelens_is_owner()) and user_id = (select auth.uid()))
  with check ((select public.sourcelens_is_owner()) and user_id = (select auth.uid()));

drop policy if exists sourcelens_results_owner on public.sourcelens_results;
create policy sourcelens_results_owner on public.sourcelens_results for all to authenticated
  using ((select public.sourcelens_is_owner()) and exists (
    select 1 from public.sourcelens_searches s where s.id = search_id and s.user_id = (select auth.uid())))
  with check ((select public.sourcelens_is_owner()) and exists (
    select 1 from public.sourcelens_searches s where s.id = search_id and s.user_id = (select auth.uid())));

drop policy if exists sourcelens_saved_owner on public.sourcelens_saved;
create policy sourcelens_saved_owner on public.sourcelens_saved for all to authenticated
  using ((select public.sourcelens_is_owner()) and user_id = (select auth.uid()))
  with check ((select public.sourcelens_is_owner()) and user_id = (select auth.uid()));

drop policy if exists sourcelens_messages_owner on public.sourcelens_messages;
create policy sourcelens_messages_owner on public.sourcelens_messages for all to authenticated
  using ((select public.sourcelens_is_owner()) and user_id = (select auth.uid()))
  with check ((select public.sourcelens_is_owner()) and user_id = (select auth.uid()));

drop policy if exists sourcelens_checks_owner on public.sourcelens_checks;
create policy sourcelens_checks_owner on public.sourcelens_checks for all to authenticated
  using ((select public.sourcelens_is_owner()) and user_id = (select auth.uid()))
  with check ((select public.sourcelens_is_owner()) and user_id = (select auth.uid()));

-- Usage is read-only for the app; it is changed only by the functions below.
drop policy if exists sourcelens_usage_owner on public.sourcelens_usage;
create policy sourcelens_usage_owner on public.sourcelens_usage for select to authenticated
  using ((select public.sourcelens_is_owner()));

grant select, insert, update, delete on public.sourcelens_searches, public.sourcelens_results,
  public.sourcelens_saved, public.sourcelens_messages, public.sourcelens_checks to authenticated;
grant select on public.sourcelens_usage to authenticated;
revoke insert, update, delete on public.sourcelens_usage from authenticated, anon;
revoke all on public.sourcelens_owner from authenticated, anon;

-- 4. Atomic daily counters ----------------------------------------------------
-- Adds p_amount to one counter for today (UTC). Returns false, and changes
-- nothing, when that would pass p_limit. Two requests at once cannot both win.
create or replace function public.sourcelens_use(p_counter text, p_amount integer, p_limit integer default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  today date := (now() at time zone 'utc')::date;
  used integer;
begin
  if not public.sourcelens_is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_counter not in ('searches', 'vision_calls', 'provider_calls', 'text_calls', 'emails') then
    raise exception 'unknown counter';
  end if;
  insert into public.sourcelens_usage (date) values (today) on conflict (date) do nothing;
  execute format('select %I from public.sourcelens_usage where date = $1 for update', p_counter) into used using today;
  if p_limit is not null and p_amount > 0 and used + p_amount > p_limit then
    return false;
  end if;
  execute format('update public.sourcelens_usage set %I = greatest(0, %I + $1) where date = $2', p_counter, p_counter)
    using p_amount, today;
  return true;
end $$;
revoke all on function public.sourcelens_use(text, integer, integer) from public, anon;
grant execute on function public.sourcelens_use(text, integer, integer) to authenticated;

-- Adds the estimated cost of finished calls to today's row.
create or replace function public.sourcelens_spend(p_ai numeric, p_data numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.sourcelens_is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.sourcelens_usage as u (date, ai_cost, data_cost)
  values ((now() at time zone 'utc')::date, greatest(0, coalesce(p_ai, 0)), greatest(0, coalesce(p_data, 0)))
  on conflict (date) do update set ai_cost = u.ai_cost + excluded.ai_cost, data_cost = u.data_cost + excluded.data_cost;
end $$;
revoke all on function public.sourcelens_spend(numeric, numeric) from public, anon;
grant execute on function public.sourcelens_spend(numeric, numeric) to authenticated;

-- 5. Private photo storage ----------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sourcelens_uploads', 'sourcelens_uploads', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- The bucket opens with a short-lived pass that only the owner can create. Requests to it are made
-- with the public key plus the pass, not with the owner's login. That keeps SourceLens independent of
-- storage policies other apps in the project attach to logged-in users: if one of those fails, every
-- logged-in storage request in the project fails with it.
create table if not exists public.sourcelens_passes (
  token_hash text primary key,
  expires_at timestamptz not null
);
alter table public.sourcelens_passes enable row level security;
revoke all on public.sourcelens_passes from authenticated, anon; -- used only by the two functions below

create or replace function public.sourcelens_photo_pass()
returns text language plpgsql security definer set search_path = '' as $$
declare
  token text := gen_random_uuid()::text || gen_random_uuid()::text;
begin
  if not public.sourcelens_is_owner() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  delete from public.sourcelens_passes where expires_at < now();
  insert into public.sourcelens_passes values (encode(sha256(convert_to(token, 'UTF8')), 'hex'), now() + interval '10 minutes');
  return token;
end $$;
revoke all on function public.sourcelens_photo_pass() from public, anon;
grant execute on function public.sourcelens_photo_pass() to authenticated;

-- Runs for every public storage request in the project, so it must be callable by anon and must never fail.
create or replace function public.sourcelens_has_pass()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  token text;
begin
  token := nullif(current_setting('request.headers', true), '')::json ->> 'x-sourcelens-pass';
  return token is not null and exists (select 1 from public.sourcelens_passes
    where token_hash = encode(sha256(convert_to(token, 'UTF8')), 'hex') and expires_at > now());
exception when others then
  return false;
end $$;
revoke all on function public.sourcelens_has_pass() from public;
grant execute on function public.sourcelens_has_pass() to anon, authenticated;

drop policy if exists sourcelens_uploads_owner on storage.objects; -- replaced by the pass
drop policy if exists sourcelens_uploads_pass on storage.objects;
create policy sourcelens_uploads_pass on storage.objects for all to anon
  using (bucket_id = 'sourcelens_uploads' and (select public.sourcelens_has_pass()))
  with check (bucket_id = 'sourcelens_uploads' and (select public.sourcelens_has_pass()));

-- 6. Add the people who may log in -----------------------------------------------
-- First create your user (Authentication > Users > Add user, tick "Auto Confirm
-- User"), then run this one line on its own with the email address. Each login sees only its own data:
--
--   insert into public.sourcelens_owner (user_id)
--   select id from auth.users where email = 'OWNER_EMAIL_HERE' on conflict do nothing;
