# Geoportal — 1-bosqich (prototip)

## Ishga tushirish
Papkani yuklab oling va `index.html` ni Chrome/Edge da oching. Internet kerak (fon xaritalari va server uchun; kutubxonalar lib/vendor ichida).

## Tuzilishi
- `index.html` — sahifa
- `css/style.css` — ko'rinish
- `js/config.js` — **portal nomi**, fon xaritalari, qatlam guruhlari (shu yerda o'zgartiriladi)
- `js/crs.js` — koordinata tizimlari (SK-42 Gauss-Kryuger 10–13 zonalar, UTM 40–43N, WGS-84)
- `js/loaders.js` — fayl o'qish (.zip, .shp, GeoTIFF, .tif/.jpg/.png + world fayl, DXF, KML/KMZ, GPX, GeoJSON, TXT/CSV/Excel)
- `js/app.js` — xarita, qatlamlar paneli, popup
- `data/uz_boundaries.js` — respublika va viloyatlar chegarasi (UZB_boundary dan, WGS-84)
- `data/tuman.js` — 205 tuman (yoqilganda yuklanadi)
- `data/mfy/*.js` — 9379 MFY, viloyatlar bo'yicha (11-masshtabdan, ekrandagi viloyat yuklanadi)
- Chegaralar Web Mercator dan WGS-84 ga o'tkazilgan va ~1–1.5 m gacha soddalashtirilgan; maydon (ga) asl geometriyadan ellipsoid bo'yicha hisoblangan

## Hozir ishlaydi
- Chap panelda qatlamlar: guruhlar, yoqish/o'chirish, shaffoflik, qatlamga yaqinlashish, o'chirish
- Fon: Google (sputnik, gibrid, relyef, oddiy), OpenTopoMap, Esri sputnik/relyef soyasi, OSM
- Yuklash: .zip, .shp(+.dbf/.shx/.prj/.cpg), GeoTIFF, .tif+.tfw, .jpg+.jgw, .png+.pgw, .prj
- .prj bo'lsa — o'sha tizimdan WGS-84 ga; bo'lmasa — koordinataga qarab taxmin + tanlash oynasi
- Krasovskiy (SK-42) .prj da datum parametri yo'q bo'lsa — umumiy SK-42→WGS-84 parametrlari qo'yiladi
- UZKAD: .shp maydon bo'yicha (masalan "tur") ichki qatlamlarga ajratiladi
- Obyekt ustiga bosilganda atributlar; ikki marta bosilganda shu nuqtadagi hamma obyektlar, ularning guruhi/qatlami/ichki qatlami, ma'lumotlari, hudud (viloyat, tuman, MFY), ortofotoplan va koordinata; kursor koordinatasi (gradus va DMS); koordinataga o'tish
- .dbf kodirovkasi: .cpg bo'lmasa UTF-8 yoki windows-1251 avtomatik

## Cheklovlar (keyingi bosqichlar uchun)
- Yuklangan qatlamlar faqat shu brauzerda, sahifa yangilansa yo'qoladi (server kerak)
- .rar va .x-feat hali qo'llab-quvvatlanmaydi
- Katta rastrlar 4096 px gacha kichraytirib ko'rsatiladi
- Apple Maps sputnigi uchun MapKit JS tokeni (Apple Developer hisobi) kerak
- Google plitalari ochiq saytda litsenziyasiz ishlatilmasligi kerak (Google Maps Platform)
- SK-42→WGS-84 parametrlari umumiy; aniq mahalliy (MSK) parametrlar "o'z parametrlari" maydoniga kiritiladi

## Qo'shimcha imkoniyatlar (2026-12-19)
- Koordinata tizimi tanlovi: WGS-84 (UTM 40N–43N) yoki SK-42 (Gauss-Kryuger 10–13 zona)
- Tarixiy sputnik suratlari (Esri World Imagery Wayback, 2014-yildan), solishtirish chizig'i bilan
- O'ng tomonda chizish va tahrirlash asboblari; "Poligonlar" bo'limi va KML / SHP / Excel eksport

© 2026 Muallif: Mirtolipov Rustambek. Barcha huquqlar himoyalangan.

## Import (2026-12-19)
- "Import" guruhi (+ yoki xaritaga sudrab tashlash): DXF, KML, KMZ, GPX, GeoJSON, SHP/ZIP, TXT/CSV/XYZ, Excel (.xlsx/.xls/.ods)
- TXT/Excel nuqtalari: No, X, Y, H (X — shimol, Y — sharq); sarlavha bo'lsa ustunlar nomidan, bo'lmasa tartibdan; vergul/nuqta-vergul/tab/bo'shliq; o'nlik vergul
- DXF: LINE, (LW)POLYLINE (yoylar bilan), POINT, CIRCLE, ARC, SPLINE, TEXT/MTEXT, INSERT; AutoCAD qatlamlari bo'yicha ichki qatlamlarga ajratiladi; UTF-8 yoki windows-1251
- Tizim va zona avtomatik: gradus, SK-42 GK (zona raqami bilan, 10–13), Web Mercator — so'ramasdan; X/Y almashgan bo'lsa tuzatiladi. Zona raqamisiz GK/UTM (vektor) — nomzod zonalar relyef balandligi va sputnik suratidagi chetlar bilan solishtirilib, mosi so'ramasdan tanlanadi (js/locate.js); aniq farq bo'lmasa — eng ehtimolligi tanlanib, ogohlantiriladi. Yonida .prj bo'lsa — undan olinadi
- GIS Panorama: .sit/.map papkasi (.zip) — .shd/.hdr, .sda/.dat, .sse/.sem, .rsc; tizim pasportdan (SK-42 GK zona, datum parametrlari), klassifikator nomlari bo'yicha ichki qatlamlar
- O'qilmaydiganlar (tushuntirish chiqadi): .dwg (DXF qilib saqlang), .tab, .gdb, .lyr/.lyrx, .mxd/.aprx, .qgz/.qgs, .gpkg
- Yuklangan qatlamlar brauzerda (IndexedDB) saqlanadi: sahifa yangilansa ham qoladi, faqat 🗑 bilan (tasdiqlab) o'chiriladi. Ko'rinish, shaffoflik va tanlangan tizim ham saqlanadi
- Barcha xabar va so'rovlarda OK / Yopish (×) tugmasi bor; xato xabarlari OK bosilguncha turadi
- Pastda o'ngda raqamli masshtab (1:N) — yaqinlashtirganda o'zgaradi; bosilsa standart masshtablar (1:500 … 1:5 000 000) ro'yxati
- "O'tish" maydoni: koordinata yoki joy nomi (viloyat, tuman, MFY; lotin yoki kirill) — yozayotganda takliflar chiqadi, tanlansa hudud chegarasi pushti bilan ko'rsatiladi (data/search.js)
- DXF: ichida mahalliy (0,0 atrofidagi) qism bo'lsa — haqiqiy qismdagi bir xil chiziq bo'yicha joyiga qo'yiladi, topilmasa ko'rsatilmaydi; bloklar yoyiladi, mm dagi chizma metrga o'tadi, AutoCAD GEOGRAPHICLOCATION tizimi o'qiladi
