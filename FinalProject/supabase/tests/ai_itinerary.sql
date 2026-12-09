begin;
set local role anon;
do $$ begin
  begin
    perform public.claim_ai_itinerary();
    raise exception 'Anonymous reservation accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into private.ai_itinerary_usage values ('month:'||to_char(now() at time zone 'UTC','YYYY-MM'),99);
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
do $$ begin
  if not public.claim_ai_itinerary() then raise exception 'Last allowed request rejected'; end if;
  if public.claim_ai_itinerary() then raise exception 'Minute limit exceeded'; end if;
  begin
    perform * from private.ai_itinerary_usage;
    raise exception 'Private counters readable';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from private.ai_itinerary_usage where bucket like 'user-minute:%';
set local role authenticated;
do $$ begin
  if public.claim_ai_itinerary() then raise exception 'Month limit exceeded'; end if;
end $$;
reset role;
delete from private.ai_itinerary_usage;
insert into private.ai_itinerary_usage values ('day:'||to_char(now() at time zone 'UTC','YYYY-MM-DD'),20);
set local role authenticated;
do $$ begin
  if public.claim_ai_itinerary() then raise exception 'Day limit exceeded'; end if;
end $$;
reset role;
delete from private.ai_itinerary_usage;
insert into private.ai_itinerary_usage values ('user-day:a0000000-0000-4000-8000-000000000001:'||to_char(now() at time zone 'UTC','YYYY-MM-DD'),3);
set local role authenticated;
do $$ begin
  if public.claim_ai_itinerary() then raise exception 'User day limit exceeded'; end if;
end $$;
rollback;
