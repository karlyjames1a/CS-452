begin;
-- Only a hash is stored. A link grants read access to one calendar, not the app.
create table private.trip_calendar_links (
  trip_id uuid primary key references public.trips(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table private.trip_calendar_links enable row level security;
revoke all on private.trip_calendar_links from public,anon,authenticated;
create function public.calendar_subscription_enabled(target_trip uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if not private.owns_trip(target_trip) then raise exception 'Only the trip owner can manage calendar links' using errcode='42501'; end if;
  return exists(select 1 from private.trip_calendar_links where trip_id=target_trip);
end $$;
create function public.manage_calendar_subscription(target_trip uuid, enabled boolean) returns text
language plpgsql security definer set search_path='' as $$
declare secret text;
begin
  perform id from public.trips where id=target_trip for update;
  if not private.owns_trip(target_trip) then raise exception 'Only the trip owner can manage calendar links' using errcode='42501'; end if;
  if enabled is null then raise exception 'Choose enabled or disabled'; end if;
  delete from private.trip_calendar_links where trip_id=target_trip;
  if not enabled then return null; end if;
  secret:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  insert into private.trip_calendar_links(trip_id,token_hash) values(target_trip,encode(sha256(convert_to(secret,'UTF8')),'hex'));
  return secret;
end $$;
create function public.read_trip_calendar(secret text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if secret is null or secret !~ '^[0-9a-f]{64}$' then return null; end if;
  select trip_id into target from private.trip_calendar_links where token_hash=encode(sha256(convert_to(secret,'UTF8')),'hex');
  if target is null then return null; end if;
  return (select jsonb_build_object('trip',jsonb_build_object('id',t.id,'title',t.title,'days',t.day_count,'start',coalesce(t.start_date::text,''),'pace',t.pace,'selected','[]'::jsonb),
    'places',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'place_id',s.place_id,'minutes',s.minutes,'cost_won',s.cost_won,'planned_day',s.planned_day,'stop_order',s.stop_order) order by s.created_at,s.id)
      from public.google_trip_stops s where s.trip_id=t.id),'[]'::jsonb)) from public.trips t where t.id=target);
end $$;
revoke all on function public.calendar_subscription_enabled(uuid),public.manage_calendar_subscription(uuid,boolean),public.read_trip_calendar(text) from public,anon,authenticated;
grant execute on function public.calendar_subscription_enabled(uuid),public.manage_calendar_subscription(uuid,boolean) to authenticated;
grant execute on function public.read_trip_calendar(text) to anon;
commit;
