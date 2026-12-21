/* "Poligonlar" bo'limi (chap panel): chizilgan poligonlar ro'yxati, ma'lumotlari, burilish nuqtalari
   va belgilanganlarni .kml / .shp / Excel ko'rinishida eksport qilish. */
{
  const G = window.geoportal, map = G.map, $ = id => document.getElementById(id), esc = G.esc;
  const D = G.draw, src = D.src;
  const PALETTE = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#16a5a5", "#f032e6", "#9a6324", "#2f8f00", "#d4a017", "#0082c8", "#e0115f", "#7a5af8", "#ff6f3c"];

  const store = { get(k, d) { try { return JSON.parse(localStorage.getItem("gp_" + k)) ?? d; } catch { return d; } },
                  set(k, v) { try { localStorage.setItem("gp_" + k, JSON.stringify(v)); } catch {} } };
  let colorMode = store.get("polyColor", null); // {mode:"random"|"single", color}
  const open = new Set(store.get("polyOpen", []).map(String)), openPts = new Set(), checked = new Set();
  let collapsed = store.get("polyCollapsed", false);

  // Tartib: asosiy poligon, keyin uning binolari (№42, №42/001, №42/002, №43 …)
  const PARENT = "Asosiy poligon", SUB = "Bino №";
  const key = f => f.get(PARENT) != null ? [+f.get(PARENT), +f.get(SUB) || 0] : [+f.get("№") || 0, 0];
  const cmp = (a, b) => { const x = key(a), y = key(b); return x[0] - y[0] || x[1] - y[1]; };
  const polys = () => src.getFeatures().filter(f => f.getGeometry().getType() === "Polygon" && f.get("Turi") !== "Matn").sort(cmp);
  const nextNum = () => Math.max(0, ...polys().map(f => typeof f.get("№") === "number" ? f.get("№") : 0)) + 1;

  /* ---------- Rang rejimi: birinchi poligonda bir marta so'raladi ---------- */
  const POLY_TOOLS = ["polygon", "rect", "square", "ngon", "circle"];
  function askColor() {
    return new Promise(done => {
      const box = document.createElement("div");
      box.className = "modal";
      box.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="pcT">
        <h3 id="pcT">Poligonlar rangi</h3>
        <p>Bir nechta poligon chizilganda qaysi rangda bo'lsin? Tanlov eslab qolinadi, keyin "Poligonlar" bo'limidan o'zgartirish mumkin.</p>
        <label class="pc-opt"><input type="radio" name="pcm" value="random" checked> Har biri tasodifiy (har xil) rangda</label>
        <label class="pc-opt"><input type="radio" name="pcm" value="single"> Hammasi bir xil rangda <input type="color" id="pcColor" value="${colorMode?.color || "#e0115f"}" aria-label="Rang"></label>
        <div class="modal-actions"><button class="btn" type="button" id="pcOk">Tasdiqlash</button></div></div>`;
      document.body.appendChild(box);
      if (colorMode?.mode === "single") box.querySelector('[value="single"]').checked = true;
      box.querySelector("#pcColor").addEventListener("input", () => { box.querySelector('[value="single"]').checked = true; });
      box.querySelector("#pcOk").focus();
      box.querySelector("#pcOk").onclick = () => {
        colorMode = { mode: box.querySelector("[name=pcm]:checked").value, color: box.querySelector("#pcColor").value };
        store.set("polyColor", colorMode); box.remove(); done(colorMode);
      };
    });
  }
  // Poligon asbobi birinchi marta bosilganda — avval rang so'raladi
  $("drawbar").addEventListener("click", async e => {
    const b = e.target.closest("[data-tool]");
    if (!b || !POLY_TOOLS.includes(b.dataset.tool) || colorMode || b.getAttribute("aria-pressed") === "true") return;
    e.stopPropagation();
    await askColor();
    b.click();
  }, true);
  const pickColor = n => colorMode?.mode === "single" ? colorMode.color : PALETTE[(n - 1) % PALETTE.length];

  // Boshqa (kattaroq) poligon ichida chizilgan poligon qizg'ish rangda bo'ladi
  // va o'sha poligonga bo'limcha (bino) sifatida biriktiriladi: №42/001, №42/002 …
  const INNER = "#e53935";
  const contains = (q, f) => {
    const g = f.getGeometry(), pts = g.getCoordinates()[0].slice(0, -1);
    return q !== f && Math.abs(q.getGeometry().getArea()) > Math.abs(g.getArea()) && ol.extent.containsExtent(q.getGeometry().getExtent(), g.getExtent())
      && pts.filter(c => q.getGeometry().intersectsCoordinate(c)).length >= Math.ceil(pts.length * 0.9);
  };
  // Eng kichik o'rab turgan asosiy (o'zi bino bo'lmagan) poligon
  const findParent = f => polys().filter(q => q.get(PARENT) == null && typeof q.get("№") === "number" && contains(q, f))
    .sort((a, b) => Math.abs(a.getGeometry().getArea()) - Math.abs(b.getGeometry().getArea()))[0] || null;
  const isInner = f => f.get(PARENT) != null || !!findParent(f);
  function attach(f, p) {
    const pn = p.get("№"), k = Math.max(0, ...polys().filter(q => q !== f && q.get(PARENT) === pn).map(q => +q.get(SUB) || 0)) + 1;
    f.set(PARENT, pn, true); f.set(SUB, k, true); f.set("№", `${pn}/${String(k).padStart(3, "0")}`, true);
    if (!f.get("__ic")) { f.set("__color", INNER, true); f.unset("__stroke", true); f.unset("__fill", true); f.set("__ic", 1, true); }
    D.relabel(f);
  }
  // draw.js yangi poligon tugaganda chaqiradi
  G.polyHook = f => {
    const p = findParent(f);
    if (p) attach(f, p);
    else { const n = nextNum(); f.set("№", n, true); f.set("__color", pickColor(n), true); setTimeout(() => G.topoCheck?.(f, true), 0); }
    lookup(f);
  };

  /* ---------- Hudud aniqlash (viloyat, tuman, MFY) ---------- */
  const pending = new Set();
  async function lookup(f) {
    if (pending.has(f)) return;
    pending.add(f);
    try {
      const r = await G.adminLookup(f.getGeometry().getInteriorPoint().getCoordinates().slice(0, 2));
      f.setProperties({ Viloyat: r.viloyat || "—", Tuman: r.tuman || "—", MFY: r.mfy || "—" }, true);
    } finally { pending.delete(f); D.save(false); }
  }
  // Raqami yoki hududi yo'q poligonlar (masalan, faylidan ochilganlar) uchun
  function ensureMeta() {
    let n = nextNum(), changed = false;
    for (const f of polys()) {
      // Bino: boshqa poligon ichidagi poligon — o'sha poligonga bo'limcha bo'ladi (№42/001) va bir marta avtomatik qizg'ish
      if (f.get(PARENT) == null) { const p = findParent(f); if (p) { attach(f, p); changed = true; } }
      if (!f.get("№")) { f.set("№", n, true); if (!f.get("__color")) f.set("__color", pickColor(n), true); D.relabel(f); n++; changed = true; }
      if (!f.get("Viloyat") && !pending.has(f)) lookup(f);
      // Avval kirillcha saqlangan tuman nomlari lotinga
      for (const k of ["Viloyat", "Tuman", "MFY"]) { const v = f.get(k), l = G.lat?.(v); if (v && l !== v) { f.set(k, l, true); changed = true; } }
    }
    if (changed) D.save(false);
  }

  /* ---------- Burilish nuqtalari ---------- */
  function vertices(f, info) {
    const ring = f.getGeometry().getCoordinates()[0].slice(0, -1);
    return ring.map(c => { const ll = ol.proj.toLonLat(c); const [x, y] = G.toXY(ll, info); return { x, y, ll }; });
  }
  const infoFor = fs => G.xyInfo(ol.proj.toLonLat(ol.extent.getCenter(fs.length ? fs.reduce((e, f) => ol.extent.extend(e, f.getGeometry().getExtent()), ol.extent.createEmpty()) : map.getView().calculateExtent())));

  /* ---------- Panel ---------- */
  const wrap = document.createElement("div");
  wrap.id = "polyPanel";
  $("layerTree").after(wrap);
  const CARET = '<svg class="g-caret" viewBox="0 0 24 24" width="18" height="18"><path d="m7 9 5 5 5-5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const IZOOM = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M10 3a7 7 0 1 0 4.2 12.6l5.1 5.1 1.4-1.4-5.1-5.1A7 7 0 0 0 10 3Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" fill="currentColor"/></svg>';
  const IPAL = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M12 3a9 9 0 0 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1.1-.9-1.4-.9-2.3 0-.8.6-1.3 1.5-1.3H17a4 4 0 0 0 4-4c0-4.9-4-8.7-9-8.7Z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="7.5" cy="11" r="1.5" fill="#e6194b"/><circle cx="10" cy="7" r="1.5" fill="#3cb44b"/><circle cx="14.5" cy="7" r="1.5" fill="#4363d8"/><circle cx="17" cy="11" r="1.5" fill="#f58231"/></svg>';
  const IDEL = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M9 3h6l1 2h4v2H4V5h4l1-2Zm-3 6h12l-1 12H7L6 9Z" fill="currentColor"/></svg>';

  // Maydon (m²) va qurilish ko'rsatkichlari
  const areaM2 = f => Math.abs(ol.sphere.getArea(f.getGeometry()));
  const fmtA = m => m >= 1e4 ? `${(m / 1e4).toFixed(4)} ga` : `${m.toFixed(2)} m²`;
  function bStat(f, list) {
    if (f.get(PARENT) != null) return null;
    const ch = (list || polys()).filter(c => c.get(PARENT) != null && +c.get(PARENT) === +f.get("№"));
    const b = ch.reduce((s, c) => s + areaM2(c), 0), a = areaM2(f);
    return { n: ch.length, area: b, pct: a ? b / a * 100 : 0 };
  }
  G.polyBStat = bStat;

  // Yer toifalari (O'zbekiston Respublikasi Yer kodeksi, 8-modda)
  const TK = "Yer toifasi";
  const TOIFA = [
    { name: "Qishloq xo'jaligiga mo'ljallangan yerlar", short: "Qishloq xo'jaligi", color: "#d4a017" },
    { name: "Aholi punktlarining yerlari", short: "Aholi punktlari", color: "#ef6c00" },
    { name: "Sanoat, transport, aloqa, mudofaa va boshqa maqsadlarga mo'ljallangan yerlar", short: "Sanoat, transport, aloqa, mudofaa", color: "#7b5cc4" },
    { name: "Tabiatni muhofaza qilish, sog'lomlashtirish, rekreatsiya maqsadlariga mo'ljallangan yerlar", short: "Tabiatni muhofaza, rekreatsiya", color: "#43a047" },
    { name: "Tarixiy-madaniy ahamiyatga molik yerlar", short: "Tarixiy-madaniy", color: "#8d5524" },
    { name: "O'rmon fondi yerlari", short: "O'rmon fondi", color: "#1b5e20" },
    { name: "Suv fondi yerlari", short: "Suv fondi", color: "#1e88e5" },
    { name: "Zaxira yerlar", short: "Zaxira", color: "#9e9e9e" }];
  G.TOIFA = TOIFA;
  const tIdx = name => TOIFA.findIndex(t => t.name === name);
  const parentOf = (f, list) => f.get(PARENT) == null ? null : (list || polys()).find(p => p.get(PARENT) == null && +p.get("№") === +f.get(PARENT));
  // Toifa berilmagan chizmalar standart toifada hisoblanadi (Yer hisoboti bo'limida o'zgartiriladi; boshlang'ich — aholi punktlari)
  const defToifa = () => { const i = store.get("defToifa", 1); return TOIFA[i]?.name || ""; };
  G.toifaDefault = () => store.get("defToifa", 1);
  const toifaOf = (f, list) => f.get(TK) || parentOf(f, list)?.get(TK) || defToifa();
  G.polyToifaOf = f => toifaOf(f);
  const toifaItems = cur => [...TOIFA.map((t, i) => ({ value: String(i), label: `${i + 1}. ${t.name}` })), { value: "-", label: "Standart toifa (Yer hisoboti sozlamasi)", cls: "off" }];
  // Toifa berish: faqat asosiy poligonlarga (binolar asosiy poligon toifasida), rang toifa rangiga
  function setToifa(fs, v) {
    if (!document.body.classList.contains("can-draw")) return G.toast("Toifa berish faqat Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    const list = polys(), mains = [...new Set(fs.map(f => f.get(PARENT) == null ? f : parentOf(f, list)).filter(Boolean))];
    if (!mains.length) return;
    const t = TOIFA[+v];
    mains.forEach(f => { if (t) { f.set(TK, t.name, true); f.set("__color", t.color, true); f.unset("__stroke", true); f.unset("__fill", true); } else f.unset(TK, true); });
    D.layer.changed(); D.save();
    G.toast(t ? `${mains.length} ta poligon: ${t.short}` : `${mains.length} ta poligon standart toifaga qaytarildi`);
  }
  G.polySetToifa = setToifa;
  let tFilter = null;
  let query = "";
  const qText = (f, list) => ["№" + f.get("№"), f.get("№"), toifaOf(f, list), f.get("Nomi"), f.get("Kadastr raqami"), f.get("MFY"), f.get("Tuman"), f.get("Izoh")].filter(v => v != null && v !== "").join(" ").toLowerCase();
  function applyQuery() {
    const q = query.trim().toLowerCase(), items = wrap.querySelectorAll(".pl-item");
    let shown = 0;
    items.forEach(el => { const ok = (!q || q.split(/\s+/).every(w => el.dataset.q.includes(w))) && (tFilter == null || el.dataset.t === tFilter); el.hidden = !ok; if (ok) shown++; });
    const c = wrap.querySelector(".pl-qn"); if (c) c.textContent = q || tFilter != null ? `${shown}/${items.length}` : "";
  }

  function render() {
    const list = polys();
    for (const id of [...checked]) if (!list.some(f => ol.util.getUid(f) === id)) checked.delete(id);
    const info = infoFor(list);
    const allOn = list.length && list.every(f => checked.has(ol.util.getUid(f)));
    const rows = list.map(f => {
      const id = ol.util.getUid(f), n = f.get("№"), col = f.get("__stroke") || f.get("__color") || "#e0115f", fcol = f.get("__fill") || f.get("__color") || "#e0115f", isOpen = open.has(String(n)), child = f.get(PARENT) != null, tf = tIdx(toifaOf(f, list));
      let body = "";
      if (isOpen) {
        const v = vertices(f, info), ptsOpen = openPts.has(String(n));
        body = `<div class="pl-body"><table class="pl-t">
          <tr><td>${child ? "Bino raqami" : "Poligon raqami"}</td><td>№${n}${child ? ` (№${f.get(PARENT)} ichida)` : ""}</td></tr>
          <tr><td>Yer toifasi</td><td>${child ? esc(toifaOf(f, list) || "—") : `<button type="button" class="pl-tbtn" data-pact="toifa1" title="Yer toifasini tanlash">${tf >= 0 ? `<i style="background:${TOIFA[tf].color}"></i>` : ""}${esc(toifaOf(f, list) || "Tanlang…")}${f.get(TK) ? "" : " <small>(standart)</small>"}</button>`}</td></tr>
          <tr><td>Viloyat</td><td>${esc(f.get("Viloyat") ?? "aniqlanmoqda…")}</td></tr>
          <tr><td>Tuman</td><td>${esc(f.get("Tuman") ?? "aniqlanmoqda…")}</td></tr>
          <tr><td>MFY</td><td>${esc(f.get("MFY") ?? "aniqlanmoqda…")}</td></tr>
          <tr><td>Maydon</td><td>${esc(f.get("Maydon"))}</td></tr>${(() => { const b = bStat(f, list); return b && b.n ? `<tr><td>Binolar</td><td>${b.n} ta, ${fmtA(b.area)}</td></tr><tr><td>Qurilish zichligi</td><td>${b.pct.toFixed(1)} %</td></tr>` : ""; })()}
          <tr><td>Perimetr</td><td>${esc(f.get("Perimetr"))}</td></tr>
          <tr><td>Turi</td><td>${esc(f.get("Turi"))}</td></tr>${EXTRA.filter(k => f.get(k)).map(k => `<tr><td>${k}</td><td>${esc(f.get(k))}</td></tr>`).join("")}</table>
          <div class="pl-pts-h ${ptsOpen ? "" : "collapsed"}" data-pact="pts" data-n="${n}" role="button" tabindex="0" aria-expanded="${ptsOpen}">${CARET}Burilish nuqtalari (${v.length}) <span>${esc(info.name)}</span></div>
          ${ptsOpen ? `<div class="scroll"><table class="pl-xy"><tr><th>№</th><th>X</th><th>Y</th></tr>${v.map((p, i) => `<tr><td>${i + 1}</td><td>${p.x.toFixed(2)}</td><td>${p.y.toFixed(2)}</td></tr>`).join("")}</table></div>` : ""}
        </div>`;
      }
      return `<div class="pl-item ${isOpen ? "" : "collapsed"}${child ? " pl-child" : ""}" data-id="${id}" data-n="${n}" data-q="${esc(qText(f, list).toLowerCase())}" data-t="${tf}">
        <div class="pl-row">
          <input type="checkbox" data-pact="chk" ${checked.has(id) ? "checked" : ""} aria-label="№${n} ni belgilash">
          <button class="pl-open" data-pact="open" aria-expanded="${isOpen}">${CARET}<i class="swatch" style="border-color:${col};background:${D.rgba(fcol, Math.max(0.15, f.get("__fillOp") ?? 0.27))}"></i><b>№${n}</b>${tf >= 0 && !child ? `<em class="pl-tg" style="--tc:${TOIFA[tf].color}" title="${esc(TOIFA[tf].name)}">${tf + 1}</em>` : ""}<span>${esc(f.get("Maydon") || "")}</span></button>
          <div class="i-tools"><button data-pact="zoom" title="Poligonga yaqinlashish" aria-label="Yaqinlashish">${IZOOM}</button><button data-pact="del" title="O'chirish" aria-label="O'chirish">${IDEL}</button></div>
        </div>${body}</div>`;
    }).join("");
    const sel = list.filter(f => checked.has(ol.util.getUid(f))).length;
    const mains = list.filter(f => f.get(PARENT) == null), blds = list.filter(f => f.get(PARENT) != null);
    const mA = mains.reduce((s, f) => s + areaM2(f), 0), bA = blds.reduce((s, f) => s + areaM2(f), 0);
    const hadFocus = document.activeElement && document.activeElement.classList.contains("pl-q");
    const tStat = TOIFA.map((t, i) => { const fs = mains.filter(f => toifaOf(f, list) === t.name); return { i, n: fs.length, a: fs.reduce((s, f) => s + areaM2(f), 0) }; }).filter(x => x.n);
    const noT = mains.filter(f => tIdx(toifaOf(f, list)) < 0);
    if (tFilter != null && tFilter !== "-1" && !tStat.some(x => String(x.i) === tFilter)) tFilter = null;
    const chips = tStat.length ? `<div class="pl-tf" role="group" aria-label="Yer toifasi bo'yicha saralash">${tStat.map(x => `<button type="button" data-pact="tf" data-t="${x.i}" aria-pressed="${tFilter === String(x.i)}" style="--tc:${TOIFA[x.i].color}" title="${esc(TOIFA[x.i].name)}: ${x.n} ta, ${fmtA(x.a)}"><i></i>${esc(TOIFA[x.i].short.split(",")[0])} <b>${x.n}</b></button>`).join("")}${noT.length ? `<button type="button" data-pact="tf" data-t="-1" aria-pressed="${tFilter === "-1"}" style="--tc:transparent" title="Toifa berilmagan poligonlar"><i></i>Toifasiz <b>${noT.length}</b></button>` : ""}</div>` : "";
    const summary = chips + `<div class="pl-sum" title="Binolar maydoni asosiy poligonlar maydoniga nisbatan — qurilish zichligi"><span><b>${mains.length}</b> poligon · ${fmtA(mA)}</span>${blds.length ? `<span><b>${blds.length}</b> bino · ${fmtA(bA)}${mA ? ` · zichlik ${(bA / mA * 100).toFixed(1)} %` : ""}</span>` : ""}</div>`;
    wrap.innerHTML = `<div class="group ${collapsed ? "collapsed" : ""}">
      <div class="g-head" data-pact="toggle" role="button" tabindex="0" aria-expanded="${!collapsed}">${CARET}
        <span class="g-icon" style="background:#7a5af8">PL</span><span class="g-title">Poligonlar</span><span class="g-count">${list.length || ""}</span>
        <button class="g-up" data-pact="color" title="Rang rejimi" aria-label="Rang rejimi"><svg viewBox="0 0 24 24" width="16" height="16"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8" cy="10" r="1.6" fill="#e6194b"/><circle cx="12" cy="7.5" r="1.6" fill="#3cb44b"/><circle cx="16" cy="10" r="1.6" fill="#4363d8"/></svg></button></div>
      <div class="g-body">
        ${list.length ? `<div class="pl-bar">
          <label class="h-chk"><input type="checkbox" data-pact="all" ${allOn ? "checked" : ""}> Hammasi</label>
          <span class="pl-sel">${sel ? `${sel} ta belgilangan` : "belgilanmasa — hammasi"}</span>
          <span class="pl-acts"><button class="pl-ic pl-topo" data-pact="topo" title="Topologiya: ustma-ust tushgan poligonlarni tekshirish (dopusk 1%)" aria-label="Topologiyani tekshirish"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="11" height="11"/><rect x="10" y="10" width="11" height="11"/><path d="M10 10h4v4h-4z" fill="currentColor" stroke="none"/></svg></button><button class="pl-ic pl-toifa" data-pact="toifa" title="Yer toifasi: ${sel ? "belgilanganlarga" : "avval poligonlarni belgilang"}" aria-label="Yer toifasini berish"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 7l9-4 9 4-9 4-9-4Z"/><path d="M3 12l9 4 9-4M3 17l9 4 9-4"/></svg></button><button class="pl-ic pl-col" data-pact="recolor" title="Rang va shaffoflik: ${sel ? "belgilanganlar" : "hammasi"}" aria-label="Poligonlar rangi">${IPAL}</button>
          ${sel ? `<button class="pl-ic pl-del" data-pact="delsel" title="Belgilangan ${sel} ta poligonni o'chirish" aria-label="Belgilangan ${sel} ta poligonni o'chirish">${IDEL}<b>${sel}</b></button>` : ""}</span></div>
          <div class="pl-exp"><button data-pact="kml">.kml</button><button data-pact="shp">.shp</button><button data-pact="xlsx">Excel</button></div>
          ${summary}
          ${list.length > 1 ? `<div class="pl-search"><svg viewBox="0 0 24 24" width="14" height="14"><path d="M10 3a7 7 0 1 0 4.2 12.6l5.1 5.1 1.4-1.4-5.1-5.1A7 7 0 0 0 10 3Zm0 2a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" fill="currentColor"/></svg><input class="pl-q" type="search" placeholder="Qidirish: №, MFY, nomi, kadastr raqami" value="${esc(query)}" aria-label="Poligonlarni qidirish"><span class="pl-qn"></span></div>` : ""}
          <div class="pl-list">${rows}</div>`
        : `<p class="hint">Poligon chizish uchun o'ngdagi poligon, to'rtburchak, kvadrat yoki doira asbobini tanlang.</p>`}
      </div></div>`;
    applyQuery();
    G.repRender && setTimeout(G.repRender, 0);
    if (hadFocus) { const i = wrap.querySelector(".pl-q"); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }
  }

  wrap.addEventListener("input", e => { if (e.target.classList.contains("pl-q")) { query = e.target.value; applyQuery(); } });
  wrap.addEventListener("click", e => {
    const t = e.target.closest("[data-pact]"); if (!t) return;
    const a = t.dataset.pact, item = t.closest(".pl-item"), f = item && polys().find(x => ol.util.getUid(x) === item.dataset.id);
    if (a === "toggle") { collapsed = !collapsed; store.set("polyCollapsed", collapsed); return render(); }
    if (a === "color") { e.stopPropagation(); return askColor().then(() => G.dialog({ title: "Rang", text: "Mavjud poligonlarga ham yangi rang qo'llansinmi?", ok: "Ha, qo'llash", cancel: "Yo'q" })).then(yes => { if (yes) { polys().forEach(p => { p.set("__color", p.get(PARENT) != null ? INNER : pickColor(p.get("№")), true); p.unset("__stroke", true); p.unset("__fill", true); }); D.layer.changed(); D.save(); } }); }
    if (a === "open") { const n = item.dataset.n; open.has(n) ? open.delete(n) : open.add(n); store.set("polyOpen", [...open]); return render(); }
    if (a === "pts") { const n = t.dataset.n; openPts.has(n) ? openPts.delete(n) : openPts.add(n); return render(); }
    if (a === "zoom" && f) return map.getView().fit(f.getGeometry().getExtent(), { padding: [60, 60, 60, 60], maxZoom: 19, duration: 400 });
    if (a === "del" && f && !document.body.classList.contains("can-draw")) return G.toast("Poligonni o'chirish faqat Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    if (a === "del" && f) { G.dialog({ title: "Poligonni o'chirish", text: `№${f.get("№")} poligon o'chirilsinmi?`, ok: "O'chirish", danger: true }).then(yes => { if (yes) { src.removeFeature(f); D.save(); } }); return; }
    if (a === "delsel") return delChecked(true);
    if (a === "recolor") return recolorMenu(t);
    if (a === "topo") return G.topoAll?.();
    if (a === "toifa") { const fs = polys().filter(p => checked.has(ol.util.getUid(p))); if (!fs.length) return G.toast("Avval ro'yxatda poligonlarni belgilang (✓), keyin toifani tanlang."); return G.openDd(t, toifaItems(), null, v => setToifa(fs, v === "-" ? -1 : v)); }
    if (a === "toifa1" && f) return G.openDd(t, toifaItems(), String(tIdx(f.get(TK))), v => setToifa([f], v === "-" ? -1 : v));
    if (a === "tf") { tFilter = tFilter === t.dataset.t ? null : t.dataset.t; return render(); }
    if (a === "kml" || a === "shp" || a === "xlsx") return exportSel(a);
  });
  wrap.addEventListener("change", e => {
    const t = e.target, a = t.dataset.pact;
    if (a === "chk") { const id = t.closest(".pl-item").dataset.id; t.checked ? checked.add(id) : checked.delete(id); render(); }
    if (a === "all") { const vis = new Set([...wrap.querySelectorAll(".pl-item:not([hidden])")].map(el => el.dataset.id)); polys().filter(f => vis.has(ol.util.getUid(f))).forEach(f => t.checked ? checked.add(ol.util.getUid(f)) : checked.delete(ol.util.getUid(f))); render(); }
  });
  wrap.addEventListener("keydown", e => { if ((e.key === "Enter" || e.key === " ") && /toggle|pts/.test(e.target.dataset.pact)) { e.preventDefault(); e.target.click(); } });

  // Ro'yxatda belgilanganlarni o'chirish (tugma yoki Delete tugmasi)
  function delChecked(ask) {
    if (!document.body.classList.contains("can-draw")) return G.toast("Poligonni o'chirish faqat Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    const fs = polys().filter(p => checked.has(ol.util.getUid(p)));
    if (!fs.length) return;
    const go = () => { fs.forEach(p => { src.removeFeature(p); checked.delete(ol.util.getUid(p)); }); D.save(); G.toast(`${fs.length} ta poligon o'chirildi. Qaytarish: Ctrl+Z`); };
    if (!ask) return go();
    G.dialog({ title: "Poligonlarni o'chirish", text: `Belgilangan ${fs.length} ta poligon o'chirilsinmi? Ctrl+Z bilan qaytarish mumkin.`, ok: `O'chirish (${fs.length})`, danger: true }).then(yes => yes && go());
  }
  G.polyDeleteChecked = () => delChecked(false);
  G.polyApi = { polys, checked, render: () => render(), PARENT };

  // Belgilangan (bo'lmasa hamma) poligonlar rangi: bir xil, tasodifiy yoki palitra tartibida
  const randColor = () => { const h = Math.random() * 360, s = 0.65 + Math.random() * 0.3, l = 0.42 + Math.random() * 0.14;
    const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l), f = n => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return "#" + [f(0), f(8), f(4)].map(v => v.toString(16).padStart(2, "0")).join(""); };
  function recolor(fs, fn) {
    fs.forEach((f, i) => { f.set("__color", fn(f, i), true); f.unset("__stroke", true); f.unset("__fill", true); });
    D.layer.changed(); D.save();
    G.toast(`${fs.length} ta poligon rangi o'zgartirildi. Qaytarish: Ctrl+Z`);
  }
  // Ixcham oyna: rang tanlash (ko'rinadigan), tasodifiy/palitra va zalivka shaffofligi
  const pop = document.createElement("div");
  pop.id = "plPop"; pop.hidden = true; pop.setAttribute("role", "dialog"); pop.setAttribute("aria-label", "Poligonlar rangi va shaffofligi");
  document.body.appendChild(pop);
  let popFs = [], popBtn = null, opT = null;
  const closePop = () => { pop.hidden = true; popBtn = null; };
  function recolorMenu(btn) {
    if (!document.body.classList.contains("can-draw")) return G.toast("Rangni o'zgartirish faqat Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    if (!pop.hidden && popBtn === btn) return closePop();
    const all = polys(); popFs = all.some(f => checked.has(ol.util.getUid(f))) ? all.filter(f => checked.has(ol.util.getUid(f))) : all;
    if (!popFs.length) return;
    const f0 = popFs[0], col = (f0.get("__stroke") || f0.get("__color") || "#e0115f").slice(0, 7), op = Math.round((f0.get("__fillOp") ?? 0.2) * 100);
    pop.innerHTML = `<div class="pp-h">${popFs.length === all.length ? `Hammasi · ${popFs.length} ta` : `Belgilangan · ${popFs.length} ta`}<button type="button" data-pp="x" aria-label="Yopish" title="Yopish">×</button></div>
      <div class="pp-r"><label>Rang <input type="color" value="${col}" data-pp="col"></label><button type="button" data-pp="one" class="pp-ok">Qo'llash</button></div>
      <div class="pp-r"><button type="button" data-pp="rand">Tasodifiy</button><button type="button" data-pp="pal">Palitra</button></div>
      <div class="pp-r"><button type="button" data-pp="inner" title="Boshqa poligon ichidagi poligonlarni qizg'ish rangga bo'yash"><i class="pp-dot"></i>Ichkilari qizg'ish</button></div>
      <div class="pp-r"><label class="pp-op">Zichlik <input type="range" min="0" max="100" step="5" value="${op}" data-pp="op"><output>${op}%</output></label></div>`;
    pop.hidden = false; popBtn = btn;
    const r = btn.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + "px";
    pop.style.top = (r.bottom + 6 + h > innerHeight - 8 ? Math.max(8, r.top - h - 6) : r.bottom + 6) + "px";
  }
  pop.addEventListener("click", e => {
    const a = e.target.closest("[data-pp]")?.dataset.pp;
    if (a === "x") return closePop();
    if (a === "rand") recolor(popFs, randColor);
    if (a === "pal") recolor(popFs, f => f.get(PARENT) != null ? INNER : PALETTE[((f.get("№") || 1) - 1) % PALETTE.length]);
    if (a === "inner") { const fs = popFs.filter(isInner); if (!fs.length) return G.toast("Boshqa poligon ichida joylashgan poligon topilmadi."); recolor(fs, () => INNER); fs.forEach(f => f.set("__ic", 1, true)); }
    if (a === "one") recolor(popFs, () => pop.querySelector("[data-pp=col]").value);
  });
  pop.addEventListener("input", e => {
    if (e.target.dataset.pp !== "op") return;
    const v = +e.target.value / 100;
    e.target.nextElementSibling.textContent = e.target.value + "%";
    popFs.forEach(f => f.set("__fillOp", v, true)); D.layer.changed();
    clearTimeout(opT); opT = setTimeout(() => D.save(), 400);
  });
  document.addEventListener("pointerdown", e => { if (!pop.hidden && !pop.contains(e.target) && !popBtn?.contains(e.target)) closePop(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !pop.hidden) closePop(); });


  /* ---------- Eksport ---------- */
  function download(name, data, type) {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })), download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const stamp = () => { const d = new Date(); return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}_${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}`; };
  const EXTRA = ["Nomi", "Kadastr raqami", "Izoh"];
  const attrs = f => ({ ...Object.fromEntries(EXTRA.map(k => [k, String(f.get(k) ?? "")])), "№": f.get("№"), Viloyat: G.lat(f.get("Viloyat") || ""), Tuman: G.lat(f.get("Tuman") || ""), MFY: G.lat(f.get("MFY") || ""),
    "Maydon_m2": +Math.abs(ol.sphere.getArea(f.getGeometry())).toFixed(2),
    "Maydon_ga": +(Math.abs(ol.sphere.getArea(f.getGeometry())) / 1e4).toFixed(4),
    "Perimetr_m": +ol.sphere.getLength(new ol.geom.LineString(f.getGeometry().getCoordinates()[0])).toFixed(2), Turi: f.get("Turi") || "", [TK]: toifaOf(f) });

  function exportSel(kind) {
    const all = polys();
    return exportFs(all.some(f => checked.has(ol.util.getUid(f))) ? all.filter(f => checked.has(ol.util.getUid(f))) : all, kind);
  }
  // Xaritada tanlangan obyekt(lar) uchun ham (tanlov paneli → .shp)
  G.polyExport = (fs, kind) => exportFs(fs, kind);
  async function exportFs(fs, kind) {
    if (!fs.length) return;
    const nums = fs.map(f => f.get("№")).filter(Boolean);
    const info = infoFor(fs), name = fs.length === 1 && nums.length ? `poligon_${nums[0]}_${stamp()}` : `poligonlar_${stamp()}`;
    try {
      if (kind === "kml") {
        const out = fs.map(f => { const c = new ol.Feature({ geometry: f.getGeometry().clone(), name: `№${f.get("№")}`, ...attrs(f) }); return c; });
        download(name + ".kml", new ol.format.KML({ extractStyles: false }).writeFeatures(out, { featureProjection: "EPSG:3857" }), "application/vnd.google-earth.kml+xml");
      }
      if (kind === "shp") {
        const parts = writeShp(fs.map(f => ({ ring: vertices(f, info).map(p => [p.y, p.x]), attrs: attrs(f) })));
        const zip = new JSZip();
        zip.file(name + ".shp", parts.shp); zip.file(name + ".shx", parts.shx); zip.file(name + ".dbf", parts.dbf);
        zip.file(name + ".prj", prjWkt(info)); zip.file(name + ".cpg", "UTF-8");
        download(name + "_shp.zip", await zip.generateAsync({ type: "blob" }));
      }
      if (kind === "xlsx") {
        if (!window.XLSX) { G.toast("Excel moduli yuklanmoqda…"); await G.loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"); }
        const wb = XLSX.utils.book_new();
        const sorted = [...fs].sort(cmp);
        const sum = [["№", "Viloyat", "Tuman", "MFY", "Burilish nuqtalari soni", "Maydon, m²", "Maydon, ga", "Perimetr, m", "Turi", "Yer toifasi", "Binolar soni", "Binolar maydoni, m²", "Qurilish zichligi, %", ...EXTRA]]
          .concat(sorted.map(f => { const a = attrs(f), b = bStat(f); return [a["№"], a.Viloyat, a.Tuman, a.MFY, vertices(f, info).length, +areaM2(f).toFixed(2), a.Maydon_ga, a.Perimetr_m, a.Turi, a[TK], b ? b.n : "", b ? +b.area.toFixed(2) : "", b ? +b.pct.toFixed(2) : "", ...EXTRA.map(k => a[k])]; }));
        const pts = [[`Koordinata tizimi: ${info.name}`], [], ["Poligon №", "Nuqta №", "X", "Y", "Kenglik (WGS-84)", "Uzunlik (WGS-84)"]];
        fs.forEach(f => vertices(f, info).forEach((p, i) => pts.push([f.get("№"), i + 1, +p.x.toFixed(3), +p.y.toFixed(3), +p.ll[1].toFixed(8), +p.ll[0].toFixed(8)])));
        const s1 = XLSX.utils.aoa_to_sheet(sum), s2 = XLSX.utils.aoa_to_sheet(pts);
        s1["!cols"] = [8, 16, 22, 26, 12, 12, 11, 12, 14, 34, 10, 14, 12, 18, 18, 30].map(w => ({ wch: w }));
        s2["!cols"] = [10, 8, 14, 14, 16, 16].map(w => ({ wch: w }));
        XLSX.utils.book_append_sheet(wb, s1, "Poligonlar");
        XLSX.utils.book_append_sheet(wb, s2, "Burilish nuqtalari");
        download(name + ".xlsx", new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      }
      G.toast(`${fs.length} ta poligon eksport qilindi (${kind === "kml" ? "WGS-84" : esc(info.name)})`);
    } catch (e) { console.error(e); G.toast("Eksport xatosi: " + esc(e.message), true); }
  }

  function prjWkt(info) {
    const z = info.z;
    if (G.sysKey() === "wgs") return `PROJCS["WGS_1984_UTM_Zone_${z}N",GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",${z * 6 - 183}.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]`;
    return `PROJCS["Pulkovo_1942_GK_Zone_${z}",GEOGCS["GCS_Pulkovo_1942",DATUM["D_Pulkovo_1942",SPHEROID["Krasovsky_1940",6378245.0,298.3]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Gauss_Kruger"],PARAMETER["False_Easting",${z * 1e6 + 5e5}.0],PARAMETER["False_Northing",0.0],PARAMETER["Central_Meridian",${z * 6 - 3}.0],PARAMETER["Scale_Factor",1.0],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]`;
  }

  // Oddiy Polygon shapefile yozuvchi (.shp/.shx/.dbf). ring: [[sharq, shimol], ...] yopilmagan
  function writeShp(items) {
    const recs = items.map(it => {
      let r = it.ring.concat([it.ring[0]]);
      // Tashqi halqa soat mili bo'yicha bo'lishi kerak
      let a = 0; for (let i = 0; i < r.length - 1; i++) a += (r[i + 1][0] - r[i][0]) * (r[i + 1][1] + r[i][1]);
      if (a < 0) r = r.reverse();
      return r;
    });
    const bb = pts => pts.reduce((b, [x, y]) => [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)], [Infinity, Infinity, -Infinity, -Infinity]);
    const total = bb(recs.flat());
    const recLen = r => 4 + 32 + 4 + 4 + 4 + r.length * 16;
    const shpLen = 100 + recs.reduce((s, r) => s + 8 + recLen(r), 0);
    const shp = new DataView(new ArrayBuffer(shpLen)), shx = new DataView(new ArrayBuffer(100 + recs.length * 8));
    const header = (v, len) => {
      v.setInt32(0, 9994); v.setInt32(24, len / 2); v.setInt32(28, 1000, true); v.setInt32(32, 5, true);
      total.forEach((x, i) => v.setFloat64(36 + i * 8, x, true));
    };
    header(shp, shpLen); header(shx, 100 + recs.length * 8);
    let o = 100;
    recs.forEach((r, i) => {
      shx.setInt32(100 + i * 8, o / 2); shx.setInt32(104 + i * 8, recLen(r) / 2);
      shp.setInt32(o, i + 1); shp.setInt32(o + 4, recLen(r) / 2); o += 8;
      shp.setInt32(o, 5, true); bb(r).forEach((x, k) => shp.setFloat64(o + 4 + k * 8, x, true));
      shp.setInt32(o + 36, 1, true); shp.setInt32(o + 40, r.length, true); shp.setInt32(o + 44, 0, true);
      r.forEach(([x, y], k) => { shp.setFloat64(o + 48 + k * 16, x, true); shp.setFloat64(o + 56 + k * 16, y, true); });
      o += recLen(r);
    });
    // DBF
    const F = [["NOMER", "C", 12, 0], ["VILOYAT", "C", 60, 0], ["TUMAN", "C", 80, 0], ["MFY", "C", 100, 0], ["MAYDON_M2", "N", 16, 2], ["MAYDON_GA", "N", 16, 4], ["PERIMETR", "N", 16, 2], ["TURI", "C", 30, 0], ["YER_TOIFA", "C", 120, 0], ["NOMI", "C", 80, 0], ["KADASTR", "C", 40, 0], ["IZOH", "C", 200, 0]];
    const vals = items.map(it => [it.attrs["№"], it.attrs.Viloyat, it.attrs.Tuman, it.attrs.MFY, it.attrs.Maydon_m2, it.attrs.Maydon_ga, it.attrs.Perimetr_m, it.attrs.Turi, it.attrs[TK], ...EXTRA.map(k => it.attrs[k])]);
    const enc = new TextEncoder(), recSize = 1 + F.reduce((s, f) => s + f[2], 0), hLen = 32 + F.length * 32 + 1;
    const dbf = new Uint8Array(hLen + recSize * items.length + 1), dv = new DataView(dbf.buffer);
    const d = new Date();
    dbf[0] = 3; dbf[1] = d.getFullYear() - 1900; dbf[2] = d.getMonth() + 1; dbf[3] = d.getDate();
    dv.setUint32(4, items.length, true); dv.setUint16(8, hLen, true); dv.setUint16(10, recSize, true);
    F.forEach(([n, t, len, dec], i) => { const p = 32 + i * 32; dbf.set(enc.encode(n), p); dbf[p + 11] = t.charCodeAt(0); dbf[p + 16] = len; dbf[p + 17] = dec; });
    dbf[hLen - 1] = 0x0d;
    vals.forEach((row, ri) => {
      let p = hLen + ri * recSize; dbf[p++] = 0x20;
      F.forEach(([, t, len, dec], i) => {
        let b;
        if (t === "N") b = enc.encode((typeof row[i] === "number" ? row[i].toFixed(dec) : "").padStart(len).slice(-len));
        else { b = enc.encode(String(row[i] ?? "")); if (b.length > len) { let s = String(row[i]); while (enc.encode(s).length > len) s = s.slice(0, -1); b = enc.encode(s); } }
        const cell = new Uint8Array(len).fill(0x20); cell.set(b); dbf.set(cell, p); p += len;
      });
    });
    dbf[dbf.length - 1] = 0x1a;
    return { shp: shp.buffer, shx: shx.buffer, dbf: dbf.buffer };
  }

  /* ---------- Yangilanish ---------- */
  let t = null;
  D.changed = () => { clearTimeout(t); t = setTimeout(() => { ensureMeta(); render(); }, 60); };
  $("sysSelect").addEventListener("change", () => D.changed());
  $("zoneSelect").addEventListener("change", () => D.changed());
  ensureMeta(); render();
}
