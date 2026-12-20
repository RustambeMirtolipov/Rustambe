-- 3-qadam: Tahrirlovchi va Administrator chizgan obyekt/poligonlarni
-- ruxsat berilgan barcha foydalanuvchilar (Ko'ruvchi ham) ko'radi — faqat ko'rish uchun.
-- Ko'ruvchining o'z chizmalari shaxsiy qoladi. Supabase → SQL Editor → Run (bir marta).

alter table public.workspace add column if not exists author text;

create or replace function public.role_of(uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = uid;
$$;

drop policy if exists "ish joyi: egasi ko'radi" on public.workspace;
create policy "ish joyi: egasi ko'radi" on public.workspace for select
  using (public.my_role() in ('viewer','editor','admin')
         and (user_id = auth.uid() or public.role_of(user_id) in ('editor','admin')));
