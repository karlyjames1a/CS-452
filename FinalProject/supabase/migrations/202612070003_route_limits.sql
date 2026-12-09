begin;
create table private.google_route_usage (
  bucket text primary key,
  attempts integer not null check (attempts >= 0)
);
alter table private.google_route_usage enable row level security;
revoke all on private.google_route_usage from public, anon, authenticated;
create function public.claim_google_route() returns boolean
language plpgsql security definer set search_path='' as $$
declare bucket_name text; cap integer; reserved integer;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  -- Lock user, day, then month so a throttled user cannot exhaust global
  -- allowances. Each reservation precedes one provider attempt, including
  -- errors. Calendar windows follow UTC across all instances.
  for bucket_name, cap in select * from (values
    ('user:' || auth.uid()::text || ':' || to_char(now() at time zone 'UTC','YYYY-MM-DD-HH24-MI'), 20),
    ('day:' || to_char(now() at time zone 'UTC','YYYY-MM-DD'), 200),
    ('month:' || to_char(now() at time zone 'UTC','YYYY-MM'), 9000)
  ) limits(bucket, max_calls) loop
    reserved := null;
    insert into private.google_route_usage values(bucket_name,1)
    on conflict(bucket) do update set attempts=google_route_usage.attempts+1
      where google_route_usage.attempts < cap
    returning attempts into reserved;
    if reserved is null then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public.claim_google_route() from public,anon,authenticated;
grant execute on function public.claim_google_route() to authenticated;
commit;
