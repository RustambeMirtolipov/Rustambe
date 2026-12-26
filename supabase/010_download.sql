-- 10-qadam: ma'lumotni yuklab olish (Excel, CSV, SHP, KML, DXF, GeoJSON, PDF, PNG) faqat administrator
-- va u alohida ruxsat bergan foydalanuvchilarga. Rol (Ko'ruvchi, Tahrirlovchi) o'zi bu huquqni bermaydi.
-- Supabase → SQL Editor → Run (009 dan keyin; qayta ishga tushirish xavfsiz).

-- 1. Ruxsat belgisi: hammada "yo'q" bo'lib boshlanadi
alter table public.profiles add column if not exists can_download boolean not null default false;
grant update (can_download) on public.profiles to authenticated; -- kim o'zgartira olishini guard_role hal qiladi

-- 2. Joriy foydalanuvchi yuklab ola oladimi (portal har yuklab olishdan oldin so'raydi)
create or replace function public.may_download() returns boolean
language sql stable security definer set search_path = public as $$
  select case public.my_role()
    when 'admin' then true
    when 'pending' then false
    else coalesce((select can_download from public.profiles where id = auth.uid()), false) end;
$$;
grant execute on function public.may_download() to anon, authenticated;

-- 3. 007 dagi tekshiruvlar + ruxsatni faqat administrator beradi; rol olinsa, ruxsat ham olinadi
create or replace function public.guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() bo'sh bo'lsa — SQL Editor'dan (egasi) o'zgartirilmoqda, ruxsat
  if new.role is distinct from old.role and auth.uid() is not null then
    if public.my_role() <> 'admin' then
      raise exception 'Rolni faqat admin o''zgartiradi';
    end if;
    if old.role = 'admin' then
      perform pg_advisory_xact_lock(7007); -- ikki admin bir vaqtda bir-birini tushirsa ham bittasi qoladi
      if not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
        raise exception 'Oxirgi administrator rolini olib bo''lmaydi';
      end if;
    end if;
  end if;
  if new.can_download is distinct from old.can_download and auth.uid() is not null and public.my_role() <> 'admin' then
    raise exception 'Yuklab olish ruxsatini faqat admin beradi';
  end if;
  if new.role = 'pending' then new.can_download := false; end if;
  new.full_name := left(new.full_name, 120);
  return new;
end $$;
revoke all on function public.guard_role() from public, anon, authenticated;

-- 4. Tekshiruv: hozir kim yuklab ola oladi (faqat administrator(lar) chiqishi kerak)
select email, role, can_download from public.profiles where role = 'admin' or can_download order by role;
