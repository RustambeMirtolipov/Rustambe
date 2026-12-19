-- 2-qadam: ma'lumotlarni barcha qurilmalarda ko'rish (shaxsiy qatlamlar va chizmalar).
-- Supabase → SQL Editor → shu faylni to'liq joylab "Run" bosing (bir marta). Qayta ishga tushirish xavfsiz.
-- Faqat administrator ruxsat bergan (Ko'ruvchi, Tahrirlovchi, Administrator) foydalanuvchilar uchun ishlaydi.

-- 1. Qatlam shaxsiy (faqat egasi ko'radi) yoki umumiy
alter table public.layers add column if not exists private boolean not null default false;

drop policy if exists "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers;
create policy "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers for select
  using (public.my_role() in ('viewer','editor','admin')
         and (not private or created_by = auth.uid()));

drop policy if exists "qatlam: tahrirlovchi qo'shadi" on public.layers;
create policy "qatlam: tahrirlovchi qo'shadi" on public.layers for insert
  with check (created_by = auth.uid() and (
    public.my_role() in ('editor','admin')
    or (private and public.my_role() = 'viewer')));

drop policy if exists "qatlam: tahrirlovchi o'zgartiradi" on public.layers;
create policy "qatlam: tahrirlovchi o'zgartiradi" on public.layers for update
  using ((created_by = auth.uid() and public.my_role() in ('viewer','editor','admin'))
         or (not private and public.my_role() in ('editor','admin')))
  with check (private or public.my_role() in ('editor','admin'));

drop policy if exists "qatlam: tahrirlovchi o'chiradi" on public.layers;
create policy "qatlam: tahrirlovchi o'chiradi" on public.layers for delete
  using ((created_by = auth.uid() and public.my_role() in ('viewer','editor','admin'))
         or (not private and public.my_role() in ('editor','admin')));

-- 2. Rastr fayllar: har kim o'z papkasiga yozadi; boshqalarniki faqat umumiy bo'lsa o'qiladi
drop policy if exists "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects;
create policy "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects for select
  using (bucket_id = 'rasters' and public.my_role() in ('viewer','editor','admin') and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.layers l where l.file = name and not l.private)));

drop policy if exists "rastr: tahrirlovchi yuklaydi" on storage.objects;
create policy "rastr: tahrirlovchi yuklaydi" on storage.objects for insert
  with check (bucket_id = 'rasters' and public.my_role() in ('viewer','editor','admin')
              and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "rastr: tahrirlovchi o'chiradi" on storage.objects;
create policy "rastr: tahrirlovchi o'chiradi" on storage.objects for delete
  using (bucket_id = 'rasters' and (
    ((storage.foldername(name))[1] = auth.uid()::text and public.my_role() in ('viewer','editor','admin'))
    or (public.my_role() in ('editor','admin')
        and not exists (select 1 from public.layers l where l.file = name and l.private))));

-- 3. Har bir foydalanuvchining chizmalari va poligonlari (bitta yozuv)
create table if not exists public.workspace (
  user_id    uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  drawings   jsonb not null default '{"type":"FeatureCollection","features":[]}',
  updated_at timestamptz not null default now()
);
alter table public.workspace enable row level security;

drop policy if exists "ish joyi: egasi ko'radi" on public.workspace;
create policy "ish joyi: egasi ko'radi" on public.workspace for select
  using (user_id = auth.uid() and public.my_role() in ('viewer','editor','admin'));
drop policy if exists "ish joyi: egasi yozadi" on public.workspace;
create policy "ish joyi: egasi yozadi" on public.workspace for insert
  with check (user_id = auth.uid() and public.my_role() in ('viewer','editor','admin'));
drop policy if exists "ish joyi: egasi yangilaydi" on public.workspace;
create policy "ish joyi: egasi yangilaydi" on public.workspace for update
  using (user_id = auth.uid() and public.my_role() in ('viewer','editor','admin'));
