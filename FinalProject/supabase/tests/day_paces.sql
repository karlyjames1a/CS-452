begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000081'),('a0000000-0000-4000-8000-000000000082'),('a0000000-0000-4000-8000-000000000083');
insert into public.trips(id,owner_id,city_id,title,day_count,pace) values
 ('b0000000-0000-4000-8000-000000000081','a0000000-0000-4000-8000-000000000081','20000000-0000-4000-8000-000000000001','Daily pace',2,'Balanced');
insert into public.trip_members(trip_id,user_id,role) values ('b0000000-0000-4000-8000-000000000081','a0000000-0000-4000-8000-000000000082','editor');
insert into public.google_trip_stops(id,trip_id,place_id,label) select
 ('c0000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'b0000000-0000-4000-8000-000000000081','daily_'||i,'Visit '||i from generate_series(81,84) i;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000081',true);
select public.save_trip_day_pace('b0000000-0000-4000-8000-000000000081',1,'Chill','Balanced',2);
do $$ begin
  begin
    perform public.save_trip_day_pace('b0000000-0000-4000-8000-000000000081',1,'Packed','Balanced',2);
    raise exception 'Stale daily pace accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.save_trip_day_pace('b0000000-0000-4000-8000-000000000081',3,'Packed','Balanced',2);
    raise exception 'Outside day accepted';
  exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000082',true);
select public.save_trip_day_pace('b0000000-0000-4000-8000-000000000081',2,'Packed','Balanced',2);
do $$ declare layout jsonb; placements jsonb; begin
  select jsonb_agg(jsonb_build_object('id',id,'planned_day',planned_day,'stop_order',stop_order,'minutes',minutes) order by id),
    jsonb_agg(jsonb_build_object('id',id,'planned_day',1,'stop_order',n-1) order by id)
    into layout,placements from (select *,row_number() over(order by id) n from public.google_trip_stops where trip_id='b0000000-0000-4000-8000-000000000081') s;
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000081',placements,layout,2,'Balanced');
    raise exception 'Stale daily settings accepted';
  exception when serialization_failure then null; end;
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000081',placements,layout,2,'Balanced','{"1":"Chill","2":"Packed"}');
    raise exception 'Chill day overflow accepted';
  exception when invalid_parameter_value then null; end;
  select jsonb_agg(jsonb_set(p,'{planned_day}','2')) into placements from jsonb_array_elements(placements) p;
  perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000081',placements,layout,2,'Balanced','{"1":"Chill","2":"Packed"}');
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000083',true);
do $$ begin
  if exists(select 1 from public.trip_day_paces) then raise exception 'Outsider read daily paces'; end if;
  begin
    perform public.save_trip_day_pace('b0000000-0000-4000-8000-000000000081',1,'Packed','Chill',2);
    raise exception 'Outsider changed daily pace';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
