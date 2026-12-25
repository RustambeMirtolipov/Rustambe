/* Tashqi xizmatlar: WMS (rastr), WFS (vektor), XYZ/TMS plitkalar. Chap paneldagi "Xizmatlar" guruhi.
   Ulanishlar shu brauzerda saqlanadi (localStorage gp_services). Ma'lumot xizmatning o'z serveridan keladi. */
{
  const G = window.geoportal, map = G.map, esc = G.esc, $ = id => document.getElementById(id);
  const KEY = "gp_services";
  const COLORS = ["#0f8f8f", "#7a5af8", "#d4a017", "#2f6fe0", "#e6194b", "#3cb44b"];
  const TYPES = { wms: "WMS (rastr xarita)", wfs: "WFS (vektor obyektlar)", xyz: "XYZ / TMS plitkalar" };
  const list = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(sec.items.map(i => i.svc))); } catch {} };

  const sec = { id: "srv", title: "Xizmatlar (WMS, WFS, XYZ)", short: "WS", color: "#0f8f8f", upload: true, items: [],
    hint: "Tashqi xarita xizmatini ulash uchun + ni bosing: WMS, WFS yoki XYZ manzili.", onAdd: () => openDlg() };
  G.sections.push(sec);

  /* ---------- Manzil yordamchilari ---------- */
  function baseUrl(u) {
    const url = new URL(u.trim());
    [...url.searchParams.keys()].forEach(k => /^(service|request|version|acceptversions)$/i.test(k) && url.searchParams.delete(k));
    return url.toString().replace(/\?$/, "");
  }
  const withQ = (base, q) => base + (base.includes("?") ? "&" : "?") + q;
  const host = u => { try { return new URL(u.replace(/\{[^}]+\}/g, "0")).host; } catch { return u; } };

  /* ---------- Qatlam yasash ---------- */
  function build(s) {
    let layer;
    if (s.type === "wms") {
      layer = new ol.layer.Tile({ zIndex: 15, source: new ol.source.TileWMS({ url: s.url,
        params: { LAYERS: s.layer, FORMAT: "image/png", TRANSPARENT: true, VERSION: s.version || "1.3.0", STYLES: "" }, projection: s.proj || undefined }) });
    } else if (s.type === "xyz") {
      layer = new ol.layer.Tile({ zIndex: 15, source: new ol.source.XYZ({ url: s.url, maxZoom: s.max || 20 }) });
    } else {
      const v = s.version || "1.1.0", v2 = v.startsWith("2");
      let warned = false;
      const source = new ol.source.Vector({ format: new ol.format.GeoJSON(), strategy: ol.loadingstrategy.bbox,
        url: ext => withQ(s.url, `service=WFS&version=${v}&request=GetFeature&${v2 ? "typeNames" : "typeName"}=${encodeURIComponent(s.layer)}` +
          `&outputFormat=${encodeURIComponent("application/json")}&srsName=EPSG:3857&bbox=${ext.join(",")},EPSG:3857&${v2 ? "count" : "maxFeatures"}=3000`) });
      source.on("featuresloaderror", () => { if (!warned) { warned = true; G.toast(`<b>${esc(s.title)}</b>: WFS obyektlari olinmadi. Server GeoJSON (application/json) va CORS'ni qo'llamasligi mumkin.`, true); } });
      const col = s.color;
      const st = new ol.style.Style({ stroke: new ol.style.Stroke({ color: col, width: 2 }), fill: new ol.style.Fill({ color: col + "2e" }),
        image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: col }), stroke: new ol.style.Stroke({ color: "#fff", width: 1.5 }) }) });
      layer = new ol.layer.Vector({ zIndex: 22, source, style: st });
      source.on("addfeature", e => e.feature.set("__layer", s.title, true));
    }
    layer.set("title", s.title);
    layer.setVisible(s.vis !== false);
    layer.setOpacity(s.op ?? 1);
    layer.on("change:visible", () => { s.vis = layer.getVisible(); persist(); });
    layer.on("change:opacity", () => { s.op = layer.getOpacity(); clearTimeout(s._t); s._t = setTimeout(persist, 400); });
    map.addLayer(layer);
    const item = { id: "srv_" + s.id, title: s.title, layer, color: s.color, svc: s, wfs: s.type === "wfs",
      extent: s.ext ? ol.proj.transformExtent(s.ext, "EPSG:4326", "EPSG:3857") : undefined,
      meta: `${s.type.toUpperCase()} · ${s.layer ? s.layer + " · " : ""}${host(s.url)}`,
      onDel: () => setTimeout(persist) };
    return item;
  }
  function add(s, quiet) {
    s.id = s.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    s.color = s.color || COLORS[sec.items.length % COLORS.length];
    const it = build(s);
    sec.items.unshift(it);
    if (!quiet) {
      persist(); G.render();
      if (it.extent && isFinite(it.extent[0])) map.getView().fit(it.extent, { padding: [40, 40, 40, 40], maxZoom: 16, duration: 400 });
    }
    return it;
  }
  list().reverse().forEach(s => { try { add(s, true); } catch (e) { console.error(e); } });
  G.render();

  /* ---------- Ulash oynasi ---------- */
  const dlg = document.createElement("div");
  dlg.className = "modal"; dlg.hidden = true;
  dlg.innerHTML = `<div class="modal-box sv-box" role="dialog" aria-modal="true" aria-labelledby="svT">
    <button class="m-x" type="button" data-sv="x" aria-label="Yopish" title="Yopish">×</button>
    <h3 id="svT">Xizmatni ulash</h3>
    <p>Xizmat manzilini kiriting. Ro'yxatni olish uchun server CORS'ga ruxsat bergan bo'lishi kerak; bo'lmasa qatlam nomini qo'lda yozing.</p>
    <label>Turi</label>
    <button id="svType" class="dd-btn light" type="button" aria-haspopup="listbox"><span id="svTypeV"></span><svg viewBox="0 0 24 24" width="16" height="16"><path d="m7 10 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2.4"/></svg></button>
    <label for="svUrl">Manzil (URL)</label>
    <div class="sv-row"><input id="svUrl" type="url" spellcheck="false" autocomplete="url"><button class="btn" type="button" data-sv="caps" id="svCaps">Ulanish</button></div>
    <p id="svMsg" class="a-note"></p>
    <div id="svList" class="sv-list" hidden></div>
    <div id="svManual" hidden>
      <label for="svName">Qatlam nomi (layers / typeName)</label><input id="svName" type="text" spellcheck="false">
    </div>
    <label for="svTitle">Paneldagi nomi (ixtiyoriy)</label><input id="svTitle" type="text" maxlength="80">
    <div class="modal-actions"><button class="btn ghost" type="button" data-sv="x">Bekor qilish</button><button class="btn" type="button" data-sv="ok" id="svOk">Qo'shish</button></div>
  </div>`;
  document.body.appendChild(dlg);
  let type = "wms", caps = [];
  const PH = { wms: "https://server/geoserver/wms", wfs: "https://server/geoserver/wfs", xyz: "https://tile.server/{z}/{x}/{y}.png" };
  function setType(t) {
    type = t; caps = [];
    $("svTypeV").textContent = TYPES[t];
    $("svUrl").placeholder = PH[t];
    $("svCaps").hidden = t === "xyz";
    $("svList").hidden = true; $("svList").innerHTML = "";
    $("svManual").hidden = t === "xyz";
    $("svMsg").textContent = t === "xyz" ? "Plitka manzili {z}, {x}, {y} (yoki {-y}) bilan. Masalan, korxona ichki plitka serveri." : "";
  }
  function openDlg() {
    if (!document.body.classList.contains("can-draw")) return G.toast("Xizmat ulash faqat Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    dlg.hidden = false; setType(type); $("svTitle").value = ""; $("svName").value = "";
    $("svUrl").focus();
  }
  const closeDlg = () => { dlg.hidden = true; };
  $("svType").addEventListener("click", () => G.openDd($("svType"), Object.entries(TYPES).map(([value, label]) => ({ value, label })), type, setType));
  $("svUrl").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); type === "xyz" ? submit() : getCaps(); } });
  dlg.addEventListener("click", e => {
    const a = e.target.closest("[data-sv]")?.dataset.sv;
    if (a === "x" || e.target === dlg) closeDlg();
    if (a === "caps") getCaps();
    if (a === "ok") submit();
  });
  dlg.addEventListener("keydown", e => { if (e.key === "Escape") closeDlg(); });

  const txt = (el, sel) => el?.getElementsByTagNameNS("*", sel)?.[0]?.textContent?.trim() || "";
  async function getCaps() {
    let base;
    try { base = baseUrl($("svUrl").value); } catch { return msg("Manzil noto'g'ri. https:// bilan to'liq yozing.", true); }
    msg("Ro'yxat olinmoqda…");
    $("svCaps").disabled = true;
    try {
      const r = await fetch(withQ(base, `service=${type.toUpperCase()}&request=GetCapabilities`));
      if (!r.ok) throw new Error("HTTP " + r.status);
      const xml = await r.text();
      caps = type === "wms" ? parseWms(xml) : parseWfs(xml);
      if (!caps.length) throw new Error("qatlam topilmadi");
      $("svList").innerHTML = caps.map((c, i) => `<label class="sv-i"><input type="checkbox" value="${i}"${caps.length === 1 ? " checked" : ""}>
        <span><b>${esc(c.title)}</b><small>${esc(c.name)}${c.note ? " · " + esc(c.note) : ""}</small></span></label>`).join("");
      $("svList").hidden = false; $("svManual").hidden = true;
      msg(`${caps.length} ta qatlam topildi. Keraklisini belgilang.`);
    } catch (e) {
      console.error(e);
      caps = []; $("svList").hidden = true; $("svManual").hidden = false;
      msg(`Ro'yxat olinmadi (${e.message === "Failed to fetch" ? "server CORS ruxsat bermagan yoki manzil yopiq" : e.message}). Qatlam nomini qo'lda yozib qo'shishingiz mumkin.`, true);
    } finally { $("svCaps").disabled = false; }
  }
  function msg(t, err) { $("svMsg").textContent = t; $("svMsg").classList.toggle("a-err", !!err); }
  function parseWms(xml) {
    const c = new ol.format.WMSCapabilities().read(xml), out = [];
    const ver = c.version || "1.3.0";
    const walk = (L, crs) => {
      const all = new Set([...(crs || []), ...(L.CRS || [])]);
      if (L.Name) {
        const p3857 = all.has("EPSG:3857") || all.has("EPSG:900913") || !all.size;
        out.push({ name: L.Name, title: L.Title || L.Name, ext: L.EX_GeographicBoundingBox, version: ver,
          proj: p3857 ? null : all.has("EPSG:4326") ? "EPSG:4326" : null, note: p3857 ? "" : all.has("EPSG:4326") ? "EPSG:4326 orqali" : "3857 yo'q" });
      }
      (L.Layer || []).forEach(x => walk(x, [...all]));
    };
    if (c.Capability?.Layer) walk(c.Capability.Layer, []);
    return out;
  }
  function parseWfs(xml) {
    const d = new DOMParser().parseFromString(xml, "application/xml");
    if (d.getElementsByTagName("parsererror").length) throw new Error("javob XML emas");
    const ver = d.documentElement.getAttribute("version") || "1.1.0";
    return [...d.getElementsByTagNameNS("*", "FeatureType")].map(ft => {
      const bb = ft.getElementsByTagNameNS("*", "WGS84BoundingBox")[0];
      let ext;
      if (bb) { const lc = txt(bb, "LowerCorner").split(/\s+/).map(Number), uc = txt(bb, "UpperCorner").split(/\s+/).map(Number); if (lc.length === 2 && uc.length === 2) ext = [...lc, ...uc]; }
      return { name: txt(ft, "Name"), title: txt(ft, "Title") || txt(ft, "Name"), ext, version: ver.startsWith("2") ? "2.0.0" : "1.1.0" };
    }).filter(x => x.name);
  }
  function submit() {
    let base;
    try { base = type === "xyz" ? $("svUrl").value.trim() : baseUrl($("svUrl").value); new URL(base.replace(/\{[^}]+\}/g, "0")); }
    catch { return msg("Manzil noto'g'ri. https:// bilan to'liq yozing.", true); }
    if (type === "xyz" && !/\{z\}/.test(base)) return msg("XYZ manzilida {z}, {x}, {y} bo'lishi kerak.", true);
    const title = $("svTitle").value.trim();
    const picked = caps.length ? [...$("svList").querySelectorAll("input:checked")].map(i => caps[+i.value]) : [];
    if (type === "xyz") add({ type, url: base, title: title || host(base) });
    else if (picked.length) picked.forEach(c => add({ type, url: base, layer: c.name, version: c.version, proj: c.proj || undefined, ext: c.ext,
      title: picked.length === 1 && title ? title : c.title }));
    else {
      const name = $("svName").value.trim();
      if (!name) return msg(caps.length ? "Kamida bitta qatlamni belgilang." : "Qatlam nomini yozing yoki avval Ulanish tugmasini bosing.", true);
      add({ type, url: base, layer: name, title: title || name });
    }
    closeDlg();
    G.toast("Xizmat qo'shildi. U shu brauzerda saqlanadi.");
  }

  /* ---------- WMS: bosilgan nuqta ma'lumoti (GetFeatureInfo) ---------- */
  map.on("singleclick", async e => {
    if (G.busy) return;
    const wms = sec.items.filter(i => i.svc.type === "wms" && i.layer.getVisible());
    if (!wms.length) return;
    if (map.forEachFeatureAtPixel(e.pixel, () => true, { hitTolerance: 4, layerFilter: l => (l instanceof ol.layer.Vector || l.get("lite")) && !l.get("measure") && !l.get("noHit") })) return;
    const res = map.getView().getResolution(), parts = [];
    for (const it of wms) {
      const u = it.layer.getSource().getFeatureInfoUrl(e.coordinate, res, "EPSG:3857", { INFO_FORMAT: "application/json", FEATURE_COUNT: 5 });
      if (!u) continue;
      try {
        const r = await fetch(u); if (!r.ok) continue;
        const j = await r.json();
        (j.features || []).slice(0, 5).forEach(f => {
          const rows = Object.entries(f.properties || {}).filter(([, v]) => v == null || typeof v !== "object").map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("");
          parts.push(`<h4>${esc(it.title)}</h4><table>${rows || "<tr><td>Atribut yo'q</td></tr>"}</table>`);
        });
      } catch { /* CORS yoki JSON qo'llanmaydi */ }
    }
    if (parts.length && $("popup").classList.contains("open")) $("popupBody").insertAdjacentHTML("beforeend", parts.join(""));
  });
}
