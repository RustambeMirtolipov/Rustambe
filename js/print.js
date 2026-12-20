/* Chop etish: A4/A3, albom/kitob, aniq masshtab, ramka, shtamp (muallif — Mirtolipov Rustambek), masshtab chizg'ichi,
   shimol ko'rsatkichi, koordinata to'ri va shartli belgilar. Natija — PDF (jsPDF) yoki PNG. */
{
  const G = window.geoportal, map = G.map, esc = G.esc, $ = id => document.getElementById(id);
  const AUTHOR = "Mirtolipov Rustambek";
  const PAPER = { A4: [297, 210], A3: [420, 297] };
  const SCALES = [500, 1000, 2000, 5000, 10000, 25000, 50000, 100000, 200000, 500000, 1000000, 2500000];
  const DPI = [150, 200, 300];
  const sp = n => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const fmtScale = n => "1:" + sp(n);
  const cosLat = () => Math.cos(ol.proj.toLonLat(map.getView().getCenter())[1] * Math.PI / 180);

  const st = Object.assign({ fmt: "A4", orient: "land", scale: "auto", dpi: 200, grid: "xy", legend: true, title: "", who: "", note: "" },
    JSON.parse(localStorage.getItem("gp_print") || "{}"));
  const saveSt = () => { const { note, ...s } = st; localStorage.setItem("gp_print", JSON.stringify(s)); };

  /* ---------- Varaq tuzilishi (mm) ---------- */
  function layout() {
    let [w, h] = PAPER[st.fmt];
    if (st.orient === "port") [w, h] = [h, w];
    const F = { x: 20, y: 5, w: w - 25, h: h - 10 };          // ichki ramka (chapda tikish uchun 20 mm)
    const M = { x: F.x, y: F.y + 13, w: F.w, h: F.h - 13 };     // xarita maydoni
    return { w, h, F, M };
  }
  const NICE = [1, 2, 2.5, 5];
  const niceDown = n => { const p = Math.pow(10, Math.floor(Math.log10(n))); return [...NICE].reverse().find(k => k * p <= n) * p; };
  const niceUp = n => { const p = Math.pow(10, Math.floor(Math.log10(n))); for (const k of [...NICE, 10]) if (k * p >= n) return k * p; return 10 * p; };
  // "Avto" — ekranda ko'rinib turgan hudud varaqqa sig'adigan masshtab
  function curScale() {
    if (st.scale !== "auto") return +st.scale;
    const { M } = layout(), s = map.getSize(), r = map.getView().getResolution() * cosLat();
    return niceDown(0.88 * Math.max(s[0] * r / (M.w / 1000), s[1] * r / (M.h / 1000)));
  }

  /* ---------- Chop etiladigan hudud ramkasi (xaritada) ---------- */
  const frHalo = new ol.style.Style({ stroke: new ol.style.Stroke({ color: "rgba(255,255,255,.9)", width: 5 }) });
  const frLine = new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#e0115f", width: 2.5, lineDash: [10, 6] }), fill: new ol.style.Fill({ color: "rgba(224,17,95,.05)" }) });
  const frame = new ol.layer.Vector({ source: new ol.source.Vector(), zIndex: 80, visible: false, style: f => {
    const e = f.getGeometry().getExtent();
    return [frHalo, frLine, new ol.style.Style({ geometry: new ol.geom.Point([e[0], e[3]]), text: new ol.style.Text({ text: f.get("t"), font: '700 13px "Red Hat Text",sans-serif',
      textAlign: "left", textBaseline: "bottom", offsetY: -4, fill: new ol.style.Fill({ color: "#fff" }), backgroundFill: new ol.style.Fill({ color: "#e0115f" }), padding: [3, 6, 3, 6] }) })];
  } });
  map.addLayer(frame);
  function frameExtent(scale) {
    const { M } = layout(), c = map.getView().getCenter(), k = 1 / cosLat();
    const gw = M.w / 1000 * scale * k / 2, gh = M.h / 1000 * scale * k / 2;
    return [c[0] - gw, c[1] - gh, c[0] + gw, c[1] + gh];
  }
  function updFrame() {
    if (box.hidden) return;
    const sc = curScale(), e = frameExtent(sc);
    const f = new ol.Feature(ol.geom.Polygon.fromExtent(e));
    f.set("t", `${st.fmt} ${st.orient === "land" ? "albom" : "kitob"} · ${fmtScale(sc)}`);
    frame.getSource().clear(); frame.getSource().addFeature(f);
    $("prScaleV").textContent = st.scale === "auto" ? `Avto · ${fmtScale(sc)}` : fmtScale(sc);
  }
  map.on("moveend", updFrame);

  /* ---------- Panel ---------- */
  const box = document.createElement("div");
  box.id = "printBox";
  box.hidden = true;
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-labelledby", "prT");
  const ddBtn = (id, lbl) => `<label>${lbl}<button id="${id}" class="dd-btn light sm" type="button" aria-haspopup="listbox"><span id="${id}V"></span><svg viewBox="0 0 24 24" width="14" height="14"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4"/></svg></button></label>`;
  box.innerHTML = `
    <div class="pr-head"><strong id="prT">Chop etish</strong><button class="iconbtn sm" type="button" id="prX" aria-label="Yopish" title="Yopish">×</button></div>
    <label>Sarlavha<input id="prTitle" type="text" maxlength="90" placeholder="Masalan: Kosonsoy tumani, ortofotoplan"></label>
    <div class="pr-row">${ddBtn("prFmt", "Format")}${ddBtn("prOr", "Yo'nalish")}</div>
    <div class="pr-row sc">${ddBtn("prScale", "Masshtab")}${ddBtn("prDpi", "Sifat")}</div>
    <div class="pr-row">${ddBtn("prGrid", "Koordinata to'ri")}<label class="h-chk pr-chk"><input type="checkbox" id="prLegend"> Shartli belgilar</label></div>
    <label>Bajardi<input id="prWho" type="text" maxlength="60" placeholder="F.I.Sh"></label>
    <label>Izoh<input id="prNote" type="text" maxlength="120" placeholder="Ixtiyoriy"></label>
    <p class="pr-hint">Pushti ramka — varaqqa tushadigan hudud. Xaritani surib joylashtiring.</p>
    <div class="pr-act"><button class="btn ghost" type="button" id="prPng">PNG</button><button class="btn" type="button" id="prPdf">PDF yuklab olish</button></div>`;
  $("mapWrap").appendChild(box);

  const OPT = {
    prFmt: { k: "fmt", items: () => [{ value: "A4", label: "A4 (297 × 210 mm)" }, { value: "A3", label: "A3 (420 × 297 mm)" }] },
    prOr: { k: "orient", items: () => [{ value: "land", label: "Albom (yotiq)" }, { value: "port", label: "Kitob (tik)" }] },
    prScale: { k: "scale", items: () => [{ value: "auto", label: "Avto — ekrandagi hudud" }, ...SCALES.map(n => ({ value: String(n), label: fmtScale(n) }))] },
    prDpi: { k: "dpi", items: () => DPI.map(d => ({ value: String(d), label: `${d} dpi${d === 150 ? " — tez" : d === 300 ? " — yuqori (sekin)" : ""}` })) },
    prGrid: { k: "grid", items: () => [{ value: "none", label: "Yo'q" }, { value: "xy", label: `X, Y — to'g'ri burchakli (${G.sysTitle()})` }, { value: "bl", label: `B, L — geografik (${G.sysTitle()})` }] }
  };
  function sync() {
    for (const [id, o] of Object.entries(OPT)) { const it = o.items().find(i => i.value === String(st[o.k])); $(id + "V").textContent = it ? it.label.replace(/ \(.*| —.*/, "") : st[o.k]; }
    $("prLegend").checked = !!st.legend;
    updFrame();
  }
  for (const [id, o] of Object.entries(OPT)) $(id).addEventListener("click", () => G.openDd($(id), o.items(), String(st[o.k]), v => { st[o.k] = o.k === "dpi" ? +v : v; saveSt(); sync(); }));
  $("prLegend").addEventListener("change", e => { st.legend = e.target.checked; saveSt(); });
  ["prTitle", "prWho", "prNote"].forEach(id => $(id).addEventListener("input", e => { st[{ prTitle: "title", prWho: "who", prNote: "note" }[id]] = e.target.value; saveSt(); }));
  $("prX").addEventListener("click", () => close());
  $("prPdf").addEventListener("click", () => run("pdf"));
  $("prPng").addEventListener("click", () => run("png"));

  function open() {
    if (!box.hidden) return close();
    G.measure?.stop?.(); G.draw?.stop?.();
    box.hidden = false; frame.setVisible(true);
    document.querySelector('[data-mt="print"]')?.setAttribute("aria-pressed", "true");
    $("prTitle").value = st.title; $("prNote").value = st.note;
    $("prWho").value = st.who || window.GPAuth?.name?.() || "";
    sync();
    $("prTitle").focus();
  }
  function close() {
    box.hidden = true; frame.setVisible(false);
    document.querySelector('[data-mt="print"]')?.setAttribute("aria-pressed", "false");
  }
  addEventListener("keydown", e => { if (e.key === "Escape" && !box.hidden && !busy && $("dd").hidden && !/input|textarea/i.test(e.target.tagName)) close(); });

  /* ---------- Xaritani kerakli o'lcham va masshtabda chizish ---------- */
  let busy = false;
  const cover = document.createElement("div");
  cover.className = "modal"; cover.hidden = true;
  cover.innerHTML = `<div class="modal-box pr-busy"><span class="spin"></span><b>Varaq tayyorlanmoqda…</b><p>Xarita plitkalari yuklanmoqda. Yuqori sifatda biroz vaqt oladi.</p></div>`;
  document.body.appendChild(cover);

  // Fon plitkalari: canvas'ga chizish uchun CORS (crossOrigin) va yuqori aniqlik (pr) uchun maxsus to'r
  function hiDpiTiles(pr) {
    const swaps = [];
    map.getAllLayers().forEach(l => {
      const s = l.getSource?.();
      if (l instanceof ol.layer.Tile && l.getVisible() && s instanceof ol.source.TileWMS) {
        const ns = new ol.source.TileWMS({ urls: s.getUrls(), params: s.getParams(), projection: s.getProjection(), crossOrigin: "anonymous" });
        let err = 0; ns.on("tileloaderror", () => err++);
        swaps.push({ l, s, ns, err: () => err }); l.setSource(ns); return;
      }
      if (!(l instanceof ol.layer.Tile) || !l.getVisible() || !(s instanceof ol.source.XYZ) || !s.getUrls()) return;
      const T = 256 / pr;
      const ns = new ol.source.XYZ({ urls: s.getUrls(), crossOrigin: "anonymous", attributions: s.getAttributions(), interpolate: true,
        tileGrid: ol.tilegrid.createXYZ({ maxZoom: s.getTileGrid().getMaxZoom(), tileSize: T }), tilePixelRatio: pr });
      let err = 0; ns.on("tileloaderror", () => err++);
      swaps.push({ l, s, ns, err: () => err });
      l.setSource(ns);
    });
    return swaps;
  }
  async function renderMap(Wpx, Hpx, scale) {
    const el = map.getTargetElement(), v = map.getView();
    const saved = { w: el.style.width, h: el.style.height, c: v.getCenter(), r: v.getResolution(), pr: map.getPixelRatio() };
    // pr — 1 CSS px = 1/96 dyuym (ekrandagi kabi yozuv o'lchami); plitka o'lchami butun bo'lishi uchun yaxlitlanadi
    const pr = 256 / Math.round(256 / (st.dpi / 96));
    const cw = Math.round(Wpx / pr), ch = Math.round(Hpx / pr);
    const lat = cosLat();
    const { M } = layout();
    frame.setVisible(false);
    const swaps = hiDpiTiles(pr);
    el.style.width = cw + "px"; el.style.height = ch + "px";
    map.setPixelRatio(pr);
    map.updateSize();
    v.setCenter(saved.c);
    v.setResolution(M.w / 1000 * scale / lat / cw);
    try {
      await new Promise((ok, no) => {
        const t = setTimeout(() => no(new Error("plitkalar 90 soniyada yuklanmadi")), 90000);
        map.once("rendercomplete", () => { clearTimeout(t); ok(); });
        map.render();
      });
      const out = document.createElement("canvas");
      out.width = Math.round(cw * pr); out.height = Math.round(ch * pr);
      const ctx = out.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, out.width, out.height);
      map.getViewport().querySelectorAll(".ol-layer canvas, canvas.ol-layer").forEach(c => {
        if (!c.width || !c.height) return;
        const op = c.parentNode.style.opacity || c.style.opacity;
        ctx.globalAlpha = op === "" ? 1 : +op;
        let m;
        const tr = c.style.transform, mt = tr && /^matrix\(([^(]*)\)$/.exec(tr);
        if (mt) m = mt[1].split(",").map(Number);
        else { const sw = parseFloat(c.style.width) || cw, sh = parseFloat(c.style.height) || ch; m = [sw / c.width, 0, 0, sh / c.height, 0, 0]; }
        ctx.setTransform(m[0] * pr, m[1] * pr, m[2] * pr, m[3] * pr, m[4] * pr, m[5] * pr);
        const bg = c.parentNode.style.backgroundColor;
        if (bg) { ctx.fillStyle = bg; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(c, 0, 0);
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1;
      // Xarita piksel → varaq piksel (to'r chizish uchun) va aksincha
      const px2c = p => map.getCoordinateFromPixel([p[0] / pr, p[1] / pr]);
      const c2px = c => { const p = map.getPixelFromCoordinate(c); return p && [p[0] * pr, p[1] * pr]; };
      const center = v.getCenter();
      const tileErr = swaps.reduce((a, s) => a + s.err(), 0);
      return { canvas: out, px2c, c2px, center, tileErr, sx: Wpx / out.width, sy: Hpx / out.height, grid: st.grid !== "none" ? gridLines(out.width, out.height, px2c, c2px) : null };
    } finally {
      swaps.forEach(s => s.l.setSource(s.s));
      el.style.width = saved.w; el.style.height = saved.h;
      map.setPixelRatio(saved.pr);
      map.updateSize();
      v.setCenter(saved.c); v.setResolution(saved.r);
      frame.setVisible(!box.hidden);
    }
  }

  /* ---------- Koordinata to'ri ---------- */
  function gridLines(W, H, px2c, c2px) {
    const ll0 = ol.proj.toLonLat(px2c([W / 2, H / 2]));
    let def, name, metric = st.grid === "xy";
    if (metric) { const inf = G.xyInfo(ll0); def = inf.def; name = inf.name; }
    else if (G.sysKey() === "sk42") { def = `+proj=longlat +ellps=krass +towgs84=${window.CRS?.TOWGS || "23.92,-141.27,-80.9,0,0.35,0.82,-0.12"} +no_defs`; name = "SK-42 (B, L)"; }
    else { def = "EPSG:4326"; name = "WGS-84 (B, L)"; }
    const fwd = c => proj4("EPSG:4326", def, ol.proj.toLonLat(c)), inv = p => ol.proj.fromLonLat(proj4(def, "EPSG:4326", p));
    // Ramka chegarasidan namunalar — to'r hududi
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let i = 0; i <= 40; i++) for (const p of [[W * i / 40, 0], [W * i / 40, H], [0, H * i / 40], [W, H * i / 40]]) {
      const q = fwd(px2c(p)); x1 = Math.min(x1, q[0]); x2 = Math.max(x2, q[0]); y1 = Math.min(y1, q[1]); y2 = Math.max(y2, q[1]);
    }
    const span = Math.max(x2 - x1, y2 - y1);
    const steps = metric ? [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000, 10000, 20000, 25000, 50000, 100000, 200000]
      : [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 18000].map(s => s / 3600);
    const step = steps.find(s => span / s <= 7) || steps[steps.length - 1];
    const lines = [];
    const trace = (fixed, isX) => {
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const t = (isX ? y1 : x1) + ((isX ? y2 - y1 : x2 - x1) * i) / 48;
        pts.push(c2px(inv(isX ? [fixed, t] : [t, fixed])));
      }
      return pts;
    };
    for (let x = Math.ceil(x1 / step) * step; x <= x2; x += step) lines.push({ v: x, ax: "x", pts: trace(x, true) });
    for (let y = Math.ceil(y1 / step) * step; y <= y2; y += step) lines.push({ v: y, ax: "y", pts: trace(y, false) });
    const dmsL = d => { const a = Math.abs(d); let g = Math.floor(a + 1e-9), m = Math.floor((a - g) * 60 + 1e-7), s = Math.round(((a - g) * 60 - m) * 60); if (s === 60) { s = 0; m++; } if (m === 60) { m = 0; g++; } return `${g}°${String(m).padStart(2, "0")}′${s ? String(s).padStart(2, "0") + "″" : ""}`; };
    const label = (v) => (metric ? sp(v) : dmsL(v));
    const stepTxt = metric ? (step >= 1000 ? step / 1000 + " km" : step + " m") : dmsL(step).replace(/^0°/, "").replace(/^00′/, "");
    return { lines, label, name, metric, stepTxt };
  }

  /* ---------- Varaqni yig'ish ---------- */
  function legendItems() {
    const out = [];
    for (const sec of G.sections) {
      if (sec.radio) continue;
      for (const it of sec.items) {
        if (!it.layer.getVisible()) continue;
        if (it.children) it.children.filter(c => c.layer.getVisible()).forEach(c => out.push({ t: `${it.title}: ${c.title.replace(/ — \d+$/, "")}`, c: c.color }));
        else out.push({ t: it.title, c: it.color || sec.color, line: sec.id === "admin", raster: it.rec && it.rec.kind !== "vector" });
      }
    }
    if (G.draw?.layer.getVisible() && G.draw.src.getFeatures().length) out.push({ t: "Chizmalar", c: "#e0115f" });
    if (G.measure?.layer.getSource().getFeatures().length) out.push({ t: "O'lchovlar", c: "#e0115f", line: true });
    return out;
  }
  const baseTitle = () => G.sections.find(s => s.radio)?.items.find(i => i.layer.getVisible())?.title || "—";

  async function compose() {
    const L = layout(), k = st.dpi / 25.4, P = v => v * k;
    const scale = curScale();
    const Wpx = Math.round(P(L.M.w)), Hpx = Math.round(P(L.M.h));
    const r = await renderMap(Wpx, Hpx, scale);
    await document.fonts?.ready;
    const cv = document.createElement("canvas");
    cv.width = Math.round(P(L.w)); cv.height = Math.round(P(L.h));
    const c = cv.getContext("2d");
    const FONT = '"Red Hat Text", "Segoe UI", Arial, sans-serif', FONTH = '"Red Hat Display", "Segoe UI", Arial, sans-serif';
    const font = (mm, w = 400, f = FONT) => { c.font = `${w} ${P(mm)}px ${f}`; };
    c.fillStyle = "#fff"; c.fillRect(0, 0, cv.width, cv.height);
    const mx = P(L.M.x), my = P(L.M.y);
    c.drawImage(r.canvas, mx, my, Wpx, Hpx);

    // Shtamp (o'ng past)
    const rows = [];
    const sysName = r.grid?.metric ? r.grid.name : G.xyInfo(ol.proj.toLonLat(r.center)).name;
    const today = new Date().toLocaleDateString("ru-RU");
    rows.push({ head: `${window.PORTAL?.name || "Geoportal"} — elektron xarita portali` });
    rows.push({ cells: [["Nomi", st.title || "Xarita", 1]] });
    rows.push({ cells: [["Masshtab", fmtScale(scale), .5], ["Sana", today, .5]] });
    rows.push({ cells: [["Koordinata tizimi", sysName, 1]] });
    rows.push({ cells: [["Fon", baseTitle(), .5], ["Format", `${st.fmt}, ${st.dpi} dpi`, .5]] });
    if (st.note) rows.push({ cells: [["Izoh", st.note, 1]] });
    rows.push({ cells: [["Bajardi", st.who || "—", .5], ["Muallif", AUTHOR, .5, true]] });
    const SW = Math.min(118, L.M.w - 6), RH = 6.2, SH = rows.length * RH;
    const sx = mx + Wpx - P(SW), sy = my + Hpx - P(SH);
    const mPerMm = scale / 1000;
    let len = niceUp(40 * mPerMm); if (len / mPerMm > 55) len /= 2;
    const barMm = len / mPerMm, unit = len >= 1000 ? "km" : "m", f = v => (unit === "km" ? +(v / 1000).toFixed(2) : +v.toFixed(1));
    const items = st.legend ? legendItems().slice(0, 14) : [];
    const LH = 4.6, BW = Math.max(barMm + 14, items.length ? 62 : 0), BH = 15 + (items.length ? 6 + items.length * LH : 0);
    const bx = mx, by = my + Hpx - P(BH);
    // To'r yozuvlari shtamp va shartli belgilar ustiga tushmasin
    const occ = [[sx, sy, P(SW), P(SH)], [bx, by, P(BW), P(BH)]];
    const free = (x, y) => !occ.some(([ox, oy, ow, oh]) => x > ox - P(9) && x < ox + ow + P(9) && y > oy - P(4) && y < oy + oh + P(4));
    // Koordinata to'ri
    c.save();
    c.beginPath(); c.rect(mx, my, Wpx, Hpx); c.clip();
    if (r.grid) {
      const toP = p => [mx + p[0] * r.sx, my + p[1] * r.sy];
      c.lineWidth = P(0.18);
      for (const g of r.grid.lines) {
        const pts = g.pts.filter(Boolean).map(toP);
        for (const [col, w] of [["rgba(255,255,255,.75)", P(0.45)], ["rgba(11,31,75,.85)", P(0.18)]]) {
          c.strokeStyle = col; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(...p) : c.moveTo(...p))); c.stroke();
        }
      }
      // Yozuvlar: X chiziqlari yuqori/pastki chekkada, Y chiziqlari chap/o'ng chekkada
      font(2.1, 600);
      c.lineJoin = "round";
      const txt = (s, x, y, rot, al) => { c.save(); c.translate(x, y); c.rotate(rot); c.textAlign = al; c.textBaseline = "middle"; c.lineWidth = P(0.9); c.strokeStyle = "#fff"; c.strokeText(s, 0, 0); c.fillStyle = "#0b1f4b"; c.fillText(s, 0, 0); c.restore(); };
      const cross = (pts, edge) => {
        for (let i = 1; i < pts.length; i++) {
          const [a, b] = [pts[i - 1], pts[i]]; if (!a || !b) continue;
          const [ka, kb, lim] = edge === "t" ? [a[1], b[1], 0] : edge === "b" ? [a[1], b[1], Hpx] : edge === "l" ? [a[0], b[0], 0] : [a[0], b[0], Wpx];
          if ((ka - lim) * (kb - lim) <= 0 && ka !== kb) { const t = (lim - ka) / (kb - ka); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; }
        }
        return null;
      };
      for (const g of r.grid.lines) {
        const pts = g.pts.map(p => p && [p[0] * r.sx, p[1] * r.sy]), s = r.grid.label(g.v);
        // Metrik to'rda: X (shimol) — gorizontal chiziqlar, Y (sharq) — vertikal. Proj4 [sharq, shimol] beradi.
        const vertical = g.ax === "x";
        if (vertical) {
          for (const e of ["t", "b"]) { const q = cross(pts, e); if (q && q[0] > P(8) && q[0] < Wpx - P(8) && free(mx + q[0], my + (e === "t" ? P(2) : Hpx - P(2)))) txt(s, mx + q[0], my + (e === "t" ? P(2) : Hpx - P(2)), 0, "center"); }
        } else {
          for (const e of ["l", "r"]) { const q = cross(pts, e); if (q && q[1] > P(8) && q[1] < Hpx - P(8) && free(mx + (e === "l" ? P(2) : Wpx - P(2)), my + q[1])) txt(s, mx + (e === "l" ? P(2) : Wpx - P(2)), my + q[1], -Math.PI / 2, "center"); }
        }
      }
    }
    c.restore();

    // Shimol ko'rsatkichi
    {
      const x = mx + Wpx - P(12), y = my + P(r.grid ? 8 : 5), s = P(9);
      c.save(); c.translate(x, y + s / 2);
      c.fillStyle = "rgba(255,255,255,.9)"; c.beginPath(); c.arc(0, 0, s * 0.62, 0, 7); c.fill();
      c.strokeStyle = "#0b1f4b"; c.lineWidth = P(0.25); c.stroke();
      c.beginPath(); c.moveTo(0, -s * 0.48); c.lineTo(s * 0.2, s * 0.3); c.lineTo(0, s * 0.16); c.closePath(); c.fillStyle = "#0b1f4b"; c.fill();
      c.beginPath(); c.moveTo(0, -s * 0.48); c.lineTo(-s * 0.2, s * 0.3); c.lineTo(0, s * 0.16); c.closePath(); c.fillStyle = "#e0115f"; c.fill();
      font(2.6, 800, FONTH); c.fillStyle = "#0b1f4b"; c.textAlign = "center"; c.textBaseline = "top"; c.fillText("Sh", 0, s * 0.3);
      c.restore();
    }

    // Shtamp (o'ng past)
    c.fillStyle = "#fff"; c.fillRect(sx, sy, P(SW), P(SH));
    c.strokeStyle = "#0b1f4b"; c.lineWidth = P(0.35);
    rows.forEach((row, i) => {
      const y = sy + P(i * RH);
      if (row.head) {
        c.fillStyle = "#0b1f4b"; c.fillRect(sx, y, P(SW), P(RH));
        font(2.8, 700, FONTH); c.fillStyle = "#fff"; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText(row.head, sx + P(2.5), y + P(RH / 2), P(SW - 5));
        c.fillStyle = "#e0115f"; c.fillRect(sx + P(SW) - P(3), y, P(3), P(RH));
        return;
      }
      let x = sx;
      row.cells.forEach(([lab, val, frac, bold]) => {
        const w = P(SW * frac), lw = P(Math.min(24, SW * frac * 0.42));
        c.strokeRect(x, y, w, P(RH)); c.beginPath(); c.moveTo(x + lw, y); c.lineTo(x + lw, y + P(RH)); c.lineWidth = P(0.15); c.stroke(); c.lineWidth = P(0.35);
        font(2.1, 500); c.fillStyle = "#5a6580"; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText(lab, x + P(1.5), y + P(RH / 2), lw - P(2.5));
        font(2.6, bold ? 700 : 600); c.fillStyle = "#121a2e"; c.fillText(val, x + lw + P(1.5), y + P(RH / 2), w - lw - P(2.5));
        x += w;
      });
    });
    c.lineWidth = P(0.5); c.strokeRect(sx, sy, P(SW), P(SH));

    // Masshtab chizg'ichi va shartli belgilar (chap past)
    {
      c.fillStyle = "rgba(255,255,255,.94)"; c.fillRect(bx, by, P(BW), P(BH));
      c.strokeStyle = "#0b1f4b"; c.lineWidth = P(0.35); c.strokeRect(bx, by, P(BW), P(BH));
      let y = by + P(4);
      if (items.length) {
        font(2.7, 700, FONTH); c.fillStyle = "#0b1f4b"; c.textAlign = "left"; c.textBaseline = "middle"; c.fillText("Shartli belgilar", bx + P(3), y + P(1));
        y += P(5);
        items.forEach(it => {
          const ix = bx + P(3), iy = y;
          if (it.line) { c.strokeStyle = it.c; c.lineWidth = P(0.8); c.beginPath(); c.moveTo(ix, iy); c.lineTo(ix + P(7), iy); c.stroke(); }
          else { c.fillStyle = it.raster ? "#cfd6e6" : it.c + "55"; c.fillRect(ix, iy - P(1.5), P(7), P(3)); c.strokeStyle = it.raster ? "#5a6580" : it.c; c.lineWidth = P(0.4); c.strokeRect(ix, iy - P(1.5), P(7), P(3)); }
          font(2.3, 500); c.fillStyle = "#121a2e"; c.fillText(it.t, ix + P(9), iy, P(BW - 14));
          y += P(LH);
        });
        y += P(1);
      }
      // Chizg'ich: 4 bo'lak, oq-qora
      const x0 = bx + P(5), segW = P(barMm / 4), yb = by + P(BH) - P(8.5);
      for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? "#fff" : "#0b1f4b"; c.fillRect(x0 + i * segW, yb, segW, P(1.6)); }
      c.strokeStyle = "#0b1f4b"; c.lineWidth = P(0.25); c.strokeRect(x0, yb, segW * 4, P(1.6));
      font(2.1, 600); c.fillStyle = "#121a2e"; c.textAlign = "center"; c.textBaseline = "bottom";
      [0, 2, 4].forEach(i => c.fillText(String(f(len * i / 4)) + (i === 4 ? " " + unit : ""), x0 + i * segW, yb - P(0.6)));
      font(2.4, 700); c.textBaseline = "top"; c.textAlign = "left";
      c.fillText(`Masshtab ${fmtScale(scale)}${r.grid ? `   ·   to'r ${r.grid.stepTxt}` : ""}`, x0, yb + P(2.6), P(BW - 8));
    }

    // Sarlavha qatori
    {
      const ty = P(L.F.y), th = P(13);
      font(5, 800, FONTH); c.fillStyle = "#0b1f4b"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(st.title || "Xarita", P(L.F.x + L.F.w / 2), ty + th / 2, P(L.F.w - 90));
      font(2.4, 500); c.fillStyle = "#5a6580"; c.textAlign = "left";
      c.fillText(window.PORTAL?.name || "Geoportal", P(L.F.x + 3), ty + th / 2 - P(1.8));
      c.fillText(`${G.sysTitle()} · ${fmtScale(scale)}`, P(L.F.x + 3), ty + th / 2 + P(1.8));
      c.textAlign = "right";
      c.fillText(`© ${new Date().getFullYear()} ${AUTHOR}`, P(L.F.x + L.F.w - 3), ty + th / 2 - P(1.8));
      c.fillText(today, P(L.F.x + L.F.w - 3), ty + th / 2 + P(1.8));
      c.fillStyle = "#e0115f"; c.fillRect(P(L.F.x), ty + th - P(0.6), P(L.F.w), P(0.6));
    }
    // Ramkalar
    c.strokeStyle = "#0b1f4b";
    c.lineWidth = P(0.6); c.strokeRect(P(L.F.x), P(L.F.y), P(L.F.w), P(L.F.h));
    c.lineWidth = P(0.3); c.strokeRect(mx, my, Wpx, Hpx);
    return { cv, L, scale, tileErr: r.tileErr };
  }

  async function run(kind) {
    if (busy) return;
    busy = true; cover.hidden = false;
    $("popupClose").onclick();
    try {
      const { cv, L, scale, tileErr } = await compose();
      const name = `${(st.title || "xarita").replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60)}_${st.fmt}_1-${scale}`;
      let data;
      try { data = kind === "png" ? await new Promise((ok, no) => cv.toBlob(b => (b ? ok(b) : no(new Error("PNG yaratilmadi"))), "image/png")) : cv.toDataURL("image/jpeg", 0.92); }
      catch (e) { if (e.name !== "SecurityError") throw e; throw new Error("fon xarita manbasi rasmni nusxalashga ruxsat bermadi (CORS). Boshqa fon xaritani tanlab qayta urinib ko'ring."); }
      if (kind === "png") {
        const a = document.createElement("a"); a.href = URL.createObjectURL(data); a.download = name + ".png";
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      } else {
        if (!window.jspdf) await G.loadScript("https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js");
        const pdf = new window.jspdf.jsPDF({ orientation: L.w > L.h ? "landscape" : "portrait", unit: "mm", format: [L.w, L.h], compress: true });
        pdf.setProperties({ title: st.title || "Xarita", author: AUTHOR, creator: window.PORTAL?.name || "Geoportal", subject: `Masshtab ${fmtScale(scale)}` });
        pdf.addImage(data, "JPEG", 0, 0, L.w, L.h, undefined, "FAST");
        pdf.save(name + ".pdf");
      }
      G.toast(`Tayyor: <b>${esc(name)}.${kind}</b>` + (tileErr ? ` — ${tileErr} ta fon plitkasi yuklanmadi (oq joy bo'lishi mumkin)` : ""), !!tileErr);
    } catch (e) {
      console.error(e);
      G.toast("Chop etib bo'lmadi: " + esc(e.message || e), true);
    } finally { busy = false; cover.hidden = true; }
  }

  window.GPPrint = { open, close };
}
