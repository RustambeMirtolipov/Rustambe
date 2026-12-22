-- 6-qadam: Administrator foydalanuvchini butunlay o'chira oladi.
-- Supabase → SQL Editor → Run (bir marta).
create or replace function public.admin_delete_user(uid uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if public.my_role() <> 'admin' then
    raise exception 'Faqat administrator o''chira oladi';
  end if;
  if uid = auth.uid() then
    raise exception 'O''zingizni o''chira olmaysiz';
  end if;
  delete from auth.users where id = uid;   -- profiles va workspace avtomatik o'chadi (cascade)
end $$;
revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;
