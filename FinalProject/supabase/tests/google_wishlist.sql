begin;
insert into auth.users(id) values ('a0000000-0000-4000-8000-000000000021'),('a0000000-0000-4000-8000-000000000022');
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000021',true);
insert into public.google_wishlist_items(place_id,label) values ('wishlist_test','My own label');
do $$ begin
  if (select count(*) from public.google_wishlist_items) <> 1 then raise exception 'Owner cannot read wishlist'; end if;
  begin
    insert into public.google_wishlist_items(place_id,label) values ('wishlist_test','Duplicate');
    raise exception 'Duplicate accepted';
  exception when unique_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000022',true);
do $$ begin
  if exists(select 1 from public.google_wishlist_items) then raise exception 'Outsider reads wishlist'; end if;
  begin
    insert into public.google_wishlist_items(user_id,place_id,label) values ('a0000000-0000-4000-8000-000000000021','forged','Forged');
    raise exception 'Outsider writes wishlist';
  exception when insufficient_privilege then null; end;
end $$;
delete from public.google_wishlist_items;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000021',true);
do $$ begin
  if (select count(*) from public.google_wishlist_items) <> 1 then raise exception 'Outsider deleted wishlist'; end if;
end $$;
delete from public.google_wishlist_items;
do $$ begin
  if exists(select 1 from public.google_wishlist_items) then raise exception 'Owner cannot remove'; end if;
end $$;
reset role;
rollback;
