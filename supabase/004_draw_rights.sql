-- 4-qadam: chizmalarni (obyekt, poligon) faqat Tahrirlovchi va Administrator yozadi/o'zgartiradi.
-- Ko'ruvchi faqat ko'radi. Supabase → SQL Editor → Run (bir marta).
drop policy if exists "ish joyi: egasi yozadi" on public.workspace;
create policy "ish joyi: egasi yozadi" on public.workspace for insert
  with check (user_id = auth.uid() and public.my_role() in ('editor','admin'));
drop policy if exists "ish joyi: egasi yangilaydi" on public.workspace;
create policy "ish joyi: egasi yangilaydi" on public.workspace for update
  using (user_id = auth.uid() and public.my_role() in ('editor','admin'));
