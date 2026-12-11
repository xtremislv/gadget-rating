-- =====================================================================
-- Migration 005: add the "Freshness" rating criterion (6 criteria in total)
-- Run ONCE in Supabase → SQL Editor → New query → paste → Run. Safe to re-run.
-- Existing ratings keep working: Freshness stays empty until that person adds it,
-- and each person's average uses the criteria they actually scored.
-- ("Price" is now shown as "Value for Money": that's only a label in the apps;
--  the column is still called `pricing`, so no data changes.)
-- =====================================================================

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

-- Make sure the API sees the new column straight away.
notify pgrst, 'reload schema';
