-- 5-qadam: Tahrirlovchi va Administrator kiritgan HAMMA narsani (poligon/chizmalar,
-- ortofotoplan, chegara va boshqa qatlamlar) saytga kirgan har kim ko'radi:
-- ro'yxatdan o'tmagan mehmon, Ko'ruvchi, birinchi marta kirgan — hammasi. Faqat ko'rish uchun.
-- Yozish huquqlari o'zgarmaydi (faqat editor/admin). Supabase → SQL Editor → Run (bir marta).

-- 1. Chizmalar: editor/admin yozuvlari hammaga
drop policy if exists "ish joyi: egasi ko'radi" on public.workspace;
create policy "ish joyi: egasi ko'radi" on public.workspace for select
  using ((user_id = auth.uid() and public.my_role() in ('viewer','editor','admin'))
         or public.role_of(user_id) in ('editor','admin'));

-- 2. Qatlamlar: umumiy (private=false) qatlamlar hammaga
drop policy if exists "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers;
create policy "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers for select
  using (not private or created_by = auth.uid());

-- Avval shaxsiy bo'lib saqlangan editor/admin qatlamlari — umumiyga
update public.layers set private = false
  where private and coalesce(data->>'acl', '') <> 'role' and public.role_of(created_by) in ('editor','admin');

-- 3. Rastr fayllar: umumiy qatlamniki hammaga o'qiladi
drop policy if exists "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects;
create policy "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects for select
  using (bucket_id = 'rasters' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.layers l where l.file = storage.objects.name and not l.private)));

-- (tuzatish) o'chirish qoidasida ham fayl nomi aniq ko'rsatiladi
drop policy if exists "rastr: tahrirlovchi o'chiradi" on storage.objects;
create policy "rastr: tahrirlovchi o'chiradi" on storage.objects for delete
  using (bucket_id = 'rasters' and public.my_role() in ('editor','admin') and (
    (storage.foldername(name))[1] = auth.uid()::text
    or not exists (select 1 from public.layers l where l.file = storage.objects.name and l.private)));

-- 4. Mehmon (anon) uchun o'qish ruxsati
grant select on public.workspace to anon;
grant select on public.layers to anon;
grant execute on function public.role_of(uuid) to anon;
grant execute on function public.my_role() to anon;
