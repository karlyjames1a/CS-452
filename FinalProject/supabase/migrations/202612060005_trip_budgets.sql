begin;
-- User-entered per-person estimates in whole Korean won. Null means unknown;
-- zero explicitly means free. No provider price data is copied or inferred.
alter table public.google_trip_stops add column cost_won integer
  check (cost_won between 0 and 1000000000);
grant update(cost_won) on public.google_trip_stops to authenticated;

-- Separate from planner snapshots so saving an older tab cannot erase a budget.
create table public.trip_budgets (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  budget_won integer check (budget_won between 0 and 1000000000)
);
alter table public.trip_budgets enable row level security;
revoke all on public.trip_budgets from public,anon,authenticated;
grant select,insert,update,delete on public.trip_budgets to authenticated;
create policy trip_budget_owner on public.trip_budgets for all to authenticated
  using (exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())))
  with check (exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())));
commit;
