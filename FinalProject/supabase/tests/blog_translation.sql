begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
do $$ begin
  if public.claim_blog_translation(101) then raise exception 'Oversized translation accepted'; end if;
end $$;
reset role;
insert into private.blog_translation_usage values(date_trunc('month',now() at time zone 'UTC')::date,449950);
set local role authenticated;
do $$ begin
  if not public.claim_blog_translation(50) then raise exception 'Last allowed characters rejected'; end if;
  if public.claim_blog_translation(1) then raise exception 'Monthly cap exceeded'; end if;
  begin
    perform * from private.blog_translation_usage;
    raise exception 'Private usage readable';
  exception when insufficient_privilege then null; end;
end $$;
rollback;
