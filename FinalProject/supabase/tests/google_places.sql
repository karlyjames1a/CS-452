begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000011'),('a0000000-0000-4000-8000-000000000012');
insert into public.trips(id,owner_id,city_id,title,day_count) values
('b0000000-0000-4000-8000-000000000011','a0000000-0000-4000-8000-000000000011','20000000-0000-4000-8000-000000000001','Google trip',3);
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000011',true);
insert into public.google_trip_stops(trip_id,place_id,label,day) values ('b0000000-0000-4000-8000-000000000011','test_ID','My history walk',2);
do $$ begin
  if (select count(*) from public.google_trip_stops) <> 1 then raise exception 'Owner cannot read stop'; end if;
  if not exists(select 1 from public.google_trip_stops s join public.categories c on c.id=s.category_id where c.slug='other') then raise exception 'Other is not the default category'; end if;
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
update public.google_trip_stops set label='Outsider edit', minutes=1;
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
  if exists(select 1 from public.google_trip_stops where label='Outsider edit') then raise exception 'Outsider edited stop'; end if;
  begin
    update public.google_trip_stops set place_id='replacement';
    raise exception 'Owner can change provider identity';
  exception when insufficient_privilege then null; end;
  begin
    update public.google_trip_stops set minutes=0;
    raise exception 'Invalid duration accepted';
  exception when check_violation then null; end;
  begin
    update public.google_trip_stops set label='   ';
    raise exception 'Blank label accepted';
  exception when check_violation then null; end;
end $$;
-- Editing still works when an old manual day exceeds a shortened trip.
update public.trips set day_count=1 where id='b0000000-0000-4000-8000-000000000011';
update public.google_trip_stops set label='My longer history walk', minutes=150;
update public.google_trip_stops set category_id=(select id from public.categories where slug='food');
do $$ begin
  if not exists(select 1 from public.google_trip_stops where label='My longer history walk' and minutes=150) then
    raise exception 'Owner cannot edit stop after shortening trip';
  end if;
  if not exists(select 1 from public.categories where slug='other' and name_en='Other') then raise exception 'Other category missing'; end if;
  if not exists(select 1 from public.google_trip_stops s join public.categories c on c.id=s.category_id where c.slug='food') then raise exception 'Owner cannot edit category'; end if;
  begin
    update public.google_trip_stops set category_id='ffffffff-ffff-4fff-8fff-ffffffffffff';
    raise exception 'Unknown category accepted';
  exception when foreign_key_violation then null; end;
end $$;
delete from public.trips where id='b0000000-0000-4000-8000-000000000011';
do $$ begin
  if exists(select 1 from public.google_trip_stops) then raise exception 'Trip delete left stops'; end if;
end $$;
reset role;
rollback;
