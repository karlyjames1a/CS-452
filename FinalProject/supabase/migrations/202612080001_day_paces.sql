begin;
-- Daily overrides stay outside the legacy destructive snapshot API.
create table public.trip_day_paces (
  trip_id uuid not null references public.trips(id) on delete cascade,
  day integer not null check (day between 1 and 14),
  pace text not null check (pace in ('Chill','Balanced','Packed')),
  primary key(trip_id,day)
);
alter table public.trip_day_paces enable row level security;
revoke all on public.trip_day_paces from public,anon,authenticated;
grant select on public.trip_day_paces to authenticated;
create policy day_paces_members_read on public.trip_day_paces for select to authenticated using(private.can_access_trip(trip_id));
create function public.save_trip_day_pace(target_trip uuid,target_day integer,new_pace text,expected_pace text,expected_days integer)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.trips; old_pace text; result jsonb;
begin
  select * into t from public.trips where id=target_trip for update;
  if t.id is null or not private.can_access_trip(target_trip) then raise exception 'Trip unavailable' using errcode='42501'; end if;
  if t.day_count is distinct from expected_days then raise exception 'Trip length changed. Refresh the trip.' using errcode='40001'; end if;
  if target_day is null or target_day not between 1 and t.day_count or new_pace is null or new_pace not in ('Chill','Balanced','Packed') then
    raise exception 'Invalid day pace' using errcode='22023'; end if;
  select pace into old_pace from public.trip_day_paces where trip_id=target_trip and day=target_day;
  if coalesce(old_pace,t.pace) is distinct from expected_pace then raise exception 'Day pace changed. Refresh the trip.' using errcode='40001'; end if;
  insert into public.trip_day_paces values(target_trip,target_day,new_pace)
    on conflict(trip_id,day) do update set pace=excluded.pace;
  update public.itineraries set needs_review=true where trip_id=target_trip;
  select coalesce(jsonb_object_agg(day::text,pace),'{}'::jsonb) into result from public.trip_day_paces where trip_id=target_trip;
  return result;
end $$;
revoke all on function public.save_trip_day_pace(uuid,integer,text,text,integer) from public,anon,authenticated;
grant execute on function public.save_trip_day_pace(uuid,integer,text,text,integer) to authenticated;
-- Keep old callers working only while there are no overrides. Updated clients
-- supply the complete map so a collaborator's changes cannot be overwritten.
drop function public.save_trip_stop_order(uuid,jsonb,jsonb,integer,text);
create function public.save_trip_stop_order(target_trip uuid, placements jsonb, expected_layout jsonb, expected_days integer, expected_pace text, expected_day_paces jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.trips; current_layout jsonb; current_paces jsonb; result jsonb; buffer integer; capacity integer;
begin
  select * into t from public.trips where id=target_trip for update;
  if t.id is null or not private.can_access_trip(target_trip) then raise exception 'Trip unavailable' using errcode='42501'; end if;
  if t.day_count is distinct from expected_days or t.pace is distinct from expected_pace then
    raise exception 'Trip settings changed. Refresh the itinerary and try again.' using errcode='40001'; end if;
  select coalesce(jsonb_object_agg(day::text,pace),'{}'::jsonb) into current_paces from public.trip_day_paces where trip_id=target_trip;
  if current_paces is distinct from expected_day_paces then
    raise exception 'Day pace changed. Refresh the itinerary and try again.' using errcode='40001'; end if;
  perform id from public.google_trip_stops where trip_id=target_trip order by id for update;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'planned_day',planned_day,'stop_order',stop_order,'minutes',minutes) order by id),'[]'::jsonb)
    into current_layout from public.google_trip_stops where trip_id=target_trip;
  if current_layout is distinct from expected_layout then raise exception 'Stops changed. Refresh the itinerary and try again.' using errcode='40001'; end if;
  if jsonb_typeof(placements) is distinct from 'array' then raise exception 'Invalid stop order' using errcode='22023'; end if;
  if jsonb_array_length(placements)<>jsonb_array_length(current_layout) or jsonb_array_length(placements)>1000 or pg_column_size(placements)>200000 then
    raise exception 'Invalid stop order' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(placements) p where
      jsonb_typeof(p) is distinct from 'object'
      or not exists(select 1 from public.google_trip_stops s where s.id=(p->>'id')::uuid and s.trip_id=target_trip)
      or ((p->>'planned_day') is null) <> ((p->>'stop_order') is null)
      or (p->>'planned_day')::integer not between 0 and t.day_count
      or (p->>'stop_order')::integer not between 0 and 1000)
    or (select count(distinct (p->>'id')::uuid) from jsonb_array_elements(placements) p)<>jsonb_array_length(placements)
    or exists(select 1 from jsonb_array_elements(placements) p where p->>'planned_day' is not null group by (p->>'planned_day')::integer,(p->>'stop_order')::integer having count(*)>1) then
    raise exception 'Invalid stop order' using errcode='22023'; end if;
  if exists(select 1 from jsonb_array_elements(placements) p
      join public.google_trip_stops s on s.id=(p->>'id')::uuid
      left join public.trip_day_paces d on d.trip_id=target_trip and d.day=(p->>'planned_day')::integer
      where (p->>'planned_day')::integer>0
      group by p->>'planned_day',coalesce(d.pace,t.pace)
      having sum(s.minutes)+(count(*)-1)*(20+case coalesce(d.pace,t.pace) when 'Chill' then 30 when 'Packed' then 10 else 20 end)
        > case coalesce(d.pace,t.pace) when 'Chill' then 360 when 'Packed' then 540 else 450 end) then
    raise exception 'That day is full. Move a stop elsewhere, shorten a visit, or change the day pace.' using errcode='22023'; end if;
  update public.google_trip_stops s set planned_day=(p->>'planned_day')::integer,stop_order=(p->>'stop_order')::integer
    from jsonb_array_elements(placements) p where s.id=(p->>'id')::uuid and s.trip_id=target_trip;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'planned_day',planned_day,'stop_order',stop_order) order by id),'[]'::jsonb)
    into result from public.google_trip_stops where trip_id=target_trip;
  return result;
end $$;
revoke all on function public.save_trip_stop_order(uuid,jsonb,jsonb,integer,text,jsonb) from public,anon,authenticated;
grant execute on function public.save_trip_stop_order(uuid,jsonb,jsonb,integer,text,jsonb) to authenticated;
create or replace function public.read_trip_calendar(secret text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
  if secret is null or secret !~ '^[0-9a-f]{64}$' then return null; end if;
  select trip_id into target from private.trip_calendar_links where token_hash=encode(sha256(convert_to(secret,'UTF8')),'hex');
  if target is null then return null; end if;
  return (select jsonb_build_object('trip',jsonb_build_object('id',t.id,'title',t.title,'days',t.day_count,'start',coalesce(t.start_date::text,''),'pace',t.pace,'dayPaces',coalesce((select jsonb_object_agg(day::text,pace) from public.trip_day_paces where trip_id=t.id),'{}'::jsonb),'selected','[]'::jsonb),
    'places',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'label',s.label,'place_id',s.place_id,'minutes',s.minutes,'cost_won',s.cost_won,'planned_day',s.planned_day,'stop_order',s.stop_order) order by s.created_at,s.id)
      from public.google_trip_stops s where s.trip_id=t.id),'[]'::jsonb)) from public.trips t where t.id=target);
end $$;
commit;
