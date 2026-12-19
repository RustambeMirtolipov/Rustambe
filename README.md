# Geoportal — 1-bosqich (prototip)

## Ishga tushirish
Papkani yuklab oling va `index.html` ni Chrome/Edge da oching. Internet kerak (kutubxonalar va fon xaritalari tarmoqdan yuklanadi).

## Tuzilishi
- `index.html` — sahifa
- `css/style.css` — ko'rinish
- `js/config.js` — **portal nomi**, fon xaritalari, qatlam guruhlari (shu yerda o'zgartiriladi)
- `js/crs.js` — koordinata tizimlari (SK-42 Gauss-Kryuger 10–13 zonalar, UTM 40–43N, WGS-84)
- `js/loaders.js` — fayl o'qish (.zip, .shp, GeoTIFF, .tif/.jpg/.png + world fayl)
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
- Obyekt ustiga bosilganda atributlar; kursor koordinatasi (gradus va DMS); koordinataga o'tish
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
