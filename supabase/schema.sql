-- =====================================================================
-- Gadget Rating — Supabase schema
-- Run this once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Safe to re-run (uses IF NOT EXISTS / OR REPLACE where possible).
-- =====================================================================

-- ---------- Who may use the app ----------
-- Leave this table EMPTY to let anyone with a Google account join.
-- Add rows to restrict access:
--   insert into allowed_emails(pattern) values ('@techwiser.com');   -- a whole domain
--   insert into allowed_emails(pattern) values ('friend@gmail.com'); -- one person
create table if not exists public.allowed_emails (
  pattern text primary key check (pattern = lower(pattern))
);
alter table public.allowed_emails enable row level security;
-- (no policies: only you, from the dashboard, can read or change it)

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    not exists (select 1 from allowed_emails)
    or exists (
      select 1 from allowed_emails a
      where lower(auth.jwt() ->> 'email') = a.pattern
         or (a.pattern like '@%' and lower(auth.jwt() ->> 'email') like '%' || a.pattern)
    )
  );
$$;

-- ---------- Profiles (name + avatar from Google) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  avatar_url text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false);
$$;

drop policy if exists "members read profiles" on public.profiles;
create policy "members read profiles" on public.profiles
  for select using (public.is_member());
drop policy if exists "update own profile" on public.profiles;
create policy "update own profile" on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid() and is_admin = public.is_admin());

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, name, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();



-- ---------- Gadgets (the shared catalogue) ----------
create table if not exists public.gadgets (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 200),
  brand text not null default '',
  category text not null default '',
  price text not null default '',
  summary text not null default '',
  features text[] not null default '{}',
  images text[] not null default '{}',      -- image URLs (product site or Supabase Storage)
  video_url text,                            -- YouTube/Instagram link or uploaded clip URL
  video_caption text check (char_length(video_caption) <= 200),
  source_url text,                           -- product page link
  added_by uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- added in v2 (safe if it already exists)
alter table public.gadgets add column if not exists video_caption text check (char_length(video_caption) <= 200);

create index if not exists gadgets_created_idx on public.gadgets (created_at desc);
alter table public.gadgets enable row level security;

drop policy if exists "members read gadgets" on public.gadgets;
create policy "members read gadgets" on public.gadgets for select using (public.is_member());
drop policy if exists "members add gadgets" on public.gadgets;
create policy "members add gadgets" on public.gadgets for insert
  with check (public.is_member() and added_by = auth.uid());
drop policy if exists "members edit gadgets" on public.gadgets;
create policy "members edit gadgets" on public.gadgets for update
  using (public.is_member()) with check (public.is_member());
drop policy if exists "owner or admin deletes gadget" on public.gadgets;
create policy "owner or admin deletes gadget" on public.gadgets for delete
  using (added_by = auth.uid() or public.is_admin());

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists gadgets_touch on public.gadgets;
create trigger gadgets_touch before update on public.gadgets
  for each row execute function public.touch_updated_at();

-- ---------- Ratings (one row per person per gadget) ----------
create table if not exists public.ratings (
  gadget_id uuid not null references public.gadgets(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  aesthetics numeric(3,1) not null check (aesthetics between 0 and 10),
  visuals numeric(3,1) not null check (visuals between 0 and 10),
  pricing numeric(3,1) not null check (pricing between 0 and 10),
  relatability numeric(3,1) not null check (relatability between 0 and 10),   -- shown as "TAM"
  talking_points numeric(3,1) check (talking_points between 0 and 10),
  note text check (char_length(note) <= 500),
  updated_at timestamptz not null default now(),
  primary key (gadget_id, user_id)
);
-- added in v3 (safe if it already exists)
alter table public.ratings add column if not exists talking_points numeric(3,1) check (talking_points between 0 and 10);
alter table public.ratings enable row level security;

drop policy if exists "members read ratings" on public.ratings;
create policy "members read ratings" on public.ratings for select using (public.is_member());
drop policy if exists "rate as yourself" on public.ratings;
create policy "rate as yourself" on public.ratings for insert
  with check (public.is_member() and user_id = auth.uid());
drop policy if exists "change own rating" on public.ratings;
create policy "change own rating" on public.ratings for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "delete own rating" on public.ratings;
create policy "delete own rating" on public.ratings for delete using (user_id = auth.uid());

drop trigger if exists ratings_touch on public.ratings;
create trigger ratings_touch before update on public.ratings
  for each row execute function public.touch_updated_at();

-- ---------- Scores view (averages per gadget) ----------
drop view if exists public.gadget_scores;
create view public.gadget_scores with (security_invoker = true) as
select
  g.id as gadget_id,
  count(r.user_id)::int as rating_count,
  round(avg(r.aesthetics), 1) as aesthetics,
  round(avg(r.visuals), 1) as visuals,
  round(avg(r.pricing), 1) as pricing,
  round(avg(r.relatability), 1) as relatability,
  round(avg(r.talking_points), 1) as talking_points,
  -- each person's average uses the criteria they scored (older ratings may lack Talking Points)
  round(avg(
    (r.aesthetics + r.visuals + r.pricing + r.relatability + coalesce(r.talking_points, 0))
    / (4 + case when r.talking_points is null then 0 else 1 end)::numeric
  ), 1) as overall
from public.gadgets g
left join public.ratings r on r.gadget_id = g.id
group by g.id;
grant select on public.gadget_scores to anon, authenticated;

-- ---------- Live updates ----------
do $$ begin
  begin alter publication supabase_realtime add table public.gadgets; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.ratings; exception when duplicate_object then null; end;
end $$;

-- ---------- Storage for photos and short clips ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', true, 52428800)  -- 50 MB, the free-plan maximum
on conflict (id) do nothing;

drop policy if exists "members upload media" on storage.objects;
create policy "members upload media" on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and public.is_member() and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "delete own media" on storage.objects;
create policy "delete own media" on storage.objects for delete to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Keep-alive ping (used by /api/health) ----------
create or replace function public.ping() returns int language sql security definer set search_path = public as $$
  select count(*)::int from gadgets;
$$;
grant execute on function public.ping() to anon, authenticated;

-- ---------- Make yourself admin (after your first sign-in) ----------
-- update public.profiles set is_admin = true where id = (select id from auth.users where email = 'you@example.com');
