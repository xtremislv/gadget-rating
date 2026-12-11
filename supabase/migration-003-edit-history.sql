-- =====================================================================
-- Migration 003: edit history + restore
-- Run ONCE in Supabase → SQL Editor → New query → paste → Run. Safe to re-run.
--
-- Every add / edit / delete of a gadget is recorded automatically (by the database,
-- so it can't be skipped or faked by an app): who did it, when, and the before/after.
-- Deleting a gadget also snapshots its ratings so it can be restored with them.
-- =====================================================================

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

-- History of gadgets that existed before this migration starts from now.

-- Make sure the API sees the change straight away.
notify pgrst, 'reload schema';
