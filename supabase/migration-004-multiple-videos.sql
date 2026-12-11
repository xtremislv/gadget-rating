-- =====================================================================
-- Migration 004: several reference videos per gadget
-- Run ONCE in Supabase → SQL Editor → New query → paste → Run. Safe to re-run.
--
-- Videos are stored as a list: [{ "url": "...", "caption": "..." }, ...] (max 12).
-- Existing single videos are moved into the list. The old video_url / video_caption
-- columns stay and always mirror the FIRST video, so phones still running an older
-- version of the app keep working (and their edits flow into the list).
-- =====================================================================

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

-- Make sure the API sees the change straight away.
notify pgrst, 'reload schema';
