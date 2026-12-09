begin;
-- Remove the per-user daily cap. Keep existing minute and global counters.
-- Historical user-day counters are ignored; no usage counters are reset.
create or replace function public.claim_ai_itinerary() returns boolean
language plpgsql security definer set search_path='' as $$
declare bucket_name text; cap integer; reserved integer;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
  for bucket_name,cap in select * from (values
    ('user-minute:'||auth.uid()::text||':'||to_char(now() at time zone 'UTC','YYYY-MM-DD-HH24-MI'),1),
    ('day:'||to_char(now() at time zone 'UTC','YYYY-MM-DD'),20),
    ('month:'||to_char(now() at time zone 'UTC','YYYY-MM'),100)
  ) limits(bucket,max_calls) loop
    reserved:=null;
    insert into private.ai_itinerary_usage values(bucket_name,1)
    on conflict(bucket) do update set attempts=ai_itinerary_usage.attempts+1 where ai_itinerary_usage.attempts<cap
    returning attempts into reserved;
    if reserved is null then return false; end if;
  end loop;
  return true;
end $$;
revoke all on function public.claim_ai_itinerary() from public,anon,authenticated;
grant execute on function public.claim_ai_itinerary() to authenticated;
commit;
