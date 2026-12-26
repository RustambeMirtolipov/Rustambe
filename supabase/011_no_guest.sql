-- 11-qadam: qatlam, chizma va ularning fayllarini faqat administrator rol bergan foydalanuvchilar ko'radi.
-- Mehmon va "Kutilmoqda" hech narsa ko'rmaydi (005 dagi "hamma ko'radi" qoidasi bekor bo'ladi). Ma'lumot o'chirilmaydi.
-- Supabase → SQL Editor → Run (010 dan keyin; qayta ishga tushirish xavfsiz).

drop policy if exists "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers;
create policy "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers for select
  using (public.my_role() in ('viewer','editor','admin')
         and (not private or created_by = auth.uid() or data->>'acl' = 'role'));

drop policy if exists "ish joyi: egasi ko'radi" on public.workspace;
create policy "ish joyi: egasi ko'radi" on public.workspace for select
  using (public.my_role() in ('viewer','editor','admin')
         and (user_id = auth.uid() or public.role_of(user_id) in ('editor','admin')));

drop policy if exists "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects;
create policy "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects for select
  using (bucket_id = 'rasters' and public.my_role() in ('viewer','editor','admin') and (
    (storage.foldername(name))[1] = auth.uid()::text
    or exists (select 1 from public.layers l where l.file = storage.objects.name
               and (not l.private or l.data->>'acl' = 'role'))));

-- Ikkinchi qavat: kirmagan foydalanuvchida jadvalni o'qish huquqining o'zi yo'q
revoke select on public.layers, public.workspace from anon;

-- Tekshiruv: ikkalasi ham false bo'lishi kerak
select has_table_privilege('anon', 'public.layers', 'select') as mehmon_qatlam,
       has_table_privilege('anon', 'public.workspace', 'select') as mehmon_chizma;
