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

-- ---------- Edit history (who changed what, with restore) ----------
create table if not exists public.gadget_history (
  id bigint generated always as identity primary key,
  gadget_id uuid not null,                 -- no FK: history outlives deleted gadgets
  action text not null check (action in ('insert', 'update', 'delete', 'restore')),
  changed_by uuid references public.profiles(id) on delete set null,
  changed_at timestamptz not null default now(),
  old_data jsonb,                          -- row before (update/delete); for delete also has "ratings"
  new_data jsonb                           -- row after (insert/update/restore)
);
create index if not exists gadget_history_gadget_idx on public.gadget_history (gadget_id, changed_at desc);
create index if not exists gadget_history_deleted_idx on public.gadget_history (changed_at desc) where action = 'delete';
alter table public.gadget_history enable row level security;

-- Members can read history. Nobody can write it directly: only the triggers below can.
drop policy if exists "members read history" on public.gadget_history;
create policy "members read history" on public.gadget_history for select using (public.is_member());

-- Set by restore_gadget() so the triggers log a 'restore' instead of insert/update.
create or replace function public.log_gadget_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  is_restore boolean := coalesce(current_setting('gadget.restoring', true), '') = 'on';
  strip text[] := array['updated_at', 'created_at'];
begin
  if tg_op = 'INSERT' then
    insert into gadget_history (gadget_id, action, changed_by, new_data)
    values (new.id, case when is_restore then 'restore' else 'insert' end, auth.uid(), to_jsonb(new));
    return new;
  elsif tg_op = 'UPDATE' then
    -- ignore saves that changed nothing but the timestamp
    if (to_jsonb(old) - strip) = (to_jsonb(new) - strip) then return new; end if;
    insert into gadget_history (gadget_id, action, changed_by, old_data, new_data)
    values (new.id, case when is_restore then 'restore' else 'update' end, auth.uid(), to_jsonb(old), to_jsonb(new));
    return new;
  else -- DELETE (runs BEFORE delete, while the ratings still exist)
    insert into gadget_history (gadget_id, action, changed_by, old_data)
    values (old.id, 'delete', auth.uid(),
      to_jsonb(old) || jsonb_build_object('ratings',
        coalesce((select jsonb_agg(to_jsonb(r)) from ratings r where r.gadget_id = old.id), '[]'::jsonb)));
    return old;
  end if;
end $$;

drop trigger if exists gadgets_history_ins_upd on public.gadgets;
create trigger gadgets_history_ins_upd after insert or update on public.gadgets
  for each row execute function public.log_gadget_change();
drop trigger if exists gadgets_history_del on public.gadgets;
create trigger gadgets_history_del before delete on public.gadgets
  for each row execute function public.log_gadget_change();

-- Restore a gadget to the state saved in one history entry.
--  • 'delete' entry  → brings the gadget back with its ratings (admin or the person who added it)
--  • any other entry → puts the details back as they were (any member, like a normal edit)
create or replace function public.restore_gadget(p_history_id bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  h gadget_history;
  snap jsonb;
  g gadgets;
begin
  if not is_member() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into h from gadget_history where id = p_history_id;
  if not found then raise exception 'History entry not found'; end if;

  snap := case when h.action = 'delete' then h.old_data
               when h.action = 'update' then h.old_data   -- "undo this edit"
               else h.new_data end;
  g := jsonb_populate_record(null::gadgets, snap - 'ratings');

  perform set_config('gadget.restoring', 'on', true);

  if h.action = 'delete' then
    if not (is_admin() or (snap ->> 'added_by')::uuid = auth.uid()) then
      raise exception 'Only an admin or the person who added it can restore a deleted gadget' using errcode = '42501';
    end if;
    if exists (select 1 from gadgets where id = g.id) then
      raise exception 'This gadget is already back on the board';
    end if;
    insert into gadgets select g.*;
    insert into ratings
      select * from jsonb_populate_recordset(null::ratings, coalesce(snap -> 'ratings', '[]'::jsonb))
      where user_id in (select id from profiles)
    on conflict do nothing;
  else
    if not exists (select 1 from gadgets where id = g.id) then
      raise exception 'This gadget was deleted. Restore it from "Recently deleted" first.';
    end if;
    update gadgets set
      name = g.name, brand = g.brand, category = g.category, price = g.price, summary = g.summary,
      features = g.features, images = g.images, video_url = g.video_url, video_caption = g.video_caption,
      source_url = g.source_url
    where id = g.id;
  end if;

  perform set_config('gadget.restoring', 'off', true);
  return g.id;
end $$;

revoke all on function public.restore_gadget(bigint) from public;
grant execute on function public.restore_gadget(bigint) to authenticated;


-- ---------- Several reference videos per gadget (v5) ----------
alter table public.gadgets add column if not exists videos jsonb not null default '[]'::jsonb;

do $$ begin
  alter table public.gadgets add constraint gadgets_videos_is_list
    check (jsonb_typeof(videos) = 'array' and jsonb_array_length(videos) <= 12);
exception when duplicate_object then null; end $$;

-- Move existing single videos into the list.
update public.gadgets
set videos = jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('url', video_url, 'caption', video_caption)))
where video_url is not null and jsonb_array_length(videos) = 0;

-- Keep the list and the old single-video columns in step, whichever one a client writes.
create or replace function public.sync_gadget_videos() returns trigger
language plpgsql as $$
begin
  if new.videos is null then new.videos := '[]'::jsonb; end if;

  if tg_op = 'UPDATE' and new.videos is not distinct from old.videos
     and (new.video_url is distinct from old.video_url or new.video_caption is distinct from old.video_caption) then
    -- An older app changed the single video: apply that to the first item of the list.
    if new.video_url is null then
      new.videos := coalesce((select jsonb_agg(v order by i) from jsonb_array_elements(old.videos) with ordinality as t(v, i) where i > 1), '[]'::jsonb);
    elsif jsonb_array_length(old.videos) = 0 then
      new.videos := jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('url', new.video_url, 'caption', new.video_caption)));
    else
      new.videos := jsonb_set(old.videos, '{0}', jsonb_strip_nulls(jsonb_build_object('url', new.video_url, 'caption', new.video_caption)));
    end if;
  elsif tg_op = 'INSERT' and jsonb_array_length(new.videos) = 0 and new.video_url is not null then
    new.videos := jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('url', new.video_url, 'caption', new.video_caption)));
  end if;

  -- The old columns always show the first video.
  new.video_url := nullif(new.videos -> 0 ->> 'url', '');
  new.video_caption := nullif(new.videos -> 0 ->> 'caption', '');
  return new;
end $$;

drop trigger if exists gadgets_sync_videos on public.gadgets;
create trigger gadgets_sync_videos before insert or update on public.gadgets
  for each row execute function public.sync_gadget_videos();

-- Restoring from edit history now brings back the whole video list too.
create or replace function public.restore_gadget(p_history_id bigint) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  h gadget_history;
  snap jsonb;
  g gadgets;
begin
  if not is_member() then raise exception 'Not allowed' using errcode = '42501'; end if;
  select * into h from gadget_history where id = p_history_id;
  if not found then raise exception 'History entry not found'; end if;

  snap := case when h.action in ('delete', 'update') then h.old_data else h.new_data end;
  g := jsonb_populate_record(null::gadgets, snap - 'ratings');
  -- versions saved before the video list existed: rebuild it from the single video
  if g.videos is null then
    g.videos := case when g.video_url is not null
      then jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('url', g.video_url, 'caption', g.video_caption)))
      else '[]'::jsonb end;
  end if;

  perform set_config('gadget.restoring', 'on', true);

  if h.action = 'delete' then
    if not (is_admin() or (snap ->> 'added_by')::uuid = auth.uid()) then
      raise exception 'Only an admin or the person who added it can restore a deleted gadget' using errcode = '42501';
    end if;
    if exists (select 1 from gadgets where id = g.id) then
      raise exception 'This gadget is already back on the board';
    end if;
    insert into gadgets select g.*;
    insert into ratings
      select * from jsonb_populate_recordset(null::ratings, coalesce(snap -> 'ratings', '[]'::jsonb))
      where user_id in (select id from profiles)
    on conflict do nothing;
  else
    if not exists (select 1 from gadgets where id = g.id) then
      raise exception 'This gadget was deleted. Restore it from "Recently deleted" first.';
    end if;
    update gadgets set
      name = g.name, brand = g.brand, category = g.category, price = g.price, summary = g.summary,
      features = g.features, images = g.images, videos = g.videos,
      source_url = g.source_url
    where id = g.id;
  end if;

  perform set_config('gadget.restoring', 'off', true);
  return g.id;
end $$;

revoke all on function public.restore_gadget(bigint) from public;
grant execute on function public.restore_gadget(bigint) to authenticated;

-- ---------- Freshness criterion + 6-criteria averages (v6) ----------
alter table public.ratings
  add column if not exists freshness numeric(3,1)
  check (freshness between 0 and 10);

-- The averages view gains a freshness column, so it is rebuilt.
drop view if exists public.gadget_scores;
create view public.gadget_scores with (security_invoker = true) as
select
  g.id as gadget_id,
  count(r.user_id)::int as rating_count,
  round(avg(r.aesthetics), 1) as aesthetics,
  round(avg(r.visuals), 1) as visuals,
  round(avg(r.pricing), 1) as pricing,             -- shown as "Value for Money"
  round(avg(r.relatability), 1) as relatability,   -- shown as "TAM"
  round(avg(r.talking_points), 1) as talking_points,
  round(avg(r.freshness), 1) as freshness,
  -- each person's average uses the criteria they scored (older ratings may lack the newer ones)
  round(avg(
    (r.aesthetics + r.visuals + r.pricing + r.relatability
      + coalesce(r.talking_points, 0) + coalesce(r.freshness, 0))
    / (4 + (r.talking_points is not null)::int + (r.freshness is not null)::int)::numeric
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

-- Make sure the API sees all changes straight away.
notify pgrst, 'reload schema';
