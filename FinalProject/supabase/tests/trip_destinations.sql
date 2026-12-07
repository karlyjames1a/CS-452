begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000081'),('a0000000-0000-4000-8000-000000000082'),('a0000000-0000-4000-8000-000000000083');
insert into public.trips(id,owner_id,city_id,title,day_count,pace) values ('b0000000-0000-4000-8000-000000000081','a0000000-0000-4000-8000-000000000081','20000000-0000-4000-8000-000000000001','Destination test',2,'Balanced');
insert into public.trip_members(trip_id,user_id,role) values ('b0000000-0000-4000-8000-000000000081','a0000000-0000-4000-8000-000000000082','editor');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000081',true);
insert into public.trip_destinations values ('b0000000-0000-4000-8000-000000000081','Jeonju');
do $$ begin
  begin
    update public.trip_destinations set city=' ';
    raise exception 'Empty city accepted';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000082',true);
update public.trip_destinations set city='전주' where trip_id='b0000000-0000-4000-8000-000000000081';
do $$ begin
  if (select city from public.trip_destinations where trip_id='b0000000-0000-4000-8000-000000000081') is distinct from '전주' then raise exception 'Editor destination update failed'; end if;
  begin
    update public.trip_destinations set trip_id='b0000000-0000-4000-8000-000000000081';
    raise exception 'Primary key update allowed';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000083',true);
do $$ begin
  if exists(select 1 from public.trip_destinations) then raise exception 'Outsider read destination'; end if;
  update public.trip_destinations set city='Busan';
  if found then raise exception 'Outsider updated destination'; end if;
end $$;
reset role;
delete from public.trips where id='b0000000-0000-4000-8000-000000000081';
do $$ begin
  if exists(select 1 from public.trip_destinations where trip_id='b0000000-0000-4000-8000-000000000081') then raise exception 'Destination not cascaded'; end if;
end $$;
rollback;
