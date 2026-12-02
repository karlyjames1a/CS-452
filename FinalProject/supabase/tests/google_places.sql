begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000011'),('a0000000-0000-4000-8000-000000000012');
insert into public.trips(id,owner_id,city_id,title,day_count) values
('b0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000001','Google trip',3);
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000011',true);
insert into public.google_trip_stops(trip_id,place_id,label,day) values ('b0000000-0000-4000-8000-000000000011','test_ID','My history walk',2);
do $$ begin
  if (select count(*) from public.google_trip_stops) <> 1 then raise exception 'Owner cannot read stop'; end if;
  begin
    insert into public.google_trip_stops(trip_id,place_id,label,day) values ('b0000000-0000-4000-8000-000000000011','outside','Wrong day',4);
    raise exception 'Accepted day outside trip';
  exception when insufficient_privilege then null; end;
  for i in 1..20 loop
    if not public.claim_google_search() then raise exception 'Quota blocked too early'; end if;
  end loop;
  if public.claim_google_search() then raise exception 'Quota not enforced'; end if;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000012',true);
do $$ begin
  if exists(select 1 from public.google_trip_stops) then raise exception 'Outsider can read stop'; end if;
  begin
    insert into public.google_trip_stops(trip_id,place_id,label) values ('b0000000-0000-4000-8000-000000000011','other','Unauthorized');
    raise exception 'Outsider can insert';
  exception when insufficient_privilege then null; end;
end $$;
delete from public.google_trip_stops;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000011',true);
do $$ begin
  if (select count(*) from public.google_trip_stops) <> 1 then raise exception 'Outsider deleted stop'; end if;
end $$;
delete from public.trips where id='b0000000-0000-4000-8000-000000000011';
do $$ begin
  if exists(select 1 from public.google_trip_stops) then raise exception 'Trip delete left stops'; end if;
end $$;
reset role;
rollback;
