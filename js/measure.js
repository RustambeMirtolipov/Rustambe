/* Xarita asboblari qatori (chap yuqori) va o'lchov asboblari: masofa, maydon.
   O'lchovlar WGS-84 ellipsoidi bo'yicha (geodezik). Ko'ruvchi ham foydalana oladi — chizmalarga yozilmaydi. */
{
  const G = window.geoportal, map = G.map, esc = G.esc;
  const PINK = "#e0115f";
  const ICON = p => `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

  /* ---------- Asboblar qatori ---------- */
  const bar = document.createElement("div");
  bar.id = "maptools";
  bar.setAttribute("role", "toolbar");
  bar.setAttribute("aria-label", "Xarita asboblari");
  bar.innerHTML = `
    <button type="button" data-mt="len" aria-pressed="false" title="Masofani o'lchash">${ICON('<path d="M3 17 17 3l4 4L7 21Z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>')}<span>Masofa</span></button>
    <button type="button" data-mt="area" aria-pressed="false" title="Maydonni o'lchash">${ICON('<path d="M4 18 6 6l12-2 2 13Z"/><path d="M9 11h6M12 8v6" stroke-width="1.4"/>')}<span>Maydon</span></button>
    <button type="button" data-mt="clear" title="O'lchovlarni tozalash" hidden>${ICON('<path d="M6 6l12 12M18 6 6 18"/>')}</button>
    <i class="mt-sep"></i>
    <button type="button" data-mt="table" title="Atribut jadvali">${ICON('<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="M3 9h18M3 14h18M9 4v16"/>')}<span>Jadval</span></button>
    <button type="button" class="dl" data-mt="print" title="Chop etish: A4/A3 PDF, shtamp va masshtab bilan">${ICON('<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="1.5"/><path d="M7 14h10v7H7Z"/>')}<span>Chop</span></button>`;
  document.getElementById("mapWrap").appendChild(bar);
  const btn = k => bar.querySelector(`[data-mt="${k}"]`);
  bar.addEventListener("click", e => {
    const b = e.target.closest("[data-mt]");
    if (!b) return;
    const k = b.dataset.mt;
    if (k === "len" || k === "area") return toggle(k);
    if (k === "clear") return clearAll();
    if (k === "table") return window.GPTable?.open();
    if (k === "print") return window.GPPrint?.open();
  });

  /* ---------- Formatlar ---------- */
  const sp = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  const fmtLen = m => (m < 1000 ? `${m.toFixed(2)} m` : `${(m / 1000).toFixed(3)} km`);
  const fmtArea = a => (a < 10000 ? `${a.toFixed(1)} m²` : a < 1e8 ? `${(a / 10000).toFixed(4)} ga` : `${(a / 1e6).toFixed(3)} km²`);
  const segLen = (a, b) => ol.sphere.getLength(new ol.geom.LineString([a, b]));
  // Haqiqiy (geodezik) azimut, gradus
  function azimuth(a, b) {
    const [l1, f1] = ol.proj.toLonLat(a).map(v => v * Math.PI / 180), [l2, f2] = ol.proj.toLonLat(b).map(v => v * Math.PI / 180);
    const y = Math.sin(l2 - l1) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(l2 - l1);
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  const dm = d => { let g = Math.floor(d), m = Math.round((d - g) * 60); if (m === 60) { g++; m = 0; } return `${g}°${String(m).padStart(2, "0")}′`; };
  const ring = g => (g.getType() === "Polygon" ? g.getCoordinates()[0] : g.getCoordinates());

  /* ---------- Qatlam va uslub ---------- */
  const src = new ol.source.Vector();
  const segText = (txt, rot) => new ol.style.Text({ text: txt, font: '600 11.5px "Red Hat Text",sans-serif', rotation: rot, offsetY: -9,
    fill: new ol.style.Fill({ color: "#fff" }), stroke: new ol.style.Stroke({ color: "#0b1f4b", width: 3.2 }) });
  function style(f, res) {
    const g = f.getGeometry(), poly = g.getType() === "Polygon";
    const out = [new ol.style.Style({
      stroke: new ol.style.Stroke({ color: PINK, width: 2.5, lineDash: [8, 5] }),
      fill: new ol.style.Fill({ color: "rgba(224,17,95,.14)" })
    }), new ol.style.Style({
      image: new ol.style.Circle({ radius: 4, fill: new ol.style.Fill({ color: "#fff" }), stroke: new ol.style.Stroke({ color: PINK, width: 2 }) }),
      geometry: x => new ol.geom.MultiPoint(ring(x.getGeometry()))
    })];
    // Har bir kesma uzunligi (kesma ekranda yetarlicha uzun bo'lsa)
    const c = ring(g);
    for (let i = 0; i < c.length - 1; i++) {
      const [a, b] = [c[i], c[i + 1]], px = Math.hypot(b[0] - a[0], b[1] - a[1]) / res;
      if (px < 70) continue;
      let rot = -Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (rot > Math.PI / 2) rot -= Math.PI; else if (rot < -Math.PI / 2) rot += Math.PI;
      out.push(new ol.style.Style({ geometry: new ol.geom.Point([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), text: segText(fmtLen(segLen(a, b)), rot) }));
    }
    if (poly && f.get("done")) out.push(new ol.style.Style({ geometry: g.getInteriorPoint(), text: new ol.style.Text({
      text: fmtArea(Math.abs(ol.sphere.getArea(g))), font: '700 13px "Red Hat Text",sans-serif', overflow: true,
      fill: new ol.style.Fill({ color: "#fff" }), stroke: new ol.style.Stroke({ color: PINK, width: 4 }) }) }));
    return out;
  }
  const layer = new ol.layer.Vector({ source: src, style, zIndex: 70 });
  layer.set("title", "O'lchovlar");
  layer.set("measure", true);
  map.addLayer(layer);

  /* ---------- Yorliqlar (overlay) ---------- */
  function tip(cls) {
    const el = document.createElement("div");
    el.className = "m-tip " + cls;
    const ov = new ol.Overlay({ element: el, offset: [0, -14], positioning: "bottom-center", stopEvent: cls === "done" });
    map.addOverlay(ov);
    return { el, ov };
  }
  function describe(g) {
    if (g.getType() === "Polygon") {
      const a = Math.abs(ol.sphere.getArea(g)), p = ol.sphere.getLength(new ol.geom.LineString(g.getCoordinates()[0]));
      return { html: `<b>${fmtArea(a)}</b>${a >= 10000 ? `<small>${sp(Math.round(a))} m²</small>` : ""}<small>Perimetr: ${fmtLen(p)}</small>`,
        text: `Maydon: ${fmtArea(a)} (${sp(Math.round(a))} m²); perimetr: ${fmtLen(p)}` };
    }
    const c = g.getCoordinates(), tot = ol.sphere.getLength(g);
    const last = c.length > 1 ? [c[c.length - 2], c[c.length - 1]] : null;
    const seg = last && c.length > 2 ? `<small>Oxirgi kesma: ${fmtLen(segLen(...last))}</small>` : "";
    const az = last && segLen(...last) > 0 ? `<small>Azimut: ${dm(azimuth(...last))}</small>` : "";
    return { html: `<b>${fmtLen(tot)}</b>${seg}${az}`, text: `Masofa: ${fmtLen(tot)}` };
  }

  /* ---------- Chizish ---------- */
  let mode = null, draw = null, live = null, listener = null, drawing = false;
  const drawStyle = new ol.style.Style({
    stroke: new ol.style.Stroke({ color: PINK, width: 2.2, lineDash: [6, 5] }),
    fill: new ol.style.Fill({ color: "rgba(224,17,95,.1)" }),
    image: new ol.style.Circle({ radius: 5, fill: new ol.style.Fill({ color: PINK }), stroke: new ol.style.Stroke({ color: "#fff", width: 1.5 }) })
  });
  const hint = document.getElementById("drawHint");
  function stop() {
    if (!mode) return;
    if (draw) { draw.abortDrawing(); map.removeInteraction(draw); }
    if (live) map.removeOverlay(live.ov);
    if (listener) ol.Observable.unByKey(listener);
    draw = live = listener = null; mode = null; drawing = false; G.busy = false;
    bar.querySelectorAll("[aria-pressed]").forEach(b => b.setAttribute("aria-pressed", "false"));
    hint.hidden = true; hint.classList.remove("m-hint");
  }
  function toggle(k) {
    const was = mode;
    stop();
    if (was === k) return;
    G.draw?.stop?.();
    document.getElementById("popupClose").onclick();
    mode = k; G.busy = true;
    btn(k).setAttribute("aria-pressed", "true");
    hint.textContent = (k === "len" ? "Masofa: nuqtalarni bosing, ikki marta bosish yoki Enter — tugatish." : "Maydon: burchaklarni bosing, ikki marta bosish yoki Enter — tugatish.")
      + " Backspace — oxirgi nuqta, Esc — chiqish.";
    hint.hidden = false; hint.classList.add("m-hint");
    draw = new ol.interaction.Draw({ source: src, type: k === "len" ? "LineString" : "Polygon", style: drawStyle, stopClick: true });
    map.addInteraction(draw);
    live = tip("live");
    draw.on("drawabort", () => { drawing = false; if (listener) ol.Observable.unByKey(listener); listener = null; live.ov.setPosition(undefined); });
    draw.on("drawstart", e => {
      drawing = true;
      const g = e.feature.getGeometry();
      listener = g.on("change", () => {
        const c = g.getType() === "Polygon" ? g.getCoordinates()[0] : g.getCoordinates();
        live.el.innerHTML = describe(g).html;
        live.ov.setPosition(g.getType() === "Polygon" ? c[c.length - 2] : g.getLastCoordinate());
      });
    });
    draw.on("drawend", e => {
      drawing = false;
      ol.Observable.unByKey(listener); listener = null;
      live.ov.setPosition(undefined);
      const f = e.feature, g = f.getGeometry();
      f.set("done", true);
      const t = tip("done"), d = describe(g);
      t.el.innerHTML = `${d.html}<span class="m-act"><button type="button" data-a="copy" title="Natijani nusxalash">Nusxa</button><button type="button" data-a="del" title="Bu o'lchovni o'chirish" aria-label="O'chirish">×</button></span>`;
      t.ov.setPosition(g.getType() === "Polygon" ? g.getInteriorPoint().getCoordinates() : g.getLastCoordinate());
      if (g.getType() === "Polygon") t.ov.setOffset([0, -20]);
      f.set("tip", t);
      t.el.addEventListener("click", async ev => {
        const a = ev.target.closest("[data-a]")?.dataset.a;
        if (a === "del") remove(f);
        if (a === "copy") { try { await navigator.clipboard.writeText(d.text); G.toast("Nusxalandi: " + esc(d.text)); } catch { G.toast(esc(d.text)); } }
      });
      setTimeout(updClear);
    });
  }
  function remove(f) {
    const t = f.get("tip"); if (t) map.removeOverlay(t.ov);
    if (src.hasFeature(f)) src.removeFeature(f);
    updClear();
  }
  function clearAll() { src.getFeatures().forEach(remove); }
  const updClear = () => { btn("clear").hidden = !src.getFeatures().length; };

  addEventListener("keydown", e => {
    if (!mode || /input|textarea|select/i.test(e.target.tagName)) return;
    if (e.key === "Escape") { if (drawing) draw.abortDrawing(); else stop(); }
    else if (e.key === "Enter") draw.finishDrawing();
    else if (e.key === "Backspace") { e.preventDefault(); draw.removeLastPoint(); }
  });

  G.measure = { stop, clear: clearAll, layer, fmtLen, fmtArea };
}
