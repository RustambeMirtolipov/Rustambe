/* "Yer hisoboti" bo'limi (chap panel): 8 ta yer toifasi bo'yicha jamlanma.
   Manbalar: chizilgan poligonlar (o'z toifasi yoki standart toifa) va yuklangan qatlamlar
   (UZKAD, ortofotoplan, qishloq xo'jaligi kartasi, import, boshqalar chizmalari) — qatlam toifaga biriktiriladi.
   Vektor qatlamda obyektning o'z "Yer toifasi" xossasi bo'lsa, u ustun turadi. */
{
  const G = window.geoportal, map = G.map, $ = id => document.getElementById(id), esc = G.esc;
  const TOIFA = G.TOIFA, TK = "Yer toifasi";
  if (!TOIFA) throw new Error("report.js: polygons.js dan keyin yuklanishi kerak");
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("gp_" + k)) ?? d; } catch { return d; } },
                  set(k, v) { try { localStorage.setItem("gp_" + k, JSON.stringify(v)); } catch {} } };
  let collapsed = store.get("repCollapsed", false);
  const open = new Set(store.get("repOpen", []).map(String));
  let links = store.get("repLayers", {}); // qatlam kaliti → toifa indeksi
  const canDraw = () => document.body.classList.contains("can-draw");
  const tIdx = name => TOIFA.findIndex(t => t.name === name);
  const fmtA = m => m >= 1e4 ? `${(m / 1e4).toFixed(4)} ga` : `${m.toFixed(2)} m²`;
  const isPoly = g => /Polygon/.test(g?.getType?.() || "");
  const areaOf = f => { if (f.area) return f.area(); const g = f.getGeometry(); return isPoly(g) ? Math.abs(ol.sphere.getArea(g)) : 0; };

  // Qatlam kaliti: server id yoki IndexedDB id yoki nom (sahifa yangilanganda ham saqlanadi)
  const keyOf = (sec, it) => it.rec?.srv ? "srv:" + it.rec.srv : it.rec?.pid != null ? "pid:" + it.rec.pid : `${sec.id}:${it.title}`;
  function featsOf(it) {
    if (it.children) return it.children.flatMap(c => c.layer.getSource?.()?.getFeatures?.() || []);
    if (it.lt) return it.lt.cols.some(c => c.label === TK) ? it.lt.visible() : { length: it.lt.shown, lt: it.lt };
    const s = it.layer.getSource?.();
    return s instanceof ol.source.Vector ? s.getFeatures() : null;
  }
  // Hisobotga kiradigan qatlamlar: yuklanadigan guruhlardagi hamma narsa
  function layers() {
    const out = [];
    for (const sec of G.sections) {
      if (!sec.upload) continue;
      for (const it of sec.items) {
        const fs = featsOf(it);
        out.push({ sec, it, key: keyOf(sec, it), fs, raster: !fs, t: links[keyOf(sec, it)] });
      }
    }
    return out;
  }

  // Hisob-kitob: toifa → manbalar ro'yxati
  function compute() {
    const R = TOIFA.map(() => ({ n: 0, a: 0, src: [] }));
    const polys = (G.polyApi?.polys() || []).filter(f => f.get(G.polyApi.PARENT) == null);
    const byT = new Map();
    polys.forEach(f => { const i = tIdx(G.polyToifaOf(f)); if (i < 0) return; const o = byT.get(i) || { n: 0, a: 0, fs: [] }; o.n++; o.a += areaOf(f); o.fs.push(f); byT.set(i, o); });
    byT.forEach((o, i) => { R[i].n += o.n; R[i].a += o.a; R[i].src.push({ kind: "poly", title: "Chizilgan poligonlar", n: o.n, a: o.a, fs: o.fs }); });
    const free = [];
    for (const L of layers()) {
      if (L.raster) { if (L.t != null && R[L.t]) R[L.t].src.push({ kind: "raster", title: L.it.title, sec: L.sec.title, L }); else free.push(L); continue; }
      if (L.fs.lt) { // katta qatlam: obyektlar birma-bir ko'rilmaydi, maydon faqat toifaga biriktirilganda hisoblanadi
        const lt = L.fs.lt;
        if (L.t != null && R[L.t]) { const a = lt.total(); R[L.t].n += lt.shown; R[L.t].a += a; R[L.t].src.push({ kind: "layer", title: L.it.title, sec: L.sec.title, n: lt.shown, a, get fs() { return lt.visible(); }, L }); } else free.push(L);
        continue;
      }
      // obyekt o'z toifasiga ega bo'lsa — o'sha toifaga; qolganlari qatlam toifasiga
      const own = new Map(); let rest = { n: 0, a: 0, fs: [] };
      L.fs.forEach(f => { const i = tIdx(f.get(TK)); const o = i >= 0 ? (own.get(i) || own.set(i, { n: 0, a: 0, fs: [] }).get(i)) : rest; o.n++; o.a += areaOf(f); o.fs.push(f); });
      own.forEach((o, i) => { R[i].n += o.n; R[i].a += o.a; R[i].src.push({ kind: "layer", title: L.it.title, sec: L.sec.title, n: o.n, a: o.a, fs: o.fs, L, own: true }); });
      if (rest.n) {
        if (L.t != null && R[L.t]) { R[L.t].n += rest.n; R[L.t].a += rest.a; R[L.t].src.push({ kind: "layer", title: L.it.title, sec: L.sec.title, n: rest.n, a: rest.a, fs: rest.fs, L }); }
        else free.push(L);
      }
    }
    return { R, free, total: R.reduce((s, r) => s + r.a, 0) };
  }

  /* ---------- Panel ---------- */
  const wrap = document.createElement("div");
  wrap.id = "repPanel";
  ($("polyPanel") || $("layerTree")).after(wrap);
  const CARET = '<svg class="g-caret" viewBox="0 0 24 24" width="18" height="18"><path d="m7 9 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const IZOOM = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M10 3a7 7 0 1 0 4.2 12.6l5.1 5.1 1.4-1.4-5.1-5.1A7 7 0 0 0 10 3Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" fill="currentColor"/></svg>';
  let last = null;

  function render() {
    const C = last = compute(), def = G.toifaDefault();
    const rows = C.R.map((r, i) => {
      const t = TOIFA[i], isOpen = open.has(String(i)), pct = C.total ? r.a / C.total * 100 : 0;
      const body = isOpen ? `<div class="rp-body">${r.src.length ? r.src.map((s, k) => `<div class="rp-src" data-i="${i}" data-k="${k}">
          <span class="rp-st" title="${esc(s.title)}${s.sec ? " · " + esc(s.sec) : ""}">${esc(s.title)} <b class="rp-sv">${s.kind === "raster" ? "rastr" : `${s.n} ta · ${fmtA(s.a)}`}</b>${s.sec ? `<small>${esc(s.sec)}${s.own ? " · obyekt xossasi" : ""}</small>` : ""}</span>
          <button type="button" data-ract="zoom" title="Xaritada ko'rsatish" aria-label="Xaritada ko'rsatish">${IZOOM}</button>${(s.kind !== "poly" && !s.own) ? `<button type="button" class="rp-x" data-ract="unlink" title="Toifadan ajratish" aria-label="Toifadan ajratish">×</button>` : ""}
        </div>`).join("") : `<p class="hint">Bu toifada ma'lumot yo'q.</p>`}</div>` : "";
      return `<div class="rp-t ${isOpen ? "" : "collapsed"}" style="--tc:${t.color}">
        <button type="button" class="rp-h" data-ract="open" data-i="${i}" aria-expanded="${isOpen}" title="${esc(t.name)}${r.n ? `: ${r.n} ta obyekt, ${fmtA(r.a)}${C.total ? `, ${pct.toFixed(1)} %` : ""}` : ""}">${CARET}<i></i><span class="rp-n">${i + 1}. ${esc(t.short)}</span>
          <span class="rp-v">${r.n ? `${fmtA(r.a)} <small>· ${r.n}</small>` : "<small>—</small>"}</span></button>${body}</div>`;
    }).join("");
    const free = C.free.length ? `<div class="rp-free"><div class="rp-fh" title="Qatlamni toifaga biriktirsangiz, uning poligonlari maydoni shu toifaga qo'shiladi">Biriktirilmagan qatlamlar (${C.free.length})</div>${C.free.map(L => `<div class="rp-src" data-key="${esc(L.key)}">
        <span class="rp-st">${esc(L.it.title)}<small>${esc(L.sec.title)}${L.raster ? " · rastr" : ` · ${L.fs.length} obyekt`}</small></span>
        <button type="button" class="rp-link" data-ract="link" title="Toifaga biriktirish">Toifa…</button></div>`).join("")}</div>` : "";
    wrap.innerHTML = `<div class="group ${collapsed ? "collapsed" : ""}">
      <div class="g-head" data-ract="toggle" role="button" tabindex="0" aria-expanded="${!collapsed}">${CARET}
        <span class="g-icon" style="background:#2e7d32">YH</span><span class="g-title">Yer hisoboti</span><span class="g-count">${C.total ? fmtA(C.total) : ""}</span>
        <button class="g-up rp-xl" data-ract="xlsx" title="Yer hisobotini Excel'ga yuklab olish" aria-label="Excel'ga yuklab olish"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 3v11m0 0-4-4m4 4 4-4M4 17v3h16v-3" fill="none" stroke="currentColor" stroke-width="2"/></svg></button></div>
      <div class="g-body">
        <div class="rp-list">${rows}</div>
        <div class="rp-tot"><span>Jami</span><b>${fmtA(C.total)}</b></div>
        ${free}
      </div></div>`;
  }

  const items = () => [...TOIFA.map((t, i) => ({ value: String(i), label: `${i + 1}. ${t.name}` }))];
  function zoomFs(fs, L) {
    const ext = ol.extent.createEmpty();
    (fs || []).forEach(f => ol.extent.extend(ext, f.getGeometry().getExtent()));
    if (ol.extent.isEmpty(ext) && L?.it.extent) ol.extent.extend(ext, L.it.extent);
    if (ol.extent.isEmpty(ext) || !isFinite(ext[0])) return G.toast("Ko'rsatadigan obyekt yo'q.");
    if (L && !L.it.layer.getVisible()) { L.it.layer.setVisible(true); if (L.it.rec) { L.it.rec.vis = true; G.saveRec?.(L.it.rec); } G.render(); }
    map.getView().fit(ext, { padding: [60, 60, 60, 60], maxZoom: 18, duration: 400 });
  }
  wrap.addEventListener("click", e => {
    const t = e.target.closest("[data-ract]"); if (!t) return;
    const a = t.dataset.ract;
    if (a === "toggle") { collapsed = !collapsed; store.set("repCollapsed", collapsed); return render(); }
    if (a === "open") { const i = t.dataset.i; open.has(i) ? open.delete(i) : open.add(i); store.set("repOpen", [...open]); return render(); }
    if (a === "xlsx") { e.stopPropagation(); return exportXlsx(); }
    const row = t.closest(".rp-src");
    if (a === "zoom" && row && last) { const s = last.R[+row.dataset.i].src[+row.dataset.k]; return zoomFs(s.L?.it.lt ? null : s.fs, s.L); }
    if (!canDraw()) return G.toast("Toifaga biriktirish faqat Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    if (a === "link" && row) return G.openDd(t, items(), null, v => { links[row.dataset.key] = +v; store.set("repLayers", links); open.add(v); store.set("repOpen", [...open]); render(); });
    if (a === "unlink" && row && last) { const s = last.R[+row.dataset.i].src[+row.dataset.k]; delete links[s.L.key]; store.set("repLayers", links); return render(); }
  });
  wrap.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset.ract === "toggle") { e.preventDefault(); e.target.click(); } });

  async function exportXlsx() {
    const C = compute();
    try {
      if (!window.XLSX) { G.toast("Excel moduli yuklanmoqda…"); await G.loadScript("lib/vendor/xlsx-0.20.3.full.min.js"); }
      const d = new Date(), date = d.toLocaleDateString("uz-UZ");
      const s1 = [["Yer hisoboti (yer toifalari bo'yicha)"], [`Sana: ${date}`], [], ["№", "Yer toifasi", "Obyektlar soni", "Maydon, m²", "Maydon, ga", "Ulushi, %"]]
        .concat(C.R.map((r, i) => [i + 1, TOIFA[i].name, r.n, +r.a.toFixed(2), +(r.a / 1e4).toFixed(4), C.total ? +(r.a / C.total * 100).toFixed(2) : 0]))
        .concat([["", "Jami", C.R.reduce((s, r) => s + r.n, 0), +C.total.toFixed(2), +(C.total / 1e4).toFixed(4), C.total ? 100 : 0]]);
      const s2 = [["Toifa №", "Yer toifasi", "Manba", "Guruh", "Obyektlar soni", "Maydon, m²", "Maydon, ga"]];
      C.R.forEach((r, i) => r.src.forEach(s => s2.push([i + 1, TOIFA[i].name, s.title, s.sec || "Poligonlar", s.kind === "raster" ? "rastr" : s.n, s.kind === "raster" ? "" : +s.a.toFixed(2), s.kind === "raster" ? "" : +(s.a / 1e4).toFixed(4)])));
      C.free.forEach(L => s2.push(["", "Biriktirilmagan", L.it.title, L.sec.title, L.raster ? "rastr" : L.fs.length, "", ""]));
      const s3 = [["Toifa №", "Yer toifasi", "Manba", "Obyekt", "Maydon, m²", "Maydon, ga"]];
      C.R.forEach((r, i) => r.src.forEach(s => (s.fs || []).forEach((f, k) => { const a = areaOf(f); s3.push([i + 1, TOIFA[i].name, s.title, s.kind === "poly" ? "№" + f.get("№") : String(f.get("Nomi") ?? f.get("name") ?? f.get("NAME") ?? f.getId() ?? k + 1), +a.toFixed(2), +(a / 1e4).toFixed(4)]); })));
      const wb = XLSX.utils.book_new(), w1 = XLSX.utils.aoa_to_sheet(s1), w2 = XLSX.utils.aoa_to_sheet(s2), w3 = XLSX.utils.aoa_to_sheet(s3);
      w1["!cols"] = [5, 70, 14, 16, 14, 10].map(w => ({ wch: w }));
      w2["!cols"] = [8, 50, 30, 28, 14, 16, 14].map(w => ({ wch: w }));
      w3["!cols"] = [8, 50, 30, 24, 16, 14].map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, w1, "Yer hisoboti");
      XLSX.utils.book_append_sheet(wb, w2, "Manbalar");
      XLSX.utils.book_append_sheet(wb, w3, "Obyektlar");
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), download: `yer_hisoboti_${stamp}.xlsx` });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      G.toast("Yer hisoboti Excel'ga yuklab olindi");
    } catch (e) { console.error(e); G.toast("Eksport xatosi: " + esc(e.message), true); }
  }

  // Yangilanish: chizmalar o'zgarsa yoki qatlamlar ro'yxati o'zgarsa
  let rt = null;
  const later = () => { clearTimeout(rt); rt = setTimeout(render, 250); };
  G.draw.src.on("change", later);
  new MutationObserver(later).observe($("layerTree"), { childList: true });
  G.repRender = render;
  render();
}
