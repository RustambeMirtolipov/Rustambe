-- 5-qadam: Tahrirlovchi va Administrator chizmalarini saytga kirgan HAR KIM ko'radi
-- (ro'yxatdan o'tmagan mehmon va Ko'ruvchi ham) — faqat ko'rish uchun.
-- Yozish huquqlari o'zgarmaydi (faqat editor/admin). Supabase → SQL Editor → Run (bir marta).
drop policy if exists "ish joyi: egasi ko'radi" on public.workspace;
create policy "ish joyi: egasi ko'radi" on public.workspace for select
  using ((user_id = auth.uid() and public.my_role() in ('viewer','editor','admin'))
         or public.role_of(user_id) in ('editor','admin'));
grant select on public.workspace to anon;
grant execute on function public.role_of(uuid) to anon;
