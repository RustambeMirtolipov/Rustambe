/* Geoportal: xarita, qatlamlar paneli, fayl yuklash, ma'lumot oynasi. */
{
  const C = window.PORTAL;
  const $ = id => document.getElementById(id);
  // Rang serverdan yoki fayldan keladi: faqat haqiqiy rang yozuvi o'tadi, qolgani standart rangga almashadi
  const safeColor = (c, def = "#e0115f") => /^(#[0-9a-f]{3,8}|(rgb|hsl)a?\([\d\s.,%/]+\)|[a-z]{3,20})$/i.test(String(c ?? "")) ? String(c) : def;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const PALETTE = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#16a5a5", "#f032e6", "#9a6324", "#808000", "#000075", "#d4a017", "#469990", "#a9a9a9", "#800000"];
  let uid = 0;

  $("portalName").textContent = C.name;
  $("portalSub").textContent = C.subtitle;
  document.title = C.name;

  /* ---------- Xarita ---------- */
  const map = new ol.Map({
    target: "map",
    view: new ol.View({ center: ol.proj.fromLonLat(C.center), zoom: C.zoom, maxZoom: 22 }),
    controls: ol.control.defaults.defaults({ attributionOptions: { collapsible: true } }).extend([new ol.control.ScaleLine({ units: "metric", target: document.getElementById("scaleLine") })])
  });

  /* ---------- Fon xaritalar ---------- */
  // Tanlangan fon eslab qolinadi: id yoki "off" (fon o'chirilgan)
  const lsGet = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const alias = id => (C.basemapAlias || {})[id] ?? id;
  const okBase = id => C.basemaps.some(b => b.id === id);
  let baseSaved = alias(lsGet("gp_base"));
  // Eski "Sputnik + yozuvlar" tanlovi → Sputnik, yozuvlar yoqilgan
  let baseLabels = lsGet("gp_baseLabels") ?? (lsGet("gp_base") === "g_hyb");
  if (baseSaved !== "off" && !okBase(baseSaved)) baseSaved = C.defaultBasemap;
  let baseLast = alias(lsGet("gp_baseLast"));
  if (!okBase(baseLast)) baseLast = baseSaved === "off" ? C.defaultBasemap : baseSaved;
  const baseItems = C.basemaps.map(b => {
    const layer = new ol.layer.Tile({
      visible: b.id === baseSaved, zIndex: 0, preload: 2,
      source: b.url ? new ol.source.XYZ({ url: b.labelsUrl && baseLabels ? b.labelsUrl : b.url, maxZoom: b.max, attributions: b.attr, crossOrigin: null }) : null
    });
    map.addLayer(layer);
    return { id: b.id, title: b.title, sub: b.group, layer, labelsUrl: b.labelsUrl, url: b.url };
  });

  /* ---------- Ma'muriy chegaralar ---------- */
  const gjFmt = new ol.format.GeoJSON({ dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
  // Chegaralar rangi va qalinligi: foydalanuvchi o'zgartiradi, brauzerda saqlanadi
  const ADM_DEF = { adm0: { color: "#c8102e", width: 2.6, dash: false }, adm1: { color: "#ffd23f", width: 1.6, dash: true },
                    adm2: { color: "#ff8c1a", width: 1.2, dash: false }, adm3: { color: "#00c2d1", width: 1, dash: false } };
  const admSt = {};
  let savedAdm = {}; try { savedAdm = JSON.parse(localStorage.getItem("gp_admStyle")) || {}; } catch {}
  for (const k in ADM_DEF) admSt[k] = { ...ADM_DEF[k], ...(savedAdm[k] || {}) };
  const admStroke = k => new ol.style.Stroke({ color: admSt[k].color, width: admSt[k].width, lineDash: admSt[k].dash ? [admSt[k].width * 5, admSt[k].width * 3] : undefined });
  const adm0 = new ol.layer.Vector({
    zIndex: 40,
    source: new ol.source.Vector({ features: gjFmt.readFeatures(window.UZ_ADM0) }),
    style: () => [
      new ol.style.Style({ stroke: new ol.style.Stroke({ color: "rgba(255,255,255,.85)", width: admSt.adm0.width + 3.4 }) }),
      new ol.style.Style({ stroke: admStroke("adm0") })
    ]
  });
  const adm1 = new ol.layer.Vector({
    zIndex: 39, declutter: true,
    source: new ol.source.Vector({ features: gjFmt.readFeatures(window.UZ_ADM1) }),
    style: (f, res) => [
      new ol.style.Style({ stroke: admStroke("adm1") }),
      ...(res < 2500 ? [new ol.style.Style({
        geometry: labelPoint,
        text: new ol.style.Text({
          text: f.get("Viloyat"), font: '600 13px "Red Hat Text",sans-serif',
          fill: new ol.style.Fill({ color: "#0b1f4b" }), stroke: new ol.style.Stroke({ color: "#fff", width: 3.5 }), overflow: true
        })
      })] : [])
    ]
  });
  // Ko'p bo'lakli hududlarda nomni faqat eng katta bo'lakka yozamiz
  function labelPoint(f) {
    const g = f.getGeometry();
    if (g.getType() !== "MultiPolygon") return g.getInteriorPoint();
    let best = null, area = -1;
    for (const p of g.getPolygons()) { const a = p.getArea(); if (a > area) { area = a; best = p; } }
    return best.getInteriorPoint();
  }
  // Tumanlar — yoqilganda yuklanadi
  const labelStyle = (txt, size) => new ol.style.Text({
    text: txt, font: `600 ${size}px "Red Hat Text",sans-serif`, overflow: false,
    fill: new ol.style.Fill({ color: "#0b1f4b" }), stroke: new ol.style.Stroke({ color: "#fff", width: 3 })
  });
  const hitFill = new ol.style.Fill({ color: "rgba(0,0,0,0.001)" });
  const adm2 = new ol.layer.Vector({
    zIndex: 38, declutter: true, visible: false, source: new ol.source.Vector(),
    style: (f, res) => [
      new ol.style.Style({ stroke: admStroke("adm2"), fill: hitFill }),
      ...(res < 300 ? [new ol.style.Style({ geometry: labelPoint, text: labelStyle(f.get("Tuman"), 12) })] : [])
    ]
  });
  // MFY — 11-masshtabdan boshlab, faqat ekrandagi viloyatlar yuklanadi
  const adm3 = new ol.layer.Vector({
    zIndex: 37, declutter: true, visible: false, minZoom: 11, source: new ol.source.Vector(),
    style: (f, res) => [
      new ol.style.Style({ stroke: admStroke("adm3"), fill: hitFill }),
      ...(res < 20 ? [new ol.style.Style({ geometry: labelPoint, text: labelStyle(f.get("MFY nomi"), 11) })] : [])
    ]
  });
  const ADMIN = [adm0, adm1, adm2, adm3];
  ADMIN.forEach(l => map.addLayer(l));
  [["Respublika chegarasi"], ["Viloyatlar chegarasi"], ["Tumanlar chegarasi"], ["MFY chegarasi"]].forEach(([t], i) => ADMIN[i].set("title", t));

  const loadScript = src => new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = src; s.onload = ok; s.onerror = () => no(new Error(src + " yuklanmadi"));
    document.head.appendChild(s);
  });
  let tumanLoading = null;
  // O'zbek kirill → lotin (tuman nomlari manbada kirillcha)
  const LAT = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh", ъ: "'", ь: "", ы: "i", э: "e", ю: "yu", я: "ya", ў: "o'", қ: "q", ғ: "g'", ҳ: "h" };
  function lat(s) {
    if (!/[\u0400-\u04FF]/.test(s || "")) return s;
    return String(s).replace(/\s+/g, " ").replace(/[\u0400-\u04FF]/g, (ch, i, str) => {
      const lo = ch.toLowerCase(), up = ch !== lo;
      let r = LAT[lo] ?? ch;
      if (lo === "е" && (i === 0 || /[\s\-аеёиоуўэюяъь]/i.test(str[i - 1]))) r = "ye";
      return up ? (r.length > 1 && str[i + 1] && str[i + 1] === str[i + 1].toUpperCase() && /[\u0400-\u04FF]/.test(str[i + 1]) ? r.toUpperCase() : r.charAt(0).toUpperCase() + r.slice(1)) : r;
    }).trim();
  }
  const ensureTuman = () => tumanLoading || (tumanLoading = loadScript("data/tuman.js").then(() => {
    const fs = gjFmt.readFeatures(window.UZ_TUMAN);
    fs.forEach(f => { f.set("Tuman", lat(f.get("Tuman")), true); f.set("Viloyat", lat(f.get("Viloyat")), true); });
    adm2.getSource().addFeatures(fs);
    delete window.UZ_TUMAN;
  }).catch(e => { tumanLoading = null; throw e; }));
  adm2.on("change:visible", () => {
    if (!adm2.getVisible() || tumanLoading) return;
    toast("Tumanlar chegarasi yuklanmoqda…");
    ensureTuman().then(() => toast(`Tumanlar: ${adm2.getSource().getFeatures().length} ta`)).catch(e => toast(esc(e.message), true));
  });
  const mfyLoaded = new Set(), mfyPromise = {};
  const ensureMfy = kod => mfyPromise[kod] || (mfyLoaded.add(kod), mfyPromise[kod] = loadScript(`data/mfy/${kod}.js`).then(() => {
    adm3.getSource().addFeatures(gjFmt.readFeatures(window.UZ_MFY[kod]));
    delete window.UZ_MFY[kod];
  }).catch(e => { mfyLoaded.delete(kod); delete mfyPromise[kod]; throw e; }));
  // Nuqta (EPSG:3857) qaysi viloyat, tuman va MFY ichida ekanini aniqlaydi
  async function adminLookup(c) {
    const at = (src, key) => src.getFeaturesAtCoordinate(c)[0]?.get(key) ?? "";
    const vf = adm1.getSource().getFeaturesAtCoordinate(c)[0];
    const res = { viloyat: vf?.get("Viloyat") || "", tuman: "", mfy: "" };
    if (!vf) return res;
    try { await ensureTuman(); res.tuman = at(adm2.getSource(), "Tuman"); } catch {}
    try { await ensureMfy(vf.get("Kod")); res.mfy = at(adm3.getSource(), "MFY nomi"); } catch {}
    return res;
  }
  function loadMfy() {
    if (!adm3.getVisible()) return;
    if (map.getView().getZoom() < 11) return toast("MFY chegaralari 11-masshtabdan ko'rinadi — yaqinlashtiring");
    const ext = ol.proj.transformExtent(map.getView().calculateExtent(map.getSize()), "EPSG:3857", "EPSG:4326");
    for (const r of window.UZ_MFY_INDEX || []) {
      if (mfyLoaded.has(r.kod) || !ol.extent.intersects(ext, r.bbox)) continue;
      toast(`MFY: ${esc(r.nomi)} (${r.soni} ta) yuklanmoqda…`);
      ensureMfy(r.kod).catch(e => toast(esc(e.message), true));
    }
  }
  adm3.on("change:visible", loadMfy);
  map.on("moveend", loadMfy);

  /* ---------- Holat ---------- */
  const sections = [
    { id: "base", title: "Asosiy xaritalar", short: "AX", color: "#0b1f4b", radio: true, items: baseItems },
    { id: "admin", title: "Ma'muriy-hududiy chegaralar", short: "MH", color: "#c8102e", items: [
      { id: "adm0", title: "Respublika chegarasi", layer: adm0, color: admSt.adm0.color, adm: "adm0", meta: "UZB_boundary · WGS-84" },
      { id: "adm1", title: "Viloyatlar chegarasi", layer: adm1, color: admSt.adm1.color, adm: "adm1", meta: "14 hudud" },
      { id: "adm2", title: "Tumanlar chegarasi", layer: adm2, color: admSt.adm2.color, adm: "adm2", meta: "205 tuman · yoqilganda yuklanadi" },
      { id: "adm3", title: "MFY chegarasi", layer: adm3, color: admSt.adm3.color, adm: "adm3", meta: "9379 MFY · 11-masshtabdan, ekrandagi viloyat yuklanadi" }
    ] },
    ...C.groups.map(g => ({ ...g, upload: true, items: [] }))
  ];
  // Yig'ilgan bo'limlar brauzerda eslab qolinadi
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("gp_" + k)) ?? d; } catch { return d; } },
                  set(k, v) { try { localStorage.setItem("gp_" + k, JSON.stringify(v)); } catch {} } };
  const collapsed = new Set(store.get("collapsed", ["sub:base:Boshqa manbalar", ...C.groups.filter(g => g.id !== "imp").map(g => g.id)]));
  /* ---------- Katta qatlam filtri (viloyat → tuman). Tanlov shu brauzerda saqlanadi ---------- */
  const fltOpen = new Set(), fltKids = new Set();
  const vilAt = c => adm1.getSource().getFeaturesAtCoordinate(c)[0]?.get("Viloyat");
  const fltKeys = rec => [rec.pid, rec.srv != null && "srv_" + rec.srv].filter(Boolean);
  function fltPanel(it) {
    const g = it.lt.groups(lat, vilAt), f = it.flt || { v: [], t: [] }, cmp = (a, b) => a.name.localeCompare(b.name, "uz");
    const num = n => n.toLocaleString("ru-RU");
    const rows = g.V.map((v, i) => ({ ...v, i })).sort(cmp).map(v => {
      const on = f.v.includes(v.name), k = it.id + "|" + v.name, ts = g.T.filter(t => t.v === v.i), open = fltKids.has(k) && ts.length > 1;
      return `<div class="flt-v"><label><input type="checkbox" data-act="fltv" data-k="${esc(v.name)}" ${on ? "checked" : ""}><span>${esc(v.name)}</span><small>${num(v.n)}</small></label>
        ${ts.length > 1 ? `<button type="button" data-act="fltkids" data-k="${esc(v.name)}" aria-expanded="${open}" title="Tumanlar" aria-label="${esc(v.name)}: tumanlar">${icon.caret}</button>` : ""}</div>
        ${open ? `<div class="flt-t">${ts.sort(cmp).map(t => `<label><input type="checkbox" data-act="fltt" data-k="${esc(t.key)}" data-v="${esc(v.name)}" ${f.t.includes(t.key) ? "checked" : ""}><span>${esc(t.name)}</span><small>${num(t.n)}</small></label>`).join("")}</div>` : ""}`;
    }).join("");
    return `<div class="opts flt"><div class="meta">${it.lt.mask ? `Ko'rsatilmoqda: <b>${num(it.lt.shown)}</b> / ${num(it.lt.n)}` : "Kerakli viloyatni belgilang. Belgilanmasa hammasi ko'rinadi."}${g.approx ? " Faylda viloyat ustuni yo'q, chegara bo'yicha taxminan ajratildi (1 km)." : ""}</div>
      <div class="flt-l">${rows}</div>${it.lt.mask ? `<button type="button" class="linkbtn" data-act="fltclear">Filtrni tozalash</button>` : ""}</div>`;
  }
  function setFlt(it, f, zoom) {
    it.flt = f.v.length ? f : null;
    it.lt.setFilter(it.flt, lat, vilAt); it.extent = it.lt.view;
    const all = store.get("liteFlt", {}); for (const k of fltKeys(it.rec)) { if (it.flt) all[k] = it.flt; else delete all[k]; }
    store.set("liteFlt", all);
    if (zoom && it.lt.shown) map.getView().fit(it.extent, { padding: [40, 40, 40, 40], maxZoom: 17, duration: 400 });
    render(); window.GPTable?.reload?.(it);
  }
  function fltClick(it, t) {
    const f = { v: [...(it.flt?.v || [])], t: [...(it.flt?.t || [])] }, k = t.dataset.k, flip = (a, x, on) => { const i = a.indexOf(x); if (on && i < 0) a.push(x); if (!on && i >= 0) a.splice(i, 1); };
    if (t.dataset.act === "fltv") {
      flip(f.v, k, t.checked);
      if (!t.checked) { const g = it.lt.groups(lat, vilAt), own = new Set(g.T.filter(x => g.V[x.v].name === k).map(x => x.key)); f.t = f.t.filter(x => !own.has(x)); }
    } else { flip(f.t, k, t.checked); if (t.checked) flip(f.v, t.dataset.v, true); }
    setFlt(it, f, true);
  }
  const opened = new Set(); // sozlamalari ochilgan qatlamlar
  const toggleKey = k => { collapsed.has(k) ? collapsed.delete(k) : collapsed.add(k); store.set("collapsed", [...collapsed]); render(); };

  /* ---------- Panel ---------- */
  const tree = $("layerTree");
  const icon = {
    zoom: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M10 3a7 7 0 1 0 4.2 12.6l5.1 5.1 1.4-1.4-5.1-5.1A7 7 0 0 0 10 3Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" fill="currentColor"/></svg>',
    del: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Z" fill="currentColor"/></svg>',
    caret: '<svg class="g-caret" viewBox="0 0 24 24" width="18" height="18"><path d="m7 9 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    gear: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 7h10M18 7h2M4 17h2M10 17h10" stroke="currentColor" stroke-width="2" fill="none"/><circle cx="16" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="17" r="2.2" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    cloud: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 19a5 5 0 0 1-.6-10A6.5 6.5 0 0 1 19 9.5a4.8 4.8 0 0 1-1 9.5H7Zm5-10-4 4h3v4h2v-4h3l-4-4Z" fill="currentColor"/></svg>',
    table: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 5h16v14H4Z M4 10h16M4 14.5h16M10 5v14" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>',
    filter: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M4 5h16l-6.2 7.4V19l-3.6-2v-4.6Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
    folder: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M3 6a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2"/></svg>'
  };

  function itemRow(sec, it, child) {
    const vis = it.layer.getVisible();
    const type = sec.radio ? "radio" : "checkbox";
    const vs = it.rec?.kind === "vector" && !it.children ? it.rec.style || {} : null;
    const sw = it.color ? `<i class="swatch" style="border-color:${safeColor(vs?.stroke || it.color)};background:${rgba(vs?.fill || it.color, Math.max(0.15, vs?.op ?? 0.2))}"></i>` : "";
    const kidKey = "kids:" + it.id;
    const A = window.GPAuth, ws = !!it.rec?.ws, onSrv = !ws && !!(it.rec?.remote || it.rec?.srv), priv = !!it.rec?.priv;
    const isPub = onSrv && !priv;
    const share = !ws && A?.canEdit() && sec.upload && !child && it.rec && !it.rec.link && !it.rec.acl && (!it.rec.remote || priv)
      ? `<button data-act="share" class="${isPub ? "on" : ""}" title="${isPub ? "Umumiy (hamma ruxsatli foydalanuvchi ko'radi)" : "Umumiyga chiqarish — ruxsatli foydalanuvchilar ko'radi"}" aria-label="Umumiyga chiqarish">${icon.cloud}</button>` : "";
    const cloud = onSrv ? `<i class="cloud-mark${priv ? " priv" : ""}" title="${it.rec?.acl ? "Faqat ruxsatli foydalanuvchilar ko'radi, mehmon ko'rmaydi" : priv ? "Shaxsiy: serverda, faqat sizning qurilmalaringizda" : "Umumiy qatlam (serverda)" + (it.rec.author ? " · " + esc(it.rec.author) : "")}">${it.rec?.acl ? "🔒" : priv ? "⟳" : "☁"}</i>` : "";
    const kids = it.children ? `<button data-act="kids" title="Ichki qatlamlar" aria-label="Ichki qatlamlarni yoyish" aria-expanded="${!collapsed.has(kidKey)}" class="${collapsed.has(kidKey) ? "" : "on"}">${icon.caret}</button>` : "";
    const tools = sec.radio ? (it.labelsUrl ? `<label class="lbl-tg" title="Sputnik ustida yozuvlar (joy nomlari, yo'llar)"><input type="checkbox" data-act="labels" ${baseLabels ? "checked" : ""}> Yozuvlar</label>` : "") : `<div class="i-tools">${kids}${share}
        ${it.lt ? `<button data-act="flt" title="${it.lt.mask ? "Filtr yoqilgan: " + esc(it.flt.v.join(", ")) : "Viloyat va tuman bo'yicha filtr"}" aria-label="Filtr" aria-expanded="${fltOpen.has(it.id)}" class="${it.lt.mask || fltOpen.has(it.id) ? "on" : ""}">${icon.filter}</button>` : ""}
        ${(it.rec?.kind === "vector" || it.wfs || /^adm[123]$/.test(it.adm || "") || (child && it.layer instanceof ol.layer.Vector)) ? `<button data-act="table" title="Atribut jadvali" aria-label="Atribut jadvali">${icon.table}</button>` : ""}
        ${it.extent ? `<button data-act="zoom" title="Qatlamga yaqinlashish" aria-label="Yaqinlashish">${icon.zoom}</button>` : ""}
        ${!child ? `<button data-act="opts" title="Shaffoflik va ma'lumot" aria-label="Sozlamalar" class="${opened.has(it.id) ? "on" : ""}">${icon.gear}</button>` : ""}
        ${sec.upload && !child && !ws && (!it.rec?.remote || A?.canEdit()) ? `<button data-act="del" title="O'chirish" aria-label="O'chirish">${icon.del}</button>` : ""}</div>`;
    const more = (it.lt && fltOpen.has(it.id) ? fltPanel(it) : "") + (!sec.radio && !child && opened.has(it.id) ? `<div class="opts">${it.meta ? `<div class="meta">${esc(it.meta)}</div>` : ""}
      ${it.adm ? `<div class="stylerow">
        <label>Rang <input type="color" value="${admSt[it.adm].color}" data-act="acolor" aria-label="Chiziq rangi"></label>
        <label>Qalinlik <input type="range" min="0.5" max="8" step="0.5" value="${admSt[it.adm].width}" data-act="awidth" aria-label="Chiziq qalinligi"><output>${admSt[it.adm].width}</output></label>
        <label class="h-chk"><input type="checkbox" ${admSt[it.adm].dash ? "checked" : ""} data-act="adash"> Uzuq chiziq</label>
        <button type="button" class="linkbtn" data-act="areset">Asl holi</button></div>` : ""}
      ${vs && !it.rec.ws ? `<div class="stylerow vstyle">
        <label>Chegara <input type="color" value="${safeColor(vs.stroke || it.color).slice(0, 7)}" data-act="vs" data-k="stroke" aria-label="Chegara rangi"></label>
        <label>Qalinlik <input type="range" min="0.5" max="8" step="0.5" value="${+vs.width || 2}" data-act="vs" data-k="width" aria-label="Chegara qalinligi"><output>${+vs.width || 2}</output></label>
        <label>Zalivka <input type="color" value="${safeColor(vs.fill || it.color).slice(0, 7)}" data-act="vs" data-k="fill" aria-label="Zalivka rangi"></label>
        <label>Zichlik <input type="range" min="0" max="1" step="0.05" value="${+(vs.op ?? 0.18)}" data-act="vs" data-k="op" aria-label="Zalivka zichligi"><output>${Math.round((vs.op ?? 0.18) * 100)}%</output></label>
        <button type="button" class="linkbtn" data-act="vsreset">Asl holi</button></div>` : ""}
      ${it.re ? `<div class="stylerow"><span>Tizim</span><button type="button" class="dd-btn light sm" data-act="recrs" title="Koordinata tizimini o'zgartirish">${esc(it.re.title)}</button></div>` : ""}
      <div class="opacity">Shaffoflik <input type="range" min="0" max="1" step="0.05" value="${it.layer.getOpacity()}" data-act="op" aria-label="Shaffoflik"></div></div>` : "");
    return `<div class="item" data-sec="${sec.id}" data-id="${it.id}">
      <input type="${type}" name="${sec.id}" ${vis ? "checked" : ""} id="chk_${it.id}" data-act="vis">
      <label for="chk_${it.id}" title="${esc(it.title + (it.meta ? " — " + it.meta : ""))}">${sw}<span>${esc(it.title)}</span>${cloud}</label>${tools}${more}</div>`;
  }

  function render() {
    tree.innerHTML = sections.map(sec => {
      let body = "";
      if (sec.radio) {
        const subs = [...new Set(sec.items.map(i => i.sub))];
        body = subs.length === 1 && subs[0] == null ? (sec.items.some(i => i.layer.getVisible()) ? "" : `<p class="hint base-off">Fon xarita o'chirilgan. Yoqish uchun sarlavhadagi tugmani yoki xaritani tanlang.</p>`) + sec.items.map(i => itemRow(sec, i)).join("") : subs.map(s => {
          const k = `sub:${sec.id}:${s}`, on = sec.items.find(i => i.sub === s && i.layer.getVisible());
          return `<div class="subgroup ${collapsed.has(k) ? "collapsed" : ""}">
            <div class="sg-head" data-act="sub" data-key="${esc(k)}" role="button" tabindex="0" aria-expanded="${!collapsed.has(k)}">${icon.caret}<span>${esc(s)}</span>
            ${on ? `<em>${esc(on.title)}</em>` : ""}</div>
            <div class="sg-body">${sec.items.filter(i => i.sub === s).map(i => itemRow(sec, i)).join("")}</div></div>`;
        }).join("");
      } else {
        const shN = sec.items.filter(i => i.shadow).length, offN = sec.items.filter(i => i.srcOff).length;
        body = (offN ? `<p class="hint">${offN} ta ortofoto yashirin — ${!ortoSrc.disk && !ortoSrc.srv ? "papka va server" : !ortoSrc.disk ? "papka" : "server"} manbasi o'chirilgan (📁 tugmasi orqali yoqiladi).</p>` : "")
          + (shN ? `<p class="hint">${shN} ta server nusxasi yashirildi — bir xil nomli fayl kompyuterdagi papkadan ko'rsatilmoqda (server nusxasi o'chirilmagan).</p>` : "") + sec.items.filter(i => !i.shadow && !i.srcOff).map(it => itemRow(sec, it) + (it.children && !collapsed.has("kids:" + it.id) ? `<div class="sub">${it.children.map(c => itemRow(sec, c, true)).join("")}</div>` : "")).join("");
      }
      const empty = sec.upload && !sec.items.length ? `<p class="hint">${sec.hint ? esc(sec.hint) : sec.id === "imp" ? "DXF, KML/KMZ, GPX, GeoJSON, SHP, TXT/CSV/Excel (No, X, Y, H) faylini + bilan yuklang yoki xaritaga sudrab tashlang. Tizim va zona avtomatik aniqlanadi." : sec.split ? "UZKAD .shp yoki .zip yuklang (+). Maydon bo'yicha ichki qatlamlarga ajratiladi." : "Fayl yuklanmagan. Yuklash uchun + ni bosing."}</p>` : "";
      const n = sec.radio ? "" : sec.items.filter(i => !i.shadow && !i.srcOff).length || "";
      const anyOn = sec.items.some(i => !hiddenCopy(i) && i.layer.getVisible());
      const gvis = sec.items.length ? `<input type="checkbox" class="g-vis" data-act="gvis" data-sec="${sec.id}" ${anyOn ? "checked" : ""} title="${sec.radio ? (anyOn ? "Fon xaritani o'chirish" : "Fon xaritani yoqish") : (anyOn ? "Guruhdagi hamma qatlamni o'chirish" : "Guruhdagi hamma qatlamni yoqish")}" aria-label="${esc(sec.title)}: yoqish/o'chirish">` : "";
      return `<div class="group ${collapsed.has(sec.id) ? "collapsed" : ""}" data-sec="${sec.id}">
        <div class="g-head" data-act="toggle" role="button" tabindex="0" aria-expanded="${!collapsed.has(sec.id)}">${icon.caret}
          <span class="g-icon" style="background:${sec.color}">${esc(sec.short)}</span>
          <span class="g-title">${esc(sec.title)}</span><span class="g-count">${n}</span>${gvis}
          ${sec.id === "orto" ? `<button class="g-up" data-act="linkdir" data-sec="${sec.id}" title="Manba: kompyuterdagi papka / server — tanlash va papka ulash" aria-label="Ortofoto manbasi va papkadan ulash">${icon.folder}</button>` : ""}
          ${sec.id === "qx" ? `<button class="g-up" data-act="linkdir" data-sec="qx" title="Kompyuterdagi papkadan ulash — fayl nusxalanmaydi, mehmonlarga ko'rinmaydi" aria-label="${esc(sec.title)}: kompyuterdagi papkadan ulash">${icon.folder}</button>` : ""}
          ${sec.upload ? `<button class="g-up" data-act="upload" data-sec="${sec.id}" title="Fayl yuklash" aria-label="${esc(sec.title)}: fayl yuklash">${icon.plus}</button>` : ""}</div>
        <div class="g-body">${empty}${body}</div></div>`;
    }).join("");
  }

  const findItem = (secId, id) => {
    const sec = sections.find(s => s.id === secId);
    for (const it of sec.items) {
      if (it.id === id) return { sec, it };
      for (const c of it.children || []) if (c.id === id) return { sec, it: c, parent: it };
    }
    return { sec };
  };

  // Fon: tanlash, o'chirish (faol fonni qayta bosish yoki guruh katagi), eslab qolish
  function setBase(id) {
    baseItems.forEach(i => i.layer.setVisible(i.id === id));
    if (id) { baseLast = id; try { localStorage.setItem("gp_baseLast", JSON.stringify(id)); } catch {} }
    try { localStorage.setItem("gp_base", JSON.stringify(id || "off")); } catch {}
    render();
  }
  const groupMem = {};
  // Ro'yxatda va xaritada ko'rsatilmaydigan nusxa: diskdagisi bilan almashtirilgan yoki manbasi o'chirilgan
  const hiddenCopy = it => !!(it.shadow || it.srcOff);
  function setGroupVis(secId, on) {
    const sec = sections.find(s => s.id === secId); if (!sec) return;
    if (sec.radio) return setBase(on ? baseLast : null);
    // O'chirishdan oldin yoqilganlar eslab qolinadi; qayta yoqilganda faqat ular yoqiladi
    // Yashirin nusxalar hisobga olinmaydi, aks holda ro'yxatdagi qatlamlar o'chiqligicha qolib ketadi; ular o'z juftiga ergashadi
    const shown = sec.items.filter(i => !hiddenCopy(i));
    if (!on) groupMem[secId] = shown.filter(i => i.layer.getVisible()).map(i => i.id);
    const memIds = new Set(on ? groupMem[secId] : []), kept = shown.filter(i => memIds.has(i.id));
    const mem = kept.length ? new Set(kept) : null, names = new Set(kept.map(i => baseName(i.rec?.name)));
    for (const it of sec.items) {
      if (mem && !(hiddenCopy(it) ? names.has(baseName(it.rec?.name)) : mem.has(it))) continue;
      it.layer.setVisible(on);
      // Guruh o'chirilganda ichki qatlamlar holati saqlanadi (faqat ota qatlam yashiriladi); yoqilganda hammasi o'chiq bo'lsa — hammasi yoqiladi
      if (it.children && on && !it.children.some(c => c.layer.getVisible())) it.children.forEach(c => c.layer.setVisible(true));
      if (it.rec) { it.rec.vis = on; if (it.children) it.rec.hidden = it.children.filter(c => !c.layer.getVisible()).map(c => c.key); saveRec(it.rec); }
    }
    render();
  }
  // Faol fon radiosini qayta bosish — fonni o'chiradi
  let radioWasOn = false;
  tree.addEventListener("pointerdown", e => { const r = e.target.closest(".item")?.querySelector('input[type=radio]'); radioWasOn = !!(r && r.checked && (e.target === r || e.target.closest("label")?.htmlFor === r.id)); });
  tree.addEventListener("click", e => {
    const r = e.target.matches?.('input[type=radio][data-act="vis"]') ? e.target : null;
    if (r && radioWasOn) { radioWasOn = false; r.checked = false; return setBase(null); }
    const t = e.target.closest("[data-act]");
    if (!t) return;
    const act = t.dataset.act;
    if (act === "linkdir") {
      e.stopPropagation();
      const secId = t.dataset.sec, its = sections.find(x => x.id === secId).items;
      if (secId !== "orto") return canUp() ? linkDir(secId) : toast(NO_UP, true); // manba tanlovi (disk/server) faqat ortofotoda
      const nd = its.filter(i => i.rec?.link).length, ns = its.length - nd, ck = v => v ? "☑" : "☐";
      return openDd(t, [
        { group: "Qayerdan ko'rsatilsin", value: "disk", label: `${ck(ortoSrc.disk)} 💻 Kompyuterdagi papka (${nd})` },
        { group: "Qayerdan ko'rsatilsin", value: "srv", label: `${ck(ortoSrc.srv)} ☁ Server / brauzer (${ns})` },
        { group: "Papka", value: "link", label: "📁 Papkani ulash…" }
      ], null, v => {
        if (v === "link") { if (!canUp()) return toast(NO_UP, true); return linkDir(secId); }
        ortoSrc[v] = !ortoSrc[v]; localStorage.setItem("gp_ortoSrc", JSON.stringify(ortoSrc));
        rasShSig = null; rasRun();
      });
    }
    if (act === "upload") { e.stopPropagation(); const us = sections.find(s => s.id === t.dataset.sec); return us?.onAdd ? us.onAdd() : pickFiles(t.dataset.sec); }
    if (act === "gvis") { e.stopPropagation(); return setGroupVis(t.dataset.sec, t.checked); }
    if (act === "toggle") return toggleKey(t.closest(".group").dataset.sec);
    if (act === "sub") return toggleKey(t.dataset.key);
    const row = t.closest(".item");
    if (!row) return;
    const { sec, it } = findItem(row.dataset.sec, +row.dataset.id || row.dataset.id);
    if (act === "kids") return toggleKey("kids:" + it.id);
    if (act === "table") return window.GPTable?.open(it);
    if (act === "areset") return setAdm(it, { ...ADM_DEF[it.adm] }, true);
    if (act === "vsreset") { delete it.rec.style; it.layer.setStyle(vecStyle(it.color)); saveRec(it.rec); return render(); }
    if (act === "flt") { fltOpen.has(it.id) ? fltOpen.delete(it.id) : fltOpen.add(it.id); return render(); }
    if (act === "fltkids") { const k = it.id + "|" + t.dataset.k; fltKids.has(k) ? fltKids.delete(k) : fltKids.add(k); return render(); }
    if (act === "fltclear") return setFlt(it, { v: [], t: [] }, true);
    if (act === "opts") { opened.has(it.id) ? opened.delete(it.id) : opened.add(it.id); return render(); }
    if (act === "zoom" && it.extent) map.getView().fit(it.extent, { padding: [40, 40, 40, 40], maxZoom: 19, duration: 400 });
    if (act === "recrs") {
      const items = CRS.LIST.filter(c => c.code !== "EPSG:3857").map(c => ({ value: c.code, label: c.title, group: /^EPSG:326/.test(c.code) ? "WGS-84 UTM" : /284|GK/.test(c.code) ? "SK-42 Gauss-Kryuger" : "Geografik" }));
      return openDd(t, items, it.re.code, v => reproject(sec, it, v));
    }
    if (act === "share") {
      if (it.rec.srv && !it.rec.priv) return toast(`<b>${esc(it.title)}</b> allaqachon umumiy. Barcha ruxsatli foydalanuvchilar ko'radi.`);
      t.disabled = true;
      return window.GPAuth.share(it.rec).then(id => { it.rec.srv = id; it.rec.priv = false; it.rec.author = window.GPAuth.name(); saveRec(it.rec); render(); toast(`<b>${esc(it.title)}</b> serverga saqlandi. Endi ruxsatli foydalanuvchilar ham ko'radi.`); })
        .catch(e => { console.error(e); t.disabled = false; toast("Serverga saqlanmadi: " + esc(e.message || e), true); });
    }
    if (act === "del") {
      const srv = it.rec?.srv && window.GPAuth?.canEdit() ? it.rec.srv : null;
      const txt = srv && it.rec.priv ? `"${it.title}" qatlami serverdan va barcha qurilmalaringizdan o'chiriladi. Davom etilsinmi?`
        : srv ? `"${it.title}" umumiy qatlami serverdan ham o'chiriladi va boshqa foydalanuvchilarda ham yo'qoladi. Davom etilsinmi?`
        : `"${it.title}" qatlami xaritadan va brauzer xotirasidan o'chirilsinmi?`;
      return dialog({ title: "Qatlamni o'chirish", text: txt, ok: "O'chirish", danger: true }).then(async yes => {
        if (!yes) return;
        if (srv) {
          try { await window.GPAuth.remove(srv); }
          catch (e) { console.error(e); return toast("Serverdan o'chirilmadi: " + esc(e.message || e), true); }
          sections.forEach(s => s.items.filter(x => x !== it && (x.rec?.srv === srv)).forEach(x => { map.removeLayer(x.layer); s.items = s.items.filter(y => y !== x); }));
        }
        map.removeLayer(it.layer);
        (it.urls || []).forEach(u => URL.revokeObjectURL(u));
        sec.items = sec.items.filter(x => x !== it);
        if (it.rec) DB.del(it.rec.pid).catch(console.error);
        it.onDel?.();
        render();
      });
    }
  });
  async function reproject(sec, it, code) {
    if (code === it.re.code) return;
    const rec = it.rec, idx = sec.items.indexOf(it);
    const zm = /GK(\d+)$|^EPSG:326(\d\d)$|^EPSG:284(\d\d)$/.exec(code);
    if (zm) store.set("lastZone", zm[2] ? { s: "wgs", z: +zm[2] } : { s: "sk42", z: +(zm[1] || zm[3]) });
    try {
      const reg = CRS.register(code);
      const nr = { ...rec, code: reg.code, title: reg.title, crsText: reg.code };
      const lt = rec.lite && it.lt.reproject(rec.code.startsWith("CUSTOM") ? CRS.register(rec.crsText).code : rec.code, reg.code);
      if (lt) nr.gjz = await lt.pack();
      else if (rec.kind === "vector") nr.gj = CRS.geojsonToWgs(JSON.parse(JSON.stringify(rec.orig)), reg.code);
      const ni = buildItem(nr, sec, lt);
      map.removeLayer(it.layer); (it.urls || []).forEach(u => URL.revokeObjectURL(u));
      sec.items.splice(idx, 1, ni); opened.add(ni.id); render();
      await saveRec(nr);
      const w = ni.extent && isFinite(ni.extent[0]) && !inUzRegion(ni.extent) ? " — O'zbekiston hududidan tashqariga tushdi" : "";
      toast(`<b>${esc(rec.name)}</b>: ${esc(reg.title)}${w}`, !!w);
    } catch (e) { toast("Xato: " + esc(e.message), true); }
  }
  tree.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && /^(toggle|sub)$/.test(e.target.dataset.act)) { e.preventDefault(); e.target.click(); } });
  tree.addEventListener("change", e => {
    const t = e.target, row = t.closest(".item");
    if (!row) return;
    const { sec, it } = findItem(row.dataset.sec, +row.dataset.id || row.dataset.id);
    if (t.dataset.act === "fltv" || t.dataset.act === "fltt") return fltClick(it, t);
    if (t.dataset.act === "adash") return setAdm(it, { dash: t.checked });
    if (t.dataset.act === "labels") {
      baseLabels = t.checked;
      try { localStorage.setItem("gp_baseLabels", JSON.stringify(baseLabels)); } catch {}
      it.layer.getSource().setUrl(baseLabels ? it.labelsUrl : it.url);
      if (!it.layer.getVisible()) setBase(it.id);
      return;
    }
    if (t.dataset.act === "vis") {
      if (sec.radio) { setBase(it.id); }
      else {
        it.layer.setVisible(t.checked);
        const { parent } = findItem(row.dataset.sec, +row.dataset.id || row.dataset.id);
        // Ichki qatlamli (bo'lingan) qatlam yoqilsa — ichki qatlamlar hammasi o'chiq qolib ketgan bo'lsa, hammasi yoqiladi
        if (t.checked && it.children && !it.children.some(c => c.layer.getVisible())) { it.children.forEach(c => c.layer.setVisible(true)); if (it.rec) it.rec.hidden = []; render(); }
        if (it.rec) { it.rec.vis = t.checked; saveRec(it.rec); }
        else if (parent?.rec) { parent.rec.hidden = parent.children.filter(c => !c.layer.getVisible()).map(c => c.key); saveRec(parent.rec); }
      }
    }
  });
  let vsT = null;
  // Chegara uslubini o'zgartirish
  function setAdm(it, patch, rerender) {
    Object.assign(admSt[it.adm], patch);
    it.color = admSt[it.adm].color;
    try { localStorage.setItem("gp_admStyle", JSON.stringify(admSt)); } catch {}
    it.layer.changed();
    if (rerender) render();
  }
  tree.addEventListener("input", e => {
    const a = e.target.dataset.act;
    if (a === "vs") {
      const row = e.target.closest(".item"), { it } = findItem(row.dataset.sec, +row.dataset.id || row.dataset.id), k = e.target.dataset.k;
      const st = it.rec.style = { ...(it.rec.style || {}), [k]: e.target.type === "range" ? +e.target.value : e.target.value };
      it.layer.setStyle(vecStyle(it.color, st));
      const o = e.target.nextElementSibling; if (o?.tagName === "OUTPUT") o.textContent = k === "op" ? Math.round(st.op * 100) + "%" : st.width;
      row.querySelector(".swatch").style.cssText = `border-color:${st.stroke || it.color};background:${rgba(st.fill || it.color, Math.max(0.15, st.op ?? 0.2))}`;
      clearTimeout(vsT); vsT = setTimeout(() => saveRec(it.rec), 400);
      return;
    }
    if (a === "acolor" || a === "awidth") {
      const row = e.target.closest(".item"), { it } = findItem(row.dataset.sec, row.dataset.id);
      if (a === "acolor") { setAdm(it, { color: e.target.value }); row.querySelector(".swatch").style.cssText = `border-color:${it.color};background:${it.color}33`; }
      else { setAdm(it, { width: +e.target.value }); e.target.nextElementSibling.textContent = e.target.value; }
      return;
    }
    if (e.target.dataset.act !== "op") return;
    const row = e.target.closest(".item");
    const it = findItem(row.dataset.sec, +row.dataset.id || row.dataset.id).it;
    it.layer.setOpacity(+e.target.value);
    if (it.rec) { it.rec.op = +e.target.value; clearTimeout(it._opT); it._opT = setTimeout(() => saveRec(it.rec), 400); }
  });

  $("menuBtn").addEventListener("click", () => { document.body.classList.toggle("panel-closed"); setTimeout(() => map.updateSize(), 220); });
  if (innerWidth < 760) document.body.classList.add("panel-closed");
  const setW = w => { w = Math.max(220, Math.min(480, w)); document.documentElement.style.setProperty("--panel-w", w + "px"); return w; };
  if (innerWidth >= 760) setW(store.get("panelW", 280));
  $("panelResize").addEventListener("pointerdown", e => {
    e.preventDefault();
    const move = ev => setW(ev.clientX);
    const up = ev => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); store.set("panelW", setW(ev.clientX)); map.updateSize(); };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  });

  /* ---------- Xabarlar ---------- */
  let toastT;
  // Xabar: har doim "Yopish" (×) tugmasi bor; xato/ogohlantirish o'zi yopilmaydi — OK bosilguncha turadi
  function toast(msg, err) {
    const el = $("toast");
    el.innerHTML = `<div class="t-body">${msg}</div>${err ? '<button type="button" class="t-ok">OK</button>' : ""}<button type="button" class="t-x" aria-label="Yopish" title="Yopish">×</button>`;
    el.className = "show" + (err ? " err" : "");
    clearTimeout(toastT);
    if (!err) toastT = setTimeout(() => (el.className = ""), 5000);
  }
  $("toast").addEventListener("click", e => { if (e.target.closest(".t-x,.t-ok")) { clearTimeout(toastT); $("toast").className = ""; } });

  // Umumiy so'rov oynasi: OK / Yopish tugmalari, Esc — yopish, Enter — OK
  // check berilsa — javob { ok, all } ko'rinishida ("hammasiga" katagi bilan)
  // Oynalar navbat bilan: ikkinchi so'rov birinchisini yopib yubormasin (aks holda birinchi jarayon to'xtab qoladi)
  let dlgQ = Promise.resolve();
  function dialog(o) { const p = dlgQ.then(() => dialog1(o)); dlgQ = p.catch(() => {}); return p; }
  function dialog1({ title, text, input, value = "", ok = "OK", cancel = "Yopish", danger, type = "text", check }) {
    return new Promise(done => {
      const d = $("dlg");
      $("dlgTitle").textContent = title || "";
      $("dlgText").textContent = text || "";
      const inp = $("dlgInput");
      inp.hidden = !input; inp.type = type; inp.value = value;
      $("dlgOk").textContent = ok; $("dlgCancel").textContent = cancel;
      $("dlgOk").classList.toggle("danger", !!danger);
      $("dlgChkL").hidden = !check; $("dlgChk").checked = false; $("dlgChkT").textContent = check || "";
      d.hidden = false;
      (input ? inp : $("dlgOk")).focus(); if (input) inp.select();
      const close = v => { if (check) v = { ok: !!v, all: $("dlgChk").checked }; d.hidden = true; d.onkeydown = $("dlgOk").onclick = $("dlgCancel").onclick = $("dlgX").onclick = d.onclick = null; done(v); };
      $("dlgOk").onclick = () => close(input ? inp.value : true);
      $("dlgCancel").onclick = $("dlgX").onclick = () => close(input ? null : false);
      d.onclick = e => { if (e.target === d) close(input ? null : false); };
      d.onkeydown = e => { if (e.key === "Escape") { e.preventDefault(); close(input ? null : false); } else if (e.key === "Enter" && e.target.tagName !== "BUTTON") { e.preventDefault(); close(input ? inp.value : true); } };
    });
  }

  /* ---------- Koordinata tizimi oynasi ---------- */
  function ask({ title, text, guess, prjTitle, fields, needCrs }) {
    return new Promise(done => {
      $("modalTitle").textContent = title;
      $("modalText").textContent = text;
      const sel = $("crsSelect");
      const opts = (prjTitle ? [{ code: "__prj", title: `Fayldagi .prj: ${prjTitle}` }] : []).concat(CRS.LIST);
      sel.innerHTML = opts.map(o => `<option value="${esc(o.code)}">${esc(o.title)}</option>`).join("");
      sel.value = prjTitle ? "__prj" : guess || "EPSG:4326";
      sel.disabled = !needCrs && !!prjTitle;
      $("crsCustom").value = "";
      $("crsCustom").closest(".modal-box").querySelector('label[for="crsCustom"]').hidden = !needCrs && !!prjTitle;
      $("crsCustom").hidden = !needCrs && !!prjTitle;
      const fw = $("fieldWrap");
      fw.hidden = !fields;
      if (fields) $("fieldSelect").innerHTML = `<option value="">— ajratmasdan, bitta qatlam</option>` +
        fields.list.map(f => `<option value="${esc(f.name)}">${esc(f.name)} (${f.n} xil qiymat)</option>`).join("");
      if (fields) $("fieldSelect").value = fields.best || "";
      $("modal").hidden = false;
      sel.focus();
      const close = val => { $("modal").hidden = true; $("modalOk").onclick = $("modalCancel").onclick = $("modalX").onclick = $("modal").onkeydown = null; done(val); };
      $("modalCancel").onclick = $("modalX").onclick = () => close(null);
      $("modal").onkeydown = e => { if (e.key === "Escape") close(null); };
      $("modalOk").onclick = () => close({ crs: $("crsCustom").value.trim() || sel.value, field: fields ? $("fieldSelect").value : "" });
    });
  }

  function splitFields(features) {
    const keys = Object.keys(features[0]?.properties || {});
    const list = keys.map(k => {
      const s = new Set();
      for (const f of features) { s.add(f.properties[k]); if (s.size > 60) break; }
      return { name: k, n: s.size };
    }).filter(f => f.n >= 2 && f.n <= 60);
    const pref = list.find(f => /tur|type|layer|sloy|qatlam|kateg|class|vid|kod|code|naznach|maqsad/i.test(f.name));
    return { list, best: (pref || list[0] || {}).name };
  }

  /* ---------- Fayl yuklash ---------- */
  const fileInput = $("fileInput");
  let pendingSec = null;
  const NO_UP = "Fayl yuklash faqat Tahrirlovchi yoki Administratorga ruxsat etilgan.";
  const canUp = () => document.body.classList.contains("can-draw");
  function pickFiles(secId) {
    if (!canUp()) return toast(NO_UP, true);
    pendingSec = secId;
    fileInput.accept = sections.find(s => s.id === secId).accept || "";
    fileInput.value = "";
    fileInput.click();
  }
  fileInput.addEventListener("change", () => { if (fileInput.files.length) handleFiles([...fileInput.files], pendingSec); });

  // Zona raqamisiz X,Y: barcha nomzod tizimlarda (SK-42 GK 10–13, UTM 40–43N) sinab ko'ramiz —
  // nuqtalar O'zbekiston chegarasiga to'liq tushadiganlari qoladi; fayl nomidagi zona, tanlangan tizim
  // va xarita markaziga yaqinlik bo'yicha eng mosi olinadi.
  const uzGeom = () => adm0.getSource().getFeatures()[0]?.getGeometry();
  function samplePts(r) {
    if (r.kind !== "vector") { const e = r.extent; return [[e[0], e[1]], [e[2], e[3]], [e[0], e[3]], [e[2], e[1]], r.sample]; }
    const out = [], fs = r.geojson.features, step = Math.max(1, Math.floor(fs.length / 40));
    const first = c => (typeof c[0] === "number" ? c : first(c[0]));
    for (let i = 0; i < fs.length && out.length < 60; i += step) { const c = fs[i].geometry?.coordinates; if (c) out.push(first(c)); }
    return out;
  }
  function zoneCands(r) {
    const g = uzGeom(); if (!g) return null;
    const pts = samplePts(r).filter(p => p && isFinite(p[0]) && isFinite(p[1]));
    if (!pts.length) return null;
    const nm = (r.name || "").toLowerCase();
    const zm = /(?:utm|zona|zone|зона|z)[\s_-]*(\d{2})|(\d{2})[\s_-]*(?:zona|zone|зона|n\b)/.exec(nm);
    const zHint = zm ? +(zm[1] || zm[2]) : null;
    // Mo'ljal: avval yuklangan qatlamlar yonida, bo'lmasa (yaqinlashtirilgan bo'lsa) xarita markazi
    let c = ol.proj.toLonLat(map.getView().getCenter()), refBonus = map.getView().getZoom() >= 8;
    const ext = ol.extent.createEmpty();
    sections.filter(x => x.upload).forEach(x => x.items.forEach(i => i.extent && isFinite(i.extent[0]) && ol.extent.extend(ext, i.extent)));
    if (!ol.extent.isEmpty(ext)) { c = ol.proj.toLonLat(ol.extent.getCenter(ext)); refBonus = true; }
    const last = store.get("lastZone", null); // oxirgi ishlatilgan zona (aniq aniqlangan yoki qo'lda tanlangan)
    const cands = [...[10, 11, 12, 13].map(z => ({ code: `SK42:GK${z}`, s: "sk42", z })), ...[40, 41, 42, 43].map(z => ({ code: `EPSG:326${z}`, s: "wgs", z }))];
    const ok = [];
    for (const k of cands) {
      const t = proj4(k.code, "EPSG:4326");
      let inside = 0, sx = 0, sy = 0;
      for (const p of pts) { const ll = t.forward([p[0], p[1]]); sx += ll[0]; sy += ll[1]; if (g.intersectsCoordinate(ol.proj.fromLonLat(ll))) inside++; }
      if (inside / pts.length < 0.9) continue;
      const lon = sx / pts.length, lat = sy / pts.length;
      let score = Math.hypot(lon - c[0], lat - c[1]);
      if (k.s !== sys) score += 0.01;            // tanlangan tizim ustun (bir xil joyda)
      if (!refBonus) score *= 0.2;                // butun respublika ko'rinib turibdi — markaz kuchsiz mo'ljal
      if (last && last.s === k.s && last.z === k.z && !refBonus) score -= 5;
      if (zHint && (zHint === k.z)) score -= 100; // fayl nomida zona ko'rsatilgan
      ok.push({ ...k, score, title: CRS.LIST.find(x => x.code === k.code).title });
    }
    if (!ok.length) return null;
    return ok.sort((a, b) => a.score - b.score);
  }
  function zonePick(ok) {
    const best = ok[0];
    const alt = [...new Set(ok.filter(o => o.s === best.s && o.z !== best.z).map(o => o.z + (best.s === "sk42" ? "-zona" : "N")))].join(", ");
    // Tasdiqlanmaganda: xuddi shu raqamlar tushishi mumkin bo'lgan ikkinchi tizim ham aytiladi (~1,8 km farq)
    const other = ok.some(o => o.s !== best.s && o.z === (best.s === "sk42" ? best.z + 30 : best.z - 30)) ? (best.s === "sk42" ? `WGS-84 / UTM ${best.z + 30}N` : `SK-42 ${best.z - 30}-zona`) : "";
    return { code: best.code, title: best.title, alt: [other, alt].filter(Boolean).join(", "), s: best.s, z: best.z };
  }
  function autoZone(r) { const ok = zoneCands(r); return ok && zonePick(ok); }
  // Fayl yuklanganda: nomzodlar relyef va sputnik surati bilan solishtirib tanlanadi (js/locate.js)
  async function autoZoneChecked(r) {
    const ok = zoneCands(r); if (!ok) return null;
    if (r.kind !== "vector" || ok.length < 2) return zonePick(ok);
    toast(`<b>${esc(r.name)}</b>: joylashuvi sputnik surati bilan solishtirilmoqda…`);
    const { cands, by } = await LOCATE.refine(ok, r.geojson);
    return { ...zonePick(cands), by };
  }

  async function resolveCrs(r, sec) {
    const isVec = r.kind === "vector";
    const fields = isVec && !r.lt && sec.split === true && r.geojson.features.length ? splitFields(r.geojson.features) : null;
    let prjInfo = null, warn = [];
    if (r.prj) { try { r.crsText = r.prj; prjInfo = CRS.register(r.prj); warn = prjInfo.warn; if (r.crsTitle) prjInfo.title = r.crsTitle; } catch (e) { warn.push(".prj o'qilmadi: " + e.message); } }
    if (!prjInfo && r.epsg && proj4.defs(r.epsg)) prjInfo = { code: r.epsg, title: r.epsg === "EPSG:4326" ? "WGS-84 (gradus)" : r.epsg, warn: [] };
    if (prjInfo && !fields) return { code: prjInfo.code, title: prjInfo.title, warn };

    if (r.forceCrs) { r.crsText = r.forceCrs; const reg = CRS.register(r.forceCrs); return { code: reg.code, title: reg.title, warn: reg.warn }; }
    // .prj yo'q: koordinatalarga qarab tizim va zonani aniqlaymiz
    if (!prjInfo && isVec) r.sample = CRS.sampleOf(r.geojson) || r.sample;
    const det = prjInfo ? null : CRS.detect(r.sample?.[0], r.sample?.[1]);
    if (det?.swap && isVec) { CRS.swapXY(r.geojson); r.lt?.swapXY(); r.sample = [r.sample[1], r.sample[0]]; warn.push("X va Y o'rni almashtirildi"); }
    if (det?.kind === "plain" && !fields) {
      const pick = await autoZoneChecked(r);
      if (pick?.by === "surat") {
        store.set("lastZone", { s: pick.s, z: pick.z });
        return { code: pick.code, title: pick.title, auto: true, warn: warn.concat([`tizim avtomatik aniqlandi: ${pick.title} (sputnik suratiga mos tushdi)`]) };
      }
      if (pick) return { code: pick.code, title: pick.title, auto: true,
        warn: warn.concat([`zona raqami yo'q — joylashuv bo'yicha ${pick.title} tanlandi${pick.alt ? ` (boshqa mumkin: ${pick.alt})` : ""}. Noto'g'ri bo'lsa qatlam ⚙ → Tizim`]) };
    }
    const zNow = sys === "sk42" ? pickZone(gkZone(centerLon())) : pickZone(zoneOf(centerLon()));
    const def = sys === "sk42" ? `SK42:GK${zNow}` : `EPSG:326${zNow}`;
    if (det?.sure && (!det.swap || isVec) && !fields) {
      const t = CRS.LIST.find(c => c.code === det.code)?.title || det.code;
      if (det.kind === "gk") store.set("lastZone", { s: "sk42", z: det.zone });
      return { code: det.code, title: t, warn: warn.concat([`tizim avtomatik aniqlandi: ${t}`]) };
    }
    const guess = det?.code || def;
    const why = !det ? "Koordinatalardan tizimni aniqlab bo'lmadi — tanlang."
      : det.kind === "plain" ? `Koordinatada zona raqami yo'q, shuning uchun yuqorida tanlangan tizim (${sys === "sk42" ? "SK-42" : "WGS-84"}) va xarita markazidagi ${zNow}-zona taklif qilindi. To'g'ri zonani tanlang.`
      : "Taxminiy tizim tanlandi, tekshiring.";
    const text = prjInfo
      ? `"${r.name}" — ${isVec ? r.count + " ta obyekt" : "rastr"}. Koordinata tizimi fayldan olindi.`
      : `"${r.name}"${r.fmt ? ` (${r.fmt})` : ""}: koordinata tizimi ko'rsatilmagan. Namuna: ${r.sample ? r.sample.map(v => +v.toFixed(3)).join(", ") : "—"}. ${why}`;
    const ans = await ask({ title: fields ? "UZKAD qatlamini sozlash" : "Koordinata tizimi", text, guess, prjTitle: prjInfo?.title, fields, needCrs: !prjInfo });
    if (!ans) return null;
    if (ans.crs === "__prj") return { code: prjInfo.code, title: prjInfo.title, warn, field: ans.field };
    r.crsText = ans.crs;
    const reg = CRS.register(ans.crs);
    return { code: reg.code, title: reg.title, warn: warn.concat(reg.warn), field: ans.field };
  }

  const labelTxt = (f, res) => {
    const t = f.get("__label");
    if (t == null || res > (f.get("__text") ? 20 : 8)) return null;
    return new ol.style.Text({ text: String(t), font: f.get("__text") ? "12px system-ui,sans-serif" : "600 11px system-ui,sans-serif", offsetY: f.get("__text") ? 0 : -12,
      fill: new ol.style.Fill({ color: "#111" }), stroke: new ol.style.Stroke({ color: "#fff", width: 3 }), overflow: true });
  };
  const rgba = (hex, a) => { const n = parseInt(String(hex).slice(1, 7), 16) || 0; return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  // st: { stroke, fill, op (0–1), width } — qatlam ⚙ ichida o'zgartiriladi
  // Ortofoto ekranda bo'lsa, poligon ichi bo'yalmaydi (faqat chegarasi) — surat ravshan ko'rinsin.
  // Zichlikni foydalanuvchi o'zi belgilagan bo'lsa, o'shanisi qoladi.
  let orthoOn = false;
  function vecStyle(color, st = {}) {
    const thin = new ol.style.Fill({ color: rgba(st.fill || color, 0.01) }), farThin = new ol.style.Fill({ color: rgba(st.stroke || color, 0.15) });
    const sc = st.stroke || color;
    const stroke = new ol.style.Stroke({ color: sc, width: st.width || 2 });
    const fill = new ol.style.Fill({ color: rgba(st.fill || color, st.op ?? 0.18) });
    const base = new ol.style.Style({ stroke, fill, image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: sc }), stroke: new ol.style.Stroke({ color: "#fff", width: 1.5 }) }) });
    const txt = new ol.style.Style({ stroke, fill });
    const farFill = new ol.style.Fill({ color: rgba(sc, 0.7) });
    const far = new ol.style.Style({ fill: farFill, image: new ol.style.Circle({ radius: 2, fill: new ol.style.Fill({ color: sc }) }) });
    const styled = (f, res) => {
      if (window.geoportal?.hide?.has(f)) return null; // js/hide.js: filtr bilan yashirilgan
      const see = orthoOn && st.op == null;
      if (f.get("__agg")) { far.setFill(see ? farThin : farFill); return far; } // uzoqdan: mayda obyektlar yaxlit dog' bo'lib ko'rinadi
      const t = labelTxt(f, res);
      if (f.get("__text")) { if (!t) return null; txt.setText(t); return txt; } // CAD matni: faqat yozuv
      base.setFill(see ? thin : fill);
      base.setText(t || null);
      return base;
    };
    styled.__hide = true;
    return styled;
  }

  function inUzRegion(ext3857) {
    const [x1, y1, x2, y2] = ol.proj.transformExtent(ext3857, "EPSG:3857", "EPSG:4326");
    return x2 > 54 && x1 < 75 && y2 > 36 && y1 < 47;
  }

  /* ---------- Yuklangan qatlamlarni brauzerda saqlash (IndexedDB) ---------- */
  const DB = (() => {
    let p;
    const open = () => p || (p = new Promise((ok, no) => {
      const q = indexedDB.open("geoportal", 1);
      q.onupgradeneeded = () => q.result.createObjectStore("layers", { keyPath: "pid" });
      q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
    }));
    const tx = (mode, fn) => open().then(db => new Promise((ok, no) => {
      const t = db.transaction("layers", mode), req = fn(t.objectStore("layers"));
      t.oncomplete = () => ok(req && req.result); t.onerror = () => no(t.error); t.onabort = () => no(t.error);
    }));
    return { put: rec => tx("readwrite", st => st.put(rec)), del: pid => tx("readwrite", st => st.delete(pid)), all: () => tx("readonly", st => st.getAll()) };
  })();
  /* ---- Katta vektor qatlam: geometriya xotirada faqat xaritada (OL) turadi; saqlash uchun siqilgan nusxa (gzip Blob) ---- */
  const BIG_FEATS = 20000;
  const rnd8 = (k, v) => typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1e8) / 1e8 : v; // 1e-8° ≈ 1 mm
  async function gjToGz(gj) {
    // Bo'laklab yoziladi — 150 MB lik bitta JSON satri yaratilmaydi
    const cs = new CompressionStream("gzip"), w = cs.writable.getWriter(), enc = new TextEncoder();
    const out = new Response(cs.readable).blob();
    const { features, ...head } = gj, h = JSON.stringify(head);
    await w.write(enc.encode(h.slice(0, -1) + (h.length > 2 ? "," : "") + '"features":['));
    for (let i = 0; i < features.length; i += 2000)
      await w.write(enc.encode((i ? "," : "") + features.slice(i, i + 2000).map(f => JSON.stringify(f, rnd8)).join(",")));
    await w.write(enc.encode("]}")); await w.close();
    return out;
  }
  const gzToGj = async blob => JSON.parse(await new Response(blob.stream().pipeThrough(new DecompressionStream("gzip"))).text());
  // rec.gj (katta) → rec.gjz; xaritadagi qatlam qurib bo'lingandan keyin chaqiriladi
  async function packBig(rec) {
    if (rec.kind !== "vector" || !rec.gj || (rec.gj.features?.length || 0) < BIG_FEATS || typeof CompressionStream === "undefined") return false;
    rec.gjz = await gjToGz(rec.gj); rec.gj = null;
    return true;
  }
  const saveRec = rec => rec.remote ? Promise.resolve() : DB.put(rec).catch(e => { console.error(e); toast("Qatlam brauzerga saqlanmadi (xotira yetmadi?) — sahifa yangilansa yo'qoladi: " + esc(e?.message || e), true); });

  async function addResult(r, sec) {
    const crs = await resolveCrs(r, sec);
    if (!crs) return null;
    const color = sec.id === "imp" ? PALETTE[(sec.items.length + 2) % PALETTE.length] : sec.color;
    const canRe = !r.prj || !!r.forceCrs;
    const rec = { pid: r.pid || Date.now() + "_" + Math.random().toString(36).slice(2, 8), t: r.t || Date.now(), sec: sec.id, name: r.name, kind: r.kind, color,
      code: crs.code, title: crs.title, crsText: crs.code.startsWith("CUSTOM") ? (r.crsText || crs.code) : crs.code, canRe, vis: true, op: 1 };
    if (r.lt) {
      // Yengil qatlam: ixcham massivlar, saqlash uchun siqilgan fayl (js/lite.js)
      r.lt.project(crs.code);
      Object.assign(rec, { lite: true, count: r.lt.n, fmt: r.fmt || "", gjz: await r.lt.pack() });
    } else if (r.kind === "vector") {
      if (canRe && !r.orig) r.orig = JSON.parse(JSON.stringify(r.geojson));
      CRS.geojsonToWgs(r.geojson, crs.code);
      let field = crs.field || "";
      if (!field && r.splitBy && sec.split !== false) {
        const n = new Set(r.geojson.features.map(f => f.properties?.[r.splitBy])).size;
        if (n > 1 && n <= 80) field = r.splitBy;
      }
      Object.assign(rec, { gj: r.geojson, field, orig: canRe ? r.orig : null, fmt: r.fmt || "", points: !!r.points });
    } else if (r.link) {
      // Kompyuterdagi papkaga ulangan: rasm saqlanmaydi, faqat yo'li va joylashuvi
      Object.assign(rec, { link: r.link, cog: !!r.cog, decode: r.decode, extent: r.extent, size: r.size, levels: r.levels });
      crs.warn = crs.warn.concat(r.warn || []);
    } else if (r.cog) {
      Object.assign(rec, { cog: true, blob: r.blob, extent: r.extent, size: r.size, levels: r.levels });
      crs.warn = crs.warn.concat(r.warn || []);
    } else {
      rec.blob = await new Promise(ok => r.canvas.toBlob(ok, "image/png"));
      Object.assign(rec, { extent: r.extent, size: r.size });
      crs.warn = crs.warn.concat(r.warn || []);
    }
    const big = rec.gj?.features.length >= BIG_FEATS && LITE.canFull(rec) && !rec.gj.features.some(f => f.properties?.__label != null);
    const item = buildItem(rec, sec, r.lt || (big && LITE.fromFeatures(rec.gj.features)));
    if (rec.kind === "vector") { r.geojson = null; await packBig(rec); } // xom GeoJSON xotiradan chiqariladi
    sec.items.unshift(item);
    if (collapsed.delete(sec.id)) store.set("collapsed", [...collapsed]);
    render();
    if (item.extent && isFinite(item.extent[0])) map.getView().fit(item.extent, { padding: [40, 40, 40, 40], maxZoom: 18, duration: 500 });
    await saveRec(rec);
    // Kirgan (ruxsatli) foydalanuvchida: boshqa qurilmalarda ham ko'rinishi uchun serverga shaxsiy nusxa
    if (!rec.link) window.GPAuth?.autoSync?.(rec)?.then(ok => { if (ok) { saveRec(rec); render(); } }).catch(e => console.error(e));
    const w = [...crs.warn, ...(r.warn && r.kind === "vector" ? r.warn : [])];
    if (item.extent && isFinite(item.extent[0]) && !inUzRegion(item.extent)) w.push("qatlam O'zbekiston hududidan tashqariga tushdi — koordinata tizimini tekshiring");
    return { name: r.name, warn: w, item };
  }

  /* ---------- Fondagi varaq: portal boshqa ishlarga xalaqit bermasin ---------- */
  // Foydalanuvchi boshqa varaqqa o'tsa: yangi ortofoto ochilmaydi, hisob-kitob to'xtaydi; SLEEP_MS dan keyin katta qatlamlar
  // va rastrlar xotiradan ham chiqariladi. Portalga qaytilganda hammasi o'zi tiklanadi.
  const SLEEP_MS = 300000;
  let asleep = false, sleepT = null, sleeping = null;
  const awakeQ = [];
  const paused = () => document.hidden || asleep;
  const awake = () => paused() ? new Promise(ok => awakeQ.push(ok)) : Promise.resolve();
  const allLt = () => sections.flatMap(s => s.items).filter(i => i.lt).map(i => i.lt);
  async function goSleep() {
    if (!document.hidden || asleep) return;
    asleep = true;
    lazyR.forEach(rasUnload);
    for (const lt of allLt()) { if (!document.hidden) return; try { await lt.sleep(() => document.hidden); } catch (e) { console.error(e); } }
  }
  async function wakeUp() {
    clearTimeout(sleepT);
    if (asleep) {
      const cover = document.createElement("div"); cover.className = "modal wake"; cover.setAttribute("role", "status");
      cover.innerHTML = `<div class="modal-box pr-busy"><span class="spin"></span><b>Qatlamlar tiklanmoqda…</b><p>Siz boshqa varaqda ishlaganingizda portal xotirani bo'shatgan edi.</p></div>`;
      if (allLt().some(l => l.asleep)) document.body.append(cover);
      await sleeping;
      const bad = [];
      for (const i of sections.flatMap(s => s.items)) if (i.lt?.asleep) { try { await i.lt.wake(); } catch (e) { console.error(e); bad.push(i.title); } }
      cover.remove(); asleep = false;
      if (bad.length) toast(`Tiklanmadi: ${bad.map(esc).join(", ")} — sahifani yangilang (F5)`, true);
    }
    if (document.hidden) return onVis();
    rasUpdate(); awakeQ.splice(0).forEach(f => f());
  }
  let waking = null;
  function onVis() {
    clearTimeout(sleepT);
    if (document.hidden) sleepT = setTimeout(() => { sleeping = goSleep(); }, SLEEP_MS);
    else waking ||= wakeUp().finally(() => { waking = null; });
  }
  document.addEventListener("visibilitychange", onVis);
  if (document.hidden) onVis();

  /* ---------- Rastrlar: xotirani tejash ---------- */
  // Bir vaqtda faqat RAS_MAX ta rastr ochiq turadi; boshqalari ekranda ramka (footprint) bo'lib ko'rinadi.
  // Ma'lumot (brauzer xotirasi yoki server) o'zgarmaydi — faqat ochish/yopish.
  // Piramidali ulangan .tif lar kichik masshtabda yengil nusxada (PV_LO) ochiladi, shuning uchun ularning ko'pi birga ko'rinadi.
  const RAS_MAX = { cog: 8, img: 12, lo: 250 }, RAS_MINPX = 40, LO_MINPX = 6, LO_MAXPX = 900;
  const loAble = rec => !!rec.link && rec.levels > 1 && (rec.decode === "tif" || (rec.cog && !hasGL()));
  // Ortofoto manbasi: kompyuterdagi papka (disk) va server/brauzer (srv) — alohida yoqib-o'chiriladi
  const ortoSrc = (() => { try { return { disk: true, srv: true, ...JSON.parse(localStorage.getItem("gp_ortoSrc") || "{}") }; } catch { return { disk: true, srv: true }; } })();
  const lazyR = new Set();
  const fpSrc = new ol.source.Vector();
  const fpLayer = new ol.layer.Vector({ source: fpSrc, zIndex: 11, style: f => new ol.style.Style({
    stroke: new ol.style.Stroke({ color: f.get("c") || "#e91e63", width: 1.5, lineDash: [6, 4] }),
    fill: new ol.style.Fill({ color: "rgba(233,30,99,0.04)" }) }) });
  fpLayer.set("noHit", true);
  map.addLayer(fpLayer);
  let rasErr = new Set();
  function rasUnload(it) {
    const L = it.lazy, r = L?.real; L && (L.want = false);
    if (!r) return;
    it.layer.getLayers().clear();
    try { r.getSource()?.dispose?.(); } catch {}
    if (L.pv) { L.pv.seq++; if (L.pv.url) URL.revokeObjectURL(L.pv.url); L.pv = null; }
    r.dispose(); L.real = null;
    it.urls.forEach(u => URL.revokeObjectURL(u)); it.urls = [];
    if (it.rec?.remote) delete it.rec.blob; // serverdan vaqtincha olingan nusxa xotiradan chiqariladi
  }
  // Xatolar bitta xabarga yig'iladi (169 ta fayl bo'lsa 169 ta oyna chiqmasin)
  let errQ = [], errT = null;
  function rasErrNote(it, e) {
    if (rasErr.has(it)) return; rasErr.add(it);
    errQ.push(`${it.title}: ${e?.message || e}`);
    clearTimeout(errT);
    errT = setTimeout(() => { const q = errQ; errQ = []; toast(`<b>${q.length} ta rastr ochilmadi:</b><br>${q.slice(0, 6).map(esc).join("<br>")}${q.length > 6 ? `<br>… va yana ${q.length - 6} ta` : ""}`, true); }, 400);
  }
  /* ---- Piramidasiz GeoTIFF: kichraytirilgan ko'rinish (keshlanadi) + ekrandagi qism to'liq aniqlikda ---- */
  const PV_PX = 2048, PV_LO = 512, pvCache = new Map(), pvCacheLo = new Map(); // key → Blob (webp), oxirgi 60 / 400 tasi
  const pvKeep = (lo, key, blob) => { const c = lo ? pvCacheLo : pvCache; c.delete(key); c.set(key, blob); if (c.size > (lo ? 400 : 60)) c.delete(c.keys().next().value); };
  let pvRun = 0; const pvWait = [];
  const pvSlot = () => new Promise(ok => { if (pvRun < 2) { pvRun++; ok(); } else pvWait.push(ok); });
  const pvFree = () => { const n = pvWait.shift(); n ? n() : pvRun--; };
  // .tif ni ochish (LZW, Deflate, JPEG) alohida oqimda — xarita va sahifa qotmaydi
  let tifPool = null;
  const pool = () => { if (tifPool === null) { try { tifPool = new GeoTIFF.Pool(2); } catch (e) { console.error(e); tifPool = undefined; } } return tifPool; };
  const pvKey = rec => (rec.link ? rec.link.dir + "/" + rec.link.path : rec.pid || rec.name) + "|" + (rec.size || []).join("x");
  async function readRGBA(img, win, w, h) {
    // Gorizontal bo'laklab o'qiladi — katta faylda ham xotira ko'p ketmaydi
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    const nd = img.getGDALNoData ? img.getGDALNoData() : null, spp = img.getSamplesPerPixel();
    const bits = (img.getBitsPerSample && img.getBitsPerSample()) || 8;
    if (bits !== 8) {
      const [band] = await img.readRasters({ window: win, width: w, height: h, samples: [0], pool: pool() });
      let mn = Infinity, mx = -Infinity; for (const v of band) if (v !== nd && isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; }
      const k = mx > mn ? 255 / (mx - mn) : 0, out = ctx.createImageData(w, h);
      for (let i = 0; i < band.length; i++) { const v = band[i], g = (v - mn) * k; out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = g; out.data[i * 4 + 3] = v === nd || !isFinite(v) ? 0 : 255; }
      ctx.putImageData(out, 0, 0); return cv;
    }
    const srcH = win[3] - win[1], band = Math.max(1, Math.ceil(h * 1024 / srcH)); // ~1024 manba qatori bir bo'lakda
    for (let y = 0; y < h; y += band) {
      const hh = Math.min(band, h - y);
      const y0 = win[1] + Math.floor(y * srcH / h), y1 = Math.max(y0 + 1, win[1] + Math.floor((y + hh) * srcH / h));
      const rgb = await img.readRGB({ window: [win[0], y0, win[2], Math.min(win[3], y1)], width: w, height: hh, interleave: true, enableAlpha: spp === 4, pool: pool() });
      const n = w * hh, st = rgb.length / n, out = ctx.createImageData(w, hh);
      for (let i = 0; i < n; i++) {
        const r = rgb[i * st], g = rgb[i * st + 1], b = rgb[i * st + 2];
        out.data[i * 4] = r; out.data[i * 4 + 1] = g; out.data[i * 4 + 2] = b;
        out.data[i * 4 + 3] = (nd !== null && r === nd && g === nd && b === nd) ? 0 : st === 4 ? rgb[i * st + 3] : 255;
      }
      ctx.putImageData(out, 0, y);
    }
    return cv;
  }
  // Boshqa kompyuterlar uchun kichraytirilgan ko'rinish; kerak bo'lmasa (piramidasi bor yoki kichik) null
  async function linkPreview(rec) {
    if (rec.kind !== "raster" || !(rec.cog || rec.decode === "tif")) return null;
    const f = rec.link ? await linkFile(rec) : rec.blob; if (!f) return null;
    const tiff = await GeoTIFF.fromBlob(f), img = await tiff.getImage(), W = img.getWidth(), H = img.getHeight();
    if (rec.cog && (Math.max(W, H) <= PV_PX || await tiff.getImageCount().catch(() => 1) > 1)) return null;
    const s = Math.min(1, PV_PX / Math.max(W, H));
    await pvSlot();
    try { return await cvBlob(await readRGBA(img, [0, 0, W, H], Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s)))); } finally { pvFree(); }
  }
  // Ulangan faylning serverdagi nomi: @papka/ichki/yo'l.tif
  const linkName = rec => { const h = dirs.get(rec.link?.dir); return h ? `@${h.name}/${rec.link.path}` : null; };
  const linkReady = async rec => { try { return (await dirs.get(rec.link.dir)?.queryPermission({ mode: "read" })) === "granted"; } catch { return false; } };
  const cvBlob = cv => new Promise(ok => cv.toBlob(ok, "image/webp", 0.88));
  // Brauzerda WebGL bormi (video karta drayveri yoki Chrome sozlamasi o'chirib qo'ygan bo'lishi mumkin).
  // Yo'q bo'lsa OL'ning WebGLTile qatlami har kadrda xato beradi va butun xarita, fon ham, chizilmay qoladi.
  let glOk = null;
  const hasGL = () => {
    if (glOk === null) {
      try { const g = document.createElement("canvas").getContext("webgl"); glOk = !!g; g?.getExtension("WEBGL_lose_context")?.loseContext(); }
      catch { glOk = false; }
    }
    return glOk;
  };
  // Faylning asosiy surati va piramida darajalari, kattadan kichikka (maska sahifalari tashlab ketiladi)
  async function tifLevels(tiff) {
    const n = await tiff.getImageCount(), img0 = await tiff.getImage(), W = img0.getWidth(), H = img0.getHeight(), out = [img0];
    for (let i = 1; i < n; i++) {
      const m = await tiff.getImage(i), k = W / m.getWidth();
      if (k > 1 && Math.abs(H / k - m.getHeight()) <= 2 && m.getSamplesPerPixel() === img0.getSamplesPerPixel() && m.getBitsPerSample() === img0.getBitsPerSample()) out.push(m);
    }
    return out.sort((a, b) => b.getWidth() - a.getWidth());
  }
  // So'ralgan aniqlikka yetadigan eng kichik daraja
  const pickLevel = (imgs, w) => imgs.findLast(m => m.getWidth() >= w) || imgs[0];
  async function pvOpen(it, img, code, imgs = [img]) {
    const L = it.lazy, rec = it.rec, W = img.getWidth(), H = img.getHeight();
    const lo = !!L.lo, key = pvKey(rec) + (lo && L.mt ? "|" + L.mt : ""), PX = lo ? PV_LO : PV_PX;
    let blob = (lo ? pvCacheLo : pvCache).get(key);
    if (!blob && rec.getPv) { // kompyuter-serverda tayyor ko'rinish bor — butun fayl yuklab olinmaydi
      blob = await rec.getPv().catch(e => (console.error(e), null));
      if (blob) pvKeep(lo, key, blob);
    }
    if (!blob) {
      await pvSlot();
      try {
        if (!L.want) return null;
        const s = PX / Math.max(W, H), lv = pickLevel(imgs, W * s);
        blob = await cvBlob(await readRGBA(lv, [0, 0, lv.getWidth(), lv.getHeight()], Math.max(1, Math.round(W * s)), Math.max(1, Math.round(H * s))));
      } finally { pvFree(); }
    }
    if (lo && L.mt && !pvCacheLo.has(key)) DB.put({ pid: "pv|" + pvKey(rec), sec: "__pv", t: Date.now(), key, blob }).catch(e => console.error(e)); // keyingi safar .tif qayta ochilmaydi
    pvKeep(lo, key, blob);
    if (!L.want) return null;
    const url = URL.createObjectURL(blob); it.urls.push(url);
    const pv = new ol.layer.Image({ source: new ol.source.ImageStatic({ url, imageExtent: rec.extent, projection: code, interpolate: true }) });
    const grp = new ol.layer.Group({ zIndex: 10, layers: [pv] });
    L.pv = { imgs, W, H, grp, px: PX, seq: 0, det: null, url: null };
    setTimeout(() => pvDetail(it), 0);
    return grp;
  }
  // Yaqinlashganda: ekrandagi qism fayldan to'liq (ekran) aniqlikda o'qiladi
  async function pvDetail(it) {
    const L = it.lazy, P = L?.pv; if (!P || !L.real) return;
    const rec = it.rec, code = L.code, e = rec.extent, size = map.getSize(); if (!size) return;
    const vext = ol.proj.transformExtent(map.getView().calculateExtent(size), "EPSG:3857", code);
    const ix = ol.extent.getIntersection(vext, e);
    const seq = ++P.seq;
    const drop = () => { if (P.det) { P.grp.getLayers().remove(P.det); P.det.getSource()?.dispose?.(); P.det = null; } if (P.url) { URL.revokeObjectURL(P.url); P.url = null; } };
    const ew = ol.extent.getWidth(e), eh = ol.extent.getHeight(e);
    const scr = ol.extent.getWidth(vext) / size[0] / (window.devicePixelRatio || 1); // fayl birligi / ekran pikseli
    if (ol.extent.isEmpty(ix) || scr > ew / P.px * 0.8) return drop(); // kichraytirilgan ko'rinish yetarli
    const px = ew / P.W, py = eh / P.H;
    let x0 = Math.max(0, Math.floor((ix[0] - e[0]) / px) - 16), x1 = Math.min(P.W, Math.ceil((ix[2] - e[0]) / px) + 16);
    let y0 = Math.max(0, Math.floor((e[3] - ix[3]) / py) - 16), y1 = Math.min(P.H, Math.ceil((e[3] - ix[1]) / py) + 16);
    if (x1 <= x0 || y1 <= y0) return drop();
    const k = Math.min(1, px / scr) , ow = Math.max(1, Math.min(4096, Math.round((x1 - x0) * k))), oh = Math.max(1, Math.min(4096, Math.round((y1 - y0) * k)));
    await pvSlot();
    let blob;
    try {
      if (seq !== P.seq || !L.real) return;
      const lv = pickLevel(P.imgs, P.W * k), fx = lv.getWidth() / P.W, fy = lv.getHeight() / P.H;
      const a = Math.floor(x0 * fx), b = Math.floor(y0 * fy), win = [a, b, Math.max(a + 1, Math.min(lv.getWidth(), Math.round(x1 * fx))), Math.max(b + 1, Math.min(lv.getHeight(), Math.round(y1 * fy)))];
      blob = await cvBlob(await readRGBA(lv, win, ow, oh));
    }
    catch (err) { console.error(err); return; }
    finally { pvFree(); }
    if (seq !== P.seq || !L.real) return;
    const url = URL.createObjectURL(blob);
    const det = new ol.layer.Image({ source: new ol.source.ImageStatic({ url, imageExtent: [e[0] + x0 * px, e[3] - y1 * py, e[0] + x1 * px, e[3] - y0 * py], projection: code, interpolate: true }) });
    const old = P.det, oldUrl = P.url;
    P.det = det; P.url = url; P.grp.getLayers().push(det);
    if (old) setTimeout(() => { P.grp.getLayers().remove(old); old.getSource()?.dispose?.(); if (oldUrl) URL.revokeObjectURL(oldUrl); }, 300);
  }
  map.on("moveend", () => { for (const it of lazyR) if (it.lazy?.pv && it.lazy.real) pvDetail(it); });

  async function rasLoad(it) {
    const L = it.lazy; L.want = true;
    if (L.real || L.busy || L.err || L.needPerm) return;
    L.busy = true;
    try {
      const rec = it.rec, code = L.code;
      let real, lf = null;
      if (rec.link) {
        try { lf = await linkFile(rec); }
        catch (e) { if (e.needPerm) { L.needPerm = true; permHint(); return; } throw e; }
        L.needPerm = false; L.mt = lf.lastModified;
      }
      if (rec.link && !rec.cog) {
        let url;
        if (rec.decode === "tif") { const tiff = await GeoTIFF.fromBlob(lf); real = await pvOpen(it, await tiff.getImage(), code, await tifLevels(tiff)); if (!real) return; }
        else { url = URL.createObjectURL(lf); it.urls.push(url); }
        if (!real) real = new ol.layer.Image({ zIndex: 10, source: new ol.source.ImageStatic({ url, imageExtent: rec.extent, projection: code, interpolate: true }) });
      } else if (rec.decode === "tif" && rec.getUrl) {
        real = await pvOpen(it, await (await GeoTIFF.fromUrl(await rec.getUrl())).getImage(), code); if (!real) return;
      } else if (rec.cog) {
        const src = lf ? { blob: lf } : rec.blob ? { blob: rec.blob } : { url: await rec.getUrl() };
        // Piramidasiz (overview yo'q) katta GeoTIFF: OL to'liq aniqlikdagi plitkalarni o'qishga urinib, hech narsa chizmay qoladi.
        // Bunday faylga: kichraytirilgan ko'rinish + yaqinlashganda faqat ekrandagi qismini to'liq aniqlikda o'qish.
        const tiff = src.blob ? await GeoTIFF.fromBlob(src.blob) : await GeoTIFF.fromUrl(src.url);
        const img0 = await tiff.getImage(), nImg = await tiff.getImageCount().catch(() => 1);
        if (nImg === 1 && Math.max(img0.getWidth(), img0.getHeight()) > PV_PX) {
          real = await pvOpen(it, img0, code);
          if (!real) return;
        } else if (!hasGL()) { // WebGL'siz brauzer: xuddi shu usul, piramida darajalaridan o'qiladi
          real = await pvOpen(it, img0, code, await tifLevels(tiff));
          if (!real) return;
        }
      }
      if (real) {} else if (rec.cog) {
        const src = lf ? { blob: lf } : rec.blob ? { blob: rec.blob } : { url: await rec.getUrl() };
        const source = new ol.source.GeoTIFF({ sources: [src], projection: code, convertToRGB: "auto", interpolate: true });
        real = new ol.layer.WebGLTile({ zIndex: 10, source, cacheSize: 192 }); // standart 512 ta — har surat videokarta xotirasidan yuzlab MB oladi
        source.on("change", async () => {
          if (source.getState() !== "error") return;
          // URL bo'yicha qism-qism o'qib bo'lmasa — bir marta to'liq olib ko'riladi
          if (!rec.blob && rec.getBlob && !L.fell) { L.fell = true; try { rec.blob = await rec.getBlob(); rasUnload(it); L.want = true; rasUpdate(); return; } catch (e) { console.error(e); } }
          L.err = true; rasErrNote(it, new Error("GeoTIFF ochilmadi — " + (source.getError()?.message || "noma'lum xato"))); if (rec.link) rasUpdate();
        });
      } else {
        let url;
        if (rec.blob) { url = URL.createObjectURL(rec.blob); it.urls.push(url); } else url = await rec.getUrl();
        real = new ol.layer.Image({ zIndex: 10, source: new ol.source.ImageStatic({ url, imageExtent: rec.extent, projection: code, interpolate: true, crossOrigin: rec.blob ? undefined : "anonymous" }) });
      }
      real.set("title", rec.name);
      L.real = real; it.layer.getLayers().push(real);
      if (!L.want) rasUnload(it);
    } catch (e) {
      console.error(e);
      L.err = true; rasErrNote(it, e);
      if (it.rec?.link) rasUpdate(); // diskdagisi ochilmasa — server nusxasi yana ko'rsatiladi
    } finally { L.busy = false; rasUpdate(); }
  }
  /* ---------- Kompyuterdagi papka (File System Access API, Chrome/Edge) ---------- */
  const dirs = new Map(); // pid → FileSystemDirectoryHandle (IndexedDB'da saqlanadi)
  async function linkFile(rec) {
    const h = dirs.get(rec.link.dir);
    if (!h) throw new Error("papka ulanmagan — qayta ulang");
    if ((await h.queryPermission({ mode: "read" })) !== "granted") { const e = new Error("ruxsat kerak"); e.needPerm = true; throw e; }
    const parts = rec.link.path.split("/");
    let d = h;
    for (const seg of parts.slice(0, -1)) d = await d.getDirectoryHandle(seg);
    return (await d.getFileHandle(parts.at(-1))).getFile();
  }
  function permHint() {
    const el = $("linkPerm"); if (!el) return;
    const need = [...lazyR].some(i => i.lazy?.needPerm && i.layer.getVisible());
    el.hidden = !need;
  }
  async function askPerm() {
    for (const h of dirs.values()) { try { if ((await h.queryPermission({ mode: "read" })) !== "granted") await h.requestPermission({ mode: "read" }); } catch (e) { console.error(e); } }
    lazyR.forEach(i => { if (i.lazy) i.lazy.needPerm = false; });
    permHint(); rasUpdate();
    window.GPAuth?.syncAll?.();
  }
  async function walkDir(h, path, out) {
    for await (const [name, ent] of h.entries()) {
      if (ent.kind === "directory") await walkDir(ent, path + name + "/", out);
      else if (/\.(tiff?|jpe?g|png|tfw|tifw|jgw|jpgw|pgw|pngw|wld|prj)$/i.test(name)) { const f = await ent.getFile(); out.push(new File([f], path + name)); }
    }
    return out;
  }
  async function linkDir(secId) {
    if (!window.showDirectoryPicker) return dialog({ title: "Papkadan ulash", text: "Bu imkoniyat faqat kompyuterdagi Chrome yoki Edge brauzerida ishlaydi (Firefox/Safari va telefonda yo'q). Fayllarni + tugmasi bilan yuklang.", cancel: "Yopish", ok: "OK" });
    let h;
    try { h = await window.showDirectoryPicker({ id: "gp-" + secId, mode: "read" }); } catch (e) { return; } // bekor qilindi
    const sec = sections.find(s => s.id === secId);
    toast(`"${esc(h.name)}" papkasi ko'rilmoqda…`);
    let files;
    try { files = await walkDir(h, "", []); } catch (e) { return toast("Papka o'qilmadi: " + esc(e.message || e), true); }
    if (!files.some(f => /\.(tiff?|jpe?g|png)$/i.test(f.name))) return toast(`"${esc(h.name)}" papkasida .tif/.jpg/.png rasm topilmadi`, true);
    // Avval shu papka ulanganmi — bir xil papka qayta tanlansa, eski yozuv ishlatiladi
    let pid = null;
    for (const [k, v] of dirs) { try { if (await v.isSameEntry(h)) { pid = k; break; } } catch {} }
    if (!pid) { pid = "dir_" + Date.now(); dirs.set(pid, h); await DB.put({ pid, sec: "__dir", handle: h, name: h.name, t: Date.now() }).catch(e => console.error(e)); }
    // Bir xil nom tekshiruvi bu yerda yo'q: faqat shu papkadan aynan shu fayl allaqachon ulangan bo'lsa o'tkaziladi
    const linked = new Set(sections.flatMap(s => s.items).filter(i => i.rec?.link?.dir === pid).map(i => i.rec.link.path));
    const ok = [], skip = [];
    const { results, notes } = await Loaders.linkScan(files, (i, n, name) => toast(`Papka: ${i}/${n} — <b>${esc(name)}</b>${ok.length ? ` · ulandi: ${ok.length}` : ""}`));
    for (const r of results) {
      if (linked.has(r.path)) { skip.push(r.name); continue; }
      r.link = { dir: pid, path: r.path };
      try { const a = await addResult(r, sec); if (a) ok.push(a); } catch (e) { console.error(e); notes.push(`${r.name}: ${e.message || e}`); }
    }
    window.GPAuth?.syncAll?.(); // kompyuter-server ulangan bo'lsa, boshqalarga ham ko'rsatiladi
    if (skip.length) notes.push(`Shu papkadan avval ulangan (o'tkazib yuborildi): ${skip.length} ta`);
    toast(`<b>"${esc(h.name)}"</b> papkasidan ${ok.length} ta ${secId === "orto" ? "ortofoto" : "karta"} ulandi — fayllar yuklanmadi, diskdan o'qiladi (faqat shu kompyuterda ko'rinadi). Bir xil nomli server/brauzer nusxasi bu kompyuterda chizilmaydi, o'chirilmaydi.${notes.length ? "<br>" + notes.map(esc).join("<br>") : ""}`, !ok.length && !skip.length);
  }

  let rasT = null;
  const rasUpdate = () => { clearTimeout(rasT); rasT = setTimeout(rasRun, 120); };
  function rasRun() {
    if (paused()) return; // qaytilganda wakeUp o'zi chaqiradi
    const size = map.getSize(); if (!size) return;
    const view = map.getView(), res = view.getResolution(), vext = view.calculateExtent(size);
    const live = new Set(sections.flatMap(s => s.items));
    // Papkadan ulangan nusxasi bor (bir xil nomli) server/brauzer rastri bu kompyuterda chizilmaydi — diskdagisi ko'rsatiladi
    const linkedNames = new Set(!ortoSrc.disk ? [] : [...lazyR].filter(i => i.rec?.link && live.has(i) && !i.lazy?.err && !i.lazy?.needPerm).map(i => baseName(i.rec.name)));
    const cand = { cog: [], img: [], lo: [] }, dpr = window.devicePixelRatio || 1;
    fpSrc.clear();
    const fps = [];
    let shSig = "", ortho = false;
    for (const it of [...lazyR]) {
      if (!live.has(it) || !map.getLayers().getArray().includes(it.layer)) { rasUnload(it); lazyR.delete(it); continue; }
      it.srcOff = it.rec?.sec === "orto" && (it.rec.link ? !ortoSrc.disk : !ortoSrc.srv);
      it.shadow = !it.srcOff && !it.rec?.link && linkedNames.has(baseName(it.rec?.name));
      if (it.shadow || it.srcOff) shSig += it.id + (it.srcOff ? "o," : ",");
      if (it.shadow || it.srcOff || !it.layer.getVisible() || !ol.extent.intersects(it.extent, vext)) { it.lazy.want = false; continue; }
      if (it.rec.sec === "orto") ortho = true;
      const w = ol.extent.getWidth(it.extent) / res, h = ol.extent.getHeight(it.extent) / res;
      const ix = ol.extent.getIntersection(it.extent, vext);
      const lo = it.lazy.lo = loAble(it.rec) && Math.max(w, h) * dpr <= LO_MAXPX;
      const score = Math.min(w, h) >= (lo ? LO_MINPX : RAS_MINPX) ? (ol.extent.getWidth(ix) / res) * (ol.extent.getHeight(ix) / res) : 0;
      (lo ? cand.lo : it.rec.cog ? cand.cog : cand.img).push({ it, score });
    }
    if (ortho !== orthoOn) {
      orthoOn = ortho;
      for (const i of live) if (i.rec?.kind === "vector") (i.children || [i]).forEach(c => c.layer.changed());
    }
    const act = new Set();
    for (const k of ["cog", "img", "lo"]) cand[k].filter(c => c.score > 0).sort((a, b) => b.score - a.score).slice(0, RAS_MAX[k]).forEach(c => act.add(c.it));
    let opening = 0;
    for (const it of lazyR) {
      if (act.has(it)) {
        rasLoad(it);
        if (!it.lazy.real && !it.lazy.err && !it.lazy.needPerm) { opening++; const f = new ol.Feature(ol.geom.Polygon.fromExtent(it.extent)); f.set("c", it.color); fps.push(f); }
      } else {
        rasUnload(it);
        if (!it.shadow && !it.srcOff && it.layer.getVisible() && ol.extent.intersects(it.extent, vext)) {
          const f = new ol.Feature(ol.geom.Polygon.fromExtent(it.extent)); f.set("c", it.color); fps.push(f);
        }
      }
    }
    if (fps.length) fpSrc.addFeatures(fps);
    const hidden = fps.length - opening;
    const el = $("rasHint");
    if (el) { el.hidden = !fps.length; el.textContent = [opening ? `${opening} ta ortofoto ochilmoqda…` : "", hidden ? `${hidden} ta rastr ramka bilan ko'rsatilgan — ko'rish uchun yaqinlashtiring` : ""].filter(Boolean).join(" · "); }
    if (shSig !== rasShSig) { rasShSig = shSig; render(); }
  }
  let rasShSig = "";
  map.on("moveend", rasUpdate);
  $("linkPerm")?.addEventListener("click", askPerm);
  map.getLayers().on("remove", rasUpdate);

  // Saqlangan yozuvdan xarita qatlamini yasash
  function buildItem(rec, sec, lt) {
    let item;
    if (lt) {
      const layer = lt.olLayer(vecStyle(rec.color, rec.style), sec.id === "uzkad" ? 25 : 20);
      layer.set("title", rec.name);
      item = { id: ++uid, title: rec.name, layer, lt, color: rec.color, extent: lt.extent, meta: `${rec.fmt ? rec.fmt + " · " : ""}${rec.title} · ${lt.n} obyekt${rec.lite ? " · ⚡ yengil" : ""}` };
      const all = store.get("liteFlt", {}), f = fltKeys(rec).map(k => all[k]).find(Boolean);
      if (f?.v?.length) { lt.setFilter(f, lat, vilAt); if (lt.shown) { item.flt = f; item.extent = lt.view; } else lt.setFilter(null); }
    } else if (rec.kind === "vector") {
      const feats = gjFmt.readFeatures(rec.gj);
      feats.forEach(f => f.set("__layer", rec.name, true));
      const head = `${rec.fmt ? rec.fmt + " · " : ""}${rec.title}`;
      if (rec.field) {
        const vals = [...new Set(feats.map(f => f.get(rec.field)))].sort((a, b) => String(a).localeCompare(String(b), "uz", { numeric: true }));
        let hidden = new Set(rec.hidden || []);
        if (rec.vis !== false && vals.every(v => hidden.has(String(v)))) hidden = new Set(); // yoqilgan, lekin hamma ichki qatlam o'chiq — hammasi ko'rsatiladi
        const children = vals.map((v, i) => {
          const col = PALETTE[i % PALETTE.length];
          const fs = feats.filter(f => f.get(rec.field) === v);
          const layer = new ol.layer.Vector({ source: new ol.source.Vector({ features: fs }), style: vecStyle(col), visible: !hidden.has(String(v)) });
          layer.set("title", `${rec.name} · ${v}`);
          return { id: ++uid, key: String(v), title: `${v === "" || v == null ? "(bo'sh)" : v} — ${fs.length}`, layer, color: col, extent: layer.getSource().getExtent() };
        });
        const group = new ol.layer.Group({ layers: children.map(c => c.layer), zIndex: 25 });
        const ext = ol.extent.createEmpty();
        children.forEach(c => ol.extent.extend(ext, c.extent));
        item = { id: ++uid, title: rec.name, layer: group, color: rec.color, children, extent: ext, meta: `${head} · ${feats.length} obyekt · ${rec.field} bo'yicha ${children.length} qatlam` };
      } else {
        const layer = new ol.layer.Vector({ source: new ol.source.Vector({ features: feats }), style: vecStyle(rec.color, rec.style), zIndex: sec.id === "uzkad" ? 25 : 20 });
        layer.set("title", rec.name);
        item = { id: ++uid, title: rec.name, layer, color: rec.color, extent: layer.getSource().getExtent(), meta: `${head} · ${feats.length} ${rec.points ? "nuqta" : "obyekt"}` };
      }
    } else {
      let code = rec.code;
      if (!proj4.defs(code)) code = CRS.register(rec.crsText).code;
      // Rastr "dangasa": sahifa ochilganda hech narsa o'qilmaydi — faqat yoqilgan, ekranda ko'rinadigan
      // va yetarlicha katta bo'lgan bir nechtasi ochiladi (qolganlari ramka bilan ko'rsatiladi)
      const layer = new ol.layer.Group({ zIndex: 10 });
      layer.set("title", rec.name);
      const mb = (rec.blob?.size || rec.bytes || 0) / 1048576;
      item = { id: ++uid, title: rec.name, layer, color: rec.color, extent: ol.proj.transformExtent(rec.extent, code, "EPSG:3857"), urls: [], lazy: { code, real: null, busy: false },
        meta: `${rec.link ? "💻 kompyuterdagi papkadan · " : ""}${rec.title} · ${(rec.size || []).join("×")} px${mb ? ` · ${mb >= 1 ? mb.toFixed(0) + " MB" : "<1 MB"}` : ""}${rec.cog ? ` · to'liq aniqlik${rec.levels > 1 ? ", " + rec.levels + " daraja" : ""}` : ""}` };
      lazyR.add(item); rasUpdate();
    }
    item.rec = rec;
    if (rec.canRe) item.re = { code: rec.code, title: rec.title };
    item.layer.setVisible(rec.vis !== false);
    item.layer.setOpacity(rec.op ?? 1);
    map.addLayer(item.layer);
    return item;
  }

  // Qatlam yoqilganda/o'chirilganda ham rastrlar qayta hisoblanadi
  { const r0 = render; render = (...a) => {
    const pos = [...tree.querySelectorAll(".flt-l")].map(e => e.scrollTop); // filtr ro'yxati belgilaganda tepaga sakramasin
    const v = r0(...a); tree.querySelectorAll(".flt-l").forEach((e, i) => { e.scrollTop = pos[i] || 0; });
    rasUpdate(); return v; }; }

  // Sahifa ochilganda saqlangan qatlamlarni tiklash
  DB.all().then(async recs => {
    if (!recs?.length) return;
    recs.sort((a, b) => a.t - b.t);
    let n = 0; const bad = [];
    for (const rec of recs) if (rec.sec === "__dir" && rec.handle) dirs.set(rec.pid, rec.handle);
    // Ortofotolarning tayyor kichik nusxalari; qatlami o'chirilganlari tozalanadi
    const linked = new Set(recs.filter(r => r.link).map(r => "pv|" + pvKey(r)));
    for (const r of recs) if (r.sec === "__pv") linked.has(r.pid) ? pvCacheLo.set(r.key, r.blob) : DB.del(r.pid).catch(e => console.error(e));
    const big = [];
    for (const rec of recs) {
      const sec = sections.find(x => x.id === rec.sec && x.upload);
      if (!sec) continue;
      if (rec.kind === "vector" && !rec.gj && rec.gjz) { big.push([rec, sec]); continue; } // keyin, birma-bir
      try {
        sec.items.unshift(buildItem(rec, sec)); n++;
        if (await packBig(rec)) await saveRec(rec); // eski katta yozuv bir marta siqilgan ko'rinishga o'tkaziladi
      } catch (e) { console.error(e); bad.push(rec.name); }
    }
    render();
    if (n) toast(`Saqlangan ${n} ta qatlam tiklandi${big.length ? ` · ${big.length} ta katta qatlam ochilmoqda…` : ""}`);
    for (const [rec, sec] of big) {
      await awake(); // varaq hali ochilmagan bo'lsa, katta qatlam xotiraga olinmaydi
      try { const lt = rec.lite ? await LITE.unpack(rec.gjz) : LITE.canFull(rec) && await LITE.fromGeojsonGz(rec.gjz); if (!lt) rec.gj = await gzToGj(rec.gjz); const it = buildItem(rec, sec, lt); rec.gj = null; sec.items.unshift(it); render(); }
      catch (e) { rec.gj = null; console.error(e); bad.push(rec.name); }
    }
    if (bad.length) toast(`Ochilmagan qatlam: ${bad.map(esc).join(", ")} — ro'yxatdan o'chirib qayta yuklang`, true);
  }).catch(e => console.error(e));

  /* ---------- Bir xil nomli fayl: so'rash (qabul / rad, "hammasiga") ---------- */
  const baseName = n => String(n || "").toLowerCase().replace(/\.(aux\.xml|[^.\/]+)$/i, "").trim();
  function loadedNames() {
    const m = new Map();
    for (const s of sections) if (s.upload) for (const it of s.items) {
      const k = baseName(it.rec?.name || it.title);
      if (k && !m.has(k)) m.set(k, `${s.title}${it.rec?.remote || it.rec?.srv ? ", serverda" : ""}`);
    }
    return m;
  }
  function dupAsker() {
    let policy = null; const decided = new Map();
    return async (name, where) => {
      const k = baseName(name);
      if (decided.has(k)) return decided.get(k);
      let yes;
      if (policy != null) yes = policy;
      else {
        const r = await dialog({ title: "Bir xil nomli fayl", text: `"${name}" nomli qatlam allaqachon yuklangan.\nGuruh: ${where}\nYana yuklansinmi?`, ok: "Qabul qilish", cancel: "Rad etish", check: "Qolgan bir xil nomlilarga ham shu javob" });
        yes = r.ok; if (r.all) policy = yes;
      }
      decided.set(k, yes);
      return yes;
    };
  }

  /* ---------- Shaxsiy ma'lumot maydonlari: yuklashdan oldin so'rash ---------- */
  // Nomi bo'yicha (F.I.Sh., pasport, JShShIR, manzil, telefon, kadastr raqami) va qiymati bo'yicha (14 xonali JShShIR, AA1234567 pasport)
  const SENS = [
    [/(^|_)(fio|fish|f_i_sh|fullname|full_name|owner|egasi|ega|familiya|famil|ism|ismi|otasining|sharif|surname|lastname|firstname|patronym|vladelec|fam|imya|otch)(_|$)|ф\.?и\.?о|фамил|имя|отчест|владел|egasining|mulkdor|xo.?jalik_rahbari/i, "F.I.Sh./egasi"],
    [/pasport|passport|паспорт|(^|_)pass(_|$)|seriya|серия/i, "pasport"],
    [/jshshir|pinfl|пинфл|жшшир|(^|_)inn(_|$)|(^|_)stir(_|$)|инн/i, "JShShIR/STIR"],
    [/manzil|address|adres|адрес|yashash|прожив|kucha|улица|uy_raqami|(^|_)dom(_|$)|kvartira|квартир/i, "manzil"],
    [/telefon|phone|tel_|(^|_)tel(_|$)|телефон|mobil/i, "telefon"],
    [/tug.?ilgan|birth|рожд/i, "tug'ilgan sana"],
    [/cadastr|kadastr|кадастр|cad_num|kad_raq/i, "kadastr raqami"],
  ];
  function sensFields(gj) {
    const fs = gj?.features || []; if (!fs.length) return [];
    const keys = new Set(); fs.slice(0, 200).forEach(f => Object.keys(f.properties || {}).forEach(k => keys.add(k)));
    const out = [];
    for (const k of keys) {
      if (/^(objectid|fid|id|shape_.*|__.*)$/i.test(k)) continue;
      let why = SENS.find(([re]) => re.test(k))?.[1];
      if (!why) {
        const vals = fs.slice(0, 300).map(f => f.properties?.[k]).filter(v => v != null && v !== "").map(v => String(v).trim());
        if (vals.length >= 3) {
          const pin = vals.filter(v => /^[3-6]\d{13}$/.test(v)).length, pas = vals.filter(v => /^[A-ZА-Я]{2}\s?\d{7}$/i.test(v)).length;
          // F.I.Sh.: "...OVICH", "...O'G'LI", "...QIZI", "...ВИЧ", "...ВНА" bilan tugaydigan 3 so'zli qiymatlar
          const fio = vals.filter(v => /^\S+\s+\S+\s+.*(o.?g.?li|qizi|ovich|evich|ovna|evna|вич|вна|угли|ўғли|қизи|кизи)$/i.test(v)).length;
          if (pin / vals.length > 0.5) why = "JShShIR (qiymatidan)"; else if (pas / vals.length > 0.5) why = "pasport (qiymatidan)";
          else if (fio / vals.length > 0.2) why = "F.I.Sh. (qiymatidan)";
        }
      }
      if (why) out.push({ k, why });
    }
    return out;
  }

  // auto: fayl xaritaga (guruhsiz) tashlangan — rastr Ortofotoplanga, vektor Importga (zip ichidagilar ham)
  async function handleFiles(files, secId, auto) {
    const sec = sections.find(s => s.id === secId);
    const askDup = dupAsker(), skipped = [];
    let sensAll = null; // "hammasiga" belgilansa — keyingi qatlamlar uchun shu javob
    // O'qishdan oldin: fayl nomi bo'yicha (katta ortofotoplanni bekorga o'qimaslik uchun)
    let have = loadedNames();
    const bases = [...new Set(files.map(f => baseName(f.name)))];
    const drop = new Set();
    for (const b of bases) if (have.has(b)) { const f = files.find(x => baseName(x.name) === b); if (!(await askDup(f.name.replace(/\.[^.]+$/, ""), have.get(b)))) { drop.add(b); skipped.push(f.name.replace(/\.[^.]+$/, "")); } }
    files = files.filter(f => !drop.has(baseName(f.name)));
    if (!files.length) return toast(`Yuklanmadi (rad etildi): ${esc(skipped.join(", "))}`);
    toast(`Fayllar o'qilmoqda: ${files.length} ta…`);
    const ok = [];
    let notes = [];
    // Har bir qatlam o'qilishi bilan qo'shiladi — rad etilgani yoki xatosi bor fayl qolganlarini to'xtatmaydi
    const onResult = async r => {
      const k = baseName(r.name), have = loadedNames();
      if (have.has(k) && !(await askDup(r.name, have.get(k)))) { skipped.push(r.name); return; }
      if (sec.split === true && r.kind === "raster") { notes.push(`${r.name}: bu guruhga faqat .shp yuklanadi`); return; }
      if (r.kind === "vector" && !r.lt) {
        const sf = sensFields(r.geojson);
        if (sf.length) {
          let hide = sensAll;
          if (hide == null) {
            const a = await dialog({ title: "Shaxsiy ma'lumot maydonlari", text: `"${r.name}" qatlamida quyidagi maydonlar bor:\n${sf.map(x => `• ${x.k} — ${x.why}`).join("\n")}\n\nUlar yashirilsinmi? "Ha" — bu maydonlar umuman yuklanmaydi (serverga ham chiqmaydi), qolgan ma'lumotlar yuklanadi.`, ok: "Ha, yashirilsin", cancel: "Yo'q, hammasi yuklansin", check: "Qolgan qatlamlarga ham shu javob" });
            hide = a.ok; if (a.all) sensAll = hide;
          }
          if (hide) {
            const ks = sf.map(x => x.k);
            for (const f of r.geojson.features) if (f.properties) for (const k of ks) delete f.properties[k];
            if (r.splitBy && ks.includes(r.splitBy)) r.splitBy = null;
            notes.push(`${r.name}: yashirildi — ${ks.join(", ")}`);
          }
        }
      }
      const tsec = auto ? sections.find(s => s.id === (r.kind === "raster" ? "orto" : "imp")) || sec : sec;
      const a = await addResult(r, tsec); if (a) ok.push(a);
    };
    // Katta vektor qatlam: juda kattasi so'ramasdan yengil o'qiladi (to'liq holda brauzer xotirasi yetmay, sahifa yopilib qoladi)
    let liteAll = null;
    const askLite = async o => {
      if (o.count >= 60000 || o.mb >= 120) return true;
      if (o.count < 10000 && o.mb < 25) return false;
      if (liteAll != null) return liteAll;
      const got = Object.keys(o.pick);
      const a = await dialog({ title: "Katta fayl", text: `"${o.name}" — ${o.count ? o.count + " ta obyekt, " : ""}${o.mb.toFixed(0)} MB.\nYengil yuklansinmi? Shunda xarita tez ishlaydi, faqat ${got.length ? got.join(", ") : "geometriya"}${["Yer toifasi", "Yer turi", "Foydalanish turi"].some(k => got.includes(k)) ? "" : " va yer toifasi (faylda topilsa)"} olinadi, qolgan ustunlar tashlab yuboriladi.`, ok: "Ha, yengil", cancel: "Yo'q, to'liq", check: "Qolgan qatlamlarga ham shu javob" });
      if (a.all) liteAll = a.ok;
      return a.ok;
    };
    const onStep = (i, n, name) => { if (n > 1) toast(`Yuklanmoqda ${i}/${n}: <b>${esc(name)}</b>${ok.length ? ` · qo'shildi: ${ok.length}` : ""}${skipped.length ? ` · rad etildi: ${skipped.length}` : ""}`); };
    try {
      notes = (await Loaders.read(files, onResult, onStep, askLite, (nm, n) => toast(`<b>${esc(nm)}</b> yengil yuklanmoqda: ${n} %`))).notes.concat(notes);
    } catch (e) {
      console.error(e);
      notes.push("Xato: " + (e.message || e));
    }
    if (skipped.length) notes.push(`Rad etildi (bir xil nom): ${skipped.join(", ")}`);
    const lines = ok.map(a => `<b>${esc(a.name)}</b> qo'shildi${a.warn.length ? " — " + esc(a.warn.join("; ")) : ""}`).concat(notes.map(esc));
    if (lines.length) toast((ok.length > 1 ? `<b>Jami qo'shildi: ${ok.length}</b><br>` : "") + lines.join("<br>"), !ok.length || notes.length > 0);
    else toast("Yuklanadigan fayl topilmadi", true);
  }

  /* ---------- Faylni sudrab tashlash ---------- */
  let dragN = 0;
  addEventListener("dragenter", e => { if (e.dataTransfer?.types?.includes("Files")) { dragN++; document.body.classList.add("dragging"); } });
  addEventListener("dragleave", () => { if (--dragN <= 0) { dragN = 0; document.body.classList.remove("dragging"); } });
  addEventListener("dragover", e => e.preventDefault());
  addEventListener("drop", e => {
    e.preventDefault(); dragN = 0; document.body.classList.remove("dragging");
    if (!canUp()) { if (e.dataTransfer?.files?.length) toast(NO_UP, true); return; }
    // Papka tashlansa (masalan .gdb) — ichidagi fayllar yo'li bilan olinadi
    const ents = [...(e.dataTransfer?.items || [])].map(i => i.webkitGetAsEntry?.()).filter(Boolean);
    const flat = [...(e.dataTransfer?.files || [])];
    const tgt = e.target;
    (ents.some(x => x.isDirectory) ? walkEntries(ents) : Promise.resolve(flat)).then(files => dropTo(files, tgt)).catch(err => toast("Papka o'qilmadi: " + esc(err.message || err), true));
  });
  async function walkEntries(ents) {
    const out = [];
    const walk = async (ent, path) => {
      if (ent.isFile) { const f = await new Promise((ok, no) => ent.file(ok, no)); out.push(new File([f], path + f.name, { lastModified: f.lastModified })); }
      else if (ent.isDirectory) {
        const rd = ent.createReader(); let batch;
        do { batch = await new Promise((ok, no) => rd.readEntries(ok, no)); for (const x of batch) await walk(x, path + ent.name + "/"); } while (batch.length);
      }
    };
    for (const x of ents) await walk(x, "");
    return out;
  }
  function dropTo(files, target) {
    if (!files.length) return;
    const g = target?.closest?.(".group[data-sec]");
    let secId = g && sections.find(s => s.id === g.dataset.sec)?.upload ? g.dataset.sec : null;
    if (!secId) {
      const hasRaster = files.some(f => /\.(tiff?|jpe?g|png)$/i.test(f.name));
      secId = hasRaster ? "orto" : "imp";
      toast(`Fayllar o'qilmoqda: rastrlar "Ortofotoplan", vektorlar "Import" guruhiga tushadi. Boshqa guruh uchun faylni paneldagi guruh ustiga tashlang.`);
      return handleFiles(files, secId, true);
    }
    handleFiles(files, secId);
  }

  /* ---------- Obyekt ma'lumoti (popup) ---------- */
  const popup = new ol.Overlay({ element: $("popup"), autoPan: { animation: { duration: 250 } } });
  map.addOverlay(popup);
  $("popupClose").onclick = () => { $("popup").classList.remove("open"); popup.setPosition(undefined); clearPick(); };
  map.on("singleclick", e => {
    if (window.geoportal?.busy) return; // chizish/tahrirlash paytida ma'lumot oynasi ochilmaydi
    // Avval yuklangan qatlamlar, keyin ma'muriy chegaralar
    let hit = null;
    map.forEachFeatureAtPixel(e.pixel, (f, l) => { if (f.get("__agg")) return false; hit = { f, l }; return true; }, { hitTolerance: 4, layerFilter: l => !ADMIN.includes(l) && l !== mark && !l.get("noHit") });
    if (!hit) {
      // Chegaralardan eng maydasi (MFY → tuman → viloyat → respublika)
      const all = [];
      map.forEachFeatureAtPixel(e.pixel, (f, l) => { all.push({ f, l }); }, { hitTolerance: 4, layerFilter: l => ADMIN.includes(l) });
      hit = all.sort((x, y) => ADMIN.indexOf(y.l) - ADMIN.indexOf(x.l))[0] || null;
    }
    if (!hit) return; // bo'sh joy: koordinata va hudud ikki marta bosilganda chiqadi
    const lt = hit.l?.get("lite"), props = lt ? lt.props(hit.f.get("__i")) : hit.f.getProperties();
    if (lt && !lt.full) {
      // Faylda yo'q ustunlar: maydon geometriyadan, viloyat/tuman/MFY ma'muriy chegaradan
      liteArea(lt, hit.f.get("__i"), props);
      const no = [["Viloyat", "viloyat"], ["Tuman", "tuman"], ["Mahalla (MFY)", "mfy"]].filter(([k]) => props[k] == null);
      if (no.length) adminLookup(e.coordinate).then(a => {
        if (popup.getPosition() !== e.coordinate) return;
        no.forEach(([k, q]) => { if (a[q]) props[k] = lat(a[q]) + " (chegara bo'yicha)"; });
        $("popupBody").querySelector("table").innerHTML = LITE.WANT.concat(LITE.AREA_GA).filter(k => props[k] != null).map(k => `<tr><td>${esc(k)}</td><td>${esc(props[k])}</td></tr>`).join("");
      });
    }
    popupLL = null; clearPick();
    $("popupBody").innerHTML = `<h4>${esc(hit.l?.get("title") || "Obyekt")}</h4><table>${propRows(props)}</table>`;
    $("popup").classList.add("open");
    popup.setPosition(e.coordinate);
  });

  const propRows = props => Object.entries(props).filter(([k, v]) => k !== "geometry" && !k.startsWith("__") && typeof v !== "object")
    .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("") || "<tr><td>Atribut yo'q</td></tr>";
  function liteArea(lt, i, props) {
    if (props[LITE.AREA] == null && props[LITE.AREA_GA] == null && lt.type[i] === 2) props[LITE.AREA] = Math.abs(ol.sphere.getArea(lt.geometry(i))).toFixed(2) + " (hisoblangan)";
  }

  /* ---------- Ikki marta bosish: shu nuqtadagi obyektlar qaysi qatlamga tegishli, ma'lumotlari, hudud va koordinata ---------- */
  const pickHl = new ol.layer.Vector({ zIndex: 49, source: new ol.source.Vector(), style: new ol.style.Style({
    stroke: new ol.style.Stroke({ color: "#e0115f", width: 3.5 }), fill: new ol.style.Fill({ color: "rgba(224,17,95,.12)" }),
    image: new ol.style.Circle({ radius: 8, stroke: new ol.style.Stroke({ color: "#e0115f", width: 3 }) }) }) });
  pickHl.set("noHit", true);
  map.addLayer(pickHl);
  let picks = [];
  function clearPick() { picks = []; pickHl.getSource().clear(); }
  function showPick(p) {
    pickHl.getSource().clear();
    const g = p && (p.lt ? p.lt.geometry(p.i) : p.f.getGeometry());
    if (g) pickHl.getSource().addFeature(new ol.Feature(g));
  }
  // Xarita qatlami → paneldagi o'rni: guruh, qatlam va (bo'lsa) ichki qatlam
  function layerPath(l) {
    for (const sec of sections) for (const it of sec.items) {
      if (it.layer === l) return { sec: sec.title, name: it.title };
      const c = it.children?.find(c => c.layer === l);
      if (c) return { sec: sec.title, name: it.title, sub: c.key || "(bo'sh)" };
    }
    return { sec: "", name: l?.get("title") || "Obyekt" };
  }
  function objectsAt(e) {
    const out = [], far = new Set(), seen = new Set(), adm = [];
    map.forEachFeatureAtPixel(e.pixel, (f, l) => {
      if (ADMIN.includes(l)) { adm.push({ f, l }); return; }
      if (f.get("__agg")) { far.add(l); return; }
      const lt = l.get("lite"), i = lt ? f.get("__i") : null, key = lt ? ol.util.getUid(l) + ":" + i : f; // plitka chetida bitta obyekt ikki marta chiqadi
      if (!seen.has(key)) { seen.add(key); out.push({ f, l, lt, i }); }
    }, { hitTolerance: 4, layerFilter: l => l !== mark && !l.get("noHit") });
    // Poligonlardan nuqta ichida turgani olinadi; yonidagi qo'shnisi (4 px ichida) bittasi, faqat boshqasi bo'lmasa
    const near = o => { const g = o.lt ? o.lt.geometry(o.i) : o.f.getGeometry(); return /Polygon/.test(g?.getType()) ? !g.intersectsCoordinate(e.coordinate) : null; };
    const side = out.map(near);
    const nb = side.includes(false) ? -1 : side.indexOf(true);
    out.splice(0, out.length, ...out.filter((_, n) => side[n] !== true || n === nb));
    // Chegaralardan faqat eng maydasi (MFY → tuman → viloyat → respublika)
    const a = adm.sort((x, y) => ADMIN.indexOf(y.l) - ADMIN.indexOf(x.l))[0];
    if (a) out.push(a);
    return { objs: out, far: [...far].filter(l => !out.some(o => o.l === l)) };
  }
  const orthoAt = c => sections.flatMap(s => s.items).filter(it => it.rec?.kind === "raster" && !it.shadow && !it.srcOff && it.layer.getVisible() && ol.extent.containsCoordinate(it.extent, c)).map(it => it.title);
  const MAX_PICK = 30;
  map.on("dblclick", e => {
    if (window.geoportal?.busy) return; // chizish/tahrirlashda tegilmaydi
    const c = e.coordinate, { objs, far } = objectsAt(e), orto = orthoAt(c);
    clearPick(); picks = objs.slice(0, MAX_PICK);
    const cards = picks.map((o, n) => {
      const p = layerPath(o.l), props = { ...(o.lt ? o.lt.props(o.i) : o.f.getProperties()) };
      if (o.lt && !o.lt.full) liteArea(o.lt, o.i, props);
      return `<details class="pk" data-n="${n}" ${n ? "" : "open"}><summary><small>Qatlam${p.sec ? " · " + esc(p.sec.replace(/\s*\(.*/, "")) : ""}</small><b>${esc(p.name)}</b>${p.sub ? `<span>Ichki qatlam: ${esc(p.sub)}</span>` : ""}</summary><table>${propRows(props)}</table></details>`;
    }).join("");
    const notes = (objs.length > MAX_PICK ? [`Yana ${objs.length - MAX_PICK} ta obyekt bor — yaqinlashtirib bosing.`] : [])
      .concat(far.map(l => `${layerPath(l).name}: obyekt ma'lumoti uchun yaqinlashtiring.`));
    popupLL = ol.proj.toLonLat(c);
    $("popupBody").innerHTML = `<h4>${objs.length > 1 ? `Bu nuqtada ${objs.length} ta obyekt` : objs.length ? "Obyekt ma'lumoti" : "Nuqta ma'lumoti"}</h4>${cards}${notes.map(t => `<p class="pk-n">${esc(t)}</p>`).join("")}
      <table><tr><td>Hudud</td><td id="pkAdm">aniqlanmoqda…</td></tr>${orto.length ? `<tr><td>Ortofotoplan</td><td>${orto.map(esc).join("<br>")}</td></tr>` : ""}</table>
      <details class="pk" ${objs.length ? "" : "open"}><summary><b>Nuqta koordinatasi</b></summary><div id="pkCoord">${coordTable(popupLL)}</div></details>`;
    showPick(picks[0]);
    $("popup").classList.add("open");
    $("popup").scrollTop = 0;
    popup.setPosition(c);
    const cell = $("pkAdm");
    adminLookup(c).then(a => { cell.textContent = [a.viloyat, a.tuman, a.mfy].filter(Boolean).map(lat).join(", ") || "O'zbekiston chegarasidan tashqarida"; })
      .catch(() => { cell.textContent = "aniqlanmadi"; });
    return false; // xarita kattalashmaydi
  });
  // Bitta obyekt ochiq turadi va xaritada pushti bilan ajratiladi
  $("popupBody").addEventListener("toggle", e => {
    const d = e.target, n = d.dataset?.n;
    if (n == null || !d.isConnected) return;
    if (d.open) { $("popupBody").querySelectorAll("details[data-n][open]").forEach(x => { if (x !== d) x.open = false; }); showPick(picks[+n]); }
    else if (!$("popupBody").querySelector("details[data-n][open]")) showPick(null);
  }, true);

  /* ---------- Ochiladigan ro'yxat (tanlangani pushti) ---------- */
  // items: [{value, label, group?, cls?}] — tanlanganda onPick(value)
  const dd = $("dd");
  let ddAnchor = null;
  function openDd(anchor, items, current, onPick) {
    if (ddAnchor === anchor && !dd.hidden) return closeDd();
    let g = null;
    dd.innerHTML = items.map(it => {
      let head = "";
      if (it.group && it.group !== g) { g = it.group; head = `<div class="dd-g">${esc(g)}</div>`; }
      return head + `<button type="button" class="dd-i ${it.cls || ""}" role="option" data-v="${esc(it.value)}" aria-selected="${String(it.value) === String(current)}">${esc(it.label)}</button>`;
    }).join("");
    dd.hidden = false; ddAnchor = anchor;
    const r = anchor.getBoundingClientRect();
    dd.style.minWidth = r.width + "px";
    // Joyga qarab: pastda joy yetmasa — tugmaning ustiga ochiladi; balandlik bo'sh joyga moslanadi
    const below = innerHeight - r.bottom - 12, above = r.top - 12;
    const up = below < Math.min(dd.scrollHeight, 260) && above > below;
    dd.style.maxHeight = Math.min(420, Math.max(120, up ? above : below)) + "px";
    dd.style.top = (up ? Math.max(8, r.top - 4 - dd.offsetHeight) : r.bottom + 4) + "px";
    dd.style.left = Math.max(8, Math.min(r.left, innerWidth - dd.offsetWidth - 8)) + "px";
    const sel = dd.querySelector('[aria-selected="true"]') || dd.querySelector(".dd-i");
    sel?.scrollIntoView({ block: "center" }); sel?.focus();
    dd.onclick = e => { const b = e.target.closest(".dd-i"); if (b) { closeDd(); onPick(b.dataset.v); } };
  }
  function closeDd() { dd.hidden = true; ddAnchor?.focus(); ddAnchor = null; }
  addEventListener("pointerdown", e => { if (!dd.hidden && !dd.contains(e.target) && !ddAnchor?.contains(e.target)) { dd.hidden = true; ddAnchor = null; } }, true);
  dd.addEventListener("keydown", e => {
    const list = [...dd.querySelectorAll(".dd-i")], i = list.indexOf(document.activeElement);
    if (e.key === "Escape") closeDd();
    else if (e.key === "ArrowDown") { e.preventDefault(); list[Math.min(list.length - 1, i + 1)]?.focus(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); list[Math.max(0, i - 1)]?.focus(); }
  });

  /* ---------- Koordinata tizimi va formatlari ---------- */
  // Yuqorida tanlangan tizim (WGS-84 yoki SK-42) koordinata ko'rsatish, nuqta oynasi, "O'tish" maydoni
  // va .prj siz yuklangan fayllar uchun boshlang'ich tanlovga ta'sir qiladi.
  const SK42 = `+proj=longlat +ellps=krass +towgs84=${CRS.TOWGS} +no_defs`;
  const SYS = {
    wgs: { title: "WGS-84", fmts: { deg: "Gradus (kenglik, uzunlik)", dms: "Gradus° minut′ sekund″", utm: "UTM — N, E (metr)" } },
    sk42: { title: "SK-42", fmts: { deg: "Gradus (kenglik, uzunlik)", dms: "Gradus° minut′ sekund″", gk: "Gauss-Kryuger — X, Y (metr)" } }
  };
  const PH = {
    wgs: { deg: "41.311158, 69.279737", dms: "41°18′40″N 69°16′47″E", utm: "N 4573330, E 523412" },
    sk42: { deg: "41.311, 69.281", dms: "41°18′40″N 69°16′52″E", gk: "X 4575222, Y 12523482" }
  };
  let sys = store.get("sys", "wgs"); if (!SYS[sys]) sys = "wgs";
  let fmt = store.get("fmt_" + sys, "deg"), lastLL = null;
  const zoneOf = lon => Math.min(60, Math.max(1, Math.floor((lon + 180) / 6) + 1)); // UTM zonasi
  const gkZone = lon => Math.floor(lon / 6) + 1;                                       // Gauss-Kryuger zonasi
  const utmDef = z => `+proj=utm +zone=${z} +datum=WGS84 +units=m +no_defs`;
  const centerLon = () => ol.proj.toLonLat(map.getView().getCenter())[0];
  // O'zbekiston zonalari: SK-42 Gauss-Kryuger 10–13, WGS-84 UTM 40N–43N. "auto" — uzunlikka qarab.
  const ZONES = { wgs: [40, 41, 42, 43], sk42: [10, 11, 12, 13] };
  let zsel = store.get("zone_" + sys, "auto");
  const pickZone = (auto) => (zsel === "auto" ? auto : +zsel);

  function dms(v, h) {
    const a = Math.abs(v); let d = Math.floor(a), m = Math.floor((a - d) * 60), s = ((a - d) * 60 - m) * 60;
    if (s >= 59.995) { s = 0; m++; } if (m >= 60) { m = 0; d++; }
    return `${d}°${String(m).padStart(2, "0")}′${s.toFixed(2).padStart(5, "0")}″${h}`;
  }
  // ll — WGS-84 [uzunlik, kenglik]. Tanlangan tizimdagi barcha ko'rinishlar.
  function fmtAll(ll) {
    if (sys === "wgs") {
      const [lon, lat] = ll, z = pickZone(zoneOf(lon)), [E, N] = proj4("EPSG:4326", utmDef(z), ll);
      return {
        deg: [`B ${lat.toFixed(6)}°`, `L ${lon.toFixed(6)}°`],
        dms: [dms(lat, "N"), dms(lon, "E")],
        utm: [`UTM ${z}N`, `N ${N.toFixed(2)}`, `E ${E.toFixed(2)}`],
        copy: { deg: `${lat.toFixed(6)}, ${lon.toFixed(6)}`, dms: `${dms(lat, "N")} ${dms(lon, "E")}`, utm: `${N.toFixed(2)} ${E.toFixed(2)} (UTM ${z}N)` }
      };
    }
    const [lon, lat] = proj4("EPSG:4326", SK42, ll), z = pickZone(gkZone(lon)), [Y, X] = proj4("EPSG:4326", CRS.gkDef(z, true), ll);
    return {
      deg: [`B ${lat.toFixed(6)}°`, `L ${lon.toFixed(6)}°`],
      dms: [dms(lat, "N"), dms(lon, "E")],
      gk: [`${z}-zona`, `X ${X.toFixed(2)}`, `Y ${Y.toFixed(2)}`],
      copy: { deg: `${lat.toFixed(6)}, ${lon.toFixed(6)}`, dms: `${dms(lat, "N")} ${dms(lon, "E")}`, gk: `${X.toFixed(2)} ${Y.toFixed(2)}` }
    };
  }
  // Tanlangan tizimdagi tekis koordinatalar: WGS-84 → UTM (X=N, Y=E), SK-42 → Gauss-Kryuger (X, Y zona raqami bilan)
  function xyInfo(llRef) {
    if (sys === "wgs") { const z = pickZone(zoneOf(llRef[0])); return { z, name: `WGS-84 / UTM ${z}N`, def: utmDef(z), epsg: 32600 + z }; }
    const z = pickZone(gkZone(proj4("EPSG:4326", SK42, llRef)[0]));
    return { z, name: `SK-42 / Gauss-Kryuger ${z}-zona`, def: CRS.gkDef(z, true), epsg: 28400 + z };
  }
  const toXY = (ll, info) => { const [e, n] = proj4("EPSG:4326", info.def, ll); return [n, e]; };
  function showCoords(ll) {
    lastLL = ll;
    $("cText").textContent = fmtAll(ll)[fmt].join("   ");
  }
  function applySys() {
    $("sysSelect").value = sys;
    $("sysVal").textContent = SYS[sys].title;
    document.querySelector(".crs-badge").textContent = SYS[sys].title;
    $("portalSub").textContent = C.subtitle.replace(/WGS-84|SK-42/, SYS[sys].title);
    const f = SYS[sys].fmts;
    if (!f[fmt]) fmt = "deg";
    $("coordFmt").innerHTML = Object.entries(f).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
    $("coordFmt").value = fmt;
    const zs = $("zoneSelect");
    if (!ZONES[sys].includes(+zsel)) zsel = "auto";
    zs.innerHTML = `<option value="auto">Zona: avto</option>` + ZONES[sys].map(z => `<option value="${z}">Zona ${z}${sys === "wgs" ? "N" : ""}</option>`).join("");
    zs.value = zsel;
    zs.hidden = !(fmt === "utm" || fmt === "gk");
    $("gotoInput").placeholder = `${PH[sys][fmt]} yoki MFY, tuman, viloyat nomi`;
    $("gotoInput").title = `Koordinata (${SYS[sys].title}) yoki joy nomi: MFY, tuman, viloyat`;
    if (lastLL) showCoords(lastLL);
    if ($("popup").classList.contains("open") && popupLL) { if ($("pkCoord")) $("pkCoord").innerHTML = coordTable(popupLL); else coordPopup(ol.proj.fromLonLat(popupLL)); }
  }
  $("sysBtn").addEventListener("click", () => openDd($("sysBtn"), Object.entries(SYS).map(([k, v]) => ({ value: k, label: v.title })), sys, v => {
    if (v === sys) return;
    $("sysSelect").value = v;
    $("sysSelect").dispatchEvent(new Event("change"));
  }));
  $("sysSelect").addEventListener("change", e => { sys = e.target.value; store.set("sys", sys); fmt = store.get("fmt_" + sys, "deg"); zsel = store.get("zone_" + sys, "auto"); applySys(); toast(`Koordinata tizimi: ${SYS[sys].title}`); });
  $("zoneSelect").addEventListener("change", e => { zsel = e.target.value; store.set("zone_" + sys, zsel); applySys(); });
  $("coordFmt").addEventListener("change", e => { fmt = e.target.value; store.set("fmt_" + sys, fmt); applySys(); });
  map.on("pointermove", e => {
    if (e.dragging) return;
    map.getTargetElement().style.cursor = map.hasFeatureAtPixel(e.pixel, { hitTolerance: 4 }) ? "pointer" : "";
    showCoords(ol.proj.toLonLat(e.coordinate));
  });

  // Nuqta koordinatasi tanlangan tizimda, nusxalash tugmasi bilan
  let popupLL = null;
  function coordTable(ll) {
    const all = fmtAll(ll), f = SYS[sys].fmts;
    return `<table>${Object.keys(f).map(k =>
      `<tr><td>${esc(f[k])}</td><td>${esc(all[k].join(", "))}<br><button class="copy" data-copy="${esc(all.copy[k])}">Nusxalash</button></td></tr>`).join("")}</table>`;
  }
  function coordPopup(coord) {
    popupLL = ol.proj.toLonLat(coord); clearPick();
    $("popupBody").innerHTML = `<h4>Nuqta koordinatasi · ${SYS[sys].title}</h4>${coordTable(popupLL)}`;
    $("popup").classList.add("open");
    popup.setPosition(coord);
  }
  $("popupBody").addEventListener("click", async e => {
    const b = e.target.closest("[data-copy]");
    if (!b) return;
    try { await navigator.clipboard.writeText(b.dataset.copy); b.textContent = "Nusxalandi"; }
    catch { toast("Nusxalab bo'lmadi: " + esc(b.dataset.copy), true); }
  });

  /* ---------- Koordinataga o'tish ---------- */
  const mark = new ol.layer.Vector({ zIndex: 50, source: new ol.source.Vector(), style: new ol.style.Style({ image: new ol.style.Circle({ radius: 7, fill: new ol.style.Fill({ color: "#e0115f" }), stroke: new ol.style.Stroke({ color: "#fff", width: 2 }) }) }) });
  map.addLayer(mark);
  // Kiritilgan matnni tanlangan tizimda o'qiydi va WGS-84 [uzunlik, kenglik] qaytaradi.
  //  gradus: "41.31, 69.28" · DMS: "41°18'40"N 69°16'47"E" yoki "41 18 40 N, 69 16 47 E"
  //  metr: WGS-84 → UTM "N E" (zona xarita markazidan yoki oldida: "42 N E"); SK-42 → "X Y" (Y oldida zona raqami bo'lsa zona undan olinadi)
  function parseCoord(txt) {
    const t = txt.trim().replace(/zona/gi, " ");
    let lat, lon;
    if (/[°′″'"]|\d\s*[NnSsEeWw]\b/.test(t)) {
      const parts = t.replace(/([NnSsEeWw])\b/g, "$1|").split(/[|,;]/).map(x => x.trim()).filter(x => /\d/.test(x));
      if (parts.length !== 2) return null;
      [lat, lon] = parts.map(p => { const n = p.match(/-?\d+(\.\d+)?/g)?.map(Number) || []; const v = (n[0] || 0) + (n[1] || 0) / 60 + (n[2] || 0) / 3600; return /[SsWw]/.test(p) ? -v : v; });
    } else {
      const n = t.replace(/\b[XYNE]\b|(?<=\s|^)[XYNE](?=\d)/gi, " ").split(/[\s,;]+/).filter(Boolean).map(Number);
      if (n.some(isNaN) || n.length < 2 || n.length > 3) return null;
      let zone = n.length === 3 ? n[0] : null; const [a, b] = n.slice(-2);
      if (Math.abs(a) > 1000 && Math.abs(b) > 1000) {
        if (sys === "wgs") {
          const N = Math.max(a, b), E = Math.min(a, b);
          zone = zone || pickZone(zoneOf(centerLon()));
          return proj4(utmDef(zone), "EPSG:4326", [E, N]);
        }
        // SK-42 Gauss-Kryuger: X — shimol (4–5 mln), Y — sharq (zona raqami bilan yoki 500000 atrofida)
        let X = a, Y = b;
        if (X < 2e6 && Y > 2e6 && Y < 6e6) [X, Y] = [Y, X];
        if (Y >= 1e6 && Y < 6e6 && X >= 1e7) [X, Y] = [Y, X];
        if (Y >= 1e7) { zone = Math.floor(Y / 1e6); return proj4(CRS.gkDef(zone, true), "EPSG:4326", [Y, X]); }
        zone = zone || pickZone(gkZone(proj4("EPSG:4326", SK42, [centerLon(), 41])[0]));
        return proj4(CRS.gkDef(zone, false), "EPSG:4326", [Y, X]);
      }
      if (zone !== null) return null;
      [lat, lon] = [a, b];
      if (lat > 50 && lon < 50) [lat, lon] = [lon, lat];
    }
    if (!isFinite(lat) || !isFinite(lon)) return null;
    return sys === "wgs" ? [lon, lat] : proj4(SK42, "EPSG:4326", [lon, lat]);
  }
  /* ---------- Joy nomi bo'yicha qidiruv: viloyat, tuman, MFY ---------- */
  const CYR = { а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "s", ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h" };
  const norm = t => String(t || "").toLowerCase().replace(/[а-яёўқғҳ]/g, c => CYR[c] ?? c)
    .replace(/[ʻʼ'`‘’"]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
  const GENERIC = /\b(mfy|mahalla|mahallasi|tumani|tuman|shahri|shahar|sh|viloyati|viloyat|respublikasi)\b/g;
  let SI = null, siLoading = null;
  const ensureSearch = () => SI ? Promise.resolve() : siLoading || (siLoading = loadScript("data/search.js?v=1").then(() => {
    SI = window.UZ_SEARCH.map(e => { const n = norm(e[1]); return { t: e[0], name: e[1], sub: e[2], bbox: e[3], key: e[4], vk: e[5], n, core: n.replace(GENERIC, " ").replace(/\s+/g, " ").trim(), s: n + " " + norm(e[2]) }; });
    delete window.UZ_SEARCH;
  }).catch(e => { siLoading = null; throw e; }));
  function searchPlaces(q) {
    const nq = norm(q), core = nq.replace(GENERIC, " ").replace(/\s+/g, " ").trim() || nq, toks = (core || nq).split(" ").filter(Boolean);
    if (!toks.length) return [];
    const out = [];
    for (const e of SI) {
      if (!toks.every(t => e.s.includes(t))) continue;
      const sc = e.core === core ? 0 : e.core.startsWith(core) ? 1 : toks.every(t => e.n.includes(t)) ? 2 : 3;
      out.push([sc * 10 + e.t, e]);
    }
    return out.sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, 12).map(x => x[1]);
  }
  const TYPE = ["Viloyat", "Tuman", "MFY"];
  const hl = new ol.layer.Vector({ zIndex: 60, source: new ol.source.Vector(),
    style: [new ol.style.Style({ stroke: new ol.style.Stroke({ color: "rgba(255,255,255,.9)", width: 6 }) }),
            new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#e0115f", width: 3 }), fill: new ol.style.Fill({ color: "rgba(224,17,95,.12)" }) })] });
  map.addLayer(hl);
  async function goPlace(e) {
    closeGl();
    $("gotoInput").value = e.name;
    hl.getSource().clear(); mark.getSource().clear();
    map.getView().fit(ol.proj.transformExtent(e.bbox, "EPSG:4326", "EPSG:3857"), { padding: [60, 60, 60, 60], maxZoom: 17, duration: 600 });
    toast(`<b>${esc(e.name)}</b>${e.sub ? " — " + esc(e.sub) : ""}`);
    try {
      let f;
      if (e.t === 0) f = adm1.getSource().getFeatures().find(x => String(x.get("Kod")) === String(e.key));
      else if (e.t === 1) { await ensureTuman(); f = adm2.getSource().getFeatures().find(x => String(x.get("Kod")) === String(e.key)); }
      else { await ensureMfy(e.vk); f = adm3.getSource().getFeatures().find(x => String(x.get("MFY ID")) === String(e.key)); }
      if (f) hl.getSource().addFeature(new ol.Feature(f.getGeometry().clone()));
    } catch (err) { console.error(err); }
  }
  // Takliflar ro'yxati (yozayotganda)
  const gl = document.createElement("div");
  gl.id = "gotoList"; gl.setAttribute("role", "listbox"); gl.hidden = true;
  document.body.appendChild(gl);
  let glItems = [], glIdx = -1, glT;
  const isCoordLike = v => /^[\d\s.,;:°′″'"NnEeSsWwXxYy+\-]+$/.test(v) && /\d{2}/.test(v);
  function closeGl() { gl.hidden = true; glItems = []; glIdx = -1; }
  function renderGl() {
    if (!glItems.length) { gl.innerHTML = `<div class="gl-none">Topilmadi</div>`; }
    else gl.innerHTML = glItems.map((e, i) => `<button type="button" class="gl-i${i === glIdx ? " on" : ""}" data-i="${i}"><span class="gl-t t${e.t}">${TYPE[e.t]}</span><span class="gl-n">${esc(e.name)}</span>${e.sub ? `<span class="gl-s">${esc(e.sub)}</span>` : ""}</button>`).join("");
    const r = $("gotoInput").getBoundingClientRect();
    gl.style.top = r.bottom + 4 + "px"; gl.style.left = Math.max(8, Math.min(r.left, innerWidth - 348)) + "px";
    gl.hidden = false;
  }
  $("gotoInput").addEventListener("input", () => {
    clearTimeout(glT);
    const v = $("gotoInput").value.trim();
    if (v.length < 2 || isCoordLike(v)) { closeGl(); if (!v) hl.getSource().clear(); return; }
    glT = setTimeout(async () => {
      try { await ensureSearch(); } catch { return; }
      if ($("gotoInput").value.trim() !== v) return;
      glItems = searchPlaces(v); glIdx = glItems.length ? 0 : -1; renderGl();
    }, 120);
  });
  $("gotoInput").addEventListener("focus", () => { ensureSearch().catch(() => {}); });
  $("gotoInput").addEventListener("keydown", e => {
    if (gl.hidden) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!glItems.length) return; glIdx = (glIdx + (e.key === "ArrowDown" ? 1 : -1) + glItems.length) % glItems.length; renderGl(); gl.querySelector(".on")?.scrollIntoView({ block: "nearest" }); }
    else if (e.key === "Escape") closeGl();
  });
  gl.addEventListener("pointerdown", e => e.preventDefault());
  gl.addEventListener("click", e => { const b = e.target.closest(".gl-i"); if (b) goPlace(glItems[+b.dataset.i]); });
  addEventListener("pointerdown", e => { if (!gl.hidden && !gl.contains(e.target) && e.target !== $("gotoInput")) closeGl(); }, true);

  $("goto").addEventListener("submit", async e => {
    e.preventDefault();
    const v = $("gotoInput").value.trim();
    if (!gl.hidden && glItems[glIdx]) return goPlace(glItems[glIdx]);
    const r = parseCoord(v);
    if (!r || !isFinite(r[0]) || !isFinite(r[1]) || Math.abs(r[1]) > 90 || Math.abs(r[0]) > 180) {
      if (v.length >= 2 && !isCoordLike(v)) {
        try { await ensureSearch(); } catch { return toast("Qidiruv ma'lumoti yuklanmadi", true); }
        const res = searchPlaces(v);
        if (res.length) return goPlace(res[0]);
        return toast(`"${esc(v)}" topilmadi. Viloyat, tuman yoki MFY nomini yozing.`, true);
      }
      return toast(`Koordinata o'qilmadi (${SYS[sys].title}). Misol: ${PH[sys][fmt]}`, true);
    }
    closeGl(); hl.getSource().clear();
    const p = ol.proj.fromLonLat(r);
    mark.getSource().clear();
    mark.getSource().addFeature(new ol.Feature(new ol.geom.Point(p)));
    map.getView().animate({ center: p, zoom: 16, duration: 500 });
    coordPopup(p);
  });
  applySys();

  /* ---------- Tarixiy sputnik suratlari (Esri World Imagery Wayback) ---------- */
  const WB_URL = id => `https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/${id}/{z}/{y}/{x}`;
  let wb = (window.WAYBACK || []).slice();
  const histLayer = new ol.layer.Tile({ zIndex: 5, visible: false, preload: 1 });
  map.addLayer(histLayer);
  let swipe = 0.5, histId = null;
  const nice = d => d.split("-").reverse().join(".");
  function setHist(id) {
    const r = wb.find(x => String(x[0]) === String(id));
    if (!r) return;
    histId = String(r[0]);
    histLayer.setSource(new ol.source.XYZ({ url: WB_URL(r[0]), maxZoom: 19, attributions: `Esri World Imagery Wayback ${r[1]}` }));
    histLayer.setVisible(true);
    $("history").hidden = false;
    $("histPick").firstChild.textContent = nice(r[1]);
    $("histVal").textContent = nice(r[1]);
    $("histBtn").setAttribute("aria-pressed", "true");
    $("swipeBar").hidden = !$("histSwipe").checked;
    store.set("histId", r[0]);
    map.render();
  }
  function histOff() {
    histId = null;
    histLayer.setVisible(false);
    $("history").hidden = true; $("swipeBar").hidden = true;
    $("histVal").textContent = "Tarix";
    $("histBtn").setAttribute("aria-pressed", "false");
  }
  const histItems = () => [{ value: "off", label: "Hozirgi surat (o'chirish)", cls: "off" }]
    .concat(wb.map(r => ({ value: r[0], label: nice(r[1]), group: r[1].slice(0, 4) + "-yil" })));
  const pickHist = anchor => openDd(anchor, histItems(), histId ?? "off", v => (v === "off" ? histOff() : setHist(v)));
  $("histBtn").addEventListener("click", () => pickHist($("histBtn")));
  $("histPick").addEventListener("click", () => pickHist($("histPick")));
  $("histClose").addEventListener("click", histOff);
  // ‹ — eskiroq, › — yangiroq
  const step = d => { const i = wb.findIndex(r => String(r[0]) === histId); const j = i - d; if (j >= 0 && j < wb.length) setHist(wb[j][0]); };
  $("histPrev").addEventListener("click", () => step(-1));
  $("histNext").addEventListener("click", () => step(1));
  $("histOp").addEventListener("input", e => histLayer.setOpacity(+e.target.value));
  $("histSwipe").addEventListener("change", e => { $("swipeBar").hidden = !e.target.checked; placeSwipe(); map.render(); });
  // Solishtirish: chiziqdan chapda — tarixiy surat, o'ngda — hozirgi fon
  function placeSwipe() { $("swipeBar").style.left = swipe * 100 + "%"; }
  histLayer.on("prerender", e => {
    if (!$("histSwipe").checked) return;
    const ctx = e.context, [w, h] = map.getSize(), x = w * swipe;
    const tl = ol.render.getRenderPixel(e, [0, 0]), tr = ol.render.getRenderPixel(e, [x, 0]),
          bl = ol.render.getRenderPixel(e, [0, h]), br = ol.render.getRenderPixel(e, [x, h]);
    ctx.save(); ctx.beginPath(); ctx.moveTo(tl[0], tl[1]); ctx.lineTo(bl[0], bl[1]); ctx.lineTo(br[0], br[1]); ctx.lineTo(tr[0], tr[1]); ctx.closePath(); ctx.clip();
  });
  histLayer.on("postrender", e => { if ($("histSwipe").checked) e.context.restore(); });
  $("swipeBar").addEventListener("pointerdown", e => {
    e.preventDefault();
    const box = $("map").getBoundingClientRect();
    const mv = ev => { swipe = Math.min(1, Math.max(0, (ev.clientX - box.left) / box.width)); placeSwipe(); map.render(); };
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  });
  placeSwipe();
  // Yangi relizlar ro'yxatini olishga urinish (bo'lmasa ichki ro'yxat ishlatiladi)
  fetch("https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json").then(r => r.json()).then(d => {
    const L = Object.entries(d).map(([k, v]) => [+k, (/(\d{4}-\d{2}-\d{2})/.exec(v.itemTitle) || [])[1]]).filter(r => r[1]).sort((a, b) => b[1].localeCompare(a[1]));
    if (L.length >= wb.length) wb = L;
  }).catch(() => {});

  render();
  /* ---------- Masshtab 1:N ---------- */
  // Ekranda 1 piksel ≈ 0.28 mm (OGC standarti, 90.7 dpi); Web Mercator o'lchami kenglikka qarab tuzatiladi
  const MPP = 0.00028;
  const SCALES = [500, 1000, 2000, 5000, 10000, 25000, 50000, 100000, 200000, 500000, 1000000, 2500000, 5000000];
  const groundRes = () => { const v = map.getView(), lat = ol.proj.toLonLat(v.getCenter())[1]; return v.getResolution() * Math.cos(lat * Math.PI / 180); };
  const niceScale = n => { const p = Math.pow(10, Math.floor(Math.log10(n)) - 1); return Math.round(n / p) * p; };
  const fmtScale = n => "1:" + String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  function updScale() {
    const v = map.getView(); if (!v.getResolution()) return;
    const n = groundRes() / MPP;
    $("scaleBtn").textContent = fmtScale(n < 1000 ? Math.round(n / 10) * 10 : niceScale(n));
  }
  map.getView().on("change:resolution", updScale);
  map.on("moveend", updScale);
  updScale();
  $("scaleBtn").addEventListener("click", () => {
    const cur = groundRes() / MPP, near = SCALES.reduce((a, b) => (Math.abs(Math.log(b / cur)) < Math.abs(Math.log(a / cur)) ? b : a));
    openDd($("scaleBtn"), SCALES.map(n => ({ value: n, label: fmtScale(n) })), near, v => {
      const lat = ol.proj.toLonLat(map.getView().getCenter())[1];
      map.getView().animate({ resolution: (+v * MPP) / Math.cos(lat * Math.PI / 180), duration: 300 });
    });
  });

  /* ---------- Yuklab olish ----------
     Portaldan fayl FAQAT shu funksiya orqali chiqadi: ruxsatni har safar server tekshiradi (auth.js, supabase/010_download.sql).
     Yangi eksport qo'shilsa ham o'z yo'li bilan emas, G.download bilan qilinsin; tugmasiga "dl" klassi berilsin. true — fayl berildi. */
  async function download(name, data, type) {
    const why = window.GPAuth ? await window.GPAuth.noDownload() : "Yuklab olish ruxsati tekshirilmadi. Sahifani yangilang.";
    if (why) { toast(why, true); return false; }
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    return true;
  }

  window.geoportal = { awake, paused, download, rasUpdate, linkName, linkReady, linkPreview, autoZone, lat, map, sections, toast, dialog, esc, safeColor, busy: false, buildItem, render, saveRec, openDd, closeDd, adminLookup, xyInfo, toXY, loadScript, sysKey: () => sys, fmtAll: ll => fmtAll(ll), sysTitle: () => SYS[sys].title };
}
