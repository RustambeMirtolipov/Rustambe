-- 4-qadam: huquqlarni cheklash (bitta fayl).
-- Chizish (obyekt, poligon) va fayl/qatlam yuklash faqat Tahrirlovchi va Administratorga.
-- Ko'ruvchi faqat ko'radi. Supabase → SQL Editor → shu faylni to'liq joylab "Run" (bir marta).

-- 1. Chizmalar (workspace): yozish va o'zgartirish faqat editor/admin
drop policy if exists "ish joyi: egasi yozadi" on public.workspace;
create policy "ish joyi: egasi yozadi" on public.workspace for insert
  with check (user_id = auth.uid() and public.my_role() in ('editor','admin'));
drop policy if exists "ish joyi: egasi yangilaydi" on public.workspace;
create policy "ish joyi: egasi yangilaydi" on public.workspace for update
  using (user_id = auth.uid() and public.my_role() in ('editor','admin'));

-- 2. Qatlamlar (layers): qo'shish, o'zgartirish, o'chirish faqat editor/admin
drop policy if exists "qatlam: tahrirlovchi qo'shadi" on public.layers;
create policy "qatlam: tahrirlovchi qo'shadi" on public.layers for insert
  with check (created_by = auth.uid() and public.my_role() in ('editor','admin'));

drop policy if exists "qatlam: tahrirlovchi o'zgartiradi" on public.layers;
create policy "qatlam: tahrirlovchi o'zgartiradi" on public.layers for update
  using (public.my_role() in ('editor','admin') and (created_by = auth.uid() or not private));

drop policy if exists "qatlam: tahrirlovchi o'chiradi" on public.layers;
create policy "qatlam: tahrirlovchi o'chiradi" on public.layers for delete
  using (public.my_role() in ('editor','admin') and (created_by = auth.uid() or not private));

-- 3. Rastr fayllar (Storage): yuklash va o'chirish faqat editor/admin
drop policy if exists "rastr: tahrirlovchi yuklaydi" on storage.objects;
create policy "rastr: tahrirlovchi yuklaydi" on storage.objects for insert
  with check (bucket_id = 'rasters' and public.my_role() in ('editor','admin')
              and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "rastr: tahrirlovchi o'chiradi" on storage.objects;
create policy "rastr: tahrirlovchi o'chiradi" on storage.objects for delete
  using (bucket_id = 'rasters' and public.my_role() in ('editor','admin') and (
    (storage.foldername(name))[1] = auth.uid()::text
    or not exists (select 1 from public.layers l where l.file = name and l.private)));
