/* Atribut jadvali (xarita ostida): vektor qatlam obyektlari, qidiruv, saralash, ekrandagilar filtri,
   qatorni bosganda obyektga yaqinlashish, CSV va Excel eksport. */
{
  const G = window.geoportal, map = G.map, esc = G.esc, $ = id => document.getElementById(id);
  const PAGE = 300;

  const box = document.createElement("section");
  box.id = "attr";
  box.hidden = true;
  box.setAttribute("aria-label", "Atribut jadvali");
  box.innerHTML = `
    <div id="atResize" title="Balandlikni o'zgartirish" aria-hidden="true"></div>
    <div class="at-head">
      <strong>Atribut jadvali</strong>
      <button id="atLayer" class="dd-btn sm" type="button" aria-haspopup="listbox" title="Qatlamni tanlash"><span>Qatlam tanlang</span><svg viewBox="0 0 24 24" width="14" height="14"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4"/></svg></button>
      <input id="atSearch" type="search" placeholder="Qidirish…" aria-label="Jadvaldan qidirish">
      <label class="h-chk" title="Faqat xaritaning ko'rinib turgan qismidagi obyektlar"><input type="checkbox" id="atExtent"> Faqat ekrandagilar</label>
      <span id="atCount" class="at-count"></span>
      <span class="at-sp"></span>
      <button class="btn ghost sm dl" type="button" data-at="csv" title="CSV (Excel'da ochiladi, ; ajratgich)">CSV</button>
      <button class="btn ghost sm dl" type="button" data-at="xlsx" title="Excel (.xlsx)">Excel</button>
      <button class="iconbtn sm" type="button" data-at="close" aria-label="Jadvalni yopish" title="Yopish">×</button>
    </div>
    <div class="at-body" id="atBody"><p class="at-empty">Qatlam tanlang.</p></div>`;
  $("mapWrap").appendChild(box);

  /* ---------- Vektor qatlamlar ro'yxati ---------- */
  const featsOf = l => (l instanceof ol.layer.Group ? l.getLayers().getArray().flatMap(featsOf) : l.getSource?.()?.getFeatures?.() || []);
  const layersOf = l => (l instanceof ol.layer.Group ? l.getLayers().getArray().flatMap(layersOf) : [l]);
  function sources() {
    const out = [];
    const mine = G.draw?.layer;
    if (mine) out.push({ key: "draw", title: "Chizmalar (mening)", group: "Chizmalar", layer: mine });
    for (const sec of G.sections) {
      for (const it of sec.items) {
        if (sec.id === "admin") { if (it.adm !== "adm0") out.push({ key: "i" + it.id, title: it.title, group: sec.title, layer: it.layer }); continue; }
        if (it.rec?.kind !== "vector" && !it.wfs) continue;
        out.push({ key: "i" + it.id, title: it.title, group: sec.title, layer: it.layer });
        (it.children || []).forEach(c => out.push({ key: "i" + c.id, title: "   " + c.title, group: sec.title, layer: c.layer }));
      }
    }
    return out;
  }

  /* ---------- Holat ---------- */
  let cur = null, feats = [], cols = [], rows = [], shown = PAGE, sortK = null, sortDir = 1, sel = null;
  const calc = new WeakMap();
  function geomVal(f) {
    if (calc.has(f)) return calc.get(f);
    if (f.area) return f.area() / 10000; // yengil qatlam
    const g = f.getGeometry(); let v = null;
    if (g) {
      const t = g.getType();
      if (/Polygon/.test(t)) v = Math.abs(ol.sphere.getArea(g)) / 10000;
      else if (/LineString/.test(t)) v = ol.sphere.getLength(g);
    }
    calc.set(f, v);
    return v;
  }
  const GEO = { area: "Maydon, ga", len: "Uzunlik, m" };
  /* ---------- Ustun filtri (Excel'dagidek): belgilangan qiymatlar jadvalda ham, xaritada ham qoladi ---------- */
  const colF = new Map(); // ustun → ko'rinadigan qiymatlar (Set)
  const passes = f => { for (const [k, s] of colF) if (!s.has(shownVal(f, k))) return false; return true; };
  function mapFilter() {
    if (!colF.size || !cur) return G.hide.set("jadval", null);
    const lts = [], hid = new Set(), ls = layersOf(cur.layer), lt = ls[0]?.get("lite");
    if (lt) { const a = new Uint8Array(lt.n); for (const f of feats) if (!passes(f)) a[f.i] = 1; lts.push([lt, a]); }
    else for (const f of feats) if (!passes(f)) hid.add(f);
    G.hide.set("jadval", { label: `${cur.title.trim()}: ${[...colF.keys()].join(", ")}`, lts, feats: hid, layers: lt ? [] : ls, reset() { colF.clear(); mapFilter(); shown = PAGE; if (!box.hidden) refresh(); } });
  }
  const fbox = document.createElement("div");
  fbox.id = "atFlt"; fbox.hidden = true; $("mapWrap").appendChild(fbox);
  let fk = null, fvals = [], fsel = null;
  function openFilter(btn, k) {
    if (!fbox.hidden && fk === k) return fbox.hidden = true;
    const by = new Map(), other = [...colF].filter(([c]) => c !== k);
    for (const f of feats) { if (!other.every(([c, s]) => s.has(shownVal(f, c)))) continue; const v = shownVal(f, k); by.set(v, (by.get(v) || 0) + 1); }
    fk = k; fvals = [...by].sort((a, b) => a[0].localeCompare(b[0], "uz", { numeric: true }));
    fsel = new Set(colF.get(k) || by.keys());
    fbox.innerHTML = `<div class="af-h"><b>${esc(k)}</b><button type="button" data-af="x" class="iconbtn sm" aria-label="Yopish">×</button></div>
      <input type="search" placeholder="Qiymatni qidirish…" aria-label="Qiymatni qidirish"><div class="af-a"><button type="button" class="linkbtn" data-af="all">Hammasi</button><button type="button" class="linkbtn" data-af="none">Hech biri</button></div>
      <div class="af-l"></div><div class="af-f"><button type="button" class="btn ghost sm" data-af="clear">Tozalash</button><button type="button" class="btn sm" data-af="ok">Qo'llash</button></div>`;
    fbox.hidden = false; flist();
    const r = btn.getBoundingClientRect(), w = $("mapWrap").getBoundingClientRect();
    fbox.style.left = Math.max(8, Math.min(r.left - w.left, w.width - fbox.offsetWidth - 8)) + "px";
    fbox.style.top = Math.max(8, Math.min(r.bottom - w.top + 4, w.height - fbox.offsetHeight - 8)) + "px";
  }
  const fmatch = () => { const q = fbox.querySelector("input[type=search]").value.trim().toLowerCase(); return q ? fvals.filter(([v]) => v.toLowerCase().includes(q)) : fvals; };
  function flist() {
    const m = fmatch(), top = m.slice(0, 300);
    fbox.querySelector(".af-l").innerHTML = top.map(([v, n]) => `<label title="${esc(v)}"><input type="checkbox" data-v="${fvals.findIndex(x => x[0] === v)}" ${fsel.has(v) ? "checked" : ""}><span>${esc(v || "(bo'sh)")}</span><small>${n.toLocaleString("ru-RU")}</small></label>`).join("") + (m.length > 300 ? `<p class="hint">Yana ${m.length - 300} ta qiymat — qidiruvdan foydalaning.</p>` : m.length ? "" : `<p class="hint">Topilmadi.</p>`);
  }
  function closeFilter() { fbox.hidden = true; }
  function setFilter(k, set) {
    set ? colF.set(k, set) : colF.delete(k);
    closeFilter(); shown = PAGE; refresh(); mapFilter();
  }
  fbox.addEventListener("input", e => { if (e.target.type === "search") flist(); });
  fbox.addEventListener("change", e => { const i = e.target.dataset.v; if (i != null) e.target.checked ? fsel.add(fvals[i][0]) : fsel.delete(fvals[i][0]); });
  fbox.addEventListener("click", e => {
    const a = e.target.closest("[data-af]")?.dataset.af; if (!a) return;
    if (a === "x") return closeFilter();
    if (a === "all" || a === "none") { for (const [v] of fmatch()) a === "all" ? fsel.add(v) : fsel.delete(v); return flist(); }
    if (a === "clear") return setFilter(fk, null);
    if (!fsel.size) return G.toast("Kamida bitta qiymatni belgilang.", true);
    setFilter(fk, fvals.every(([v]) => fsel.has(v)) ? null : new Set(fsel));
  });
  fbox.addEventListener("keydown", e => { if (e.key === "Escape") closeFilter(); if (e.key === "Enter" && e.target.type === "search") fbox.querySelector("[data-af=ok]").click(); });
  addEventListener("pointerdown", e => { if (!fbox.hidden && !fbox.contains(e.target) && !e.target.closest?.(".at-fb")) closeFilter(); }, true);
  let geoCol = null, getters = null;
  // Chizmalar (poligonlar) uchun ustunlar tartibi: №, Viloyat, Tuman, MFY, burilish nuqtalari, maydon, keyin qolganlari
  const ringOf = f => { const g = f.getGeometry(); return g?.getType() === "Polygon" ? g.getCoordinates()[0] : null; };
  const DRAW_COLS = {
    "№": f => f.get("№") ?? "",
    "Viloyat": f => G.lat(f.get("Viloyat") ?? ""), "Tuman": f => G.lat(f.get("Tuman") ?? ""), "MFY": f => G.lat(f.get("MFY") ?? ""),
    "Burilish nuqtalari soni": f => { const r = ringOf(f); return r ? r.length - 1 : f.getGeometry()?.getType() === "LineString" ? f.getGeometry().getCoordinates().length : ""; },
    "Maydon, m²": f => { const r = ringOf(f); return r ? +Math.abs(ol.sphere.getArea(f.getGeometry())).toFixed(2) : ""; },
    "Maydon, ga": f => { const r = ringOf(f); return r ? +(Math.abs(ol.sphere.getArea(f.getGeometry())) / 1e4).toFixed(4) : ""; },
    "Perimetr, m": f => { const r = ringOf(f); return r ? +ol.sphere.getLength(new ol.geom.LineString(r)).toFixed(2) : ""; },
    "Uzunlik, m": f => (f.getGeometry()?.getType() === "LineString" ? +ol.sphere.getLength(f.getGeometry()).toFixed(2) : ""),
    "Turi": f => f.get("Turi") ?? "", "Nomi": f => f.get("Nomi") ?? ""
  };

  function load(s, keep) {
    if (!keep) { colF.clear(); if (cur) mapFilter(); }
    cur = s; sel = null; sortK = null; shown = PAGE;
    feats = featsOf(s.layer);
    $("atLayer").querySelector("span").textContent = s.title.trim();
    const keys = new Set();
    for (const f of feats.slice(0, 3000)) for (const [k, v] of Object.entries(f.getProperties())) {
      if (k === "geometry" || k.startsWith("__") || (v !== null && typeof v === "object")) continue;
      keys.add(k);
    }
    cols = [...keys];
    getters = null;
    if (s.key === "draw") {
      const hasLine = feats.some(f => f.getGeometry()?.getType() === "LineString"), hasName = feats.some(f => f.get("Nomi"));
      const skip = new Set(["Maydon", "Perimetr", "Uzunlik", "Burchaklar soni", "Nuqtalar soni", "Koordinata", ...Object.keys(DRAW_COLS)]);
      cols = Object.keys(DRAW_COLS).filter(k => (k !== "Uzunlik, m" || hasLine) && (k !== "Nomi" || hasName)).concat(cols.filter(k => !skip.has(k)));
      getters = DRAW_COLS;
      sortK = "№"; sortDir = 1;
    }
    const t = feats[0]?.getGeometry()?.getType() || "";
    geoCol = /Polygon/.test(t) ? GEO.area : /LineString/.test(t) ? GEO.len : null;
    // Atributda allaqachon bor bo'lsa (yoki chizmalar) — qayta qo'shilmaydi
    if (s.key === "draw" || cols.includes(geoCol)) geoCol = null;
    refresh();
  }
  const val = (f, k) => (k === geoCol ? geomVal(f) : getters?.[k] ? getters[k](f) : f.get(k));
  const shownVal = (f, k) => {
    const v = val(f, k);
    if (v == null) return "";
    if (k === geoCol) return k === GEO.area ? v.toFixed(4) : v.toFixed(2);
    return String(v);
  };
  function refresh() {
    if (!cur) return;
    const q = $("atSearch").value.trim().toLowerCase();
    let r = colF.size ? feats.filter(passes) : feats;
    if ($("atExtent").checked) {
      const ext = map.getView().calculateExtent(map.getSize());
      r = r.filter(f => f.hits ? f.hits(ext) : f.getGeometry() && ol.extent.intersects(ext, f.getGeometry().getExtent()) && f.getGeometry().intersectsExtent(ext));
    }
    if (q) r = r.filter(f => cols.some(k => String(f.get(k) ?? "").toLowerCase().includes(q)));
    if (sortK) {
      const num = r.every(f => { const v = val(f, sortK); return v == null || v === "" || isFinite(v); });
      r = [...r].sort((a, b) => {
        const x = val(a, sortK), y = val(b, sortK);
        if (x == null || x === "") return 1; if (y == null || y === "") return -1;
        return (num ? x - y : String(x).localeCompare(String(y), "uz", { numeric: true })) * sortDir;
      });
    }
    rows = r;
    draw();
  }
  function draw() {
    const all = geoCol ? [...cols, geoCol] : cols;
    $("atCount").textContent = `${rows.length} / ${feats.length} obyekt`;
    if (!feats.length) { $("atBody").innerHTML = `<p class="at-empty">Bu qatlamda obyekt yo'q${cur?.key?.startsWith("i") ? " (yoki hali yuklanmagan — qatlamni yoqing)" : ""}.</p>`; return; }
    const own = all.includes("№");
    const head = `<tr>${own ? "" : '<th class="n">№</th>'}${all.map(k => `<th data-k="${esc(k)}" class="${sortK === k ? (sortDir > 0 ? "asc" : "desc") : ""}" title="Saralash">${esc(k === geoCol && cols.includes(window.LITE?.AREA) ? "Chizma bo'yicha, ga" : k)}${k === geoCol ? "" : `<button type="button" class="at-fb ${colF.has(k) ? "on" : ""}" data-f="${esc(k)}" title="Filtr: qaysi qiymatlar ko'rinsin" aria-label="${esc(k)}: filtr"><svg viewBox="0 0 24 24" width="13" height="13"><path d="M4 5h16l-6.2 7.4V19l-3.6-2v-4.6Z" fill="${colF.has(k) ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg></button>`}</th>`).join("")}</tr>`;
    const body = rows.slice(0, shown).map((f, i) => `<tr data-i="${i}" class="${f === sel ? "sel" : ""}">${own ? "" : `<td class="n">${i + 1}</td>`}${all.map(k => `<td>${esc(shownVal(f, k))}</td>`).join("")}</tr>`).join("");
    const more = rows.length > shown ? `<button class="btn ghost sm at-more" type="button" data-at="more">Yana ko'rsatish (${Math.min(PAGE, rows.length - shown)} ta; jami ${rows.length})</button>` : "";
    $("atBody").innerHTML = `<table><thead>${head}</thead><tbody>${body}</tbody></table>${more}`;
  }

  /* ---------- Tanlangan obyekt ---------- */
  const hl = new ol.layer.Vector({ source: new ol.source.Vector(), zIndex: 65, style: [
    new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#fff", width: 6 }) }),
    new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#e0115f", width: 3 }), fill: new ol.style.Fill({ color: "rgba(224,17,95,.18)" }),
      image: new ol.style.Circle({ radius: 8, fill: new ol.style.Fill({ color: "#e0115f" }), stroke: new ol.style.Stroke({ color: "#fff", width: 2 }) }) })
  ] });
  map.addLayer(hl);
  function select(f, zoom) {
    sel = f;
    hl.getSource().clear();
    if (f?.getGeometry()) {
      hl.getSource().addFeature(new ol.Feature(f.getGeometry().clone()));
      if (zoom) map.getView().fit(f.getGeometry().getExtent(), { padding: [60, 60, 60 + box.offsetHeight, 60], maxZoom: 18, duration: 400 });
    }
    $("atBody").querySelectorAll("tr.sel").forEach(r => r.classList.remove("sel"));
    const i = rows.indexOf(f);
    if (i >= 0) {
      if (i >= shown) { shown = Math.ceil((i + 1) / PAGE) * PAGE; draw(); }
      const tr = $("atBody").querySelector(`tr[data-i="${i}"]`);
      tr?.classList.add("sel"); tr?.scrollIntoView({ block: "nearest" });
    }
  }

  box.addEventListener("click", e => {
    const fb = e.target.closest(".at-fb");
    if (fb) return openFilter(fb, fb.dataset.f);
    const th = e.target.closest("th[data-k]");
    if (th) { const k = th.dataset.k; sortDir = sortK === k ? -sortDir : 1; sortK = k; return refresh(); }
    const tr = e.target.closest("tr[data-i]");
    if (tr) return select(rows[+tr.dataset.i], true);
    const a = e.target.closest("[data-at]")?.dataset.at;
    if (a === "close") return close();
    if (a === "more") { shown += PAGE; return draw(); }
    if (a === "csv" || a === "xlsx") return exportRows(a);
  });
  $("atLayer").addEventListener("click", () => pick());
  let tq; $("atSearch").addEventListener("input", () => { clearTimeout(tq); tq = setTimeout(() => { shown = PAGE; refresh(); }, 200); });
  $("atExtent").addEventListener("change", () => { shown = PAGE; refresh(); });
  map.on("moveend", () => { if (!box.hidden && $("atExtent").checked) refresh(); });
  // Xaritada obyekt bosilsa — jadvalda belgilanadi
  map.on("singleclick", e => {
    if (box.hidden || !cur || G.busy) return;
    const ls = new Set(layersOf(cur.layer));
    const f = map.forEachFeatureAtPixel(e.pixel, (f, l) => { const L = l?.get("lite"); return L ? (f.get("__agg") ? null : L.features()[f.get("__i")]) : f; }, { layerFilter: l => ls.has(l), hitTolerance: 4 });
    if (f) select(f, false);
  });

  function pick() {
    const list = sources();
    if (!list.length) return G.toast("Vektor qatlam yo'q. Avval .shp, DXF, KML yoki boshqa vektor fayl yuklang.", true);
    G.openDd($("atLayer"), list.map(s => ({ value: s.key, label: s.title, group: s.group })), cur?.key, v => load(list.find(s => s.key === v)));
  }

  /* ---------- Eksport ---------- */
  const fname = () => (cur.title.trim().replace(/[\\/:*?"<>|]+/g, "_") || "jadval");
  async function exportRows(kind) {
    if (!cur || !rows.length) return G.toast("Eksport qilinadigan qator yo'q", true);
    const all = geoCol ? [...cols, geoCol] : cols;
    const own = all.includes("№"); // obyektning o'z raqami bo'lsa, qator raqami qo'shilmaydi
    const aoa = [[...(own ? [] : ["№"]), ...all], ...rows.map((f, i) => [...(own ? [] : [i + 1]), ...all.map(k => { const v = val(f, k); return k === geoCol && v != null ? +shownVal(f, k) : v ?? ""; })])];
    if (kind === "csv") {
      const q = v => { const s = String(v ?? ""); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      return G.download(fname() + ".csv", "\ufeff" + aoa.map(r => r.map(q).join(";")).join("\r\n"), "text/csv;charset=utf-8");
    }
    try {
      if (!window.XLSX) { G.toast("Excel moduli yuklanmoqda…"); await G.loadScript("lib/vendor/xlsx-0.20.3.full.min.js"); }
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Atributlar");
      await G.download(fname() + ".xlsx", XLSX.write(wb, { bookType: "xlsx", type: "array" }), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    } catch (e) { G.toast("Excel yaratilmadi: " + esc(e.message || e), true); }
  }

  /* ---------- Ochish / yopish, balandlik ---------- */
  let h = +localStorage.getItem("gp_attrH") || 260;
  const setH = v => { h = Math.max(140, Math.min(innerHeight * 0.7, v)); document.documentElement.style.setProperty("--attr-h", h + "px"); };
  setH(h);
  $("atResize").addEventListener("pointerdown", e => {
    e.preventDefault();
    const y0 = e.clientY, h0 = h;
    const mv = ev => setH(h0 + (y0 - ev.clientY));
    const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); localStorage.setItem("gp_attrH", String(Math.round(h))); };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  });
  function open(item) {
    box.hidden = false;
    document.body.classList.add("attr-open");
    document.querySelector('[data-mt="table"]')?.setAttribute("aria-pressed", "true");
    const list = sources();
    const s = item ? list.find(x => x.key === "i" + item.id) : (cur && list.find(x => x.key === cur.key));
    if (s) load(s, cur?.key === s.key);
    else if (!cur) pick();
  }
  function close() {
    closeFilter(); box.hidden = true; hl.getSource().clear(); sel = null;
    document.body.classList.remove("attr-open");
    document.querySelector('[data-mt="table"]')?.setAttribute("aria-pressed", "false");
  }
  // Filtr o'zgarganda ochiq jadval yangilanadi
  const reload = it => { if (!box.hidden && cur?.layer === it.layer) { const k = sortK, d = sortDir; load(cur, true); sortK = k; sortDir = d; refresh(); mapFilter(); } };
  window.GPTable = { reload, open: it => (box.hidden || it ? open(it) : close()), close };
}
