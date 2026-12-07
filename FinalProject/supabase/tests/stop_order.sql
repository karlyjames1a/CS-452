begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000091'),('a0000000-0000-4000-8000-000000000092'),('a0000000-0000-4000-8000-000000000093');
insert into public.trips(id,owner_id,city_id,title,day_count,pace) values
 ('b0000000-0000-4000-8000-000000000091','a0000000-0000-4000-8000-000000000091','20000000-0000-4000-8000-000000000001','Custom order',2,'Balanced');
insert into public.trip_members(trip_id,user_id,role) values ('b0000000-0000-4000-8000-000000000091','a0000000-0000-4000-8000-000000000092','editor');
insert into public.google_trip_stops(id,trip_id,place_id,label) select
 ('c0000000-0000-4000-8000-'||lpad(i::text,12,'0'))::uuid,'b0000000-0000-4000-8000-000000000091','order_'||i,'Visit '||i from generate_series(91,94) i;
create function pg_temp.layout() returns jsonb language sql as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'planned_day',planned_day,'stop_order',stop_order,'minutes',minutes) order by id),'[]'::jsonb)
 from public.google_trip_stops where trip_id='b0000000-0000-4000-8000-000000000091'
$$;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000091',true);
do $$ declare original jsonb:=pg_temp.layout(); p jsonb; begin
  select jsonb_agg(jsonb_build_object('id',x->>'id','planned_day',case when n=4 then 0 when n=2 then 2 else 1 end,'stop_order',case when n=1 then 1 else 0 end))
    into p from jsonb_array_elements(original) with ordinality a(x,n);
  perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091',p,original,2,'Balanced');
  if (select planned_day from public.google_trip_stops where place_id='order_92')<>2 then raise exception 'Owner move failed'; end if;
  if (select stop_order from public.google_trip_stops where place_id='order_91')<>1 then raise exception 'Owner reorder failed'; end if;
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091',p,original,2,'Balanced');
    raise exception 'Stale layout accepted';
  exception when serialization_failure then null; end;
  begin
    update public.google_trip_stops set planned_day=1;
    raise exception 'Direct layout update allowed';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000092',true);
do $$ declare before jsonb:=pg_temp.layout(); p jsonb; begin
  select jsonb_agg(jsonb_build_object('id',x->>'id','planned_day',1,'stop_order',n-1)) into p from jsonb_array_elements(before) with ordinality a(x,n);
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091',p,before,2,'Balanced');
    raise exception 'Overfull day accepted';
  exception when invalid_parameter_value then null; end;
  if pg_temp.layout()<>before then raise exception 'Failed move partially committed'; end if;
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091',jsonb_set(p,'{3,id}',to_jsonb(upper(before->0->>'id'))),before,2,'Balanced');
    raise exception 'Duplicate identity accepted';
  exception when invalid_parameter_value then null; end;

  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091','[]',before,2,'Balanced');
    raise exception 'Missing stops accepted';
  exception when invalid_parameter_value then null; end;
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091',p,before,1,'Balanced');
    raise exception 'Stale trip settings accepted';
  exception when serialization_failure then null; end;
  select jsonb_agg(jsonb_build_object('id',x->>'id','planned_day',3,'stop_order',n-1)) into p from jsonb_array_elements(before) with ordinality a(x,n);
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091',p,before,2,'Balanced');
    raise exception 'Outside day accepted';
  exception when invalid_parameter_value then null; end;
  select jsonb_agg(jsonb_build_object('id',x->>'id','planned_day',null,'stop_order',null)) into p from jsonb_array_elements(before) x;
  perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091',p,before,2,'Balanced');
  if exists(select 1 from public.google_trip_stops where planned_day is not null or stop_order is not null) then raise exception 'Editor reset failed'; end if;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000093',true);
do $$ begin
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091','[]','[]',2,'Balanced');
    raise exception 'Outsider reordered trip';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000091',true);
select public.remove_trip_member('b0000000-0000-4000-8000-000000000091','a0000000-0000-4000-8000-000000000092');
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000092',true);
do $$ begin
  begin
    perform public.save_trip_stop_order('b0000000-0000-4000-8000-000000000091','[]','[]',2,'Balanced');
    raise exception 'Removed editor reordered trip';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
