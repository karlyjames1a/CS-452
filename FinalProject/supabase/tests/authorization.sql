-- Run AFTER both migrations and seed.sql, as postgres. Test fixtures roll back.
begin;
insert into auth.users(id) values
 ('a0000000-0000-4000-8000-000000000001'),
 ('a0000000-0000-4000-8000-000000000002'),
 ('a0000000-0000-4000-8000-000000000003');
update public.profiles set username = case id
 when 'a0000000-0000-4000-8000-000000000001'::uuid then 'migration_owner'
 when 'a0000000-0000-4000-8000-000000000002'::uuid then 'migration_editor'
 else 'migration_outsider' end
where id in ('a0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000003');
insert into public.trips(id,owner_id,city_id,title,day_count) values
 ('b0000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','Owner trip',3),
 ('b0000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001','Other trip',3);
insert into public.trip_locations(id,trip_id,location_id,added_by) values
 ('c0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001'),
 ('c0000000-0000-4000-8000-000000000002','b0000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000003');
insert into public.itineraries(id,trip_id,input_revision,input_snapshot,generation_method) values
 ('d0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001',1,'{}','fixture');
insert into public.itinerary_days(id,itinerary_id,trip_id,day_number) values
 ('e0000000-0000-4000-8000-000000000001','d0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001',1);
do $$ begin
  begin
    insert into public.itinerary_items(itinerary_day_id,trip_id,trip_location_id,position,start_time,duration) values
    ('e0000000-0000-4000-8000-000000000001','b0000000-0000-4000-8000-000000000001','c0000000-0000-4000-8000-000000000002',1,'09:00',60);
    raise exception 'FAIL: cross-trip stop was accepted';
  exception when foreign_key_violation then null; end;
end $$;

set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
insert into public.wishlist_items(location_id) values ('40000000-0000-4000-8000-000000000001') on conflict do nothing;
select public.invite_to_trip('b0000000-0000-4000-8000-000000000001','MIGRATION_EDITOR');
do $$ begin
  if (select count(*) from public.trip_invitations where trip_id = 'b0000000-0000-4000-8000-000000000001') <> 1 then raise exception 'FAIL: invitation not created'; end if;
  if not (public.invite_to_trip('b0000000-0000-4000-8000-000000000001','migration_editor') ? 'error') then raise exception 'FAIL: duplicate pending invite'; end if;
end $$;
select set_config('test.invitation_id', (select id::text from public.trip_invitations where trip_id = 'b0000000-0000-4000-8000-000000000001'),true);

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000003',true);
do $$ begin
  if exists(select 1 from public.trips where id = 'b0000000-0000-4000-8000-000000000001') then raise exception 'FAIL: outsider reads trip'; end if;
  if exists(select 1 from public.wishlist_items) then raise exception 'FAIL: outsider reads wishlist'; end if;
  if exists(select 1 from public.profiles where username = 'migration_owner') then raise exception 'FAIL: profile enumeration'; end if;
  begin
    perform public.respond_to_invitation(current_setting('test.invitation_id')::uuid,true);
    raise exception 'FAIL: outsider accepted invitation';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000002',true);
do $$ begin
  if exists(select 1 from public.trips where id = 'b0000000-0000-4000-8000-000000000001') then raise exception 'FAIL: pending invite confers access'; end if;
  if not exists(select 1 from public.trip_invitations where id = current_setting('test.invitation_id')::uuid) then raise exception 'FAIL: invitation inbox inaccessible'; end if;
end $$;
select public.respond_to_invitation(current_setting('test.invitation_id')::uuid,true);
update public.trips set title = 'Edited by editor' where id = 'b0000000-0000-4000-8000-000000000001';
do $$ begin
  if not exists(select 1 from public.trips where title = 'Edited by editor') then raise exception 'FAIL: editor cannot edit'; end if;
  if exists(select 1 from public.wishlist_items) then raise exception 'FAIL: editor reads owner wishlist'; end if;
  if not (public.invite_to_trip('b0000000-0000-4000-8000-000000000001','migration_outsider') ? 'error') then raise exception 'FAIL: editor invites'; end if;
  delete from public.trips where id = 'b0000000-0000-4000-8000-000000000001';
  if not exists(select 1 from public.trips where id = 'b0000000-0000-4000-8000-000000000001') then raise exception 'FAIL: editor deleted trip'; end if;
  begin
    update public.trips set owner_id = 'a0000000-0000-4000-8000-000000000002' where id = 'b0000000-0000-4000-8000-000000000001';
    raise exception 'FAIL: role escalation';
  exception when insufficient_privilege then null; end;
  begin
    update public.locations set summary_en = 'Unauthorized edit';
    raise exception 'FAIL: catalog write allowed';
  exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
delete from public.trip_members where trip_id = 'b0000000-0000-4000-8000-000000000001' and user_id = 'a0000000-0000-4000-8000-000000000002';
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000002',true);
do $$ begin
  if exists(select 1 from public.trips where id = 'b0000000-0000-4000-8000-000000000001') then raise exception 'FAIL: removed member reads trip'; end if;
  if exists(select 1 from public.itineraries) then raise exception 'FAIL: removed member reads schedule'; end if;
end $$;
reset role;
rollback;
select 'Authorization checks passed; test fixtures rolled back.' as result;
