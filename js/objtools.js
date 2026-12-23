/* Tanlangan obyekt uchun asboblar (tanlov paneli): burilish nuqtalari katalogi, bufer zona,
   atributlar (nomi, kadastr raqami, izoh) va chegara/zalivka ranglari alohida. */
{
  const G = window.geoportal, D = G.draw, esc = G.esc;
  if (!D) throw new Error("draw.js kerak");
  const canDraw = () => document.body.classList.contains("can-draw");
  const PINK = "#e0115f";

  /* ---------- Umumiy oyna ---------- */
  function modal(title, html, buttons) {
    return new Promise(done => {
      const m = document.createElement("div");
      m.className = "modal"; m.id = "objDlg";
      m.innerHTML = `<div class="modal-box ob-box" role="dialog" aria-modal="true" aria-label="${esc(title)}">
        <button class="m-x" type="button" data-ob="x" aria-label="Yopish" title="Yopish">×</button>
        <h3>${esc(title)}</h3>${html}
        <div class="modal-actions">${buttons.map(([v, t, cls]) => `<button type="button" class="btn ${cls || ""}" data-ob="${v}">${t}</button>`).join("")}</div></div>`;
      document.body.appendChild(m);
      const close = v => { m.remove(); done(v); };
      m.addEventListener("click", e => {
        if (e.target === m) return close(null);
        const v = e.target.closest("[data-ob]")?.dataset.ob; if (!v) return;
        if (v === "x" || v === "cancel") return close(null);
        close({ v, box: m });
      });
      m.addEventListener("keydown", e => {
        if (e.key === "Escape") { e.preventDefault(); close(null); }
        else if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); m.querySelector(".modal-actions .btn:not(.ghost)")?.click(); }
      });
      (m.querySelector("input,textarea,select") || m.querySelector(".modal-actions .btn:not(.ghost)"))?.focus();
      // Oynadagi elementlarga darhol murojaat qilish uchun
      modal.cur = m;
    });
  }

  /* ---------- Hisob: koordinatalar, tomonlar, direksion burchaklar ---------- */
  const ringOf = f => { const g = f.getGeometry(), t = g.getType(); return t === "Polygon" ? g.getCoordinates()[0].slice(0, -1) : t === "LineString" ? g.getCoordinates() : null; };
  const dms = a => { let d = Math.floor(a), mm = Math.floor((a - d) * 60), ss = Math.round(((a - d) * 60 - mm) * 60); if (ss === 60) { ss = 0; mm++; } if (mm === 60) { mm = 0; d++; } return `${d % 360}°${String(mm).padStart(2, "0")}'${String(ss).padStart(2, "0")}"`; };
  function catalog(f, info) {
    const closed = f.getGeometry().getType() === "Polygon";
    const pts = ringOf(f).map(c => { const ll = ol.proj.toLonLat(c); const [x, y] = G.toXY(ll, info); return { x, y, ll }; });
    const n = pts.length, sides = [];
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y;
      let az = Math.atan2(dy, dx) * 180 / Math.PI; if (az < 0) az += 360;
      sides.push({ from: i + 1, to: (i + 1) % n + 1, len: Math.hypot(dx, dy), az });
    }
    let area = 0;
    if (closed) { for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; area += a.x * b.y - b.x * a.y; } area = Math.abs(area) / 2; }
    return { closed, pts, sides, area, per: sides.reduce((s, x) => s + x.len, 0) };
  }
  const infoFor = fs => G.xyInfo(ol.proj.toLonLat(ol.extent.getCenter(fs.reduce((e, f) => ol.extent.extend(e, f.getGeometry().getExtent()), ol.extent.createEmpty()))));
  const titleOf = (f, i) => f.get("№") ? `№${f.get("№")}` : f.get("Nomi") || `Obyekt ${i + 1}`;
  const stamp = () => { const d = new Date(), p = v => String(v).padStart(2, "0"); return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
  function download(name, blob) {
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  const fileName = fs => (fs.length === 1 ? `katalog_${titleOf(fs[0], 0).replace("№", "No").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_|_$/g, "")}` : "katalog") + "_" + stamp();

  /* ---------- 1. Burilish nuqtalari katalogi ---------- */
  async function cat(sel) {
    const fs = sel.filter(f => ringOf(f));
    if (!fs.length) return G.toast("Katalog poligon yoki chiziq uchun tuziladi.", true);
    const info = infoFor(fs), c0 = catalog(fs[0], info);
    const r = await modal("Burilish nuqtalari katalogi", `<p>${fs.length} ta obyekt · ${esc(info.name)} · ${c0.pts.length} nuqta${fs.length > 1 ? " (birinchisi)" : ""}${c0.closed ? ` · maydon ${(c0.area / 1e4).toFixed(4)} ga` : ""}</p>
      <p class="ob-note">Har bir nuqta X (shimol), Y (sharq), tomon uzunligi va direksion burchagi bilan. Koordinata tizimi yuqoridagi tanlovdan olinadi.</p>`,
      [["cancel", "Yopish", "ghost"], ["xlsx", "Excel"], ["pdf", "PDF"]]);
    if (!r) return;
    try { r.v === "xlsx" ? await catXlsx(fs, info) : await catPdf(fs, info); }
    catch (e) { console.error(e); G.toast("Katalog xatosi: " + esc(e.message), true); }
  }
  const meta = f => [["Viloyat", f.get("Viloyat")], ["Tuman", f.get("Tuman")], ["MFY", f.get("MFY")], ["Nomi", f.get("Nomi")], ["Kadastr raqami", f.get("Kadastr raqami")], ["Izoh", f.get("Izoh")]]
    .filter(([, v]) => v && v !== "—").map(([k, v]) => [k, G.lat(String(v))]);

  async function catXlsx(fs, info) {
    if (!window.XLSX) { G.toast("Excel moduli yuklanmoqda…"); await G.loadScript("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"); }
    const wb = XLSX.utils.book_new(), used = new Set();
    fs.forEach((f, i) => {
      const c = catalog(f, info), t = titleOf(f, i);
      const aoa = [[`Burilish nuqtalari katalogi — ${t}`], [`Koordinata tizimi: ${info.name}`], ...meta(f)];
      aoa.push([], ["Nuqta №", "X, m", "Y, m", "Tomon", "Uzunlik, m", "Direksion burchak", "Direksion burchak, °"]);
      c.pts.forEach((p, k) => { const s = c.sides[k]; aoa.push([k + 1, +p.x.toFixed(3), +p.y.toFixed(3), s ? `${s.from}–${s.to}` : "", s ? +s.len.toFixed(2) : "", s ? dms(s.az) : "", s ? +s.az.toFixed(6) : ""]); });
      aoa.push([]);
      if (c.closed) aoa.push(["Maydon (tekislikda), m²", +c.area.toFixed(2)], ["Maydon (tekislikda), ga", +(c.area / 1e4).toFixed(4)], ["Perimetr, m", +c.per.toFixed(2)]);
      else aoa.push(["Uzunlik, m", +c.per.toFixed(2)]);
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws["!cols"] = [22, 14, 14, 9, 12, 18, 20].map(w => ({ wch: w }));
      let name = t.replace(/[\\/?*[\]:]/g, "").slice(0, 28) || `Obyekt ${i + 1}`; while (used.has(name)) name += "_"; used.add(name);
      XLSX.utils.book_append_sheet(wb, ws, name);
    });
    download(fileName(fs) + ".xlsx", new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    G.toast(`Katalog (Excel) yuklab olindi: ${fs.length} ta obyekt, ${esc(info.name)}`);
  }

  // jsPDF standart shriftida yo'q belgilar o'rniga
  const pdfTxt = s => G.lat(String(s ?? "")).replace(/№/g, "No ").replace(/[ʻʼ‘’`]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\xff]/g, "?");
  async function catPdf(fs, info) {
    if (!window.jspdf) { G.toast("PDF moduli yuklanmoqda…"); await G.loadScript("https://cdn.jsdelivr.net/npm/jspdf@2.5.2/dist/jspdf.umd.min.js"); }
    const pdf = new window.jspdf.jsPDF({ unit: "mm", format: "a4", compress: true });
    const L = 15, R = 195, date = new Date().toLocaleDateString("uz");
    fs.forEach((f, i) => {
      if (i) pdf.addPage();
      const c = catalog(f, info), t = titleOf(f, i);
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(14); pdf.text(pdfTxt(`Burilish nuqtalari katalogi`), L, 18);
      pdf.setFontSize(12); pdf.text(pdfTxt(t), L, 25);
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5);
      let y = 32;
      const line = (k, v) => { pdf.setFont("helvetica", "bold"); pdf.text(pdfTxt(k + ":"), L, y); pdf.setFont("helvetica", "normal"); pdf.text(pdf.splitTextToSize(pdfTxt(v), 72)[0], L + 30, y); y += 5; };
      line("Koordinata tizimi", info.name);
      meta(f).forEach(([k, v]) => line(k, v));
      if (c.closed) { line("Maydon", `${c.area.toFixed(2)} m2 (${(c.area / 1e4).toFixed(4)} ga)`); line("Perimetr", `${c.per.toFixed(2)} m`); }
      else line("Uzunlik", `${c.per.toFixed(2)} m`);
      line("Nuqtalar soni", String(c.pts.length));
      // Sxema (o'ng yuqorida): X shimolga, Y sharqqa
      const bx = 122, by = 14, bw = 73, bh = 73;
      pdf.setDrawColor(150); pdf.setLineWidth(0.2); pdf.rect(bx, by, bw, bh);
      const xs = c.pts.map(p => p.x), ys = c.pts.map(p => p.y);
      const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
      const k = Math.min((bw - 16) / Math.max(maxY - minY, 1e-6), (bh - 16) / Math.max(maxX - minX, 1e-6));
      const ox = bx + bw / 2 - (minY + maxY) / 2 * k, oy = by + bh / 2 + (minX + maxX) / 2 * k;
      const P = p => [ox + p.y * k, oy - p.x * k];
      pdf.setDrawColor(224, 17, 95); pdf.setLineWidth(0.5);
      c.sides.forEach(s => { const a = P(c.pts[s.from - 1]), b = P(c.pts[s.to - 1]); pdf.line(a[0], a[1], b[0], b[1]); });
      pdf.setFontSize(7); pdf.setTextColor(11, 31, 75);
      const step = Math.ceil(c.pts.length / 40);
      c.pts.forEach((p, j) => { const [u, v] = P(p); pdf.setFillColor(224, 17, 95); pdf.circle(u, v, 0.6, "F"); if (j % step === 0) pdf.text(String(j + 1), u + 1, v - 1); });
      pdf.setFontSize(8); pdf.text("N", bx + bw - 5, by + 6); pdf.setDrawColor(11, 31, 75); pdf.line(bx + bw - 4, by + 7.5, bx + bw - 4, by + 13);
      pdf.setTextColor(0);
      // Jadval
      const cols = [["Nuqta", 16], ["X, m", 32], ["Y, m", 34], ["Tomon", 20], ["Uzunlik, m", 26], ["Direksion burchak", 32]];
      const head = yy => { pdf.setFillColor(11, 31, 75); pdf.rect(L, yy - 4.2, R - L, 6, "F"); pdf.setTextColor(255); pdf.setFont("helvetica", "bold"); pdf.setFontSize(9); let x = L + 2; cols.forEach(([h, w]) => { pdf.text(h, x, yy); x += w; }); pdf.setTextColor(0); pdf.setFont("helvetica", "normal"); return yy + 6; };
      y = head(Math.max(y + 6, by + bh + 8));
      c.pts.forEach((p, j) => {
        if (y > 282) { pdf.addPage(); y = head(18); }
        const s = c.sides[j];
        if (j % 2) { pdf.setFillColor(243, 245, 250); pdf.rect(L, y - 4, R - L, 5.4, "F"); }
        const v = [String(j + 1), p.x.toFixed(3), p.y.toFixed(3), s ? `${s.from}-${s.to}` : "", s ? s.len.toFixed(2) : "", s ? dms(s.az) : ""];
        let x = L + 2; v.forEach((t, q) => { pdf.text(t, x, y); x += cols[q][1]; });
        y += 5.4;
      });
      pdf.setFontSize(7.5); pdf.setTextColor(110);
      pdf.text(pdfTxt(`${window.PORTAL?.name || "R-Portal"} · muallif: Mirtolipov Rustambek · ${date}`), L, 292);
      pdf.setTextColor(0);
    });
    download(fileName(fs) + ".pdf", pdf.output("blob"));
    G.toast(`Katalog (PDF) yuklab olindi: ${fs.length} ta obyekt, ${esc(info.name)}`);
  }

  /* ---------- 5. Bufer zona ---------- */
  async function buf(sel) {
    if (!canDraw()) return G.toast("Bufer yasash Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    if (!sel.length) return;
    const poly = sel.some(f => f.getGeometry().getType() === "Polygon");
    const r = await modal("Bufer zona", `<p>${sel.length} ta obyekt atrofida berilgan masofada yangi poligon yasaladi (WGS-84 ellipsoidida, metrda).</p>
      <label for="obDist">Masofa, m</label><input id="obDist" class="ob-in" type="number" step="any" value="${+(localStorage.getItem("gp_bufDist") || 10)}">
      ${poly ? `<p class="ob-note">Manfiy qiymat poligonni ichkariga toraytiradi.</p>` : ""}
      ${sel.length > 1 ? `<label class="ob-chk"><input id="obUnion" type="checkbox"> Bir-biriga tegib ketganlarini bitta poligonga birlashtirish</label>` : ""}`,
      [["cancel", "Yopish", "ghost"], ["ok", "Yasash"]]);
    if (!r) return;
    const d = parseFloat(String(r.box.querySelector("#obDist").value).replace(",", "."));
    if (!isFinite(d) || !d) return G.toast("Masofa noto'g'ri.", true);
    try { localStorage.setItem("gp_bufDist", d); } catch {}
    const union = r.box.querySelector("#obUnion")?.checked;
    try {
      if (!window.turf) { G.toast("Bufer moduli yuklanmoqda…"); await G.loadScript("https://cdn.jsdelivr.net/npm/@turf/turf@7.2.0/turf.min.js"); }
      let geoms = sel.map(f => turf.buffer(D.fmt.writeFeatureObject(f), d, { units: "meters", steps: 16 })).filter(Boolean);
      if (union && geoms.length > 1) geoms = [geoms.reduce((a, b) => turf.union(turf.featureCollection([a, b])) || a)];
      const out = [];
      for (const g of geoms) {
        const gm = g.geometry;
        if (!gm) continue;
        const polys = gm.type === "MultiPolygon" ? gm.coordinates.map(c => ({ type: "Polygon", coordinates: c })) : gm.type === "Polygon" ? [gm] : [];
        polys.forEach(p => { const f = D.fmt.readFeature({ type: "Feature", properties: { Turi: `Bufer ${d} m` }, geometry: p }); out.push(f); });
      }
      if (!out.length) return G.toast("Bufer bo'sh chiqdi (manfiy masofa obyektdan katta).", true);
      out.forEach(f => { D.relabel(f); D.src.addFeature(f); });
      D.save();
      G.toast(`${out.length} ta bufer poligon yasaldi (${d} m). Qaytarish: Ctrl+Z`);
    } catch (e) { console.error(e); G.toast("Bufer xatosi: " + esc(e.message), true); }
  }

  /* ---------- 3. Atributlar ---------- */
  const FIELDS = [["Nomi", "Masalan: Paxta maydoni"], ["Kadastr raqami", "Masalan: 10:01:01:01:01:0001"], ["Izoh", ""]];
  async function attr(sel) {
    if (!canDraw()) return G.toast("Atributlarni o'zgartirish Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    if (!sel.length) return;
    const common = k => { const v = new Set(sel.map(f => f.get(k) ?? "")); return v.size === 1 ? [...v][0] : null; };
    const html = `<p>${sel.length === 1 ? esc(titleOf(sel[0], 0)) : `${sel.length} ta obyekt — faqat o'zgartirilgan maydonlar yoziladi`}</p>` + FIELDS.map(([k, ph], i) => {
      const v = common(k), id = "obF" + i, attrs = `id="${id}" data-k="${esc(k)}" class="ob-in" placeholder="${v === null ? "(har xil)" : esc(ph)}"`;
      return `<label for="${id}">${k}</label>${k === "Izoh" ? `<textarea ${attrs} rows="3">${esc(v ?? "")}</textarea>` : `<input ${attrs} type="text" value="${esc(v ?? "")}">`}`;
    }).join("") + (G.TOIFA && sel.some(f => f.getGeometry().getType() === "Polygon") ? (() => { const tv = common("Yer toifasi"); return `<label for="obToifa">Yer toifasi</label><button type="button" id="obToifa" class="ob-in ob-dd" data-tv="">${esc(tv === null ? "(har xil)" : tv || "Tanlang…")}</button>`; })() : "") + `<p class="ob-note">Shaxsiy ma'lumot (F.I.Sh., pasport, JShShIR, manzil) yozmang — atributlar ruxsatli foydalanuvchilarga ko'rinadi.</p>`;
    const dirty = new Set();
    const p = modal("Atributlar", html, [["cancel", "Yopish", "ghost"], ["ok", "Saqlash"]]);
    modal.cur.addEventListener("input", e => e.target.dataset.k && dirty.add(e.target.dataset.k));
    let toifa = null;
    const tb = modal.cur.querySelector("#obToifa");
    tb?.addEventListener("click", () => G.openDd(tb, [...G.TOIFA.map((t, i) => ({ value: String(i), label: `${i + 1}. ${t.name}` })), { value: "-1", label: "Toifasiz", cls: "off" }], toifa, v => { toifa = v; tb.textContent = +v >= 0 ? G.TOIFA[+v].name : "Toifasiz"; }));
    const r = await p;
    if (r && toifa != null) G.polySetToifa?.(sel.filter(f => f.getGeometry().getType() === "Polygon"), toifa);
    if (!r || !dirty.size) return;
    r.box.querySelectorAll("[data-k]").forEach(el => {
      const k = el.dataset.k; if (!dirty.has(k)) return;
      const v = el.value.trim();
      sel.forEach(f => { v ? f.set(k, v, true) : f.unset(k, true); D.relabel(f); });
    });
    D.layer.changed(); D.save();
    G.toast(`Atributlar saqlandi (${sel.length} ta obyekt)`);
  }

  /* ---------- Chegara va zalivka ranglari (bitta obyekt, ranglari alohida) ---------- */
  async function style(sel) {
    if (!canDraw()) return G.toast("Rangni o'zgartirish Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    const fs = sel.filter(f => f.getGeometry().getType() !== "Point");
    if (!fs.length) return;
    const f0 = fs[0], hasFill = fs.some(f => f.getGeometry().getType() === "Polygon");
    const orig = fs.map(f => ["__stroke", "__fill", "__fillOp", "__sw"].map(k => f.get(k)));
    const st = f0.get("__stroke") || f0.get("__color") || PINK, fl = f0.get("__fill") || f0.get("__color") || PINK, op = f0.get("__fillOp") ?? 0.2, sw = f0.get("__sw") || 2.5;
    const html = `<div class="ob-grid">
      <label>Chegara rangi<input type="color" id="obSt" value="${st.slice(0, 7)}"></label>
      <label>Chegara qalinligi <output id="obSwO">${sw}</output> px<input type="range" id="obSw" min="1" max="8" step="0.5" value="${sw}"></label>
      ${hasFill ? `<label>Zalivka rangi<input type="color" id="obFl" value="${fl.slice(0, 7)}"></label>
      <label>Zalivka zichligi <output id="obOpO">${Math.round(op * 100)}</output>%<input type="range" id="obOp" min="0" max="100" step="5" value="${Math.round(op * 100)}"></label>` : ""}
      </div><p class="ob-note">Chegara va zalivka bitta obyekt bo'lib qoladi — faqat ranglari alohida. 0% — zalivkasiz.</p>`;
    const p = modal(fs.length === 1 ? `Rang — ${titleOf(f0, 0)}` : `Rang — ${fs.length} ta obyekt`, html, [["cancel", "Yopish", "ghost"], ["ok", "Saqlash"]]);
    const m = modal.cur, q = id => m.querySelector("#" + id);
    const apply = () => {
      fs.forEach(f => {
        f.set("__stroke", q("obSt").value, true); f.set("__sw", +q("obSw").value, true);
        if (q("obFl") && f.getGeometry().getType() === "Polygon") { f.set("__fill", q("obFl").value, true); f.set("__fillOp", +q("obOp").value / 100, true); }
      });
      q("obSwO").textContent = q("obSw").value; if (q("obOpO")) q("obOpO").textContent = q("obOp").value;
      D.layer.changed();
    };
    m.addEventListener("input", apply);
    fs.forEach(f => f.set("__pv", true, true)); D.layer.changed();
    const r = await p;
    fs.forEach(f => f.unset("__pv", true));
    if (!r) { fs.forEach((f, i) => ["__stroke", "__fill", "__fillOp", "__sw"].forEach((k, j) => orig[i][j] == null ? f.unset(k, true) : f.set(k, orig[i][j], true))); D.layer.changed(); return; }
    apply(); D.save(); G.toast("Rang saqlandi");
  }

  /* ---------- Koordinatalar ro'yxatidan obyekt yasash ---------- */
  // Har qator: [nomer] X Y [H] — X shimol, Y sharq (yoki kenglik uzunlik gradusda)
  function parseXY(text) {
    const rows = [];
    for (const line of String(text).split(/\r?\n/)) {
      let tk = line.trim().split(/[\s;]+/).filter(Boolean);
      if (tk.length < 2 && line.includes(",")) tk = line.trim().split(/\s*,\s*/);
      const nums = tk.map(t => Number(t.replace(",", "."))), ok = nums.filter(isFinite);
      if (ok.length < 2) continue;
      let name = "", a, b;
      if (!isFinite(nums[0]) && ok.length >= 2) { name = tk[0]; [a, b] = ok; }
      else if (ok.length >= 3 && Number.isInteger(ok[0]) && Math.abs(ok[0]) < 1e5 && Math.abs(ok[1]) > 30) { name = String(ok[0]); [a, b] = ok.slice(1); }
      else [a, b] = ok;
      rows.push({ name, x: a, y: b });
    }
    return rows;
  }
  function resolveXY(rows, manual) {
    if (!rows.length) return null;
    const r0 = rows[Math.floor(rows.length / 2)];
    let swap = false, code = manual, title = manual && CRS.LIST.find(c => c.code === manual)?.title;
    if (!code) {
      const det = CRS.detect(r0.y, r0.x); // detect(sharq, shimol)
      if (!det) return { err: "Tizimni aniqlab bo'lmadi — qo'lda tanlang." };
      swap = !!det.swap;
      if (det.code) { code = det.code; title = CRS.LIST.find(c => c.code === code)?.title || code; }
      else {
        const pts = rows.map(r => swap ? [r.x, r.y] : [r.y, r.x]);
        const z = G.autoZone({ kind: "vector", name: "", geojson: { features: pts.map(c => ({ geometry: { coordinates: c } })) } });
        if (!z) return { err: "Zona aniqlanmadi (nuqtalar O'zbekistondan tashqarida?) — tizimni qo'lda tanlang." };
        code = z.code; title = z.title + ` (avtomatik${z.alt ? `; boshqa mumkin: ${z.alt} — kerak bo'lsa qo'lda tanlang` : ""})`;
      }
    }
    const t = proj4(code, "EPSG:4326");
    const ll = rows.map(r => t.forward(swap ? [r.x, r.y] : [r.y, r.x]));
    return { code, title, swap, ll };
  }
  async function xyInput() {
    if (!canDraw()) return G.toast("Obyekt yasash Tahrirlovchi yoki Administratorga ruxsat etilgan.", true);
    const opts = `<option value="">Avtomatik aniqlash</option>` + CRS.LIST.map(c => `<option value="${esc(c.code)}">${esc(c.title)}</option>`).join("");
    const p = modal("Koordinatalardan yasash", `<p>Har qatorga bitta nuqta: <b>[nomer] X Y</b> (X — shimol, Y — sharq) yoki kenglik, uzunlik. Excel yoki katalogdan nusxa olib qo'yish mumkin.</p>
      <textarea id="obXY" class="ob-in ob-mono" rows="8" placeholder="1  4541088.21  685029.79&#10;2  4541090.33  685113.90&#10;3  4541201.35  685111.10"></textarea>
      <div class="ob-grid"><label>Turi<select id="obXYt" class="ob-in"><option value="Polygon">Poligon</option><option value="LineString">Chiziq</option><option value="Point">Nuqtalar</option></select></label>
      <label>Koordinata tizimi<select id="obXYs" class="ob-in">${opts}</select></label></div>
      <p class="ob-note" id="obXYi">Koordinatalarni kiriting.</p>`, [["cancel", "Yopish", "ghost"], ["ok", "Yasash"]]);
    const m = modal.cur, q = id => m.querySelector("#" + id);
    const info = () => {
      const rows = parseXY(q("obXY").value), r = resolveXY(rows, q("obXYs").value);
      q("obXYi").textContent = !rows.length ? "Koordinatalarni kiriting." : r?.err ? `${rows.length} nuqta · ${r.err}` : `${rows.length} nuqta · ${r.title}${r.swap ? " · X va Y o'rni almashtirildi" : ""}`;
    };
    m.addEventListener("input", info); m.addEventListener("change", info);
    const r = await p;
    if (!r) return;
    const rows = parseXY(r.box.querySelector("#obXY").value), type = r.box.querySelector("#obXYt").value, res = resolveXY(rows, r.box.querySelector("#obXYs").value);
    if (!rows.length) return G.toast("Koordinata topilmadi.", true);
    if (res?.err) return G.toast(res.err, true);
    let c = res.ll.map(l => ol.proj.fromLonLat(l));
    const out = [];
    if (type === "Point") c.forEach((p, i) => { const f = new ol.Feature(new ol.geom.Point(p)); f.set("Turi", "Nuqta", true); if (rows[i].name) f.set("Nomi", rows[i].name, true); out.push(f); });
    else {
      if (c.length > 2 && c[0][0] === c.at(-1)[0] && c[0][1] === c.at(-1)[1]) c = c.slice(0, -1);
      if (type === "Polygon" && c.length < 3) return G.toast("Poligon uchun kamida 3 nuqta kerak.", true);
      if (c.length < 2) return G.toast("Kamida 2 nuqta kerak.", true);
      const f = new ol.Feature(type === "Polygon" ? new ol.geom.Polygon([c.concat([c[0]])]) : new ol.geom.LineString(c));
      f.set("Turi", type === "Polygon" ? "Poligon (koordinata)" : "Chiziq (koordinata)", true);
      out.push(f);
    }
    out.forEach(f => { D.relabel(f); D.src.addFeature(f); });
    D.save();
    const ext = ol.extent.createEmpty(); out.forEach(f => ol.extent.extend(ext, f.getGeometry().getExtent()));
    G.map.getView().fit(ext, { padding: [80, 80, 80, 80], maxZoom: 18, duration: 400 });
    G.toast(`${type === "Point" ? out.length + " ta nuqta" : type === "Polygon" ? "Poligon" : "Chiziq"} yasaldi · ${esc(res.title)}. Qaytarish: Ctrl+Z`);
  }

  G.objTools = { cat, buf, attr, style, catalog, xyInput, parseXY };
  D.selChanged?.();
}
