-- 8-qadam: faqat ruxsatli foydalanuvchilar ko'radigan qatlamlar (masalan, xizmat xaritalari).
-- Supabase → SQL Editor → Run (qayta ishga tushirish xavfsiz).
-- private = true va data.acl = 'role' bo'lgan qatlamni admin rol bergan foydalanuvchilar
-- (Ko'ruvchi, Tahrirlovchi, Administrator) ko'radi. Mehmon va "Kutilmoqda" ko'rmaydi.
-- Umumiy va shaxsiy qatlamlar qoidasi o'zgarmaydi.
drop policy if exists "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers;
create policy "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers for select
  using (not private
         or created_by = auth.uid()
         or (data->>'acl' = 'role' and public.my_role() in ('viewer','editor','admin')));
