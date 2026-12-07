begin;
-- Null means automatic scheduling; zero keeps a stop in Needs more time.
-- Only the atomic RPC below can change day/order overrides.
alter table public.google_trip_stops
  add column planned_day integer check (planned_day between 0 and 14),
  add column stop_order integer check (stop_order between 0 and 1000),
  add constraint stop_order_pair check ((planned_day is null) = (stop_order is null));

create function public.save_trip_stop_order(target_trip uuid, placements jsonb, expected_layout jsonb, expected_days integer, expected_pace text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare t public.trips; current_layout jsonb; result jsonb; buffer integer; capacity integer;
begin
  select * into t from public.trips where id=target_trip for update;
  if t.id is null or not private.can_access_trip(target_trip) then raise exception 'Trip unavailable' using errcode='42501'; end if;
  if t.day_count is distinct from expected_days or t.pace is distinct from expected_pace then
    raise exception 'Trip settings changed. Refresh the itinerary and try again.' using errcode='40001'; end if;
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
  buffer:=case t.pace when 'Chill' then 30 when 'Packed' then 10 else 20 end;
  capacity:=case t.pace when 'Chill' then 360 when 'Packed' then 540 else 450 end;
  if exists(select 1 from jsonb_array_elements(placements) p join public.google_trip_stops s on s.id=(p->>'id')::uuid
      where (p->>'planned_day')::integer>0 group by p->>'planned_day'
      having sum(s.minutes)+(count(*)-1)*(20+buffer)>capacity) then
    raise exception 'That day is full. Move a stop elsewhere, shorten a visit, or change the trip pace.' using errcode='22023'; end if;
  update public.google_trip_stops s set planned_day=(p->>'planned_day')::integer,stop_order=(p->>'stop_order')::integer
    from jsonb_array_elements(placements) p where s.id=(p->>'id')::uuid and s.trip_id=target_trip;
  select coalesce(jsonb_agg(jsonb_build_object('id',id,'planned_day',planned_day,'stop_order',stop_order) order by id),'[]'::jsonb)
    into result from public.google_trip_stops where trip_id=target_trip;
  return result;
end $$;
revoke all on function public.save_trip_stop_order(uuid,jsonb,jsonb,integer,text) from public,anon,authenticated;
grant execute on function public.save_trip_stop_order(uuid,jsonb,jsonb,integer,text) to authenticated;
commit;
