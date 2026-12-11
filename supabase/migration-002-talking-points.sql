-- =====================================================================
-- Migration 002: add the "Talking Points" rating criterion
-- Run ONCE in Supabase → SQL Editor → New query → paste → Run.
-- Safe to re-run. Existing ratings keep working: their Talking Points stays
-- empty until that person rates it, and their average uses the criteria they did score.
-- =====================================================================

alter table public.ratings
  add column if not exists talking_points numeric(3,1)
  check (talking_points between 0 and 10);

-- The averages view gains a talking_points column, so it is rebuilt
-- (skipped if a newer migration already built a view that includes it).
do $mig$ begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'gadget_scores' and column_name = 'talking_points') then
    execute $v$drop view if exists public.gadget_scores;
create view public.gadget_scores with (security_invoker = true) as
select
  g.id as gadget_id,
  count(r.user_id)::int as rating_count,
  round(avg(r.aesthetics), 1) as aesthetics,
  round(avg(r.visuals), 1) as visuals,
  round(avg(r.pricing), 1) as pricing,
  round(avg(r.relatability), 1) as relatability,
  round(avg(r.talking_points), 1) as talking_points,
  round(avg(
    (r.aesthetics + r.visuals + r.pricing + r.relatability + coalesce(r.talking_points, 0))
    / (4 + case when r.talking_points is null then 0 else 1 end)::numeric
  ), 1) as overall
from public.gadgets g
left join public.ratings r on r.gadget_id = g.id
group by g.id;$v$;
  end if;
end $mig$;

grant select on public.gadget_scores to anon, authenticated;

-- Make sure the API sees the change straight away.
notify pgrst, 'reload schema';
