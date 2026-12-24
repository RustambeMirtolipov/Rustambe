-- 7-qadam: himoyani mustahkamlash. Supabase → SQL Editor → Run (bir marta; qayta ishga tushirish xavfsiz).
-- Ko'rish huquqlari o'zgarmaydi: umumiy qatlam va chizmalarni avvalgidek hamma (mehmon ham) ko'radi.

-- 1. Yangi foydalanuvchi HAR DOIM "Kutilmoqda". Avval: profiles bo'shab qolsa, birinchi kirgan begona admin bo'lardi.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, full_name, role)
  values (new.id, new.email, left(coalesce(new.raw_user_meta_data->>'full_name', ''), 120), 'pending');
  return new;
end $$;

-- 2. Jadval ruxsatlari: faqat portalga kerakli amallar (RLS ustiga ikkinchi qavat).
--    Foydalanuvchi o'z emailini (admin ro'yxatida ko'rinadigan) boshqa odamnikiga almashtira olmaydi.
revoke all on public.profiles, public.layers, public.workspace from anon, authenticated;
grant select on public.layers, public.workspace to anon;
grant select on public.profiles to authenticated;
grant update (role, full_name) on public.profiles to authenticated;
grant select, insert, update, delete on public.layers to authenticated;
grant select, insert, update on public.workspace to authenticated;
drop policy if exists "profil: admin o'chiradi" on public.profiles; -- o'chirish faqat admin_delete_user orqali

-- 3. Oxirgi administratorni tushirib yoki o'chirib bo'lmaydi (portal egasiz qolmasin)
create or replace function public.guard_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- auth.uid() bo'sh bo'lsa — SQL Editor'dan (egasi) o'zgartirilmoqda, ruxsat
  if new.role is distinct from old.role and auth.uid() is not null then
    if public.my_role() <> 'admin' then
      raise exception 'Rolni faqat admin o''zgartiradi';
    end if;
    if old.role = 'admin' then
      perform pg_advisory_xact_lock(7007); -- ikki admin bir vaqtda bir-birini tushirsa ham bittasi qoladi
      if not exists (select 1 from public.profiles where role = 'admin' and id <> old.id) then
        raise exception 'Oxirgi administrator rolini olib bo''lmaydi';
      end if;
    end if;
  end if;
  new.full_name := left(new.full_name, 120);
  return new;
end $$;

-- 4. Qatlam: muallif va egasi soxtalashtirilmaydi, fayl faqat o'z papkasidan ulanadi
--    (ismi yozilmagan bo'lsa Tahrirlovchi deb yoziladi, email hammaga ko'rinib qolmasin)
create or replace function public.guard_layer() returns trigger
language plpgsql security definer set search_path = public as $$
declare me text;
begin
  if auth.uid() is null then return new; end if; -- SQL Editor
  select coalesce(nullif(full_name, ''), 'Tahrirlovchi') into me from public.profiles where id = auth.uid();
  if tg_op = 'INSERT' then
    new.author := me;
    if new.file is not null and split_part(new.file, '/', 1) <> auth.uid()::text then
      raise exception 'Fayl faqat o''z papkangizdan ulanadi';
    end if;
  else
    -- egasi o'chirilganda bazaning o'zi created_by ni bo'shatadi (null) — bunga ruxsat
    if new.created_by is not null then new.created_by := old.created_by; end if;
    if new.author is distinct from old.author then new.author := me; end if;
    if new.file is distinct from old.file then raise exception 'Qatlam faylini almashtirib bo''lmaydi'; end if;
  end if;
  return new;
end $$;
drop trigger if exists layers_guard on public.layers;
create trigger layers_guard before insert or update on public.layers
  for each row execute function public.guard_layer();

create or replace function public.guard_workspace() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  select coalesce(nullif(full_name, ''), 'Tahrirlovchi') into new.author from public.profiles where id = auth.uid();
  return new;
end $$;
drop trigger if exists workspace_guard on public.workspace;
create trigger workspace_guard before insert or update on public.workspace
  for each row execute function public.guard_workspace();

-- 5. Trigger funksiyalarini tashqaridan chaqirib bo'lmaydi
revoke all on function public.handle_new_user(), public.guard_role(), public.guard_layer(), public.guard_workspace() from public, anon, authenticated;

-- 6. Uch jadvalda ham RLS yoqilgan bo'lishi shart
alter table public.profiles  enable row level security;
alter table public.layers    enable row level security;
alter table public.workspace enable row level security;
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by 1;
