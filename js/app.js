/* Geoportal: xarita, qatlamlar paneli, fayl yuklash, ma'lumot oynasi. */
{
  const C = window.PORTAL;
  const $ = id => document.getElementById(id);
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
    controls: ol.control.defaults.defaults({ attributionOptions: { collapsible: true } }).extend([new ol.control.ScaleLine({ units: "metric" })])
  });

  /* ---------- Fon xaritalar ---------- */
  const baseItems = C.basemaps.map(b => {
    const layer = new ol.layer.Tile({
      visible: b.id === C.defaultBasemap, zIndex: 0, preload: 2,
      source: b.url ? new ol.source.XYZ({ url: b.url, maxZoom: b.max, attributions: b.attr, crossOrigin: null }) : null
    });
    map.addLayer(layer);
    return { id: b.id, title: b.title, sub: b.group, layer };
  });

  /* ---------- Ma'muriy chegaralar ---------- */
  const gjFmt = new ol.format.GeoJSON({ dataProjection: "EPSG:4326", featureProjection: "EPSG:3857" });
  const adm0 = new ol.layer.Vector({
    zIndex: 40,
    source: new ol.source.Vector({ features: gjFmt.readFeatures(window.UZ_ADM0) }),
    style: [
      new ol.style.Style({ stroke: new ol.style.Stroke({ color: "rgba(255,255,255,.85)", width: 6 }) }),
      new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#c8102e", width: 2.6 }) })
    ]
  });
  const adm1 = new ol.layer.Vector({
    zIndex: 39, declutter: true,
    source: new ol.source.Vector({ features: gjFmt.readFeatures(window.UZ_ADM1) }),
    style: (f, res) => [
      new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#ffd23f", width: 1.6, lineDash: [8, 5] }) }),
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
      new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#ff8c1a", width: 1.2 }), fill: hitFill }),
      ...(res < 300 ? [new ol.style.Style({ geometry: labelPoint, text: labelStyle(f.get("Tuman"), 12) })] : [])
    ]
  });
  // MFY — 11-masshtabdan boshlab, faqat ekrandagi viloyatlar yuklanadi
  const adm3 = new ol.layer.Vector({
    zIndex: 37, declutter: true, visible: false, minZoom: 11, source: new ol.source.Vector(),
    style: (f, res) => [
      new ol.style.Style({ stroke: new ol.style.Stroke({ color: "#00c2d1", width: 1 }), fill: hitFill }),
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
  adm2.on("change:visible", () => {
    if (!adm2.getVisible() || tumanLoading) return;
    toast("Tumanlar chegarasi yuklanmoqda…");
    tumanLoading = loadScript("data/tuman.js").then(() => {
      adm2.getSource().addFeatures(gjFmt.readFeatures(window.UZ_TUMAN));
      toast(`Tumanlar: ${window.UZ_TUMAN.features.length} ta`);
    }).catch(e => { tumanLoading = null; toast(esc(e.message), true); });
  });
  const mfyLoaded = new Set();
  function loadMfy() {
    if (!adm3.getVisible()) return;
    if (map.getView().getZoom() < 11) return toast("MFY chegaralari 11-masshtabdan ko'rinadi — yaqinlashtiring");
    const ext = ol.proj.transformExtent(map.getView().calculateExtent(map.getSize()), "EPSG:3857", "EPSG:4326");
    for (const r of window.UZ_MFY_INDEX || []) {
      if (mfyLoaded.has(r.kod) || !ol.extent.intersects(ext, r.bbox)) continue;
      mfyLoaded.add(r.kod);
      toast(`MFY: ${esc(r.nomi)} (${r.soni} ta) yuklanmoqda…`);
      loadScript(`data/mfy/${r.kod}.js`).then(() => {
        adm3.getSource().addFeatures(gjFmt.readFeatures(window.UZ_MFY[r.kod]));
        delete window.UZ_MFY[r.kod];
      }).catch(e => { mfyLoaded.delete(r.kod); toast(esc(e.message), true); });
    }
  }
  adm3.on("change:visible", loadMfy);
  map.on("moveend", loadMfy);

  /* ---------- Holat ---------- */
  const sections = [
    { id: "base", title: "Asosiy xaritalar", short: "AX", color: "#0b1f4b", radio: true, items: baseItems },
    { id: "admin", title: "Ma'muriy-hududiy chegaralar", short: "MH", color: "#c8102e", items: [
      { id: "adm0", title: "Respublika chegarasi", layer: adm0, color: "#c8102e", meta: "UZB_boundary · WGS-84" },
      { id: "adm1", title: "Viloyatlar chegarasi", layer: adm1, color: "#ffd23f", meta: "14 hudud" },
      { id: "adm2", title: "Tumanlar chegarasi", layer: adm2, color: "#ff8c1a", meta: "205 tuman · yoqilganda yuklanadi" },
      { id: "adm3", title: "MFY chegarasi", layer: adm3, color: "#00c2d1", meta: "9379 MFY · 11-masshtabdan, ekrandagi viloyat yuklanadi" }
    ] },
    ...C.groups.map(g => ({ ...g, upload: true, items: [] }))
  ];
  const collapsed = new Set();

  /* ---------- Panel ---------- */
  const tree = $("layerTree");
  const icon = {
    zoom: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M10 3a7 7 0 1 0 4.2 12.6l5.1 5.1 1.4-1.4-5.1-5.1A7 7 0 0 0 10 3Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" fill="currentColor"/></svg>',
    del: '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Z" fill="currentColor"/></svg>',
    caret: '<svg class="g-caret" viewBox="0 0 24 24" width="18" height="18"><path d="m7 9 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>'
  };

  function itemRow(sec, it, child) {
    const vis = it.layer.getVisible();
    const type = sec.radio ? "radio" : "checkbox";
    const sw = it.color ? `<i class="swatch" style="border-color:${it.color};background:${it.color}33"></i>` : "";
    const tools = sec.radio ? "" : `<div class="i-tools">
        ${it.extent ? `<button data-act="zoom" title="Qatlamga yaqinlashish" aria-label="Yaqinlashish">${icon.zoom}</button>` : ""}
        ${sec.upload && !child ? `<button data-act="del" title="O'chirish" aria-label="O'chirish">${icon.del}</button>` : ""}</div>`;
    const op = !sec.radio && !child ? `<div class="opacity">Shaffoflik <input type="range" min="0" max="1" step="0.05" value="${it.layer.getOpacity()}" data-act="op" aria-label="Shaffoflik"></div>` : "";
    const meta = it.meta && !child ? `<div class="meta">${esc(it.meta)}</div>` : "";
    return `<div class="item" data-sec="${sec.id}" data-id="${it.id}">
      <input type="${type}" name="${sec.id}" ${vis ? "checked" : ""} id="chk_${it.id}" data-act="vis">
      <label for="chk_${it.id}">${sw}<span title="${esc(it.title)}">${esc(it.title)}</span></label>${tools}${meta}${op}</div>`;
  }

  function render() {
    tree.innerHTML = sections.map(sec => {
      let body = "";
      if (sec.radio) {
        const subs = [...new Set(sec.items.map(i => i.sub))];
        body = subs.map(s => `<p class="hint" style="padding-left:6px;margin-top:6px">${esc(s)}</p>` + sec.items.filter(i => i.sub === s).map(i => itemRow(sec, i)).join("")).join("");
      } else {
        body = sec.items.map(it => itemRow(sec, it) + (it.children ? `<div class="sub">${it.children.map(c => itemRow(sec, c, true)).join("")}</div>` : "")).join("");
      }
      const up = sec.upload ? `<div class="g-actions"><button class="up-btn" data-act="upload" data-sec="${sec.id}">+ Fayl yuklash</button></div>
        ${sec.items.length ? "" : `<p class="hint">${sec.split ? "UZKAD .shp (yoki .zip) faylini yuklang — ichki qatlamlarga ajratiladi" : "Fayl hali yuklanmagan"}</p>`}` : "";
      return `<div class="group ${collapsed.has(sec.id) ? "collapsed" : ""}" data-sec="${sec.id}">
        <div class="g-head" data-act="toggle" role="button" tabindex="0" aria-expanded="${!collapsed.has(sec.id)}">${icon.caret}
          <span class="g-icon" style="background:${sec.color}">${esc(sec.short)}</span>
          <span class="g-title">${esc(sec.title)}</span><span class="g-count">${sec.radio ? "" : sec.items.length || ""}</span></div>
        <div class="g-body">${up}${body}</div></div>`;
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

  tree.addEventListener("click", e => {
    const t = e.target.closest("[data-act]");
    if (!t) return;
    const act = t.dataset.act;
    if (act === "toggle") {
      const id = t.closest(".group").dataset.sec;
      collapsed.has(id) ? collapsed.delete(id) : collapsed.add(id);
      return render();
    }
    if (act === "upload") return pickFiles(t.dataset.sec);
    const row = t.closest(".item");
    if (!row) return;
    const { sec, it } = findItem(row.dataset.sec, +row.dataset.id || row.dataset.id);
    if (act === "zoom" && it.extent) map.getView().fit(it.extent, { padding: [40, 40, 40, 40], maxZoom: 19, duration: 400 });
    if (act === "del") {
      map.removeLayer(it.layer);
      (it.urls || []).forEach(u => URL.revokeObjectURL(u));
      sec.items = sec.items.filter(x => x !== it);
      render();
    }
  });
  tree.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset.act === "toggle") { e.preventDefault(); e.target.click(); } });
  tree.addEventListener("change", e => {
    const t = e.target, row = t.closest(".item");
    if (!row) return;
    const { sec, it } = findItem(row.dataset.sec, +row.dataset.id || row.dataset.id);
    if (t.dataset.act === "vis") {
      if (sec.radio) sec.items.forEach(i => i.layer.setVisible(i === it));
      else it.layer.setVisible(t.checked);
    }
  });
  tree.addEventListener("input", e => {
    if (e.target.dataset.act !== "op") return;
    const row = e.target.closest(".item");
    findItem(row.dataset.sec, +row.dataset.id || row.dataset.id).it.layer.setOpacity(+e.target.value);
  });

  $("menuBtn").addEventListener("click", () => { document.body.classList.toggle("panel-closed"); setTimeout(() => map.updateSize(), 220); });
  if (innerWidth < 760) document.body.classList.add("panel-closed");

  /* ---------- Xabarlar ---------- */
  let toastT;
  function toast(msg, err) {
    const el = $("toast");
    el.innerHTML = msg; el.className = "show" + (err ? " err" : "");
    clearTimeout(toastT); toastT = setTimeout(() => (el.className = ""), err ? 9000 : 5000);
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
      const close = val => { $("modal").hidden = true; $("modalOk").onclick = $("modalCancel").onclick = null; done(val); };
      $("modalCancel").onclick = () => close(null);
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
  function pickFiles(secId) {
    pendingSec = secId;
    fileInput.accept = sections.find(s => s.id === secId).accept || "";
    fileInput.value = "";
    fileInput.click();
  }
  fileInput.addEventListener("change", () => { if (fileInput.files.length) handleFiles([...fileInput.files], pendingSec); });

  async function resolveCrs(r, sec) {
    const isVec = r.kind === "vector";
    const fields = isVec && sec.split && r.geojson.features.length ? splitFields(r.geojson.features) : null;
    let prjInfo = null, warn = [];
    if (r.prj) { try { prjInfo = CRS.register(r.prj); warn = prjInfo.warn; } catch (e) { warn.push(".prj o'qilmadi: " + e.message); } }
    if (!prjInfo && r.epsg && proj4.defs(r.epsg)) prjInfo = { code: r.epsg, title: r.epsg, warn: [] };
    if (prjInfo && !fields) return { code: prjInfo.code, title: prjInfo.title, warn };

    const guess = CRS.guess(r.sample?.[0], r.sample?.[1]);
    const text = prjInfo
      ? `"${r.name}" — ${isVec ? r.count + " ta obyekt" : "rastr"}. Koordinata tizimi fayldan olindi.`
      : `"${r.name}" faylida .prj yo'q${r.epsg ? ` (ichida ${r.epsg}, lekin u ro'yxatda yo'q)` : ""}. Namuna koordinata: ${r.sample ? r.sample.map(v => +v.toFixed(3)).join(", ") : "—"}. ${guess ? "Taxminiy tizim tanlandi, tekshiring." : "Tizimni tanlang."}`;
    const ans = await ask({ title: isVec && sec.split ? "UZKAD qatlamini sozlash" : "Koordinata tizimi", text, guess, prjTitle: prjInfo?.title, fields, needCrs: !prjInfo });
    if (!ans) return null;
    if (ans.crs === "__prj") return { code: prjInfo.code, title: prjInfo.title, warn, field: ans.field };
    const reg = CRS.register(ans.crs);
    return { code: reg.code, title: reg.title, warn: warn.concat(reg.warn), field: ans.field };
  }

  function vecStyle(color) {
    const stroke = new ol.style.Stroke({ color, width: 2 });
    const fill = new ol.style.Fill({ color: color + "2e" });
    return new ol.style.Style({ stroke, fill, image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color }), stroke: new ol.style.Stroke({ color: "#fff", width: 1.5 }) }) });
  }

  function inUzRegion(ext3857) {
    const [x1, y1, x2, y2] = ol.proj.transformExtent(ext3857, "EPSG:3857", "EPSG:4326");
    return x2 > 54 && x1 < 75 && y2 > 36 && y1 < 47;
  }

  async function addResult(r, sec) {
    const crs = await resolveCrs(r, sec);
    if (!crs) return null;
    const color = sec.color;
    let item;
    if (r.kind === "vector") {
      CRS.geojsonToWgs(r.geojson, crs.code);
      const feats = gjFmt.readFeatures(r.geojson);
      feats.forEach(f => f.set("__layer", r.name, true));
      if (sec.split && crs.field) {
        const vals = [...new Set(feats.map(f => f.get(crs.field)))].sort((a, b) => String(a).localeCompare(String(b), "uz", { numeric: true }));
        const children = vals.map((v, i) => {
          const col = PALETTE[i % PALETTE.length];
          const fs = feats.filter(f => f.get(crs.field) === v);
          const layer = new ol.layer.Vector({ source: new ol.source.Vector({ features: fs }), style: vecStyle(col) });
          layer.set("title", `${r.name} · ${v}`);
          return { id: ++uid, title: `${v === "" || v == null ? "(bo'sh)" : v} — ${fs.length}`, layer, color: col, extent: layer.getSource().getExtent() };
        });
        const group = new ol.layer.Group({ layers: children.map(c => c.layer), zIndex: 25 });
        const ext = ol.extent.createEmpty();
        children.forEach(c => ol.extent.extend(ext, c.extent));
        item = { id: ++uid, title: r.name, layer: group, color, children, extent: ext, meta: `${crs.title} · ${feats.length} obyekt · ${crs.field} bo'yicha ${children.length} qatlam` };
      } else {
        const layer = new ol.layer.Vector({ source: new ol.source.Vector({ features: feats }), style: vecStyle(color), zIndex: sec.id === "uzkad" ? 25 : 20 });
        layer.set("title", r.name);
        item = { id: ++uid, title: r.name, layer, color, extent: layer.getSource().getExtent(), meta: `${crs.title} · ${feats.length} obyekt` };
      }
    } else {
      const blob = await new Promise(ok => r.canvas.toBlob(ok, "image/png"));
      const url = URL.createObjectURL(blob);
      const layer = new ol.layer.Image({ zIndex: 10, source: new ol.source.ImageStatic({ url, imageExtent: r.extent, projection: crs.code, interpolate: true }) });
      layer.set("title", r.name);
      const ext = ol.proj.transformExtent(r.extent, crs.code, "EPSG:3857");
      item = { id: ++uid, title: r.name, layer, color, extent: ext, urls: [url], meta: `${crs.title} · ${r.size.join("×")} px` };
      crs.warn = crs.warn.concat(r.warn || []);
    }
    map.addLayer(item.layer);
    sec.items.unshift(item);
    collapsed.delete(sec.id);
    render();
    if (item.extent && isFinite(item.extent[0])) map.getView().fit(item.extent, { padding: [40, 40, 40, 40], maxZoom: 18, duration: 500 });
    const w = [...crs.warn];
    if (item.extent && isFinite(item.extent[0]) && !inUzRegion(item.extent)) w.push("qatlam O'zbekiston hududidan tashqariga tushdi — koordinata tizimini tekshiring");
    return { name: r.name, warn: w };
  }

  async function handleFiles(files, secId) {
    const sec = sections.find(s => s.id === secId);
    toast(`Fayllar o'qilmoqda: ${files.length} ta…`);
    try {
      const { results, notes } = await Loaders.read(files);
      if (sec.split || sec.id === "chegara") {
        results.filter(r => r.kind === "raster").forEach(r => notes.push(`${r.name}: bu guruhga faqat .shp yuklanadi`));
      }
      const ok = [];
      for (const r of results) {
        if ((sec.split || sec.id === "chegara") && r.kind === "raster") continue;
        try { const a = await addResult(r, sec); if (a) ok.push(a); }
        catch (e) { console.error(e); notes.push(`${r.name}: ${e.message}`); }
      }
      const lines = ok.map(a => `<b>${esc(a.name)}</b> qo'shildi${a.warn.length ? " — " + esc(a.warn.join("; ")) : ""}`).concat(notes.map(esc));
      if (lines.length) toast(lines.join("<br>"), !ok.length || notes.length > 0);
      else toast("Yuklanadigan fayl topilmadi", true);
    } catch (e) {
      console.error(e);
      toast("Xato: " + esc(e.message || e), true);
    }
  }

  /* ---------- Faylni sudrab tashlash ---------- */
  let dragN = 0;
  addEventListener("dragenter", e => { if (e.dataTransfer?.types?.includes("Files")) { dragN++; document.body.classList.add("dragging"); } });
  addEventListener("dragleave", () => { if (--dragN <= 0) { dragN = 0; document.body.classList.remove("dragging"); } });
  addEventListener("dragover", e => e.preventDefault());
  addEventListener("drop", e => {
    e.preventDefault(); dragN = 0; document.body.classList.remove("dragging");
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    const g = e.target.closest?.(".group[data-sec]");
    let secId = g && sections.find(s => s.id === g.dataset.sec)?.upload ? g.dataset.sec : null;
    if (!secId) {
      const hasRaster = files.some(f => /\.(tiff?|jpe?g|png)$/i.test(f.name));
      secId = hasRaster ? "orto" : "chegara";
      toast(`Fayl "${sections.find(s => s.id === secId).title}" guruhiga yuklanmoqda. Boshqa guruh uchun faylni paneldagi guruh ustiga tashlang.`);
    }
    handleFiles(files, secId);
  });

  /* ---------- Obyekt ma'lumoti (popup) ---------- */
  const popup = new ol.Overlay({ element: $("popup"), autoPan: { animation: { duration: 250 } } });
  map.addOverlay(popup);
  $("popupClose").onclick = () => { $("popup").classList.remove("open"); popup.setPosition(undefined); };
  map.on("singleclick", e => {
    // Avval yuklangan qatlamlar, keyin ma'muriy chegaralar
    let hit = null;
    map.forEachFeatureAtPixel(e.pixel, (f, l) => { hit = { f, l }; return true; }, { hitTolerance: 4, layerFilter: l => !ADMIN.includes(l) && l !== mark });
    if (!hit) {
      // Chegaralardan eng maydasi (MFY → tuman → viloyat → respublika)
      const all = [];
      map.forEachFeatureAtPixel(e.pixel, (f, l) => { all.push({ f, l }); }, { hitTolerance: 4, layerFilter: l => ADMIN.includes(l) });
      hit = all.sort((x, y) => ADMIN.indexOf(y.l) - ADMIN.indexOf(x.l))[0] || null;
    }
    if (!hit) { $("popupClose").onclick(); return; }
    const props = hit.f.getProperties();
    const rows = Object.entries(props).filter(([k, v]) => k !== "geometry" && !k.startsWith("__") && typeof v !== "object")
      .map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("");
    $("popupBody").innerHTML = `<h4>${esc(hit.l?.get("title") || "Obyekt")}</h4><table>${rows || "<tr><td>Atribut yo'q</td></tr>"}</table>`;
    $("popup").classList.add("open");
    popup.setPosition(e.coordinate);
  });
  map.on("pointermove", e => {
    if (e.dragging) return;
    map.getTargetElement().style.cursor = map.hasFeatureAtPixel(e.pixel, { hitTolerance: 4 }) ? "pointer" : "";
    const [lon, lat] = ol.proj.toLonLat(e.coordinate);
    $("cLat").textContent = "Kenglik " + lat.toFixed(6) + "°";
    $("cLon").textContent = "Uzunlik " + lon.toFixed(6) + "°";
    $("cDms").textContent = dms(lat, "N") + " " + dms(lon, "E");
  });
  function dms(v, h) {
    const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = ((a - d) * 60 - m) * 60;
    return `${d}°${String(m).padStart(2, "0")}′${s.toFixed(2).padStart(5, "0")}″${h}`;
  }

  /* ---------- Koordinataga o'tish ---------- */
  const mark = new ol.layer.Vector({ zIndex: 50, source: new ol.source.Vector(), style: new ol.style.Style({ image: new ol.style.Circle({ radius: 7, fill: new ol.style.Fill({ color: "#e0115f" }), stroke: new ol.style.Stroke({ color: "#fff", width: 2 }) }) }) });
  map.addLayer(mark);
  $("goto").addEventListener("submit", e => {
    e.preventDefault();
    const n = $("gotoInput").value.replace(/,/g, " ").trim().split(/\s+/).map(Number);
    if (n.length !== 2 || n.some(isNaN)) return toast("Format: kenglik, uzunlik — masalan 41.3111, 69.2797", true);
    let [lat, lon] = n;
    if (lat > 50 && lon < 50) [lat, lon] = [lon, lat];
    const p = ol.proj.fromLonLat([lon, lat]);
    mark.getSource().clear();
    mark.getSource().addFeature(new ol.Feature(new ol.geom.Point(p)));
    map.getView().animate({ center: p, zoom: 16, duration: 500 });
  });

  render();
  window.geoportal = { map, sections }; // konsoldan tekshirish uchun
}
