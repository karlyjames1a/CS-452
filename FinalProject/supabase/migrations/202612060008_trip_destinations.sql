begin;
-- User-chosen destinations are separate from destructive planner snapshots.
-- Google address components are checked live and never stored here.
create table public.trip_destinations (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  city text not null check (length(btrim(city)) between 1 and 80)
);
alter table public.trip_destinations enable row level security;
revoke all on public.trip_destinations from public,anon,authenticated;
grant select,insert,delete on public.trip_destinations to authenticated;
grant update(city) on public.trip_destinations to authenticated;
create policy trip_destinations_members on public.trip_destinations for all to authenticated
  using (private.can_access_trip(trip_id)) with check (private.can_access_trip(trip_id));
commit;
