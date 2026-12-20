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
    f.set("__label", f.get("Turi") === "Matn" ? f.get("Nomi") : num ? `№${num}\n${m.Maydon}` : (m.Maydon ? `${m.Maydon}\n${m.Perimetr}` : m.Uzunlik || ""));
  }
  const labelOn = { v: true };
  const style = (f, res) => {
    const t = f.getGeometry().getType(), sel = selected.has(f);
    const col = sel ? "#00c2ff" : f.get("__color") || PINK;
    const lw = f.get("№") ? 2.5 : 2.5;
    const out = [new ol.style.Style({
      stroke: new ol.style.Stroke({ color: col, width: sel ? 3.5 : 2.5 }),
      fill: new ol.style.Fill({ color: col + "33" }),
      image: f.get("Turi") === "Matn" ? undefined : new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: col }), stroke: new ol.style.Stroke({ color: "#fff", width: 1.5 }) })
    })];
    const lab = f.get("__label");
    if (lab && (labelOn.v || f.get("Turi") === "Matn")) out.push(new ol.style.Style({
      geometry: t === "Polygon" ? f.getGeometry().getInteriorPoint() : undefined,
      text: new ol.style.Text({
        text: lab, font: f.get("Turi") === "Matn" ? '700 15px "Red Hat Text",sans-serif' : '600 12px "Red Hat Text",sans-serif',
        placement: t === "LineString" ? "line" : "point", overflow: true, textBaseline: t === "Point" && f.get("Turi") !== "Matn" ? "bottom" : "middle", offsetY: t === "Point" && f.get("Turi") !== "Matn" ? -10 : 0,
        fill: new ol.style.Fill({ color: "#fff" }), stroke: new ol.style.Stroke({ color: "#0b1f4b", width: 3.5 })
      })
    }));
    // Tanlangan obyekt tugunlari
    if (sel && t !== "Point") out.push(new ol.style.Style({
      image: new ol.style.RegularShape({ points: 4, radius: 5, angle: Math.PI / 4, fill: new ol.style.Fill({ color: "#fff" }), stroke: new ol.style.Stroke({ color: "#00c2ff", width: 2 }) }),
      geometry: g => new ol.geom.MultiPoint(t === "Polygon" ? g.getGeometry().getCoordinates()[0] : g.getGeometry().getCoordinates())
    }));
    return out;
  };
  const layer = new ol.layer.Vector({ source: src, style, zIndex: 45 });
  layer.set("title", "Chizmalar");
  map.addLayer(layer);

  /* ---------- Saqlash va bekor qilish ---------- */
  const fmt = new ol.format.GeoJSON({ dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
  const clean = () => src.getFeatures().map(f => { const c = f.clone(); Object.keys(c.getProperties()).forEach(k => k.startsWith("__") && k !== "__color" && c.unset(k, true)); return c; });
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
  function load(s) {
    restoring = true;
    src.clear();
    const fs = fmt.readFeatures(s || '{"type":"FeatureCollection","features":[]}');
    fs.forEach(relabel);
    src.addFeatures(fs);
    restoring = false;
  }
  let last = null;
  try { load(localStorage.getItem("gp_drawings")); } catch {}
  last = snapshot();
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
    { id: "text", t: "Matn", i: ICON('<path d="M5 6h14M12 6v13M9 19h6"/>') },
    { g: "Tahrirlash" },
    { id: "select", t: "Tanlash (Shift — bir nechta)", i: ICON('<path d="m5 3 14 8-6 2-2 7Z"/>') },
    { id: "vertex", t: "Tugunlarni tahrirlash", i: ICON('<path d="M4 18 10 6l10 8"/><rect x="8" y="4" width="4" height="4" fill="currentColor"/><rect x="2" y="16" width="4" height="4"/><rect x="18" y="12" width="4" height="4"/>') },
    { id: "move", t: "Ko'chirish (Move)", i: ICON('<path d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3"/>') },
    { id: "copy", t: "Nusxa (Copy)", i: ICON('<rect x="8" y="8" width="12" height="12"/><path d="M4 16V4h12"/>') },
    { id: "rotate", t: "Burish (Rotate)", i: ICON('<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/>') },
    { id: "scale", t: "Masshtab (Scale)", i: ICON('<rect x="3" y="11" width="10" height="10"/><path d="M13 11V5h6v6M14 10l7-7M16 3h5v5"/>') },
    { id: "delete", t: "O'chirish (Erase)", i: ICON('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>') },
    { g: "Boshqa" },
    { id: "undo", t: "Bekor qilish (Ctrl+Z)", i: ICON('<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>'), cmd: true },
    { id: "redo", t: "Qaytarish (Ctrl+Y)", i: ICON('<path d="m15 14 5-5-5-5"/><path d="M20 9H10a6 6 0 0 0 0 12h3"/>'), cmd: true },
    { id: "labels", t: "O'lcham yozuvlari", i: ICON('<path d="M3 17h18M3 17v-3M21 17v-3M8 17v-2M13 17v-2M17 17v-2"/><path d="M8 8h8M12 8v-3"/>'), cmd: true },
    { id: "export", t: "Yuklab olish (GeoJSON / KML)", i: ICON('<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>'), cmd: true },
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
    select: "Obyektni bosing. Shift bilan bir nechtasini tanlang. Delete — o'chirish.",
    vertex: "Tugunni suring. Chiziq ustini bosib suring — yangi tugun. Alt + bosish — tugunni o'chirish.",
    move: "Obyektni bosib, kerakli joyga suring.",
    copy: "Obyektni bosib suring — nusxasi o'sha joyda qoladi.",
    rotate: "Obyektni bosib, markazi atrofida aylantiring.",
    scale: "Obyektni bosib, markazidan uzoqlashtiring yoki yaqinlashtiring.",
    delete: "O'chirish uchun obyektni bosing."
  };

  /* ---------- Tanlash ---------- */
  const selected = new Set();
  const clearSel = () => { selected.clear(); layer.changed(); };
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
      handleUpEvent: () => { feat = null; save(); return false; }
    });
    addI(pi);
  }

  function startSelect(delMode) {
    const click = e => {
      const f = featAt(e.pixel);
      if (delMode) { if (f) { src.removeFeature(f); selected.delete(f); save(); } return; }
      if (!e.originalEvent.shiftKey) selected.clear();
      if (f) selected.has(f) ? selected.delete(f) : selected.add(f);
      layer.changed();
      if (f && !e.originalEvent.shiftKey) showInfo(f, e.coordinate);
    };
    map.on("singleclick", click);
    inter.push({ dispose() {}, setMap() {}, _un: () => map.un("singleclick", click) });
  }
  // stop() ichida oddiy obyektlar uchun ham tozalash
  const _stop = stop;
  stop = function () { inter.forEach(i => i._un && i._un()); inter = inter.filter(i => !i._un); _stop(); };

  function startVertex() {
    const coll = new ol.Collection(selected.size ? [...selected] : src.getFeatures());
    const m = new ol.interaction.Modify({ features: coll, deleteCondition: e => ol.events.condition.altKeyOnly(e) && ol.events.condition.singleClick(e) });
    m.on("modifyend", e => { e.features.forEach(relabel); save(); });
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

  /* ---------- Buyruqlar ---------- */
  function download(name, text, type) {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.appendChild(a); a.click(); a.remove();
  }
  function cmd(id) {
    if (id === "undo") return undo();
    if (id === "redo") return redo();
    if (id === "labels") { labelOn.v = !labelOn.v; layer.changed(); return updateBtns(); }
    if (id === "export") {
      if (!src.getFeatures().length) return G.toast("Chizma yo'q", true);
      const d = new Date(), stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      download(`chizmalar_${stamp}.geojson`, fmt.writeFeatures(clean(), { decimals: 8 }), "application/geo+json");
      download(`chizmalar_${stamp}.kml`, new ol.format.KML({ extractStyles: false }).writeFeatures(clean(), { featureProjection: "EPSG:3857" }), "application/vnd.google-earth.kml+xml");
      return G.toast("GeoJSON va KML (WGS-84) yuklab olindi");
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
    else startDrag(id);
  }

  addEventListener("keydown", e => {
    if (/input|textarea|select/i.test(e.target.tagName)) return;
    if (!document.body.classList.contains("can-draw")) return; // chizish huquqi yo'q
    const d = inter.find(i => i instanceof ol.interaction.Draw);
    if (e.key === "Escape") { if (d && d.getActive()) d.abortDrawing(); stop(); }
    else if (e.key === "Enter" && d) d.finishDrawing();
    else if (e.key === "Backspace" && d) { e.preventDefault(); d.removeLastPoint(); }
    else if ((e.key === "Delete") && selected.size) { selected.forEach(f => src.removeFeature(f)); selected.clear(); save(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
  });

  updateBtns();
  // Boshqa qurilmadan kelgan chizmalarni qo'yish (tarix tozalanadi)
  const replace = s => { load(s); clearSel(); last = snapshot(); history = []; future = []; persist(); };
  G.draw = { src, layer, stop, save, relabel, fmt, clean, replace, snapshot: () => last };
}
