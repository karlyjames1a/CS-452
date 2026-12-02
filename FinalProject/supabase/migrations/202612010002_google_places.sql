begin;
-- Google response content stays in memory. Only IDs and independently written
-- activity labels/day assignments persist. Separate from the sample scheduler.
create table public.google_trip_stops (
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips(id) on delete cascade,
  place_id text not null check (place_id ~ '^[A-Za-z0-9_-]{1,255}$'),
  label text not null check (length(btrim(label)) between 1 and 120),
  day integer not null default 1 check (day between 1 and 14),
  created_at timestamptz not null default now(),
  unique(trip_id, place_id)
);
alter table public.google_trip_stops enable row level security;
revoke all on public.google_trip_stops from public, anon, authenticated;
grant select, insert, delete on public.google_trip_stops to authenticated;
create policy google_stops_owner on public.google_trip_stops for all to authenticated
  using (exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid())))
  with check (exists(select 1 from public.trips t where t.id=trip_id and t.owner_id=(select auth.uid()) and google_trip_stops.day<=t.day_count));

create table private.google_search_limits(bucket text primary key, window_start timestamptz not null, attempts integer not null);
alter table private.google_search_limits enable row level security;
revoke all on private.google_search_limits from public,anon,authenticated;
create function public.claim_google_search() returns boolean
language plpgsql security definer set search_path='' as $$
declare caller uuid:=auth.uid(); bucket_name text; period interval; cap integer; n integer;
begin
  if caller is null then raise exception 'Sign in first' using errcode='42501'; end if;
  -- All place searches and detail lookups count, including provider failures.
  for bucket_name,period,cap in select * from (values
    ('global:month',interval '32 days',4000),
    ('global:day',interval '1 day',100),
    ('user:'||caller::text||':minute',interval '1 minute',20)
  ) limits(bucket,window_size,max_calls) loop
    insert into private.google_search_limits values(bucket_name,clock_timestamp(),1)
    on conflict(bucket) do update set
      attempts=case when google_search_limits.window_start<clock_timestamp()-period then 1 else least(google_search_limits.attempts+1,cap+1) end,
      window_start=case when google_search_limits.window_start<clock_timestamp()-period then clock_timestamp() else google_search_limits.window_start end
    returning attempts into n;
    if n>cap then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public.claim_google_search() from public,anon,authenticated;
grant execute on function public.claim_google_search() to authenticated;
commit;
