begin;
-- User-written activity labels and visit durations; no provider content.
alter table public.google_trip_stops add column minutes integer not null default 90
  check (minutes between 1 and 540);
grant update(label, minutes) on public.google_trip_stops to authenticated;
-- Legacy day assignments may exceed a shortened trip. They no longer drive
-- scheduling and must not prevent owners from editing their activity.
create policy google_stops_edit_owner on public.google_trip_stops for update to authenticated
  using (exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())))
  with check (exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())));
commit;
