-- Demo catalog only: not sourced from live blogs and not verified route data.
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
insert into public.locations(id,city_id,category_id,name_local,name_en,summary_en,summary_provenance,latitude,longitude,resolution_status,is_demo)
select id::uuid,'20000000-0000-4000-8000-000000000001'::uuid,category::uuid,local_name,en_name,summary,'Handwritten demo description; not a blog recommendation.',lat,lng,'unresolved',true
from (values
 ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','전주한옥마을','Jeonju Hanok Village','Explore traditional houses, small shops, and courtyards.',35.8151,127.1530),
 ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','경기전','Gyeonggijeon Shrine','A historic shrine near the hanok village.',35.8154,127.1499),
 ('40000000-0000-4000-8000-000000000003','30000000-0000-4000-8000-000000000003','남부시장','Nambu Market','A traditional market for a relaxed food stop.',35.8123,127.1475),
 ('40000000-0000-4000-8000-000000000004','30000000-0000-4000-8000-000000000004','오목대','Omokdae','A pavilion overlooking the hanok neighborhood.',35.8146,127.1551),
 ('40000000-0000-4000-8000-000000000005','30000000-0000-4000-8000-000000000004','덕진공원','Deokjin Park','A park and lake north of the old city.',35.8473,127.1213),
 ('40000000-0000-4000-8000-000000000006','30000000-0000-4000-8000-000000000005','자만벽화마을','Jaman Mural Village','A hillside neighborhood with murals and winding lanes.',35.8147,127.1578)
) as demo(id,category,local_name,en_name,summary,lat,lng)
on conflict do nothing;
commit;
