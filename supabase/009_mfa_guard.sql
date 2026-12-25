-- 9-qadam: ikki bosqichli kirish (telefondagi kod) va kompyuter-server fayllari himoyasi.
-- Supabase → SQL Editor → Run (007 va 008 dan keyin; qayta ishga tushirish xavfsiz).

-- 1. Rol: foydalanuvchi ikki bosqichli kirishni yoqqan bo'lsa, kod kiritilmaguncha uning roli "pending".
--    Paroli o'g'irlansa ham begona odam hech narsa yoza olmaydi va yopiq qatlamlarni ko'rmaydi.
--    Telefon yo'qolsa: delete from auth.mfa_factors where user_id = (select id from auth.users where email = '...');
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select case
    when coalesce(auth.jwt()->>'aal', 'aal1') <> 'aal2'
         and exists (select 1 from auth.mfa_factors where user_id = auth.uid() and status = 'verified') then 'pending'
    else coalesce((select role from public.profiles where id = auth.uid()), 'pending') end;
$$;
grant execute on function public.my_role() to anon, authenticated;

-- 2. O'qish: "egasi" ham kod kiritgandan keyingina shaxsiy va yopiq qatlamlarini ko'radi
drop policy if exists "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers;
create policy "qatlam: ruxsatli foydalanuvchi ko'radi" on public.layers for select
  using (not private
         or (created_by = auth.uid() and public.my_role() <> 'pending')
         or (data->>'acl' = 'role' and public.my_role() in ('viewer','editor','admin')));

-- Ombordagi fayl: qatlam yozuvini kim ko'rsa, faylini ham o'sha ko'radi (yopiq qatlam — faqat rol berilganlarga)
drop policy if exists "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects;
create policy "rastr: ruxsatli foydalanuvchi o'qiydi" on storage.objects for select
  using (bucket_id = 'rasters' and (
    ((storage.foldername(name))[1] = auth.uid()::text and public.my_role() <> 'pending')
    or exists (select 1 from public.layers l where l.file = storage.objects.name
               and (not l.private or (l.data->>'acl' = 'role' and public.my_role() in ('viewer','editor','admin'))))));

-- Birovning faylini faqat administrator o'chiradi (avval nomini bilgan tahrirlovchi ham o'chira olardi)
drop policy if exists "rastr: tahrirlovchi o'chiradi" on storage.objects;
create policy "rastr: tahrirlovchi o'chiradi" on storage.objects for delete
  using (bucket_id = 'rasters' and (public.my_role() = 'admin'
    or (public.my_role() = 'editor' and (storage.foldername(name))[1] = auth.uid()::text)));

-- 3. Qatlam: 007 dagi tekshiruvlar + kompyuter-server fayli (data.pc)
create or replace function public.guard_layer() returns trigger
language plpgsql security definer set search_path = public as $$
declare me text; pc text := new.data->>'pc';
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
    -- Yopiq (faqat ruxsatlilar uchun) qatlam ochiqqa aylantirilmaydi
    if old.private and old.data->>'acl' = 'role' and (not new.private or new.data->>'acl' is distinct from 'role') then
      raise exception 'Yopiq qatlamni hammaga ochib bo''lmaydi';
    end if;
  end if;
  if pc is not null and (tg_op = 'INSERT' or pc is distinct from old.data->>'pc') then
    -- "@papka/…" — server kompyuteridagi papka fayli: uni faqat administrator qatlamga ulaydi.
    -- Aks holda istalgan tahrirlovchi yopiq kartani ochiq qatlam qilib e'lon qila olardi.
    if pc like '@%' then
      if public.my_role() <> 'admin' then raise exception 'Kompyuterdagi papkani faqat administrator ulaydi'; end if;
    elsif split_part(pc, '/', 1) <> auth.uid()::text then
      raise exception 'Fayl faqat o''z papkangizdan ulanadi';
    end if;
  end if;
  if pc is not null and not new.private
     and exists (select 1 from public.layers l where l.private and l.id <> new.id and l.data->>'pc' = pc) then
    raise exception 'Bu fayl yopiq qatlamda turibdi, uni hammaga ochib bo''lmaydi';
  end if;
  return new;
end $$;
revoke all on function public.guard_layer() from public, anon, authenticated;

-- 4. Tekshiruv: xato chiqsa, hech narsa o'zgarmaydi
select public.my_role() as rol_tekshiruvi, (select count(*) from auth.mfa_factors) as mfa_yoqqanlar;
