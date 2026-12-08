begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000071'),('a0000000-0000-4000-8000-000000000072'),('a0000000-0000-4000-8000-000000000073');
insert into public.trips(id,owner_id,city_id,title,day_count) values ('b0000000-0000-4000-8000-000000000071','a0000000-0000-4000-8000-000000000071','20000000-0000-4000-8000-000000000001','Source links',2);
insert into public.trip_members(trip_id,user_id,role) values ('b0000000-0000-4000-8000-000000000071','a0000000-0000-4000-8000-000000000072','editor');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000071',true);
insert into public.google_wishlist_items(place_id,label,source_url) values ('source_test','My find','https://example.com/blog');
insert into public.google_trip_stops(trip_id,place_id,label,source_url) values ('b0000000-0000-4000-8000-000000000071','source_test','My find','https://example.com/blog');
do $$ begin
  begin
    update public.google_trip_stops set source_url='javascript:alert(1)' where place_id='source_test';
    raise exception 'Script link accepted';
  exception when check_violation then null; end;
  begin
    insert into public.google_wishlist_items(place_id,label,source_url) values ('invalid_source','Bad','not a link');
    raise exception 'Invalid wishlist URL accepted';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000072',true);
do $$ begin
  if (select source_url from public.google_trip_stops where place_id='source_test') is distinct from 'https://example.com/blog' then raise exception 'Member cannot read source'; end if;
  if exists(select 1 from public.google_wishlist_items where place_id='source_test') then raise exception 'Private wishlist exposed'; end if;
end $$;
update public.google_trip_stops set source_url='https://example.com/replacement' where place_id='source_test';
do $$ begin
  if (select source_url from public.google_trip_stops where place_id='source_test') is distinct from 'https://example.com/replacement' then raise exception 'Member cannot edit source'; end if;
end $$;
update public.google_trip_stops set source_url=null where place_id='source_test';
do $$ begin
  if (select source_url from public.google_trip_stops where place_id='source_test') is not null then raise exception 'Source not cleared'; end if;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000073',true);
do $$ begin
  if exists(select 1 from public.google_trip_stops where place_id='source_test') then raise exception 'Outsider can read source'; end if;
  update public.google_trip_stops set source_url='https://example.com/unwanted' where place_id='source_test';
  if found then raise exception 'Outsider can update source'; end if;
end $$;
reset role;
rollback;
