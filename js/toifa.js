/* Yer toifasini matndan aniqlash: UZKAD "foy_turi", "yer_turi", .dbf / .gdb / DXF qatlam nomlari
   (o'zbek lotin va kirill, rus) → Yer kodeksidagi 8 toifadan biri (0..7) yoki -1 (aniqlab bo'lmadi).
   Qoidalar tartibi muhim: birinchi mos kelgani olinadi. Yangi atama uchrasa — shu yerga qo'shiladi. */
(function () {
  "use strict";
  const QX = 0, AHOLI = 1, SANOAT = 2, TABIAT = 3, TARIX = 4, ORMON = 5, SUV = 6, ZAXIRA = 7;
  const RULES = [
    // Toifani bildirmaydigan yozuvlar: "Noturar", "Yakka", "bo'sh yer"
    [-1, /^(noturar|noturar yer\w*|yakka|b[ou]sh yer\w*|boshqa\w*|yoq|net|\d+)$|neselsk|moljallanmagan|qishloq [xh][ou]jaligi emas/],
    [TARIX, /madaniy meros|tarixiy|arxeolog|yodgorlik|naslediy|istorich|istoriko/],
    [SUV, /\bsuv (fond|[xh][ou]jal|ombor|muhofaza|obyekt|havza|inshoot)|\bvodn|\bvodoyem|\bvodoxran|\bvodooxran|pribrejn|gidrotex|\bkanal(i|lar\w*)?\b|\bkollektor|\bzovur|\bari[qk]\b|\bdaryo(si|lar\w*)?\b|\breka\b|\bkol(i|lar\w*)?\b|\bozer[oa]\b/],
    [TABIAT, /tabiat|soglomlasht|rekreat|milliy bog|natsionaln\w* park|zapovedn|qoriqxona|buyurtma ?xona|sanatori|pansionat|kurort|oxranyayem|oxrana prirod|prirodn\w* (pitomnik|resurs)/],
    [ORMON, /\b[ou]rmon|\blesn|\blesfond|\bgoslesfond|\bles\b|kustarnik|ihotazor|ihota daraxt/],
    [QX, /qishloq [xh][ou]jal|q ?x maqsad|selskoxoz|selsk\w* xozyay|selxoz|fermer|de[hx]?[qk]on|dex?kan|klaster|\bekin|\b[hx]aydal|pashn|\bpaxta|\bgalla|\bsholi|yaylov|pastbish|pichan|senokos|vipas|\bskot|chorva|sadovod|vinogra|uzumzor|\bbog(lar|zor)?\b|tutzor|\blalmi|sugoril|oroshayem|bogarn|issiqxona|teplits|\bribn|\bribx|baliq|dala tomorqa/],
    [AHOLI, /aholi|naselen|naselyon|poselen|poselk|posyolk|\bshahar|yakka tar|individua|\bturar|\bjil(oy|ie|iye|ix|ogo|ishn\w*|\b)|jilogo|uy ?joy|yashash uy|yasha?sha? uyi|tomorqa|xonadon|umumiy foydalan|obsh\w* polzov|obshestvenn|zastroy|qabriston|kladbish|ijtimoiy|sotsialn|maktab|bogcha|obrazov|meditsin|shifoxona|poliklinika|administrat|\bidora|kommunal|\bjkx\b|garaj|kultur|madaniyat|istirohat|\bmahalla\b|\bmasjid|bitovi\w* otxod/],
    [SANOAT, /sanoat|promishlen|proizvodstv|transport|temir ?yol|jelezn|avtomobil|avtovokzal|\bvokzal|\bdor(og|ojn)|\byol(i|lar\w*)?\b|\baloqa|\bsvyaz|elektr|energet|podstants|\bgaz(i|ov\w*|oprovod\w*)?\b|\bneft|truboprovod|quvur|mudofaa|oboron|[hx]arbiy|voyenn|\bsklad|omborxona|karyer|iskopayem|radioaktiv|ekonomichesk\w* zon|\bzavod|\bfabrik|boshqa maqsadlarga moljallangan|spetsialnogo nazn/],
    [AHOLI, /predprinimat|tadbirkor|torgov|savdo|obshepit|umumiy ovqat|gostinn?i|mehmonxona|biznes|\bofis|finansov/],
    [ZAXIRA, /zaxira|\bzapas|\brezerv|\brezev/],
  ];
  const norm = (s, lat) => lat(String(s ?? "")).toLowerCase().replace(/['`‘’ʻʼ´*]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  // matn → toifa indeksi; lat — kirilldan lotinga o'girish (G.lat)
  function detect(text, lat) {
    const s = norm(text, lat); if (!s) return -1;
    for (const [t, re] of RULES) if (re.test(s)) return t;
    return -1;
  }
  // Toifani bildiradigan ustunlar, ishonchliligi bo'yicha: toifa → foydalanish turi → yer turi → qatlam/nomi
  const COLS = [/toifa|kateg/, /^foy ?tur|foydalan|naznach|maqsad|land ?use|purpose|vid ?isp/, /^yer ?tur|land ?(type|cat)|ugod/, /^(turi?|type|vid|tip|qatlam|layer|sloy|nomi?|name|naimenovanie)$/];
  function columns(names, lat) {
    const ns = names.map(n => [n, norm(n, lat)]).filter(([, s]) => !/(^| )(id|kod|code|cod)( |$)/.test(s)), out = [];
    for (const re of COLS) for (const [n, s] of ns) if (re.test(s) && !out.includes(n)) out.push(n);
    return out;
  }
  // Bino/inshoot qatlami yer uchastkasi ustida turadi — maydoni yer maydoniga qo'shilsa ikki marta sanaladi
  const building = (title, lat) => /\bbino|\bzdani|\bstroyen|\bqurilma|\bbuilding/.test(norm(title, lat));
  window.YerToifa = { detect, columns, building };
})();
