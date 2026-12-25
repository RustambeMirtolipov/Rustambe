# R-Portal server: fayllar o'z kompyuteringizda

Portalga yuklangan ortofoto va qatlamlar Supabase o'rniga shu dastur ishlayotgan kompyuterda saqlanadi.
Foydalanuvchilar, rollar, qatlamlar ro'yxati va chizmalar Supabase'da qoladi (ular kichik, bepul tarifga sig'adi).

**Muhim:** boshqalar ma'lumotni faqat kompyuter yoqiq, dastur ochiq va internet bor paytda ko'radi.

## O'rnatish (Windows 10/11, administrator huquqi kerak emas)
1. `R-Portal-server.exe` ni joyi ko'p diskdagi alohida papkaga qo'ying, masalan `D:\R-Portal-server\`.
2. Ikki marta bosing. Dastur Microsoft imzosiz, shuning uchun Windows ogohlantirishi mumkin: "Batafsil" → "Baribir ishga tushirish". Ish kompyuterida bu bosqich taqiqlangan bo'lsa, AT bo'limiga murojaat qiling.
3. To'rtta savolga javob bering: saqlash papkasi, ortofoto papkalari, internetga ochish (standart javob — yo'q), avtomatik ishga tushish.
4. Portalda kiring → ismingiz → **Server shu kompyuterda**. Brauzer mahalliy tarmoqqa ruxsat so'rasa, ruxsat bering.

Bu bosqichda hammasi faqat shu kompyuterda ishlaydi. Internet yoqilmaguncha yangi yuklangan qatlamlar boshqalarga ko'rinmaydi.

## Boshqa kompyuterlardan ko'rish
Ish kompyuteri bo'lsa, avval axborot xavfsizligi bo'limi bilan kelishing.
1. `R-Portal-server.exe sozlash` ni ishga tushirib, 3-savolga `ha` deng (yoki `sozlama.json` da `"internet": true`).
2. Brauzerda Tailscale sahifasi ochiladi. Bepul hisob bilan bir marta kiring.
3. Dastur Funnel yoki HTTPS yoqilmaganini aytsa, Tailscale boshqaruv sahifasida MagicDNS, HTTPS va Funnel'ni yoqing.
4. Oynada `INTERNET MANZILI: https://...ts.net` chiqadi. Shu manzil `js/config.js` → `pc.url` ga yoziladi.

Routerni sozlash yoki port ochish kerak emas. Tailscale tarmoqda ishlamasa, statik manzil yoki boshqa tunnel `http://localhost:8787` ga yo'naltiriladi va o'sha https manzil `pc.url` ga yoziladi.

## Eski fayllar
Admin → ismi → **Eski fayllarni kompyuter-serverga ko'chirish**. Supabase'dagi asli o'chirilmaydi.

## Himoya
- Dastur faqat `127.0.0.1` da tinglaydi; internetga faqat `internet: true` bo'lganda, https orqali chiqadi.
- Kim o'qishi va yozishini har safar Supabase qoidalari (RLS) hal qiladi. Umumiy qatlamni hamma, mehmon ham ko'radi.
- Yozish faqat Tahrirlovchi va Administratorga. Faqat portal sayti ulanadi.
- Hisobda ikki bosqichli kirish yoqilgan bo'lsa, telefondagi kodsiz yozib bo'lmaydi (`supabase/009_mfa_guard.sql`).
- Birovning faylini faqat Administrator o'chiradi. Bitta fayl 20 GB dan, diskdagi bo'sh joy 5 GB dan kam bo'lsa yozilmaydi.
- Bitta internet manzilidan juda ko'p so'rov kelsa, faqat o'sha manzil to'xtatiladi.
- Berilgan fayl havolasi 6 soatgacha ishlaydi: rolni olsangiz, ochiq turgan surat shu vaqtgacha ko'rinishi mumkin.
- Ulangan papkalardan faqat portalga qatlam qilib qo'shilgan .tif/.jpg/.png beriladi; asl fayllar o'zgartirilmaydi va o'chirilmaydi.
- O'chirilgan qatlam fayli `ombor\savat` da 30 kun turadi.
- `maxfiy.key` va `tarmoq` papkasini hech kimga bermang. `ombor` ning zaxira nusxasini oling: disk buzilsa, boshqa nusxa yo'q.

## Yig'ish
`GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o R-Portal-server.exe .` · sinov: `go test ./...`
