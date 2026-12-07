-- Required geographic and category reference records only. No sample attractions.
begin;
insert into public.countries(id,code,name_en,name_local) values
 ('10000000-0000-4000-8000-000000000001','KR','South Korea','대한민국') on conflict do nothing;
insert into public.cities(id,country_id,name_local,name_romanized,name_en,timezone,latitude,longitude) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001','전주','Jeonju','Jeonju','Asia/Seoul',35.8242,127.1480) on conflict do nothing;
insert into public.categories(id,slug,name_en) values
 ('30000000-0000-4000-8000-000000000001','culture','Culture'),
 ('30000000-0000-4000-8000-000000000002','history','History'),
 ('30000000-0000-4000-8000-000000000003','food','Food'),
 ('30000000-0000-4000-8000-000000000004','outdoors','Outdoors'),
 ('30000000-0000-4000-8000-000000000005','art','Art') on conflict do nothing;
commit;
