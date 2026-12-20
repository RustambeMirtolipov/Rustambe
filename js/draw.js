/* Chizish va tahrirlash asboblari (o'ng panel): AutoCAD'ga o'xshash Draw / Modify / Measure guruhlari.
   Barcha o'lchovlar WGS-84 ellipsoidi bo'yicha (geodezik) hisoblanadi. */
{
  const G = window.geoportal, map = G.map, $ = id => document.getElementById(id);
  const PINK = "#e0115f";
  const ICON = p => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

  /* ---------- Qatlam va uslub ---------- */
  const src = new ol.source.Vector();
  const fmtLen = m => (m < 1000 ? `${m.toFixed(2)} m` : `${(m / 1000).toFixed(3)} km`);
  const fmtArea = a => (a < 10000 ? `${a.toFixed(2)} m²` : `${(a / 10000).toFixed(4)} ga`);
  function measure(f) {
    const g = f.getGeometry(), t = g.getType();
    const p = {};
    if (t === "Point") {
      const ll = ol.proj.toLonLat(g.getCoordinates());
      p.Koordinata = G.fmtAll(ll).deg.join(", ");
    } else if (t === "LineString") {
      p.Uzunlik = fmtLen(ol.sphere.getLength(g));
      p["Nuqtalar soni"] = g.getCoordinates().length;
    } else if (t === "Polygon") {
      const ring = new ol.geom.LineString(g.getLinearRing(0).getCoordinates());
      p.Maydon = fmtArea(Math.abs(ol.sphere.getArea(g)));
      p.Perimetr = fmtLen(ol.sphere.getLength(ring));
      p["Burchaklar soni"] = Math.max(0, g.getLinearRing(0).getCoordinates().length - 1);
    }
    return p;
  }
  function relabel(f) {
    const m = measure(f);
    const keep = { Turi: f.get("Turi"), Nomi: f.get("Nomi") };
    f.setProperties({ ...keep, ...m }, true);
    const num = f.get("№");
    f.set("__label", f.get("Turi") === "Matn" ? f.get("Nomi") : num ? `№${num}${f.get("Nomi") ? " " + f.get("Nomi") : ""}\n${m.Maydon || m.Uzunlik || ""}` : (m.Maydon ? `${m.Maydon}\n${m.Perimetr}` : m.Uzunlik || ""));
  }
  const labelOn = { v: true };
  // Poligon ichiga sig'adigan yozuv: to'g'ri to'rtburchakka yaqin o'lchamlar maydon va perimetrdan, eni gorizontal ekstentdan
  const mctx = document.createElement("canvas").getContext("2d");
  const MIN_PX = 9;
  const FONT = px => `600 ${px}px "Red Hat Text",sans-serif`;
  function fitLabel(f, lab, r) {
    const g = f.getGeometry(), A = Math.abs(g.getArea()) / (r * r);
    const P = new ol.geom.LineString(g.getLinearRing(0).getCoordinates()).getLength() / r, e = g.getExtent();
    const sp = P / 2, d = Math.sqrt(Math.max(0, sp * sp - 4 * A)), short = (sp - d) / 2, long = (sp + d) / 2;
    const W = Math.min(long, ol.extent.getWidth(e) / r) * 0.88, H = Math.min(short, ol.extent.getHeight(e) / r) * 0.88;
    const size = (txt, px) => { mctx.font = FONT(px); const ls = String(txt).split("\n"); return [Math.max(...ls.map(l => mctx.measureText(l).width)) + 4, ls.length * px * 1.2]; };
    // Hech qachon yashirilmaydi: avval to'liq yozuv kichrayib sig'diriladi, bo'lmasa "№N"; eng kichik o'lcham 9 px da qotadi
    const fitPx = txt => { const [w, h] = size(txt, 12); return Math.min(12, Math.floor(12 * Math.min(W / w, H / h) * 2) / 2); };
    const full = fitPx(lab);
    if (full >= 9) return { text: lab, font: FONT(full) };
    return { text: `№${f.get("№")}`, font: FONT(Math.max(MIN_PX, fitPx(`№${f.get("№")}`))) };
  }
  const rgba = (hex, a) => { const h = String(hex).replace("#", "").slice(0, 6), n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16) || 0; return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
  const style = (f, res) => {
    const t = f.getGeometry().getType(), sel = selected.has(f) && !f.get("__pv");
    const col = sel ? "#00c2ff" : f.get("__stroke") || f.get("__color") || PINK;
    const fillCol = sel ? col : f.get("__fill") || f.get("__color") || PINK, op = f.get("__fillOp") ?? 0.2;
    if (f.get("__dim") != null && t === "LineString") return dimStyle(f, res ?? map.getView().getResolution(), col);
    const lw = f.get("№") ? 2.5 : 2.5;
    const out = [new ol.style.Style({
      stroke: new ol.style.Stroke({ color: col, width: sel ? 3.5 : f.get("__sw") || 2.5 }),
      fill: new ol.style.Fill({ color: rgba(fillCol, op) }),
      image: f.get("Turi") === "Matn" ? undefined : new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: col }), stroke: new ol.style.Stroke({ color: "#fff", width: 1.5 }) }),
      declutterMode: "none"
    })];
    let lab = f.get("__label"), font = '600 12px "Red Hat Text",sans-serif';
    // Yozuv poligonga sig'adigan qilib kichrayadi; 9 px dan keyin shu o'lchamda qoladi — hech bir yozuv yashirilmaydi
    if (t === "Polygon" && lab && f.get("№") && !sel) {
      const fit = fitLabel(f, lab, res ?? map.getView().getResolution());
      lab = fit && fit.text; font = fit && fit.font;
    }
    if (lab && (labelOn.v || f.get("Turi") === "Matn")) out.push(new ol.style.Style({
      geometry: t === "Polygon" ? f.getGeometry().getInteriorPoint() : undefined,
      text: new ol.style.Text({
        text: lab, font: f.get("Turi") === "Matn" ? '700 15px "Red Hat Text",sans-serif' : font,
        placement: t === "LineString" ? "line" : "point", overflow: true, textBaseline: t === "Point" && f.get("Turi") !== "Matn" ? "bottom" : "middle", offsetY: t === "Point" && f.get("Turi") !== "Matn" ? -10 : 0,
        fill: new ol.style.Fill({ color: "#fff" }), stroke: new ol.style.Stroke({ color: "#0b1f4b", width: 3.5 })
      })
    }));
    // Tanlangan obyekt tugunlari
    if (sel && t !== "Point") out.push(new ol.style.Style({
      image: new ol.style.RegularShape({ points: 4, radius: 5, angle: Math.PI / 4, fill: new ol.style.Fill({ color: "#fff" }), stroke: new ol.style.Stroke({ color: "#00c2ff", width: 2 }) }),
      geometry: g => new ol.geom.MultiPoint(t === "Polygon" ? g.getGeometry().getCoordinates()[0] : g.getGeometry().getCoordinates()),
      declutterMode: "none"
    }));
    return out;
  };
  const layer = new ol.layer.Vector({ source: src, style, zIndex: 45 });
  layer.set("title", "Chizmalar");
  map.addLayer(layer);

  /* ---------- Saqlash va bekor qilish ---------- */
  const fmt = new ol.format.GeoJSON({ dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
  // Saqlanadigan uslub xossalari: umumiy rang, chegara/zalivka ranglari, shaffoflik, qalinlik, o'lcham siljishi
  const KEEP = new Set(["__color", "__dim", "__stroke", "__fill", "__fillOp", "__sw", "__ic"]);
  const clean = () => src.getFeatures().map(f => { const c = f.clone(); Object.keys(c.getProperties()).forEach(k => k.startsWith("__") && !KEEP.has(k) && c.unset(k, true)); return c; });
  const snapshot = () => fmt.writeFeatures(clean());
  let history = [], future = [], restoring = false;
  function save(push = true) {
    const s = snapshot();
    if (push && !restoring) { history.push(last); if (history.length > 50) history.shift(); future = []; }
    last = s;
    try { localStorage.setItem("gp_drawings", s); } catch {}
    updateBtns();
    G.draw?.changed?.();
    document.dispatchEvent(new Event("gp-draw-changed"));
  }
  // Bir xil obyekt (turi, raqami, nomi va koordinatalari teng) ikki marta bo'lmasin — sinxron dublikatlari
  const featKey = f => { const g = f.getGeometry(); return g ? [g.getType(), f.get("№") ?? "", f.get("Nomi") ?? "", JSON.stringify(g.getCoordinates(), (k, v) => typeof v === "number" ? Math.round(v * 100) : v)].join("|") : ""; };
  function dedupe(fs) { const seen = new Set(); return fs.filter(f => { const k = featKey(f); if (seen.has(k)) return false; seen.add(k); return true; }); }
  let dupes = 0;
  function load(s) {
    restoring = true;
    src.clear();
    const all = fmt.readFeatures(s || '{"type":"FeatureCollection","features":[]}'), fs = dedupe(all);
    dupes += all.length - fs.length;
    fs.forEach(f => { f.unset("Egasi", true); relabel(f); }); // shaxsiy ma'lumot saqlanmaydi
    src.addFeatures(fs);
    restoring = false;
  }
  let last = null;
  try { load(localStorage.getItem("gp_drawings")); } catch {}
  last = snapshot();
  if (dupes) { try { localStorage.setItem("gp_drawings", last); } catch {} }
  const undo = () => { if (!history.length) return; future.push(last); last = history.pop(); load(last); clearSel(); persist(); };
  const redo = () => { if (!future.length) return; history.push(last); last = future.pop(); load(last); clearSel(); persist(); };
  const persist = () => { try { localStorage.setItem("gp_drawings", last); } catch {} updateBtns(); G.draw?.changed?.(); document.dispatchEvent(new Event("gp-draw-changed")); };

  /* ---------- Asboblar ---------- */
  const TOOLS = [
    { g: "Chizish" },
    { id: "point", t: "Nuqta", i: ICON('<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/>') },
    { id: "line", t: "Chiziq (2 nuqta)", i: ICON('<path d="M4 20 20 4"/><circle cx="4" cy="20" r="1.6" fill="currentColor"/><circle cx="20" cy="4" r="1.6" fill="currentColor"/>') },
    { id: "polyline", t: "Polyline", i: ICON('<path d="M3 18 9 8l5 7 7-10"/>') },
    { id: "polygon", t: "Poligon (ko'pburchak)", i: ICON('<path d="M5 19 3 9l8-6 9 5-2 11Z"/>') },
    { id: "rect", t: "To'rtburchak", i: ICON('<rect x="3" y="6" width="18" height="12"/>') },
    { id: "square", t: "Kvadrat", i: ICON('<rect x="5" y="5" width="14" height="14"/>') },
    { id: "ngon", t: "Muntazam ko'pburchak (n tomonli)", i: ICON('<path d="m12 3 8 6-3 10H7L4 9Z"/>') },
    { id: "circle", t: "Doira", i: ICON('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1" fill="currentColor"/>') },
    { id: "free", t: "Erkin chizish", i: ICON('<path d="M3 17c3-6 5 2 8-3s4-8 7-6 1 7 3 7"/>') },
    { id: "dim", t: "O'lcham chizig'i (Dimension): boshi, oxiri, chiziq joyi", i: ICON('<path d="M4 8v10M20 8v10M4 13h16"/><path d="m3 14 2-2M19 14l2-2"/><path d="M9 7h6" stroke-width="1.4"/>') },
    { id: "text", t: "Matn", i: ICON('<path d="M5 6h14M12 6v13M9 19h6"/>') },
    { id: "xy", t: "Koordinatalardan yasash (X, Y ro'yxatini yopishtirish)", i: '<svg viewBox="0 0 24 24" width="20" height="20"><text x="12" y="16" text-anchor="middle" font-size="10.5" font-weight="700" font-family="system-ui,sans-serif" fill="currentColor">XY</text><rect x="2.5" y="4" width="19" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>', cmd: true },
    { g: "Tahrirlash" },
    { id: "select", t: "Tanlash (Shift — bir nechta)", i: ICON('<path d="m5 3 14 8-6 2-2 7Z"/>') },
    { id: "vertex", t: "Tugunlarni tahrirlash", i: ICON('<path d="M4 18 10 6l10 8"/><rect x="8" y="4" width="4" height="4" fill="currentColor"/><rect x="2" y="16" width="4" height="4"/><rect x="18" y="12" width="4" height="4"/>') },
    { id: "move", t: "Ko'chirish (Move)", i: ICON('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>') },
    { id: "copy", t: "Nusxa (Copy)", i: ICON('<rect x="8" y="8" width="12" height="12"/><path d="M4 16V4h12"/>') },
    { id: "rotate", t: "Burish (Rotate)", i: ICON('<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/>') },
    { id: "scale", t: "Masshtab (Scale)", i: ICON('<rect x="3" y="11" width="10" height="10"/><path d="M13 11V5h6v6M14 10l7-7M16 3h5v5"/>') },
    { id: "offset", t: "Offset (parallel siljitish)", i: ICON('<path d="M4 18 10 8h10"/><path d="M4 13 8 6h12" stroke-dasharray="2 2"/>') },
    { id: "mirror", t: "Ko'zgu (Mirror)", i: ICON('<path d="M12 3v18" stroke-dasharray="2 2"/><path d="M9 7 4 17h5ZM15 7l5 10h-5Z"/>') },
    { id: "trim", t: "Qirqish (Trim)", i: ICON('<path d="M3 12h7M14 12h7" /><path d="M12 4v16"/><path d="m9 9 6 6M15 9l-6 6" stroke-width="1.3"/>') },
    { id: "extend", t: "Uzaytirish (Extend)", i: ICON('<path d="M3 12h11"/><path d="M14 12h5" stroke-dasharray="2 2"/><path d="M20 5v14"/><path d="m11 9 3 3-3 3"/>') },
    { id: "delete", t: "O'chirish (Erase)", i: ICON('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>') },
    { g: "Boshqa" },
    { id: "undo", t: "Bekor qilish (Ctrl+Z)", i: ICON('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'), cmd: true },
    { id: "redo", t: "Qaytarish (Ctrl+Y)", i: ICON('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'), cmd: true },
    { id: "labels", t: "O'lcham yozuvlari", i: ICON('<path d="M3 17h18M3 17v-3M21 17v-3M8 17v-2M13 17v-2M17 17v-2"/><path d="M8 8h8M12 8v-3"/>'), cmd: true },
    { id: "export", t: "Yuklab olish (DXF / GeoJSON / KML)", i: ICON('<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>'), cmd: true },
    { id: "import", t: "Ochish (GeoJSON / KML)", i: ICON('<path d="M12 20V9M7 14l5-5 5 5M4 4h16"/>'), cmd: true },
    { id: "clear", t: "Hammasini tozalash", i: ICON('<path d="M4 20h16M6 16 16 6l3 3-10 10H6Z"/>'), cmd: true }
  ];
  const bar = $("drawbar");
  bar.innerHTML = TOOLS.map(t => t.g ? `<div class="db-g">${t.g}</div>` : `<button type="button" data-tool="${t.id}" title="${t.t}" aria-label="${t.t}" aria-pressed="false">${t.i}</button>`).join("") +
    `<button type="button" class="db-toggle" data-tool="collapse" title="Panelni yig'ish" aria-label="Panelni yig'ish">${ICON('<path d="m9 6 6 6-6 6"/>')}</button>`;
  const fileIn = Object.assign(document.createElement("input"), { type: "file", accept: ".geojson,.json,.kml", hidden: true });
  document.body.appendChild(fileIn);

  const HINT = {
    point: "Nuqta qo'yish uchun xaritani bosing.",
    line: "Boshlang'ich va oxirgi nuqtani bosing.",
    polyline: "Nuqtalarni bosing. Tugatish: ikki marta bosish yoki Enter. Oxirgi nuqtani olib tashlash: Backspace.",
    polygon: "Burchaklarni bosing. Yopish: ikki marta bosish, Enter yoki birinchi nuqtani bosish.",
    rect: "Bir burchakni bosing, so'ng qarama-qarshi burchakni bosing.",
    square: "Markazni bosing, so'ng kvadrat chetini bosing.",
    ngon: "Markazni bosing, so'ng uchini bosing.",
    circle: "Markazni bosing, so'ng radius nuqtasini bosing.",
    free: "Sichqoncha tugmasini bosib turib chizing.",
    text: "Matn qo'yiladigan joyni bosing.",
    select: "Obyektni bosing; Shift bilan yana qo'shing yoki Ctrl bilan sudrab to'rtburchak ichidagilarni tanlang. O'chirish: Delete yoki pastdagi paneldagi tugma.",
    vertex: "Tugunni suring. Chiziq ustini bosib suring — yangi tugun. Alt + bosish — tugunni o'chirish.",
    move: "Obyektni bosib, kerakli joyga suring.",
    copy: "Obyektni bosib suring — nusxasi o'sha joyda qoladi.",
    rotate: "Obyektni bosib, markazi atrofida aylantiring.",
    scale: "Obyektni bosib, markazidan uzoqlashtiring yoki yaqinlashtiring.",
    delete: "O'chirish uchun obyektni bosing.",
    dim: "O'lcham: o'lchanadigan boshi va oxirini bosing, so'ng o'lcham chizig'i joyini bosing.",
    offset: "Offset: chiziq yoki poligonni bosing va masofani kiriting.",
    mirror: "Ko'zgu: obyektni bosing.",
    trim: "Qirqish: chiziqning olib tashlanadigan qismini bosing (kesuvchi — boshqa chizmalar).",
    extend: "Uzaytirish: chiziqning uzaytiriladigan uchiga yaqin joyni bosing — keyingi obyektgacha cho'ziladi."
  };

  /* ---------- Tanlash ---------- */
  const selected = new Set();
  const chip = document.createElement("div");
  chip.id = "selChip"; chip.hidden = true;
  $("mapWrap").appendChild(chip);
  function selChanged() {
    selected.forEach(f => { if (!src.hasFeature(f)) selected.delete(f); });
    const n = selected.size;
    chip.hidden = !n || !document.body.classList.contains("can-draw");
    if (n) {
      const types = new Set([...selected].map(f => f.getGeometry().getType())), poly = types.has("Polygon"), lin = poly || types.has("LineString");
      const B = (a, t, ttl) => `<button type="button" data-sc="${a}" title="${ttl}">${t}</button>`;
      chip.innerHTML = `<b title="Tanlangan obyektlar">${n} ta tanlandi</b>`
        + (G.polyExport && poly ? B("shp", ".shp", "Tanlangan poligon(lar)ni Shapefile (.shp, zip) qilib yuklab olish") : "")
        + (G.objTools && lin ? B("cat", "Katalog", "Burilish nuqtalari katalogi: X, Y, tomon uzunligi, direksion burchak (Excel yoki PDF)") : "")
        + (G.objTools ? B("buf", "Bufer", "Tanlangan obyekt atrofida belgilangan masofada bufer zona (poligon) yasash") : "")
        + (G.objTools ? B("attr", "Atribut", "Nomi, kadastr raqami, izoh") : "")
        + (G.objTools && types.size && !(types.size === 1 && types.has("Point")) ? B("style", "Rang", "Chegara va zalivka rangini alohida o'zgartirish") : "")
        + `<i class="sc-sep"></i><button type="button" data-sc="del" class="sc-del">O'chirish</button><button type="button" data-sc="none" title="Tanlovni bekor qilish" aria-label="Tanlovni bekor qilish">✕</button>`;
    }
  }
  chip.addEventListener("click", e => {
    const a = e.target.closest("[data-sc]")?.dataset.sc;
    if (a === "none") { selected.clear(); layer.changed(); selChanged(); }
    if (a && G.objTools?.[a]) G.objTools[a]([...selected]);
    if (a === "shp") G.polyExport([...selected].filter(f => f.getGeometry().getType() === "Polygon"), "shp");
    if (a === "del") { const n = selected.size; selected.forEach(f => src.hasFeature(f) && src.removeFeature(f)); selected.clear(); save(); selChanged(); G.toast(`${n} ta obyekt o'chirildi. Qaytarish: Ctrl+Z`); }
  });
  const clearSel = () => { selected.clear(); layer.changed(); selChanged(); };
  const featAt = px => map.forEachFeatureAtPixel(px, f => f, { layerFilter: l => l === layer, hitTolerance: 5 });

  /* ---------- Interaksiyalar ---------- */
  let active = null, inter = [], ngonSides = 6;
  const snap = new ol.interaction.Snap({ source: src });
  function stop() {
    inter.forEach(i => map.removeInteraction(i)); inter = [];
    map.removeInteraction(snap);
    active = null; G.busy = false;
    $("drawHint").hidden = true;
    bar.querySelectorAll("[data-tool]").forEach(b => b.setAttribute("aria-pressed", "false"));
    map.getTargetElement().style.cursor = "";
  }
  const addI = i => { map.addInteraction(i); inter.push(i); };

  function squareGeom(coords, geom) {
    const [c, p] = coords, h = Math.max(Math.abs(p[0] - c[0]), Math.abs(p[1] - c[1]));
    const ring = [[c[0] - h, c[1] - h], [c[0] + h, c[1] - h], [c[0] + h, c[1] + h], [c[0] - h, c[1] + h], [c[0] - h, c[1] - h]];
    geom = geom || new ol.geom.Polygon([]); geom.setCoordinates([ring]); return geom;
  }

  function startDraw(id) {
    const T = { point: "Point", line: "LineString", polyline: "LineString", polygon: "Polygon", rect: "Circle", square: "Circle", ngon: "Circle", circle: "Circle", free: "LineString", text: "Point" };
    const opt = { source: src, type: T[id], style: (f) => style(f), stopClick: true };
    if (id === "line") opt.maxPoints = 2;
    if (id === "rect") opt.geometryFunction = ol.interaction.Draw.createBox();
    if (id === "square") opt.geometryFunction = squareGeom;
    if (id === "ngon") opt.geometryFunction = ol.interaction.Draw.createRegularPolygon(ngonSides);
    if (id === "free") opt.freehand = true;
    const d = new ol.interaction.Draw(opt);
    const NAMES = { point: "Nuqta", line: "Chiziq", polyline: "Polyline", polygon: "Poligon", rect: "To'rtburchak", square: "Kvadrat", ngon: `${ngonSides} burchak`, circle: "Doira", free: "Erkin chiziq", text: "Matn" };
    d.on("drawstart", e => { const f = e.feature; f.getGeometry().on("change", () => { relabel(f); f.set("Turi", NAMES[id], true); }); });
    d.on("drawend", e => {
      const f = e.feature;
      if (id === "circle") f.setGeometry(ol.geom.Polygon.fromCircle(f.getGeometry(), 72));
      f.set("Turi", NAMES[id], true);
      // Tasodifiy bosishdan hosil bo'lgan bo'sh (maydoni ~0) shakllar saqlanmaydi
      const gt = f.getGeometry().getType();
      if ((gt === "Polygon" && Math.abs(ol.sphere.getArea(f.getGeometry())) < 0.01) || (gt === "LineString" && ol.sphere.getLength(f.getGeometry()) < 0.01)) {
        setTimeout(() => src.removeFeature(f)); G.toast("Shakl juda kichik — saqlanmadi", true); return;
      }
      if (gt === "Polygon") G.polyHook?.(f);
      if (id === "text") {
        G.dialog({ title: "Matn", text: "Matnni kiriting:", input: true }).then(txt => {
          if (!txt) { src.removeFeature(f); return; }
          f.set("Nomi", txt, true); relabel(f); save();
        });
        return;
      }
      relabel(f);
      setTimeout(() => save());
    });
    addI(d);
    map.addInteraction(snap);
  }

  // Ko'chirish / nusxa / burish / masshtab — bitta "sudrash" interaksiyasi
  function startDrag(mode) {
    let feat = null, start = null, orig = null, center = null;
    const pi = new ol.interaction.Pointer({
      handleDownEvent: e => {
        const f = featAt(e.pixel);
        if (!f) return false;
        if (mode === "copy") { const c = f.clone(); src.addFeature(c); relabel(c); }
        feat = f; start = e.coordinate; orig = f.getGeometry().clone();
        center = ol.extent.getCenter(orig.getExtent());
        selected.clear(); selected.add(f);
        return true;
      },
      handleDragEvent: e => {
        const g = orig.clone();
        if (mode === "move" || mode === "copy") g.translate(e.coordinate[0] - start[0], e.coordinate[1] - start[1]);
        if (mode === "rotate") {
          const a0 = Math.atan2(start[1] - center[1], start[0] - center[0]), a1 = Math.atan2(e.coordinate[1] - center[1], e.coordinate[0] - center[0]);
          g.rotate(a1 - a0, center);
        }
        if (mode === "scale") {
          const d0 = Math.hypot(start[0] - center[0], start[1] - center[1]) || 1, d1 = Math.hypot(e.coordinate[0] - center[0], e.coordinate[1] - center[1]);
          g.scale(d1 / d0, d1 / d0, center);
        }
        feat.setGeometry(g); relabel(feat);
      },
      handleUpEvent: () => { const f = feat; feat = null; save(); if (f) G.topoCheck?.(f, false); return false; }
    });
    addI(pi);
  }

  function startSelect(delMode) {
    const click = e => {
      const f = featAt(e.pixel);
      if (delMode) { if (f) { src.removeFeature(f); selected.delete(f); save(); } return; }
      if (!e.originalEvent.shiftKey) selected.clear();
      if (f) selected.has(f) ? selected.delete(f) : selected.add(f);
      layer.changed(); selChanged();
      if (f && !e.originalEvent.shiftKey) showInfo(f, e.coordinate);
    };
    map.on("singleclick", click);
    inter.push({ dispose() {}, setMap() {}, _un: () => map.un("singleclick", click) });
    if (delMode) return;
    // Ctrl (yoki Shift) bilan sudrab — to'rtburchak ichidagilarni tanlash
    const box = new ol.interaction.DragBox({ condition: e => ol.events.condition.platformModifierKeyOnly(e) || ol.events.condition.shiftKeyOnly(e) });
    box.on("boxend", () => {
      const g = box.getGeometry(), ext = g.getExtent();
      src.forEachFeatureIntersectingExtent(ext, f => { if (g.intersectsExtent(f.getGeometry().getExtent())) selected.add(f); });
      layer.changed(); selChanged();
    });
    addI(box);
  }
  // stop() ichida oddiy obyektlar uchun ham tozalash
  const _stop = stop;
  stop = function () { inter.forEach(i => i._un && i._un()); inter = inter.filter(i => !i._un); _stop(); };

  function startVertex() {
    const coll = new ol.Collection(selected.size ? [...selected] : src.getFeatures());
    const m = new ol.interaction.Modify({ features: coll, deleteCondition: e => ol.events.condition.altKeyOnly(e) && ol.events.condition.singleClick(e) });
    m.on("modifyend", e => { e.features.forEach(relabel); save(); e.features.forEach(f => G.topoCheck?.(f, false)); });
    addI(m); map.addInteraction(snap);
  }

  function showInfo(f, coord) {
    const p = f.getProperties();
    const rows = Object.entries(p).filter(([k, v]) => k !== "geometry" && !k.startsWith("__") && v !== undefined && typeof v !== "object")
      .map(([k, v]) => `<tr><td>${G.esc(k)}</td><td>${G.esc(v)}</td></tr>`).join("");
    const g = f.getGeometry(), t = g.getType();
    const pts = t === "Point" ? [g.getCoordinates()] : t === "LineString" ? g.getCoordinates() : g.getCoordinates()[0].slice(0, -1);
    const fmtKey = { "WGS-84": "utm", "SK-42": "gk" }[G.sysTitle()];
    const vx = pts.slice(0, 50).map((c, i) => `<tr><td>${i + 1}</td><td>${G.esc(G.fmtAll(ol.proj.toLonLat(c))[fmtKey].join(" "))}</td></tr>`).join("");
    $("popupBody").innerHTML = `<h4>Chizma · ${G.esc(p.Turi || "")}</h4><table>${rows}</table>
      <h4 style="margin-top:8px">Tugunlar (${G.esc(G.sysTitle())})</h4><table>${vx}</table>${pts.length > 50 ? `<p class="h-note">… yana ${pts.length - 50} ta</p>` : ""}`;
    $("popup").classList.add("open");
    map.getOverlays().item(0).setPosition(coord);
  }

  /* ---------- CAD yordamchilari: o'lcham, offset, ko'zgu, qirqish, uzaytirish ---------- */
  const kAt = c => 1 / Math.cos(ol.proj.toLonLat(c)[1] * Math.PI / 180); // 1 m → EPSG:3857 birligi
  const segM = (a, b) => ol.sphere.getLength(new ol.geom.LineString([a, b]));
  function dimParts(a, b, off) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1, n = [-dy / L, dx / L], u = [dx / L, dy / L];
    const a2 = [a[0] + n[0] * off, a[1] + n[1] * off], b2 = [b[0] + n[0] * off, b[1] + n[1] * off];
    return { a2, b2, n, u, L };
  }
  const dimOff = (a, b, c) => { const { n } = dimParts(a, b, 0); return (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1]; };
  function dimStyle(f, res, col) {
    const c = f.getGeometry().getCoordinates();
    if (c.length < 2) return [];
    const [a, b] = c, off = c.length > 2 ? dimOff(a, b, c[2]) : (f.get("__dim") === true ? 0 : +f.get("__dim") || 0);
    const { a2, b2, n, u } = dimParts(a, b, off), sg = Math.sign(off) || 1, ov = 6 * res * sg, tk = 5 * res;
    const ext = new ol.geom.MultiLineString([[a, [a2[0] + n[0] * ov, a2[1] + n[1] * ov]], [b, [b2[0] + n[0] * ov, b2[1] + n[1] * ov]]]);
    const d = [(u[0] + n[0]) * tk, (u[1] + n[1]) * tk];
    const ticks = new ol.geom.MultiLineString([[[a2[0] - d[0], a2[1] - d[1]], [a2[0] + d[0], a2[1] + d[1]]], [[b2[0] - d[0], b2[1] - d[1]], [b2[0] + d[0], b2[1] + d[1]]]]);
    let rot = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (rot > Math.PI / 2) rot -= Math.PI; else if (rot < -Math.PI / 2) rot += Math.PI;
    const w = selected.has(f) ? 2.2 : 1.4;
    return [
      new ol.style.Style({ geometry: ext, stroke: new ol.style.Stroke({ color: col, width: 1 }) }),
      new ol.style.Style({ geometry: new ol.geom.LineString([a2, b2]), stroke: new ol.style.Stroke({ color: col, width: w }) }),
      new ol.style.Style({ geometry: ticks, stroke: new ol.style.Stroke({ color: col, width: w + 0.8 }) }),
      new ol.style.Style({ geometry: new ol.geom.Point([(a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2]), text: new ol.style.Text({
        text: `${segM(a, b).toFixed(2)} m`, rotation: rot, offsetY: -9, font: '600 12px "Red Hat Text",sans-serif',
        fill: new ol.style.Fill({ color: "#fff" }), stroke: new ol.style.Stroke({ color: "#0b1f4b", width: 3.5 }) }) })
    ];
  }
  // Polyline yoki yopiq halqani d masofaga parallel siljitish (chap tomon — musbat), burchaklar kesishmada
  function offsetPath(pts, d, closed) {
    const n = pts.length, segs = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
      if (!L) continue;
      const nx = -dy / L * d, ny = dx / L * d;
      segs.push([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]]);
    }
    if (!segs.length) return null;
    const lx = (p, q) => {
      const [x1, y1] = p[0], [x2, y2] = p[1], [x3, y3] = q[0], [x4, y4] = q[1];
      const den = (x1 - x2) * (y3 - y4) - (y1 - y2) * (x3 - x4);
      if (Math.abs(den) < 1e-9) return null;
      const t = ((x1 - x3) * (y3 - y4) - (y1 - y3) * (x3 - x4)) / den;
      return [x1 + t * (x2 - x1), y1 + t * (y2 - y1)];
    };
    const out = closed ? [] : [segs[0][0]];
    for (let i = closed ? 0 : 1; i < segs.length; i++) {
      const p = segs[(i - 1 + segs.length) % segs.length], q = segs[i], x = lx(p, q);
      if (!x || Math.hypot(x[0] - q[0][0], x[1] - q[0][1]) > 4 * Math.abs(d)) out.push(p[1], q[0]); else out.push(x);
    }
    if (closed) out.push(out[0]); else out.push(segs[segs.length - 1][1]);
    return out;
  }
  const ringArea = r => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
  // Kesmalar kesishuvi: t — birinchi kesmada, u — ikkinchisida (0..1)
  function xSeg(p1, p2, p3, p4) {
    const d1 = [p2[0] - p1[0], p2[1] - p1[1]], d2 = [p4[0] - p3[0], p4[1] - p3[1]], den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-12) return null;
    const t = ((p3[0] - p1[0]) * d2[1] - (p3[1] - p1[1]) * d2[0]) / den, u = ((p3[0] - p1[0]) * d1[1] - (p3[1] - p1[1]) * d1[0]) / den;
    return u >= -1e-9 && u <= 1 + 1e-9 ? { t, u } : null;
  }
  function edges(except) {
    const out = [];
    for (const f of src.getFeatures()) {
      if (f === except || f.get("__dim") != null || f.get("Turi") === "Matn") continue;
      const g = f.getGeometry(), t = g.getType();
      const rings = t === "LineString" ? [g.getCoordinates()] : t === "Polygon" ? g.getCoordinates() : t === "MultiLineString" ? g.getCoordinates() : [];
      rings.forEach(r => { for (let i = 0; i < r.length - 1; i++) out.push([r[i], r[i + 1]]); });
    }
    return out;
  }
  // Polyline bo'ylab masofa (parametr) va bosilgan nuqtaning eng yaqin parametri
  function along(c) { const cum = [0]; for (let i = 1; i < c.length; i++) cum.push(cum[i - 1] + Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1])); return cum; }
  function project(c, cum, p) {
    let best = { d: Infinity, s: 0 };
    for (let i = 0; i < c.length - 1; i++) {
      const a = c[i], b = c[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2));
      const d = Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
      if (d < best.d) best = { d, s: cum[i] + t * Math.sqrt(L2) };
    }
    return best.s;
  }
  function sub(c, cum, s0, s1) {
    const at = s => { for (let i = 0; i < c.length - 1; i++) if (s <= cum[i + 1] + 1e-9) { const t = (s - cum[i]) / ((cum[i + 1] - cum[i]) || 1); return [c[i][0] + t * (c[i + 1][0] - c[i][0]), c[i][1] + t * (c[i + 1][1] - c[i][1])]; } return c[c.length - 1]; };
    const out = [at(s0)];
    for (let i = 1; i < c.length - 1; i++) if (cum[i] > s0 + 1e-9 && cum[i] < s1 - 1e-9) out.push(c[i]);
    out.push(at(s1));
    return out;
  }
  const isLine = f => f && f.getGeometry().getType() === "LineString" && f.get("__dim") == null;
  function trimAt(f, p) {
    const c = f.getGeometry().getCoordinates(), cum = along(c), tot = cum[cum.length - 1], E = edges(f), xs = [];
    for (let i = 0; i < c.length - 1; i++) for (const [e1, e2] of E) { const x = xSeg(c[i], c[i + 1], e1, e2); if (x && x.t > 1e-9 && x.t < 1 - 1e-9) xs.push(cum[i] + x.t * (cum[i + 1] - cum[i])); }
    const sc = project(c, cum, p), eps = tot * 1e-7;
    const s1 = Math.max(-1, ...xs.filter(s => s < sc - eps)), s2 = Math.min(Infinity, ...xs.filter(s => s > sc + eps));
    if (s1 < 0 && s2 === Infinity) return G.toast("Bu chiziqni kesib o'tadigan obyekt yo'q — qirqib bo'lmaydi", true);
    const parts = [];
    if (s1 > eps) parts.push(sub(c, cum, 0, s1));
    if (s2 < tot - eps) parts.push(sub(c, cum, s2, tot));
    if (!parts.length) { src.removeFeature(f); return save(); }
    f.setGeometry(new ol.geom.LineString(parts[0])); relabel(f);
    if (parts[1]) { const g = f.clone(); g.setGeometry(new ol.geom.LineString(parts[1])); relabel(g); src.addFeature(g); }
    save();
  }
  function extendAt(f, p) {
    const c = f.getGeometry().getCoordinates(), cum = along(c), start = project(c, cum, p) < cum[cum.length - 1] / 2;
    const [e, q] = start ? [c[0], c[1]] : [c[c.length - 1], c[c.length - 2]];
    const dx = e[0] - q[0], dy = e[1] - q[1], L = Math.hypot(dx, dy);
    if (!L) return;
    const far = [e[0] + dx / L * 5e5, e[1] + dy / L * 5e5];
    let best = Infinity;
    for (const [a, b] of edges(f)) { const x = xSeg(e, far, a, b); if (x && x.t > 1e-9 && x.t < best) best = x.t; }
    if (best === Infinity) return G.toast("Yo'nalishda chegara obyekt topilmadi — uzaytirib bo'lmaydi", true);
    const np = [e[0] + (far[0] - e[0]) * best, e[1] + (far[1] - e[1]) * best];
    if (start) c[0] = np; else c[c.length - 1] = np;
    f.setGeometry(new ol.geom.LineString(c)); relabel(f); save();
  }
  function mirrorFeat(f, p1, p2) {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1], L2 = dx * dx + dy * dy;
    if (!L2) return;
    const g = f.getGeometry().clone();
    g.applyTransform((inp, out, dim = 2) => {
      for (let i = 0; i < inp.length; i += dim) {
        const t = ((inp[i] - p1[0]) * dx + (inp[i + 1] - p1[1]) * dy) / L2, fx = p1[0] + t * dx, fy = p1[1] + t * dy;
        out[i] = 2 * fx - inp[i]; out[i + 1] = 2 * fy - inp[i + 1];
      }
      return out;
    });
    const m = f.clone(); m.setGeometry(g);
    if (m.get("__dim") != null) m.set("__dim", -(+m.get("__dim") || 0), true);
    if (m.get("№")) m.unset("№", true); m.unset("Asosiy poligon", true); m.unset("Bino №", true); m.unset("__ic", true);
    relabel(m); src.addFeature(m);
    if (m.getGeometry().getType() === "Polygon") G.polyHook?.(m);
    save();
  }
  async function offsetFeat(f) {
    const g = f.getGeometry(), t = g.getType();
    if (!/LineString|Polygon/.test(t) || f.get("__dim") != null) return G.toast("Offset faqat chiziq va poligonga qo'llanadi", true);
    const v = await G.dialog({ title: "Offset (parallel siljitish)", text: t === "Polygon" ? "Masofa, metr: musbat — tashqariga, manfiy — ichkariga." : "Masofa, metr: musbat — chap tomonga, manfiy — o'ng tomonga (chizilgan yo'nalish bo'yicha).", input: true, type: "number", value: String(offD) });
    const d = parseFloat(String(v).replace(",", "."));
    if (!isFinite(d) || !d) { if (v != null) G.toast("Masofa noto'g'ri", true); return; }
    offD = d;
    const k = kAt(ol.extent.getCenter(g.getExtent())) * d;
    let ng;
    if (t === "LineString") { const c = offsetPath(g.getCoordinates(), k, false); ng = c && new ol.geom.LineString(c); }
    else { const r = g.getCoordinates()[0].slice(0, -1), c = offsetPath(r, ringArea(r) > 0 ? -k : k, true); ng = c && new ol.geom.Polygon([c]); }
    if (!ng) return;
    const m = f.clone(); m.setGeometry(ng);
    if (m.get("№")) m.unset("№", true); m.unset("Asosiy poligon", true); m.unset("Bino №", true); m.unset("__ic", true);
    relabel(m); src.addFeature(m);
    if (t === "Polygon") G.polyHook?.(m);
    save();
  }
  let offD = 5;
  // Bosib tanlanadigan CAD asboblari: offset, trim, extend, mirror (3 qadam)
  function startPick(mode) {
    let step = 0, feat = null, p1 = null;
    const H = { mirror: ["Ko'zgu: obyektni bosing.", "Ko'zgu o'qining 1-nuqtasini bosing.", "Ko'zgu o'qining 2-nuqtasini bosing."] };
    const hint = s => { if (H[mode]) $("drawHint").textContent = H[mode][s] + " Esc — chiqish."; };
    const click = e => {
      if (mode === "mirror" && step > 0) {
        if (step === 1) { p1 = e.coordinate; step = 2; return hint(2); }
        mirrorFeat(feat, p1, e.coordinate); selected.clear(); layer.changed(); step = 0; return hint(0);
      }
      const f = featAt(e.pixel);
      if (!f) return;
      if (mode === "offset") return offsetFeat(f);
      if (mode === "trim" || mode === "extend") {
        if (!isLine(f)) return G.toast("Qirqish va uzaytirish faqat chiziq (polyline) uchun. Poligonni avval tugunlar bilan tahrirlang.", true);
        return mode === "trim" ? trimAt(f, e.coordinate) : extendAt(f, e.coordinate);
      }
      if (mode === "mirror") { feat = f; selected.clear(); selected.add(f); layer.changed(); step = 1; hint(1); }
    };
    map.on("singleclick", click);
    inter.push({ _un: () => map.un("singleclick", click) });
    if (mode === "mirror") map.addInteraction(snap);
  }
  function startDim() {
    const d = new ol.interaction.Draw({ source: src, type: "LineString", maxPoints: 3, stopClick: true, style: f => (f.getGeometry().getType() === "LineString" ? dimStyle(f, map.getView().getResolution(), PINK) : style(f)) });
    d.on("drawstart", e => e.feature.set("__dim", true, true));
    d.on("drawend", e => {
      const f = e.feature, c = f.getGeometry().getCoordinates();
      if (c.length < 3 || segM(c[0], c[1]) < 0.01) { setTimeout(() => src.removeFeature(f)); return G.toast("O'lcham uchun 3 nuqta kerak: boshi, oxiri va chiziq joyi", true); }
      f.setGeometry(new ol.geom.LineString([c[0], c[1]]));
      f.set("__dim", dimOff(c[0], c[1], c[2]), true);
      f.set("Turi", "O'lcham", true);
      relabel(f);
      setTimeout(() => save());
    });
    addI(d); map.addInteraction(snap);
  }

  /* ---------- DXF eksport (R12, tanlangan tizimning tekis koordinatalarida) ---------- */
  function toDxf() {
    const feats = src.getFeatures();
    const ext = src.getExtent(), info = G.xyInfo(ol.proj.toLonLat(ol.extent.getCenter(ext)));
    const P = c => proj4("EPSG:4326", info.def, ol.proj.toLonLat(c));
    const lay = s => String(s || "0").normalize("NFKD").replace(/[^A-Za-z0-9_-]+/g, "_").replace(/^_+|_+$/g, "") || "0";
    const txt = s => String(s).replace(/[^\x20-\x7e]/g, ch => "\\U+" + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, "0"));
    const n = v => (+v).toFixed(4);
    const [x1, y1] = P([ext[0], ext[1]]), [x2, y2] = P([ext[2], ext[3]]);
    const h = Math.max(0.5, Math.min(25, Math.max(x2 - x1, y2 - y1) / 120));
    const COL = { Poligon: 1, "To'rtburchak": 1, Kvadrat: 1, Doira: 1, Chiziq: 5, Polyline: 5, "Erkin chiziq": 5, Nuqta: 3, Matn: 7, "O'lcham": 2 };
    const layers = new Map([["Yozuvlar", 7]]), E = [];
    const ent = (...kv) => E.push(...kv.flat());
    const line = (L, a, b) => ent(0, "LINE", 8, L, 10, n(a[0]), 20, n(a[1]), 30, 0, 11, n(b[0]), 21, n(b[1]), 31, 0);
    const text = (L, p, s, hh = h, rot = 0) => ent(0, "TEXT", 8, L, 10, n(p[0]), 20, n(p[1]), 30, 0, 40, n(hh), 1, txt(s), 50, n(rot), 72, 1, 11, n(p[0]), 21, n(p[1]), 31, 0, 73, 2);
    const poly = (L, pts, closed) => { ent(0, "POLYLINE", 8, L, 66, 1, 70, closed ? 1 : 0, 10, 0, 20, 0, 30, 0); pts.forEach(p => ent(0, "VERTEX", 8, L, 10, n(p[0]), 20, n(p[1]), 30, 0)); ent(0, "SEQEND", 8, L); };
    for (const f of feats) {
      const turi = f.get("Turi") || f.getGeometry().getType(), L = lay(turi), g = f.getGeometry(), t = g.getType();
      if (!layers.has(L)) layers.set(L, COL[turi] || 4);
      if (f.get("__dim") != null) {
        const [a, b] = g.getCoordinates(), { a2, b2 } = dimParts(a, b, +f.get("__dim") || 0);
        const A = P(a), B = P(b), A2 = P(a2), B2 = P(b2);
        line(L, A, A2); line(L, B, B2); line(L, A2, B2);
        let rot = Math.atan2(B2[1] - A2[1], B2[0] - A2[0]) * 180 / Math.PI; if (rot > 90) rot -= 180; if (rot < -90) rot += 180;
        const m = [(A2[0] + B2[0]) / 2, (A2[1] + B2[1]) / 2], r = rot * Math.PI / 180;
        text(L, [m[0] - Math.sin(r) * h * 0.8, m[1] + Math.cos(r) * h * 0.8], `${segM(a, b).toFixed(2)} m`, h, rot);
        continue;
      }
      if (t === "Point") {
        const p = P(g.getCoordinates());
        if (turi === "Matn") text(L, p, f.get("Nomi") || "", h * 1.3);
        else ent(0, "POINT", 8, L, 10, n(p[0]), 20, n(p[1]), 30, 0);
        continue;
      }
      if (t === "LineString") poly(L, g.getCoordinates().map(P), false);
      if (t === "Polygon") g.getCoordinates().forEach(r => poly(L, r.slice(0, -1).map(P), true));
      const lab = f.get("№") ? `№${f.get("№")}` : null;
      if (lab && t === "Polygon") text("Yozuvlar", P(g.getInteriorPoint().getCoordinates()), lab, h * 1.2);
    }
    const head = [0, "SECTION", 2, "HEADER", 9, "$ACADVER", 1, "AC1009", 9, "$INSUNITS", 70, 6,
      9, "$EXTMIN", 10, n(x1), 20, n(y1), 30, 0, 9, "$EXTMAX", 10, n(x2), 20, n(y2), 30, 0, 0, "ENDSEC",
      0, "SECTION", 2, "TABLES", 0, "TABLE", 2, "LAYER", 70, layers.size,
      ...[...layers].flatMap(([nm, col]) => [0, "LAYER", 2, nm, 70, 0, 62, col, 6, "CONTINUOUS"]), 0, "ENDTAB", 0, "ENDSEC",
      0, "SECTION", 2, "ENTITIES"];
    const all = [...head, ...E, 0, "ENDSEC", 0, "EOF"];
    let s = ""; for (let i = 0; i < all.length; i += 2) s += `${String(all[i]).padStart(3, " ")}\r\n${all[i + 1]}\r\n`;
    return { s, name: info.name };
  }

  /* ---------- Buyruqlar ---------- */
  function download(name, text, type) {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function cmd(id) {
    if (id === "undo") return undo();
    if (id === "xy") return G.objTools?.xyInput();
    if (id === "redo") return redo();
    if (id === "labels") { labelOn.v = !labelOn.v; layer.changed(); return updateBtns(); }
    if (id === "export") {
      if (!src.getFeatures().length) return G.toast("Chizma yo'q", true);
      const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      const sysName = G.xyInfo(ol.proj.toLonLat(ol.extent.getCenter(src.getExtent()))).name;
      return G.openDd(bar.querySelector('[data-tool="export"]'), [
        { value: "dxf", label: `DXF — AutoCAD (${sysName})` },
        { value: "geojson", label: "GeoJSON (WGS-84)" },
        { value: "kml", label: "KML — Google Earth (WGS-84)" }
      ], null, v => {
        if (v === "dxf") { const r = toDxf(); download(`chizmalar_${stamp}_${r.name.replace(/[^A-Za-z0-9-]+/g, "_")}.dxf`, r.s, "application/dxf"); return G.toast(`DXF yuklab olindi: ${G.esc(r.name)}, metr`); }
        if (v === "geojson") return download(`chizmalar_${stamp}.geojson`, fmt.writeFeatures(clean(), { decimals: 8 }), "application/geo+json");
        download(`chizmalar_${stamp}.kml`, new ol.format.KML({ extractStyles: false }).writeFeatures(clean(), { featureProjection: "EPSG:3857" }), "application/vnd.google-earth.kml+xml");
      });
    }
    if (id === "import") { fileIn.value = ""; return fileIn.click(); }
    if (id === "clear") {
      if (!src.getFeatures().length) return;
      return G.dialog({ title: "Chizmalarni tozalash", text: "Barcha chizmalar o'chirilsinmi? (Ctrl+Z bilan qaytarish mumkin)", ok: "O'chirish", danger: true })
        .then(yes => { if (yes) { src.clear(); clearSel(); save(); } });
    }
  }
  fileIn.addEventListener("change", async () => {
    const f = fileIn.files[0]; if (!f) return;
    try {
      const txt = await f.text();
      const reader = /\.kml$/i.test(f.name) ? new ol.format.KML({ extractStyles: false }) : fmt;
      const fs = reader.readFeatures(txt, { dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
      fs.forEach(x => { if (!x.get("Turi")) x.set("Turi", x.getGeometry().getType(), true); relabel(x); });
      src.addFeatures(fs); save();
      if (fs.length) map.getView().fit(src.getExtent(), { padding: [60, 60, 60, 60], maxZoom: 18, duration: 400 });
      G.toast(`${fs.length} ta obyekt ochildi`);
    } catch (e) { G.toast("Fayl o'qilmadi: " + G.esc(e.message), true); }
  });

  function updateBtns() {
    const set = (id, on) => bar.querySelector(`[data-tool="${id}"]`)?.toggleAttribute("disabled", !on);
    set("undo", history.length > 0); set("redo", future.length > 0);
    bar.querySelector('[data-tool="labels"]').setAttribute("aria-pressed", String(labelOn.v));
  }

  bar.addEventListener("click", e => { const b = e.target.closest("[data-tool]"); if (b) activate(b, b.dataset.tool); });
  async function activate(b, id, asked) {
    if (id === "collapse") { bar.classList.toggle("min"); return; }
    const t = TOOLS.find(x => x.id === id);
    if (t.cmd) return cmd(id);
    const was = active;
    stop();
    G.measure?.stop?.();
    if (was === id) return; // qayta bosilsa — o'chadi
    if (id === "ngon") {
      const v = await G.dialog({ title: "Ko'pburchak", text: "Tomonlar soni (3–24):", input: true, type: "number", value: String(ngonSides) });
      const n = parseInt(v, 10);
      if (!(n >= 3 && n <= 24)) { if (v != null) G.toast("Tomonlar soni 3 dan 24 gacha bo'lishi kerak", true); return; }
      ngonSides = n;
    }
    active = id; G.busy = true;
    b.setAttribute("aria-pressed", "true");
    $("drawHint").textContent = HINT[id] + " Esc — chiqish.";
    $("drawHint").hidden = false;
    $("popupClose").onclick();
    if (["point", "line", "polyline", "polygon", "rect", "square", "ngon", "circle", "free", "text"].includes(id)) startDraw(id);
    else if (id === "select") startSelect(false);
    else if (id === "delete") startSelect(true);
    else if (id === "vertex") startVertex();
    else if (id === "dim") startDim();
    else if (["offset", "mirror", "trim", "extend"].includes(id)) startPick(id);
    else startDrag(id);
  }

  addEventListener("keydown", e => {
    const tg = e.target;
    if (/textarea|select/i.test(tg.tagName) || (/input/i.test(tg.tagName) && !/checkbox|radio/.test(tg.type))) return;
    if (!document.body.classList.contains("can-draw")) return; // chizish huquqi yo'q
    const d = inter.find(i => i instanceof ol.interaction.Draw);
    if (e.key === "Escape") { if (d && d.getActive()) d.abortDrawing(); stop(); }
    else if (e.key === "Enter" && d) d.finishDrawing();
    else if (e.key === "Backspace" && d) { e.preventDefault(); d.removeLastPoint(); }
    else if (e.key === "Delete" && !selected.size) G.polyDeleteChecked?.();
    else if ((e.key === "Delete") && selected.size) { selected.forEach(f => src.hasFeature(f) && src.removeFeature(f)); selected.clear(); save(); selChanged(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
  });

  // Asbob tanlanmagan holda chizmani bosish — uni tanlaydi (Delete bilan o'chirish uchun)
  map.on("singleclick", e => {
    if (G.busy || !document.body.classList.contains("can-draw")) return;
    const f = featAt(e.pixel);
    if (!e.originalEvent.shiftKey) selected.clear();
    if (f) selected.add(f);
    layer.changed(); selChanged();
  });

  updateBtns();
  // Boshqa qurilmadan kelgan chizmalarni qo'yish (tarix tozalanadi)
  const replace = s => { const d0 = dupes; load(s); clearSel(); last = snapshot(); history = []; future = []; persist(); if (dupes > d0) G.toast(`${dupes - d0} ta takroriy (dublikat) obyekt olib tashlandi`); };
  G.draw = { src, layer, stop, save, relabel, fmt, clean, replace, featKey, rgba, selChanged, snapshot: () => last };
  if (dupes) setTimeout(() => { G.toast(`${dupes} ta takroriy (dublikat) obyekt olib tashlandi`); document.dispatchEvent(new Event("gp-draw-changed")); }, 800);
}
