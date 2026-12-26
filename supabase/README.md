# Serverni ulash (Supabase, bepul tarif) — 5 daqiqa

Portal serversiz ham ishlaydi. Server ulanganda: **login**, **rollar** va **umumiy qatlamlar** (bir kishi yuklaydi — hamma ko'radi) qo'shiladi.

## 1. Hisob va loyiha
1. https://supabase.com → **Start your project** → GitHub hisobi bilan kiring.
2. **New project**: nomi `geoportal`, **Database password** — murakkab parol o'ylab, saqlab qo'ying. **Region**: `Central EU (Frankfurt)`. Tarif: **Free**.
3. Loyiha 1–2 daqiqada tayyor bo'ladi.

## 2. Jadvallarni yaratish
1. Chap menyu → **SQL Editor** → **New query**.
2. Repodagi `supabase/schema.sql` faylining **butun matnini** joylang → **Run**. "Success" chiqishi kerak.

## 3. Sayt manzilini ko'rsatish
**Authentication → URL Configuration**:
- **Site URL**: `https://rustambemirtolipov.github.io/Rustambe/`
- **Redirect URLs** → Add URL: `https://rustambemirtolipov.github.io/Rustambe/`

## 4. Kalitlarni portalga qo'yish
**Project Settings → API** (yoki **API Keys**) bo'limidan ikkitasini oling:
- **Project URL** (masalan `https://abcd1234.supabase.co`)
- **anon** yoki **publishable** kalit (`eyJ...` yoki `sb_publishable_...`)

Ularni `js/config.js` dagi `supabase: { url: "", key: "" }` ga yozing (yoki Claude'ga yuboring).

> ⚠️ **service_role / secret** kalitni hech qachon saytga va chatga qo'ymang. anon kalit ochiq bo'lishi normal — ma'lumotni bazadagi RLS qoidalari himoya qiladi.

## 5. Birinchi kirish
Saytda o'ng yuqoridagi **Kirish → Ro'yxatdan o'tish**. **Eng birinchi ro'yxatdan o'tgan foydalanuvchi avtomatik Administrator bo'ladi** — shuning uchun birinchi bo'lib o'zingiz o'ting. Emailga kelgan tasdiqlash havolasini bosing.

## 2-qadam: barcha qurilmalarda ko'rish
**SQL Editor → New query** ga `supabase/002_sync.sql` ni joylab **Run** bosing (bir marta). Shundan keyin ruxsati bor foydalanuvchida:
- yuklagan qatlamlari (⟳ belgisi) va chizgan obyekt/poligonlari serverga avtomatik yoziladi;
- boshqa kompyuter, planshet yoki telefonda shu email bilan kirganda hammasi ko'rinadi;
- shaxsiy ma'lumotni faqat egasi ko'radi; ☁ (umumiyga chiqarish) — tahrirlovchi va admin.

## 3-qadam: chizmalarni boshqalarga ko'rsatish
`supabase/003_shared_drawings.sql` ni xuddi shunday ishga tushiring. Tahrirlovchi va Administrator chizgan obyekt/poligonlar ruxsatli barcha foydalanuvchilarda "Import" guruhida **"Chizmalar — muallif"** qatlami bo'lib (faqat ko'rish) chiqadi. Ko'ruvchining chizmalari shaxsiy qoladi.

## 7-qadam: himoya
`supabase/007_security.sql` ni ishga tushiring (birinchi administrator kirib bo'lgandan **keyin**). Shundan so'ng har bir yangi foydalanuvchi "Kutilmoqda" bo'lib qo'shiladi, muallif, egasi va email soxtalashtirilmaydi, oxirgi administratorni tushirib bo'lmaydi. Zarur bo'lsa administratorni SQL Editor orqali tayinlash: `update public.profiles set role = 'admin' where email = '...';`

## 8-qadam: faqat ruxsatlilar ko'radigan qatlamlar
`supabase/008_role_layers.sql`: papkadan ulangan Qishloq xo'jaligi kartalarini (xizmat xaritalari) faqat rol berilgan foydalanuvchilar ko'radi. Ishga tushirilmaguncha ularni faqat egasi ko'radi.

Panelda qo'lda: **Authentication → Sign In / Providers → Email** da parol uzunligi kamida 12; Supabase va GitHub hisoblarida ikki bosqichli kirish (2FA).

## 9-qadam: ikki bosqichli kirish
`supabase/009_mfa_guard.sql` ni ishga tushiring. Keyin portalda ismingiz → **Ikki bosqichli kirish (telefon kodi)** → QR kodni Google yoki Microsoft Authenticator bilan skanerlang. Yoqilgach, kod kiritilmaguncha baza hisobni "Kutilmoqda" deb hisoblaydi: parol o'g'irlansa ham begona odam yopiq qatlamlarni ko'rmaydi va hech narsa yozolmaydi.

Telefon yo'qolsa, SQL Editor'da: `delete from auth.mfa_factors where user_id = (select id from auth.users where email = '...');`

Shu fayl kompyuter-serverdagi papkani faqat administrator ulashi, yopiq qatlam ochiqqa aylantirilmasligi va birovning faylini faqat administrator o'chirishini ham ta'minlaydi.

## 10-qadam: yuklab olish ruxsati
`supabase/010_download.sql` ni ishga tushiring. Excel, CSV, SHP, KML, DXF, GeoJSON, PDF va PNG yuklab olish faqat administratorda qoladi. Boshqa foydalanuvchiga ruxsat: **Foydalanuvchilar va rollar → Yuklab olish** ustunidagi tugma (yana bossangiz, qaytarib olinadi). Rol olinsa, ruxsat ham olinadi.

Cheklov: bu portal tugmalarini yopadi. Ekranda ko'rinib turgan ma'lumot brauzerga yetib borgan bo'ladi, uni skrinshot yoki dasturchi vositalari bilan olishni to'liq to'sib bo'lmaydi. Maxfiy qatlamni ko'rish huquqining o'zini cheklang (8-qadam).

## 11-qadam: mehmonga yopish
`supabase/011_no_guest.sql`: qatlam, chizma va fayllarni faqat rol berilgan foydalanuvchilar (Ko'ruvchi, Tahrirlovchi, Administrator) ko'radi. Mehmon faqat fon xaritalar va ma'muriy chegaralarni ko'radi.

## Rollar
| Rol | Huquqi |
|---|---|
| Kutilmoqda | Ro'yxatdan o'tgan, ruxsat yo'q — umumiy qatlamlarni ko'rmaydi |
| Ko'ruvchi | Umumiy qatlamlarni ko'radi |
| Tahrirlovchi | Qatlamni serverga saqlaydi (☁ tugmasi) va o'chiradi; yuklab olish alohida ruxsat bilan |
| Administrator | Hammasi + rollarni beradi (Kirish tugmasi → Foydalanuvchilar va rollar) |

## Bepul tarif chegaralari
- Baza 500 MB (vektor qatlamlar), fayl ombori 1 GB, bitta rastr ≤ 50 MB.
- 1 hafta hech kim kirmasa loyiha "uxlaydi" — Supabase panelida **Restore** bosiladi.
- Supabase'ning o'z pochta xizmati soatiga bir necha xat yuboradi. Ko'p foydalanuvchi bo'lsa: **Authentication → Emails → SMTP** ga o'z pochtangizni ulang yoki **Sign In / Providers → Email → Confirm email** ni o'chiring (admin baribir rol berib tasdiqlaydi).
