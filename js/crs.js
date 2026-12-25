/* Koordinata tizimlari: ro'yxat, .prj (WKT) o'qish, avtomatik aniqlash va WGS-84 ga o'tkazish. */
(function () {
  // SK-42 (Pulkovo 1942) → WGS-84 umumiy parametrlari (EPSG:1267 ga yaqin).
  // Mahalliy kadastr tizimlari (MSK) uchun aniq parametrlarni "o'z parametrlari" maydoniga kiriting.
  // Rasmiy parametrlar bo'lsa, js/config.js → PORTAL.sk42.towgs84 ga yoziladi (dX,dY,dZ m; rX,rY,rZ ″; dS ppm — Position Vector).
  const TOWGS = window.PORTAL?.sk42?.towgs84 || "23.92,-141.27,-80.9,0,0.35,0.82,-0.12";
  const gk = (zone, prefix) =>
    `+proj=tmerc +lat_0=0 +lon_0=${zone * 6 - 3} +k=1 +x_0=${prefix ? zone * 1e6 + 5e5 : 5e5} +y_0=0 +ellps=krass +towgs84=${TOWGS} +units=m +no_defs`;
  const utm = z => `+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs`;

  const LIST = [
    { code: "EPSG:4326", title: "WGS-84 geografik (kenglik/uzunlik)" },
    { code: "EPSG:3857", title: "WGS-84 / Web Mercator (Google)" },
    { code: "EPSG:4284", title: "SK-42 (Pulkovo 1942) geografik", def: `+proj=longlat +ellps=krass +towgs84=${TOWGS} +no_defs` },
    ...[10, 11, 12, 13].map(z => ({ code: `EPSG:284${z}`, title: `SK-42 Gauss-Kryuger ${z}-zona (markaz ${z * 6 - 3}°, koordinata ${z} bilan boshlanadi)`, def: gk(z, true) })),
    ...[10, 11, 12, 13].map(z => ({ code: `SK42:GK${z}`, title: `SK-42 Gauss-Kryuger ${z}-zona (zona raqamisiz, x_0=500000)`, def: gk(z, false) })),
    ...[40, 41, 42, 43].map(z => ({ code: `EPSG:326${z}`, title: `WGS-84 / UTM ${z}N`, def: utm(z) }))
  ];
  LIST.forEach(c => { if (c.def) proj4.defs(c.code, c.def); });
  ol.proj.proj4.register(proj4);

  let customN = 0;

  // Krasovskiy ellipsoidi bo'lsa-yu, datum siljish parametri bo'lmasa — qo'shib qo'yamiz,
  // aks holda ~100 m gacha siljish bo'ladi.
  function patchDatum(code) {
    const d = proj4.defs(code);
    const warn = [];
    if (d && Math.abs((d.a || 0) - 6378245) < 1 && !d.datum_params) {
      d.datum_params = TOWGS.split(",").map(Number);
      d.datumCode = undefined;
      warn.push("Krasovskiy ellipsoidi uchun SK-42→WGS-84 umumiy parametrlari qo'llandi");
    }
    return warn;
  }

  function register(text) {
    text = (text || "").trim();
    if (!text) return null;
    const known = LIST.find(c => c.code === text);
    if (known) return { code: known.code, title: known.title, warn: [] };
    if (/^EPSG:\d+$/i.test(text)) {
      if (proj4.defs(text.toUpperCase())) return { code: text.toUpperCase(), title: text, warn: [] };
      throw new Error(text + " ro'yxatda yo'q. Uning proj4 satrini kiriting.");
    }
    const code = "CUSTOM:" + (++customN);
    proj4.defs(code, text); // proj4 satri yoki WKT (ESRI/OGC)
    if (!proj4.defs(code)) throw new Error("Koordinata tizimi o'qilmadi");
    const warn = patchDatum(code);
    ol.proj.proj4.register(proj4);
    const m = /(?:PROJCS|GEOGCS|PROJCRS|GEOGCRS)\s*\[\s*"([^"]+)"/i.exec(text);
    return { code, title: m ? m[1] : "Foydalanuvchi tizimi", warn };
  }

  // Koordinata qiymatlariga qarab taxmin qilish (faqat .prj bo'lmaganda).
  function guess(x, y) {
    if (!isFinite(x) || !isFinite(y)) return null;
    if (x > 50 && x < 80 && y > 35 && y < 48) return "EPSG:4326";
    const zone = Math.floor(x / 1e6);
    if (zone >= 10 && zone <= 13 && y > 3.8e6 && y < 5.4e6) return `EPSG:284${zone}`;
    if (x > 1e5 && x < 9e5 && y > 3.8e6 && y < 5.4e6) return null; // GK yoki UTM — zonani foydalanuvchi tanlasin
    if (Math.abs(x) > 5e6 && Math.abs(x) < 9.5e6 && y > 4e6 && y < 6.2e6) return "EPSG:3857";
    return null;
  }

  // Avtomatik aniqlash: {code|null (zonasiz GK/UTM), sure, swap, kind}
  const inN = v => v > 3.8e6 && v < 5.4e6;           // O'zbekiston shimol (X) koordinatasi
  const inE = v => v > 5e4 && v < 9.5e5;             // zonasiz sharq (Y)
  function detect(x, y) {
    if (!isFinite(x) || !isFinite(y)) return null;
    if (x > 50 && x < 80 && y > 35 && y < 48) return { code: "EPSG:4326", sure: true, kind: "gradus" };
    if (y > 50 && y < 80 && x > 35 && x < 48) return { code: "EPSG:4326", sure: true, swap: true, kind: "gradus" };
    const zx = Math.floor(x / 1e6), zy = Math.floor(y / 1e6);
    if (zx >= 10 && zx <= 13 && inN(y) && inE(x % 1e6)) return { code: `EPSG:284${zx}`, sure: true, kind: "gk", zone: zx };
    if (zy >= 10 && zy <= 13 && inN(x) && inE(y % 1e6)) return { code: `EPSG:284${zy}`, sure: true, swap: true, kind: "gk", zone: zy };
    if (Math.abs(x) > 5e6 && Math.abs(x) < 9.5e6 && y > 4e6 && y < 6.2e6) return { code: "EPSG:3857", sure: true, kind: "mercator" };
    if (inE(x) && inN(y)) return { code: null, sure: false, kind: "plain" };
    if (inE(y) && inN(x)) return { code: null, sure: false, swap: true, kind: "plain" };
    return null;
  }
  // Namuna nuqta: tasodifiy (0,0 atrofidagi) obyektlar emas, koordinatalarning ko'pchiligi qaysi turda bo'lsa — o'shalardan.
  // Tekis koordinata bo'lsa, "gradus"ga o'xshagan kichik sonlar (chizma ramkasi) hisobga olinmaydi.
  function sampleOf(gj) {
    const fs = gj.features || [], step = Math.max(1, Math.floor(fs.length / 3000)), n = new Map();
    const first = c => (!c || typeof c[0] === "number" ? c : first(c[0]));
    for (let i = 0; i < fs.length; i += step) {
      const c = first(fs[i].geometry?.coordinates), d = c && detect(c[0], c[1]); if (!d) continue;
      const k = [d.kind, d.zone, d.swap].join(), o = n.get(k) || { c: [c[0], c[1]], n: 0, deg: d.kind === "gradus" };
      o.n++; n.set(k, o);
    }
    return [...n.values()].sort((a, b) => a.deg - b.deg || b.n - a.n)[0]?.c || null;
  }
  // X va Y o'rnini almashtirish (joyida)
  function swapXY(gj) {
    const walk = c => (typeof c[0] === "number" ? ([c[0], c[1]] = [c[1], c[0]]) : c.forEach(walk));
    (gj.features || []).forEach(f => f.geometry?.coordinates && walk(f.geometry.coordinates));
    return gj;
  }

  // GeoJSON koordinatalarini WGS-84 ga o'tkazish (joyida).
  function geojsonToWgs(gj, code) {
    if (code === "EPSG:4326") return gj;
    const t = proj4(code, "EPSG:4326");
    const walk = c => (typeof c[0] === "number" ? (([a, b]) => { c[0] = a; c[1] = b; })(t.forward([c[0], c[1]])) : c.forEach(walk));
    (gj.features || []).forEach(f => f.geometry && f.geometry.coordinates && walk(f.geometry.coordinates));
    if (gj.bbox) delete gj.bbox;
    return gj;
  }

  window.CRS = { LIST, register, guess, detect, sampleOf, swapXY, geojsonToWgs, TOWGS, gkDef: gk };
})();
