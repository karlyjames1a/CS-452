begin;
set local role anon;
do $$ begin
  begin
    perform public.claim_google_route();
    raise exception 'Anonymous reservation accepted';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into private.google_route_usage values
  ('month:' || to_char(now() at time zone 'UTC','YYYY-MM'),8999),
  ('day:' || to_char(now() at time zone 'UTC','YYYY-MM-DD'),0),
  ('user:a0000000-0000-4000-8000-000000000001:' || to_char(now() at time zone 'UTC','YYYY-MM-DD-HH24-MI'),0);
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
do $$ begin
  if not public.claim_google_route() then raise exception 'Last allowed route rejected'; end if;
  if public.claim_google_route() then raise exception 'Monthly limit exceeded'; end if;
  begin
    perform * from private.google_route_usage;
    raise exception 'Private counters readable';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
delete from private.google_route_usage where bucket like 'month:%';
update private.google_route_usage set attempts=200 where bucket like 'day:%';
set local role authenticated;
do $$ begin
  if public.claim_google_route() then raise exception 'Daily limit exceeded'; end if;
end $$;
reset role;
delete from private.google_route_usage where bucket like 'day:%';
update private.google_route_usage set attempts=20 where bucket like 'user:%';
set local role authenticated;
do $$ begin
  if public.claim_google_route() then raise exception 'Per-user limit exceeded'; end if;
end $$;
rollback;
