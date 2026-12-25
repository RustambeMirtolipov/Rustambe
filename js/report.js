/* "Yer hisoboti" bo'limi (chap panel): 8 ta yer toifasi bo'yicha jamlanma, tepadagi HAMMA qatlamlardan o'zi yig'iladi.
   Manbalar: chizilgan poligonlar va yuklanadigan guruhlardagi qatlamlar (Import, QX kartasi, ortofotoplan, UZKAD, xizmatlar).
   Obyekt toifasi navbati: o'z "Yer toifasi" xossasi → qatlamga qo'lda berilgan toifa → ustun qiymati (foy_turi, yer_turi…)
   → qatlam nomi yoki guruhi → "Toifasi aniqlanmagan". Matnni toifaga o'girish qoidalari — js/toifa.js.
   Bir xil uchastka bir necha qatlamda bo'lsa (markazi 0,5 m, maydoni 2 % ichida) bir marta sanaladi.
   Hisob bo'laklab bajariladi: millionlab obyektda ham xarita qotmaydi. */
{
  const G = window.geoportal, map = G.map, $ = id => document.getElementById(id), esc = G.esc;
  const TOIFA = G.TOIFA, TK = "Yer toifasi";
  if (!TOIFA) throw new Error("report.js: polygons.js dan keyin yuklanishi kerak");
  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("gp_" + k)) ?? d; } catch { return d; } },
                  set(k, v) { try { localStorage.setItem("gp_" + k, JSON.stringify(v)); } catch {} } };
  let collapsed = store.get("repCollapsed", false);
  const open = new Set(store.get("repOpen", []).map(String));
  let links = store.get("repLayers", {}); // qo'lda berilgani: qatlam kaliti → toifa indeksi yoki "x" (hisobga olinmasin)
  const canDraw = () => document.body.classList.contains("can-draw");
  const tIdx = name => TOIFA.findIndex(t => t.name === name);
  const fmtA = m => m >= 1e7 ? `${(m / 1e4).toLocaleString("ru-RU", { maximumFractionDigits: 1 }).replace(",", ".")} ga` : m >= 1e4 ? `${(m / 1e4).toFixed(4)} ga` : `${m.toFixed(2)} m²`;
  const isPoly = g => /Polygon/.test(g?.getType?.() || "");
  const areaOf = f => { if (f.area) return f.area(); const g = f.getGeometry(); return isPoly(g) ? Math.abs(ol.sphere.getArea(g)) : 0; };

  const AI = window.YerToifa, PARENT = G.polyApi?.PARENT || "Asosiy poligon";
  const NONE = TOIFA.length; // "Toifasi aniqlanmagan" qatori
  const CAT = [...TOIFA, { name: "Toifasi aniqlanmagan", short: "Toifasi aniqlanmagan", color: "#b0b7c3" }];

  // Qatlam kaliti: server id yoki IndexedDB id yoki nom (sahifa yangilanganda ham saqlanadi)
  const keyOf = (sec, it) => it.rec?.srv ? "srv:" + it.rec.srv : it.rec?.pid != null ? "pid:" + it.rec.pid : `${sec.id}:${it.title}`;
  const srcsOf = it => (it.children || [it]).map(c => c.layer.getSource?.()).filter(s => s instanceof ol.source.Vector);
  // Hisobotga kiradigan qatlamlar: yuklanadigan guruhlardagi hamma narsa (yoqilgan-yoqilmaganidan qat'i nazar)
  function layers() {
    const out = [];
    for (const sec of G.sections) {
      if (!sec.upload) continue;
      for (const it of sec.items) {
        if (it.shadow || it.srcOff) continue;
        const key = keyOf(sec, it), srcs = it.lt ? [] : srcsOf(it);
        out.push({ sec, it, key, srcs, raster: !it.lt && !srcs.length, link: links[key] });
      }
    }
    return out;
  }

  /* ---------- Bo'laklab ishlash: har ~12 ms dan keyin brauzerga navbat beriladi ---------- */
  const mc = new MessageChannel(), waits = []; mc.port1.onmessage = () => waits.shift()?.();
  const breathe = () => new Promise(r => { waits.push(r); mc.port2.postMessage(0); });
  let slice = 0;
  const tired = () => performance.now() - slice > 12;
  const rest = async () => { await breathe(); slice = performance.now(); };

  /* ---------- 1-qadam: qatlamni o'qish. Natija saqlanadi, qatlam o'zgarmasa qayta o'qilmaydi ---------- */
  // lv: 0 — aniq berilgan toifa, 1 — ustundan, 2 — qatlam nomi/guruhidan, 3 — aniqlanmagan
  const scans = new WeakMap(), ids = new WeakMap(); let nid = 0;
  const oid = o => o ? ids.get(o) || (ids.set(o, ++nid), nid) : 0;
  const sigOf = L => L.it.lt ? `lt${oid(L.it.lt)}:${oid(L.it.lt.mask)}` : L.srcs.map(s => oid(s) + "." + s.getRevision()).join(",");

  // Bir nechta ustundagi qiymatlardan toifa: birinchi aniqlangani olinadi. Natija qiymatlar bo'yicha eslab qolinadi.
  function typer(S, cols, title, secId, def) {
    const memo = new Map(), seen = new Map();
    const byTitle = () => { let t = AI.detect(title, G.lat); if (t < 0 && secId === "qx") t = 0; return t; };
    let tt = def; if (tt == null) tt = byTitle();
    const val = (col, text, t) => { const k = col + "\u0001" + text; let i = seen.get(k); if (i == null) { i = S.vals.length; S.vals.push({ col, text, t }); seen.set(k, i); } return i; };
    const other = val("", "", tt); // qiymat bo'yicha aniqlanmadi — qatlam nomi yoki guruhi bo'yicha
    return vs => {
      const k = vs.join("\u0001"); let r = memo.get(k); if (r) return r;
      for (let c = 0; c < cols.length && !r; c++) { const t = vs[c] == null || vs[c] === "" ? -1 : AI.detect(vs[c], G.lat); if (t >= 0) r = { t, lv: 1, v: val(cols[c], String(vs[c]), t) }; }
      if (!r && tt < 0) { const c = vs.findIndex(v => v != null && String(v).trim() !== ""); if (c >= 0) r = { t: NONE, lv: 3, v: val(cols[c], String(vs[c]), NONE) }; }
      r ||= tt >= 0 ? { t: tt, lv: 2, v: other } : { t: NONE, lv: 3, v: other };
      if (memo.size < 50000) memo.set(k, r);
      return r;
    };
  }
  function alloc(S, n) {
    S.x = new Int32Array(n); S.y = new Int32Array(n); S.a = new Float32Array(n); S.t = new Uint8Array(n); S.lv = new Uint8Array(n); S.v = new Uint32Array(n); S.id = new Uint32Array(n); S.n = 0;
  }
  const put = (S, i, x, y, a, r) => { const n = S.n++; S.x[n] = x; S.y[n] = y; S.a[n] = a; S.t[n] = r.t; S.lv[n] = r.lv; S.v[n] = r.v; S.id[n] = i; };

  async function scanLite(L) {
    const lt = L.it.lt, S = { L, vals: [], other: 0 }, m = lt.mask;
    const names = AI.columns(lt.cols.filter(c => c.vals).map(c => c.label), G.lat).filter(n => n !== TK), cols = names.map(n => lt.cols.find(c => c.label === n));
    const own = lt.cols.find(c => c.label === TK && c.vals), ty = typer(S, names, L.it.title, L.sec.id);
    alloc(S, lt.shown);
    // matn o'rniga qiymat raqamlari bo'yicha eslab qolinadi — millionlab obyektda tez ishlaydi
    const memo = new Map();
    for (let i = 0; i < lt.n; i++) {
      if (!(i & 255) && tired()) { await rest(); progress(S.n, lt.shown); if (lt.mask !== m) return null; }
      if (m && !m[i]) continue;
      if (lt.type[i] !== 2) { S.other++; continue; }
      const o = own ? tIdx(own.vals[own.idx[i]]) : -1;
      let r;
      if (o >= 0) r = { t: o, lv: 0, v: 0 };
      else {
        let k = 0; for (const c of cols) k = k * c.vals.length + c.idx[i];
        r = memo.get(k); if (!r) { r = ty(cols.map(c => c.vals[c.idx[i]])); if (memo.size < 200000) memo.set(k, r); }
      }
      const b = lt.box, q = 4 * i;
      put(S, i, (b[q] + b[q + 2]) / 2, (b[q + 1] + b[q + 3]) / 2, lt.area(i), r);
    }
    return S;
  }
  async function scanFeats(L, fs, def) {
    const S = { L, vals: [], other: 0, fs }, keys = new Set();
    for (const f of fs.slice(0, 500)) for (const k in f.getProperties()) if (k !== "geometry" && k !== TK && !k.startsWith("__")) keys.add(k);
    const cols = def == null ? AI.columns([...keys], G.lat) : [], ty = typer(S, cols, L ? L.it.title : "", L?.sec.id, def);
    alloc(S, fs.length);
    for (let i = 0; i < fs.length; i++) {
      if (!(i & 63) && tired()) { await rest(); progress(i, fs.length); }
      const f = fs[i], g = f.getGeometry();
      if (!isPoly(g)) { S.other++; continue; }
      if (def != null && f.get(PARENT) != null) continue; // bino — asosiy poligon ichida, maydoni qo'shilmaydi
      const o = tIdx(f.get(TK)), e = g.getExtent();
      put(S, i, (e[0] + e[2]) * 50, (e[1] + e[3]) * 50, areaOf(f), o >= 0 ? { t: o, lv: 0, v: 0 } : ty(cols.map(c => f.get(c))));
    }
    return S;
  }

  /* ---------- 2-qadam: jamlash va takrorlarni chiqarib tashlash ---------- */
  async function build() {
    slice = performance.now();
    const Ls = layers(), use = [], out = [], ras = new Map(), def = G.toifaDefault();
    const R = CAT.map(() => ({ n: 0, a: 0, src: [] }));
    for (const L of Ls) {
      if (L.raster) {
        if (L.link === "x") { out.push({ L, why: "hisobga olinmasin deb belgilangan" }); continue; }
        const t = L.link ?? (L.sec.id === "qx" ? 0 : null);
        if (t != null && TOIFA[t]) R[t].src.push({ kind: "raster", title: L.it.title, sec: L.sec.title, how: L.link != null ? "link" : "name", L });
        else (ras.get(L.sec.id) || ras.set(L.sec.id, { sec: L.sec, Ls: [] }).get(L.sec.id)).Ls.push(L);
        continue;
      }
      if (L.link === "x") { out.push({ L, why: "hisobga olinmasin deb belgilangan" }); continue; }
      if (L.link == null && !L.it.rec?.ws && AI.building(L.it.title, G.lat)) { out.push({ L, why: "bino qatlami, yer maydoniga qo'shilmaydi" }); continue; }
      const sig = sigOf(L); let c = scans.get(L.it);
      if (c?.sig !== sig) {
        status = `${L.it.title}: o'qilmoqda`;
        const S = L.it.lt ? await scanLite(L) : await scanFeats(L, L.srcs.flatMap(s => s.getFeatures()), L.it.rec?.ws ? def : null);
        if (!S) return null; // hisob paytida filtr o'zgardi — boshidan
        scans.set(L.it, c = { sig, S });
      }
      c.S.L = L;
      if (!c.S.n) { out.push({ L, why: c.S.other ? `poligon yo'q (${c.S.other} ta nuqta/chiziq)` : "obyekt yo'q" }); continue; }
      use.push(c.S);
    }
    const mine = (G.polyApi?.polys() || []).filter(f => f.get(PARENT) == null);
    if (mine.length) use.unshift(await scanFeats(null, mine, def));

    // Takrorlar: ishonchliroq toifa oldin yoziladi, keyin kelgan aynan shu uchastka sanalmaydi
    const N = use.reduce((s, S) => s + S.n, 0), size = 1 << Math.max(8, Math.ceil(Math.log2(N * 1.5 + 1))), mask = size - 1;
    const head = new Int32Array(size).fill(-1), next = new Int32Array(N), kx = new Int32Array(N), ky = new Int32Array(N), ka = new Float32Array(N);
    const C = 200, H = 50, slot = (cx, cy) => (Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663)) & mask; // santimetr: 2 m katak, 0,5 m farq
    let kn = 0, dup = 0, dupA = 0, done = 0;
    const same = (x, y, a) => {
      const x0 = Math.floor((x - H) / C), x1 = Math.floor((x + H) / C), y0 = Math.floor((y - H) / C), y1 = Math.floor((y + H) / C);
      for (let cx = x0; cx <= x1; cx++) for (let cy = y0; cy <= y1; cy++)
        for (let k = head[slot(cx, cy)]; k >= 0; k = next[k]) if (Math.abs(kx[k] - x) <= H && Math.abs(ky[k] - y) <= H && Math.abs(ka[k] - a) <= 0.02 * Math.max(a, ka[k])) return true;
      return false;
    };
    status = "jamlanmoqda";
    for (const S of use) { S.keep = new Uint8Array(S.n); S.dup = 0; S.stat = new Map(); S.link = S.L?.link != null && TOIFA[S.L.link] ? +S.L.link : null; }
    for (let p = 0; p < 4; p++) for (const S of use) {
      const by = new Map();
      for (let j = 0; j < S.n; j++) {
        if (!(j & 1023) && tired()) { await rest(); progress(done, N); }
        const linked = S.link != null && S.lv[j] > 0;
        if ((linked ? 0 : S.lv[j]) !== p) continue;
        done++;
        const x = S.x[j], y = S.y[j], a = S.a[j];
        if (same(x, y, a)) { dup++; dupA += a; S.dup++; continue; }
        const h = slot(Math.floor(x / C), Math.floor(y / C)); kx[kn] = x; ky[kn] = y; ka[kn] = a; next[kn] = head[h]; head[h] = kn++;
        S.keep[j] = 1;
        const t = linked ? S.link : S.t[j], gk = t * 2 + (linked ? 1 : 0);
        let g = by.get(gk); if (!g) by.set(gk, g = { t, linked, n: 0, a: 0, e: ol.extent.createEmpty() });
        g.n++; g.a += a; const r = Math.sqrt(a); ol.extent.extend(g.e, [x / 100 - r, y / 100 - r, x / 100 + r, y / 100 + r]);
        if (!linked && S.lv[j] > 0) { const v = S.v[j], q = S.stat.get(v) || { n: 0, a: 0 }; q.n++; q.a += a; S.stat.set(v, q); }
      }
      for (const g of by.values()) {
        R[g.t].n += g.n; R[g.t].a += g.a;
        R[g.t].src.push({ kind: S.L ? "layer" : "poly", title: S.L ? S.L.it.title : "Chizilgan poligonlar", sec: S.L?.sec.title, how: g.linked ? "link" : ["own", "col", "name", "none"][p], n: g.n, a: g.a, e: g.e, L: S.L, S });
      }
    }
    for (const S of use) if (S.L && S.dup === S.n) out.push({ L: S.L, why: "hammasi boshqa qatlamlarda bor (takror)" });
    return { R, use, out, ras: [...ras.values()], dup, dupA, total: R.reduce((s, r) => s + r.a, 0) };
  }

  /* ---------- Yangilanish navbati: o'zgarish bo'lsa bir marta, hisob ketayotgan bo'lsa tugagach yana ---------- */
  let last = null, status = "", busy = false, again = false, lastSig = null, drawRev = 0, shown = 0;
  function progress(k, n) {
    const now = performance.now(); if (now - shown < 300) return; shown = now;
    const el = wrap.querySelector(".rp-busy"); if (el) el.textContent = `${status}… ${n ? Math.floor(k / n * 100) + "%" : ""}`;
  }
  const allSig = () => JSON.stringify([drawRev, G.toifaDefault(), layers().map(L => [L.key, L.it.title, L.link ?? null, L.raster || sigOf(L)])]);
  async function run() {
    if (busy) { again = true; return; }
    const sig = allSig(); if (sig === lastSig) return;
    busy = true; status = "hisoblanmoqda"; render();
    try {
      const C = await build();
      if (C) { last = C; lastSig = sig; } else again = true;
    } catch (e) { console.error(e); lastSig = sig; G.toast("Yer hisoboti hisoblanmadi: " + esc(e.message), true); }
    busy = false; render();
    if (again) { again = false; later(); }
  }

  /* ---------- Panel ---------- */
  const wrap = document.createElement("div");
  wrap.id = "repPanel";
  ($("polyPanel") || $("layerTree")).after(wrap);
  const CARET = '<svg class="g-caret" viewBox="0 0 24 24" width="18" height="18"><path d="m7 9 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const IZOOM = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M10 3a7 7 0 1 0 4.2 12.6l5.1 5.1 1.4-1.4-5.1-5.1A7 7 0 0 0 10 3Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" fill="currentColor"/></svg>';
  const IEDIT = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
  const HOW = { own: "obyekt xossasi", link: "qo'lda berilgan", col: "ustun bo'yicha", name: "qatlam nomi yoki guruhi bo'yicha", none: "toifa ustuni yo'q yoki tushunarsiz" };
  const num = n => n.toLocaleString("ru-RU");
  const colsOf = (s, i) => [...new Set([...s.S.stat.keys()].map(v => s.S.vals[v]).filter(v => v.col && v.t === i).map(v => v.col))].join(", ");
  const howOf = (s, i) => s.kind === "poly" ? "" : s.how === "col" ? `${colsOf(s, i)} ustuni bo'yicha` : HOW[s.how];
  const editBtn = (L, cls = "") => `<button type="button" class="rp-e ${cls}" data-ract="link" data-key="${esc(L.key)}" title="Qatlam toifasini o'zgartirish" aria-label="${esc(L.it.title)}: toifasini o'zgartirish">${IEDIT}</button>`;

  function srcRow(s, i, k) {
    const how = howOf(s, i), v = s.kind === "raster" ? "rastr" : `${num(s.n)} ta · ${fmtA(s.a)}`;
    return `<div class="rp-src" data-i="${i}" data-k="${k}">
      <span class="rp-st" title="${esc([s.title, s.sec, how].filter(Boolean).join(" · "))}">${esc(s.title)}<small>${esc([v, s.how === "col" ? "" : how].filter(Boolean).join(" · "))}</small></span>
      <button type="button" data-ract="zoom" title="Xaritada ko'rsatish" aria-label="Xaritada ko'rsatish">${IZOOM}</button>${s.L ? editBtn(s.L) : ""}</div>`;
  }
  function outRows(C) {
    const n = C.out.length + C.ras.reduce((s, r) => s + r.Ls.length, 0);
    if (!n && !C.dup) return "";
    const isOpen = open.has("out");
    return `<div class="rp-t rp-out ${isOpen ? "" : "collapsed"}" style="--tc:transparent">
      <button type="button" class="rp-h" data-ract="open" data-i="out" aria-expanded="${isOpen}">${CARET}<span class="rp-n">Hisobga kirmaganlar</span><span class="rp-v"><small>${n ? num(n) + " qatlam" : ""}${n && C.dup ? ", " : ""}${C.dup ? "takrorlar" : ""}</small></span></button>
      ${isOpen ? `<div class="rp-body">${C.dup ? `<div class="rp-src"><span class="rp-st">Takror uchastkalar<small>${num(C.dup)} ta · ${fmtA(C.dupA)} · bir marta sanaldi</small></span></div>` : ""}
        ${C.ras.map(r => `<div class="rp-src"><span class="rp-st">${esc(r.sec.title)}<small>${num(r.Ls.length)} ta surat · toifa ma'lumoti yo'q</small></span></div>`).join("")}
        ${C.out.map(o => `<div class="rp-src"><span class="rp-st" title="${esc(o.L.it.title)} · ${esc(o.why)}">${esc(o.L.it.title)}<small>${esc(o.why)}</small></span>${editBtn(o.L)}</div>`).join("")}</div>` : ""}</div>`;
  }
  function render() {
    const C = last || { R: CAT.map(() => ({ n: 0, a: 0, src: [] })), out: [], ras: [], dup: 0, total: 0 };
    const rows = C.R.map((r, i) => {
      if (i === NONE && !r.n) return "";
      const t = CAT[i], isOpen = open.has(String(i)), pct = C.total ? r.a / C.total * 100 : 0;
      const body = isOpen ? `<div class="rp-body">${r.src.length ? r.src.map((s, k) => srcRow(s, i, k)).join("") : `<p class="hint">Bu toifada ma'lumot yo'q.</p>`}</div>` : "";
      return `<div class="rp-t ${isOpen ? "" : "collapsed"}" style="--tc:${t.color}">
        <button type="button" class="rp-h" data-ract="open" data-i="${i}" aria-expanded="${isOpen}" title="${esc(t.name)}${r.n ? `: ${num(r.n)} ta obyekt, ${fmtA(r.a)}${C.total ? `, ${pct.toFixed(1)} %` : ""}` : ""}">${CARET}<i></i><span class="rp-n">${i === NONE ? "" : i + 1 + ". "}${esc(t.short)}</span>
          <span class="rp-v">${r.n ? `${fmtA(r.a)} <small>· ${num(r.n)}</small>` : "<small>—</small>"}</span></button>${body}</div>`;
    }).join("");
    wrap.innerHTML = `<div class="group ${collapsed ? "collapsed" : ""}">
      <div class="g-head" data-ract="toggle" role="button" tabindex="0" aria-expanded="${!collapsed}">${CARET}
        <span class="g-icon" style="background:#2e7d32">YH</span><span class="g-title">Yer hisoboti</span><span class="g-count">${C.total ? fmtA(C.total) : busy ? "…" : ""}</span>
        <button class="g-up rp-xl" data-ract="xlsx" title="Yer hisobotini Excel'ga yuklab olish" aria-label="Excel'ga yuklab olish"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 3v11m0 0-4-4m4 4 4-4M4 17v3h16v-3" fill="none" stroke="currentColor" stroke-width="2"/></svg></button></div>
      <div class="g-body">
        ${busy ? `<p class="hint rp-busy" role="status">${esc(status)}…</p>` : ""}
        <div class="rp-list">${rows}</div>
        <div class="rp-tot"><span>Jami</span><b>${fmtA(C.total)}</b></div>
        ${outRows(C)}
      </div></div>`;
  }

  const items = () => [{ value: "auto", label: "Avtomatik aniqlansin" }, ...TOIFA.map((t, i) => ({ value: String(i), label: `${i + 1}. ${t.name}` })), { value: "x", label: "Hisobga olinmasin", cls: "off" }];
  function zoomTo(s) {
    const L = s.L, ext = s.e || L?.it.extent;
    if (!ext || ol.extent.isEmpty(ext) || !isFinite(ext[0])) return G.toast("Ko'rsatadigan obyekt yo'q.");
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
    if (a === "zoom" && row && last) return zoomTo(last.R[+row.dataset.i].src[+row.dataset.k]);
    if (a === "link") {
      if (!canDraw()) return G.toast("Qatlam toifasini faqat Tahrirlovchi yoki Administrator o'zgartiradi.", true);
      const key = t.dataset.key;
      return G.openDd(t, items(), links[key] ?? "auto", v => { if (v === "auto") delete links[key]; else links[key] = v === "x" ? v : +v; store.set("repLayers", links); run(); });
    }
  });
  wrap.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && e.target.dataset.ract === "toggle") { e.preventDefault(); e.target.click(); } });

  async function exportXlsx() {
    const C = last;
    if (!C || busy) return G.toast("Hisobot hali hisoblanmoqda. Tugagach qayta bosing.");
    const ga = a => +(a / 1e4).toFixed(4), m2 = a => +a.toFixed(2), no = i => i === NONE ? "" : i + 1;
    try {
      if (!window.XLSX) { G.toast("Excel moduli yuklanmoqda…"); await G.loadScript("lib/vendor/xlsx-0.20.3.full.min.js"); }
      const d = new Date(), date = d.toLocaleDateString("uz-UZ");
      const s1 = [["Yer hisoboti (yer toifalari bo'yicha)"], [`Sana: ${date}`], [], ["№", "Yer toifasi", "Obyektlar soni", "Maydon, m²", "Maydon, ga", "Ulushi, %"]]
        .concat(C.R.map((r, i) => i === NONE && !r.n ? null : [no(i), CAT[i].name, r.n, m2(r.a), ga(r.a), C.total ? +(r.a / C.total * 100).toFixed(2) : 0]).filter(Boolean))
        .concat([["", "Jami", C.R.reduce((s, r) => s + r.n, 0), m2(C.total), ga(C.total), C.total ? 100 : 0]]);
      if (C.dup) s1.push([], ["", "Takror uchastkalar (bir marta sanaldi, jamiga qo'shilmagan)", C.dup, m2(C.dupA), ga(C.dupA)]);
      const s2 = [["Toifa №", "Yer toifasi", "Manba", "Guruh", "Qanday aniqlandi", "Obyektlar soni", "Maydon, m²", "Maydon, ga"]];
      C.R.forEach((r, i) => r.src.forEach(s => s2.push([no(i), CAT[i].name, s.title, s.sec || "Poligonlar", howOf(s, i), ...(s.kind === "raster" ? ["rastr", "", ""] : [s.n, m2(s.a), ga(s.a)])])));
      C.ras.forEach(r => s2.push(["", "Hisobga kirmagan", `${r.Ls.length} ta surat`, r.sec.title, "toifa ma'lumoti yo'q", "rastr", "", ""]));
      C.out.forEach(o => s2.push(["", "Hisobga kirmagan", o.L.it.title, o.L.sec.title, o.why, "", "", ""]));
      // Tekshirish uchun: fayldagi qaysi yozuv qaysi toifaga olingani
      const s4 = [["Qatlam", "Ustun", "Fayldagi yozuv", "Olingan toifa", "Obyektlar soni", "Maydon, ga"]];
      for (const S of C.use) if (S.L) [...S.stat].sort((a, b) => b[1].a - a[1].a).slice(0, 2000).forEach(([v, q]) => { const x = S.vals[v]; s4.push([S.L.it.title, x.col || "(qatlam nomi yoki guruhi)", x.text, CAT[x.t]?.name || CAT[NONE].name, q.n, ga(q.a)]); });
      const s3 = [["Toifa №", "Yer toifasi", "Manba", "Obyekt", "Maydon, m²", "Maydon, ga"]], MAX = 100000, all = C.R.reduce((s, r) => s + r.n, 0);
      for (const S of C.use) for (let j = 0; j < S.n && s3.length <= MAX; j++) {
        if (!S.keep[j]) continue;
        const f = S.fs?.[S.id[j]], t = S.link != null && S.lv[j] > 0 ? S.link : S.t[j];
        s3.push([no(t), CAT[t].name, S.L ? S.L.it.title : "Chizilgan poligonlar", !S.L ? "№" + f.get("№") : String(f ? f.get("Nomi") ?? f.get("name") ?? f.get("NAME") ?? f.getId() ?? S.id[j] + 1 : S.id[j] + 1), m2(S.a[j]), ga(S.a[j])]);
      }
      if (all > MAX) s3.push(["", `Obyektlar ${num(all)} ta. Bu varaqda birinchi ${num(MAX)} tasi; jamlanma varaqlarda hammasi hisoblangan.`]);
      const wb = XLSX.utils.book_new(), w1 = XLSX.utils.aoa_to_sheet(s1), w2 = XLSX.utils.aoa_to_sheet(s2), w3 = XLSX.utils.aoa_to_sheet(s3), w4 = XLSX.utils.aoa_to_sheet(s4);
      w1["!cols"] = [5, 70, 14, 16, 14, 10].map(w => ({ wch: w }));
      w2["!cols"] = [8, 50, 30, 28, 34, 14, 16, 14].map(w => ({ wch: w }));
      w3["!cols"] = [8, 50, 30, 24, 16, 14].map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, w1, "Yer hisoboti");
      XLSX.utils.book_append_sheet(wb, w2, "Manbalar");
      w4["!cols"] = [30, 26, 70, 50, 14, 14].map(w => ({ wch: w }));
      XLSX.utils.book_append_sheet(wb, w4, "Yozuvlar va toifalar");
      XLSX.utils.book_append_sheet(wb, w3, "Obyektlar");
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })), download: `yer_hisoboti_${stamp}.xlsx` });
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      G.toast("Yer hisoboti Excel'ga yuklab olindi");
    } catch (e) { console.error(e); G.toast("Eksport xatosi: " + esc(e.message), true); }
  }

  // Yangilanish: chizmalar, qatlamlar ro'yxati, filtr yoki xizmatdan kelgan obyektlar o'zgarsa (o'zgarmagan bo'lsa run() hech narsa qilmaydi)
  let rt = null;
  const later = () => { clearTimeout(rt); rt = setTimeout(run, 250); };
  const drawn = () => { drawRev++; later(); };
  G.draw.src.on("change", drawn);
  new MutationObserver(later).observe($("layerTree"), { childList: true });
  map.on("loadend", () => { if (G.sections.some(s => s.items.some(i => i.wfs))) later(); });
  G.repRender = drawn;
  render(); later();
}
