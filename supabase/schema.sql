-- Geoportal: foydalanuvchilar, rollar va umumiy qatlamlar.
-- Supabase → SQL Editor → shu faylni to'liq joylab "Run" bosing (bir marta).
-- Qayta ishga tushirish xavfsiz: mavjud jadvallar o'chirilmaydi.

-- 1. Foydalanuvchi profillari va rollar
--    pending  — ro'yxatdan o'tgan, admin ruxsatini kutmoqda (umumiy qatlamlarni ko'rmaydi)
--    viewer   — ko'ruvchi
--    editor   — tahrirlovchi (qatlam qo'shadi, o'chiradi)
--    admin    — administrator (rollarni beradi)
create table if not exists public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  email      text,
  full_name  text,
  role       text not null default 'pending' check (role in ('pending','viewer','editor','admin')),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- Joriy foydalanuvchi roli (RLS ichida rekursiyasiz ishlatish uchun)
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select role from public.profiles where id = auth.uid()), 'pending');
$$;

-- Yangi foydalanuvchi ro'yxatdan o'tganda profil yaratiladi.
-- Eng birinchi foydalanuvchi avtomatik admin bo'ladi, qolganlar — pending.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', ''),
          case when exists (select 1 from public.profiles) then 'pending' else 'admin' end);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Oddiy foydalanuvchi o'z rolini o'zgartira olmasin
create or replace function public.guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() bo'sh bo'lsa — SQL Editor'dan (egasi) o'zgartirilmoqda, ruxsat
  if new.role is distinct from old.role and auth.uid() is not null and public.my_role() <> 'admin' then
    raise exception 'Rolni faqat admin o''zgartiradi';
  end if;
  return new;
end $$;
drop trigger if exists profiles_guard_role on public.profiles;
create trigger profiles_guard_role before update on public.profiles
  for each row execute function public.guard_role();

drop policy if exists "profil: o'zini yoki admin ko'radi" on public.profiles;
create policy "profil: o'zini yoki admin ko'radi" on public.profiles for select
  using (id = auth.uid() or public.my_role() = 'admin');
drop policy if exists "profil: o'zini yoki admin tahrirlaydi" on public.profiles;
create policy "profil: o'zini yoki admin tahrirlaydi" on public.profiles for update
  using (id = auth.uid() or public.my_role() = 'admin');
drop policy if exists "profil: admin o'chiradi" on public.profiles;
create policy "profil: admin o'chiradi" on public.profiles for delete
  using (public.my_role() = 'admin');

-- 2. Umumiy qatlamlar
--    data — vektor qatlam (GeoJSON WGS-84 va sozlamalar)
--    file — rastr (PNG) "rasters" omboridagi yo'li
create table if not exists public.layers (
  id          uuid primary key default gen_random_uuid(),
  sec         text not null,
  name        text not null,
  kind        text not null check (kind in ('vector','raster')),
  data        jsonb not null,
  file        text,
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  author      text,
  created_at  timestamptz not null default now()
);
alter table public.layers enable row level security;

drop policy if exists "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers;
create policy "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers for select
  using (public.my_role() in ('viewer','editor','admin'));
drop policy if exists "qatlam: tahrirlovchi qo'shadi" on public.layers;
create policy "qatlam: tahrirlovchi qo'shadi" on public.layers for insert
  with check (public.my_role() in ('editor','admin'));
drop policy if exists "qatlam: tahrirlovchi o'zgartiradi" on public.layers;
create policy "qatlam: tahrirlovchi o'zgartiradi" on public.layers for update
  using (public.my_role() in ('editor','admin'));
drop policy if exists "qatlam: tahrirlovchi o'chiradi" on public.layers;
create policy "qatlam: tahrirlovchi o'chiradi" on public.layers for delete
  using (public.my_role() in ('editor','admin'));

-- 3. Rastr fayllar ombori (yopiq; bepul tarifda bitta fayl 50 MB gacha)
insert into storage.buckets (id, name, public)
values ('rasters', 'rasters', false)
on conflict (id) do nothing;

drop policy if exists "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects;
create policy "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects for select
  using (bucket_id = 'rasters' and public.my_role() in ('viewer','editor','admin'));
drop policy if exists "rastr: tahrirlovchi yuklaydi" on storage.objects;
create policy "rastr: tahrirlovchi yuklaydi" on storage.objects for insert
  with check (bucket_id = 'rasters' and public.my_role() in ('editor','admin'));
drop policy if exists "rastr: tahrirlovchi o'chiradi" on storage.objects;
create policy "rastr: tahrirlovchi o'chiradi" on storage.objects for delete
  using (bucket_id = 'rasters' and public.my_role() in ('editor','admin'));
