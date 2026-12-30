/* Yengil qatlam: katta .shp / .gdb brauzerni qotirmasligi uchun.
   - fayl bo'laklab (oqim bilan) o'qiladi, .dbf dan faqat kerakli 8 ta ustun olinadi (viloyat, tuman, mahalla, mahalla ID, maydon, yer toifasi, yer turi, foydalanish turi);
   - geometriya ixcham massivlarda turadi (EPSG:3857, 1 sm aniqlik), har obyekt uchun alohida OpenLayers obyekti yaratilmaydi;
   - xaritada faqat ekrandagi qism plitkalab chiziladi.
   Shaxsiy ma'lumot ustunlari (F.I.Sh., manzil va h.k.) umuman o'qilmaydi. */
(function () {
  "use strict";
  const AREA = "Maydon, m²", AREA_GA = "Maydon, ga", USE = "Foydalanish turi", CATG = "Yer toifasi", KIND = "Yer turi";
  // Ustun nomi bo'yicha tanlash (.dbf da nom 10 belgigacha qisqargan bo'ladi). Birinchi mos kelgan naqsh ustun turadi.
  const CODE = /(^|_)(id|kod|code|cod)\d*$|kod|code/i;
  const WANT = [
    { label: "Viloyat", re: [/^(region_nam|viloyat|вилоят)/i, /viloyat|region|oblast|област|вилоят/i], not: CODE },
    { label: "Tuman", re: [/^(district|tuman|туман)/i, /tuman|district|rayon|raion|район|туман/i], not: CODE },
    { label: "Mahalla (MFY)", re: [/^(mahalla_n|mfy_n)/i, /mahalla|mfy|маҳалла|махалла|мфй/i], not: CODE },
    { label: "Mahalla ID", re: [/(mahalla|mfy|маҳалла|махалла|мфй).*(id|kod|code|код)/i, /(id|kod|code|код).*(mahalla|mfy)/i] },
    { label: AREA, re: [/^yer_may/i, /maydon|майдон|площад|plosh|^area/i], not: /shape|qurilish|bino/i, num: true },
    { label: CATG, re: [/toifa|тоифа|kateg|категор/i], not: CODE },
    { label: KIND, re: [/^yer_?tur/i, /yer.?toifa|land_?(type|use|cat)|toifa|kateg|категор/i, /^foy_?tur/i, /^(turi?|type|вид|тип)$/i] },
    { label: USE, re: [/^foy_?tur/i, /foydalan|naznach|назнач|maqsad|мақсад|land_?use|purpose|(vid|вид).?(isp|исп)/i], not: CODE }, // Yer hisoboti toifani shu ustundan aniqlaydi
  ];
  // names → { label: ustun nomi }
  function pickFields(names) {
    const out = {}, used = new Set();
    for (const w of WANT) for (const re of w.re) {
      const k = names.find(n => !used.has(n) && re.test(n) && !w.not?.test(n));
      if (k == null) continue;
      used.add(k); out[w.num && /(^|_)ga$|gektar|гектар/i.test(k) ? AREA_GA : w.label] = k; break;
    }
    return out;
  }
  const isArea = l => l === AREA || l === AREA_GA;
  const missing = pick => WANT.map(w => w.label).filter(l => !(l in pick) && l !== USE && l !== CATG && !(l === KIND && (USE in pick || CATG in pick)) && !(l === AREA && AREA_GA in pick));

  // Tanlangan ustunlarda yer toifasi bo'lmasa, namuna qatorlar qiymatidan izlanadi (ustun nomi notanish bo'lsa ham).
  function pickToifa(pick, names, rows) {
    const T = window.YerToifa, lat = window.geoportal?.lat; if (!T || !lat || !rows.length) return pick;
    if ([CATG, USE, KIND].some(l => l in pick && T.share(rows, names.indexOf(pick[l]), lat) > 0.3)) return pick;
    const used = new Set(Object.values(pick)), k = T.sniff(names, rows, lat);
    if (k && !used.has(k)) pick[CATG in pick ? "Toifa ustuni" : CATG] = k;
    return pick;
  }

  // O'sadigan tipli massiv
  class Grow {
    constructor(T, n = 4096) { this.T = T; this.a = new T(n); this.n = 0; }
    push(v) { if (this.n === this.a.length) { const b = new this.T(this.n * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
    done() { return this.a.slice(0, this.n); }
  }
  // Viloyatlar: SOATO kodi (mahalla ID boshidagi 4 raqam) va nomning turlicha yozilishi
  const SOATO = { 1703: "Andijon", 1706: "Buxoro", 1708: "Jizzax", 1710: "Qashqadaryo", 1712: "Navoiy", 1714: "Namangan", 1718: "Samarqand", 1722: "Surxondaryo", 1724: "Sirdaryo",
    1726: "Toshkent sh.", 1727: "Toshkent", 1730: "Farg'ona", 1733: "Xorazm", 1735: "Qoraqalpog'iston" };
  const VILS = [[/андиж|andij|andizh/i, "Andijon"], [/бухор|buxor|bukh?ar/i, "Buxoro"], [/жиззах|джизак|ji[zs]+ax|jiz+ak|dji?zak/i, "Jizzax"], [/қашқа|кашка|qashqa|kashka/i, "Qashqadaryo"],
    [/наво|navo/i, "Navoiy"], [/наманган|namangan/i, "Namangan"], [/самар[қк]анд|samar[qk]and/i, "Samarqand"], [/сурхон|сурхан|surxon|surkh?an/i, "Surxondaryo"], [/сирдар|сырдар|s[iy]rdar/i, "Sirdaryo"],
    [/(то|та)шкент.*(ш\.|ш$|шаҳ|шах|город|г\.)|(г\.|город)\s*ташкент|t[oa]shkent.*(sh\.|sh$|shah|city)/i, "Toshkent sh."], [/(то|та)шкент|t[oa]shkent/i, "Toshkent"],
    [/фар[ғг]он|ферган|farg.?.?on|fergan/i, "Farg'ona"], [/хоразм|хорезм|xorazm|k?horezm/i, "Xorazm"], [/қорақалп|каракалп|qoraq[ao]lp|karakalp/i, "Qoraqalpog'iston"]];
  const NOVIL = "(viloyati ko'rsatilmagan)";
  const vilName = (s, lat) => s == null || s === "" ? null : VILS.find(([re]) => re.test(s))?.[1] || lat(String(s)).trim();

  const PT = 0, LN = 1, PG = 2;

  /* ---------- Yig'uvchi: obyektlar birma-bir qo'shiladi ---------- */
  class Builder {
    constructor(pick) {
      this.src = new Grow(Float64Array, 1 << 16); this.rEnd = new Grow(Uint32Array); this.fEnd = new Grow(Uint32Array); this.type = new Grow(Uint8Array);
      this.cols = Object.keys(pick).map(label => isArea(label) ? { label, num: new Grow(Float64Array) } : { label, vals: [], map: new Map(), idx: new Grow(Uint32Array) });
    }
    get count() { return this.type.n; }
    pt(x, y) { this.src.push(x); this.src.push(y); }
    ring() { const e = this.src.n / 2, p = this.rEnd.n ? this.rEnd.a[this.rEnd.n - 1] : 0; if (e > p) this.rEnd.push(e); }
    end(type) { this.type.push(type); this.fEnd.push(this.rEnd.n); }
    code(col, v) { let i = col.map.get(v); if (i == null) { i = col.vals.length; col.vals.push(v); col.map.set(v, i); } return i; }
    geojson(g) { // halqalar .shp tartibida yoziladi: tashqisi soat yo'nalishida, teshik — teskari
      const line = (cs, rev) => { if (rev) for (let i = cs.length - 1; i >= 0; i--) this.pt(cs[i][0], cs[i][1]); else for (const c of cs) this.pt(c[0], c[1]); this.ring(); };
      const ring = (r, k) => line(r, k ? signed(r) < 0 : signed(r) > 0), c = g.coordinates;
      switch (g.type) {
        case "Point": line([c]); return this.end(PT);
        case "MultiPoint": line(c); return this.end(PT);
        case "LineString": line(c); return this.end(LN);
        case "MultiLineString": c.forEach(r => line(r)); return this.end(LN);
        case "Polygon": c.forEach(ring); return this.end(PG);
        case "MultiPolygon": c.forEach(p => p.forEach(ring)); return this.end(PG);
      }
    }
    finish() {
      const L = new Layer();
      L.src = this.src.done(); L.rEnd = this.rEnd.done(); L.fEnd = this.fEnd.done(); L.type = this.type.done(); L.n = L.type.length;
      L.cols = this.cols.map(c => c.num ? { label: c.label, num: c.num.done() } : { label: c.label, vals: c.vals, idx: c.idx.done() });
      this.src = null;
      return L;
    }
  }

  /* ---------- Qatlam ---------- */
  class Layer {
    constructor() { this.outer = -1; } // tashqi halqa ishorasi: -1 — soat yo'nalishida
    r0(i) { return i ? this.fEnd[i - 1] : 0; }
    v0(r) { return r ? this.rEnd[r - 1] : 0; }
    // Tizimni aniqlash uchun namuna: boshidagi obyektlar va butun fayl bo'ylab bir tekis olinganlari
    sample() {
      const ids = new Set(); for (let i = 0; i < Math.min(2000, this.n); i++) ids.add(i);
      for (let i = 0, s = Math.max(1, Math.floor(this.n / 1000)); i < this.n; i += s) ids.add(i);
      const features = [];
      for (const i of [...ids].sort((a, b) => a - b)) {
        const rs = [];
        for (let r = this.r0(i); r < this.fEnd[i]; r++) { const c = []; for (let v = this.v0(r); v < this.rEnd[r]; v++) c.push([this.src[2 * v], this.src[2 * v + 1]]); rs.push(c); }
        if (!rs.length) continue;
        const t = this.type[i];
        features.push({ type: "Feature", properties: {}, geometry: t === PT ? { type: "Point", coordinates: rs[0][0] } : t === LN ? { type: "MultiLineString", coordinates: rs } : { type: "Polygon", coordinates: rs } });
      }
      return { type: "FeatureCollection", features };
    }
    swapXY() { const s = this.src; for (let i = 0; i < s.length; i += 2) { const x = s[i]; s[i] = s[i + 1]; s[i + 1] = x; } this.outer = -this.outer; }
    // Manba koordinatalari (tizim: code) → EPSG:3857, santimetr
    project(code) {
      const s = this.src, xy = new Int32Array(s.length), t = code === "EPSG:3857" ? null : proj4(code, "EPSG:3857");
      for (let i = 0; i < s.length; i += 2) {
        let x = s[i], y = s[i + 1];
        if (t) { const p = t.forward([x, y]); x = p[0]; y = p[1]; }
        xy[i] = Math.round(x * 100); xy[i + 1] = Math.round(y * 100);
      }
      this.src = null; this.xy = xy; this.index();
      return this;
    }
    // Tizim keyin qo'lda almashtirilganda: eski tizimga qaytarib, yangisidan qayta hisoblanadi
    reproject(from, to) {
      const L = Object.assign(new Layer(), this, { _f: null, _a: null, _g: null, _sf: null, mask: null, hid: null, hides: null, source: null, gz: null, disk: null }), n = this.xy.length, s = L.src = new Float64Array(n), t = from === "EPSG:3857" ? null : proj4("EPSG:3857", from);
      for (let i = 0; i < n; i += 2) { const x = this.xy[i] / 100, y = this.xy[i + 1] / 100, p = t ? t.forward([x, y]) : [x, y]; s[i] = p[0]; s[i + 1] = p[1]; }
      return L.project(to);
    }
    index() {
      const b = this.box = new Int32Array(this.n * 4), xy = this.xy; let X0 = Infinity, Y0 = Infinity, X1 = -Infinity, Y1 = -Infinity;
      for (let i = 0; i < this.n; i++) {
        let x0 = 2147483647, y0 = x0, x1 = -2147483648, y1 = x1;
        const e = this.v0(this.fEnd[i]);
        for (let v = this.v0(this.r0(i)); v < e; v++) { const x = xy[2 * v], y = xy[2 * v + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        b[4 * i] = x0; b[4 * i + 1] = y0; b[4 * i + 2] = x1; b[4 * i + 3] = y1;
        if (x0 <= x1) { X0 = Math.min(X0, x0); Y0 = Math.min(Y0, y0); X1 = Math.max(X1, x1); Y1 = Math.max(Y1, y1); }
      }
      this.view = this.extent = [X0 / 100, Y0 / 100, X1 / 100, Y1 / 100]; this.shown = this.n;
    }
    props(i) { const o = {}; for (const c of this.cols) { const v = c.num ? c.num[i] : c.vals[c.idx[i]]; o[c.label] = v == null || Number.isNaN(v) ? null : v; } return o; }
    get(i, k) { const c = this.cols.find(c => c.label === k); if (!c) return undefined; const v = c.num ? c.num[i] : c.vals[c.idx[i]]; return v == null || Number.isNaN(v) ? null : v; }
    rings(i) {
      const out = [];
      for (let r = this.r0(i); r < this.fEnd[i]; r++) { const c = []; for (let v = this.v0(r); v < this.rEnd[r]; v++) c.push([this.xy[2 * v] / 100, this.xy[2 * v + 1] / 100]); out.push(c); }
      return out;
    }
    geometry(i) {
      const rs = this.rings(i), t = this.type[i];
      if (t === PT) return rs[0].length === 1 ? new ol.geom.Point(rs[0][0]) : new ol.geom.MultiPoint(rs[0]);
      if (t === LN) return rs.length === 1 ? new ol.geom.LineString(rs[0]) : new ol.geom.MultiLineString(rs);
      if (rs.length === 1) return new ol.geom.Polygon(rs);
      const polys = [], holes = [];
      for (const r of rs) (Math.sign(signed(r)) === -this.outer ? holes : polys).push(r);
      if (!polys.length) polys.push(...holes.splice(0));
      const ps = polys.map(p => [p]);
      for (const h of holes) { const k = polys.findIndex(p => inside(h[0], p)); k >= 0 ? ps[k].push(h) : ps.push([h]); }
      return ps.length === 1 ? new ol.geom.Polygon(ps[0]) : new ol.geom.MultiPolygon(ps);
    }
    // Yer yuzasidagi haqiqiy maydon (m²): ol.sphere.getArea bilan bir xil formula, OpenLayers geometriyasi yaratilmasdan
    area(i) {
      if (this.type[i] !== PG) return 0;
      const xy = this.xy, K = 637813700, R = 6371008.8; let sum = 0;
      for (let r = this.r0(i); r < this.fEnd[i]; r++) {
        const s = this.v0(r), e = this.rEnd[r]; if (e - s < 3) continue;
        let x1 = xy[2 * e - 2], z1 = Math.tanh(xy[2 * e - 1] / K);
        for (let v = s; v < e; v++) { const x2 = xy[2 * v], z2 = Math.tanh(xy[2 * v + 1] / K); sum += (x2 - x1) / K * (2 + z1 + z2); x1 = x2; z1 = z2; }
      }
      return Math.abs(sum * R * R / 2);
    }
    areas() {
      if (!this._a) { const a = this._a = new Float64Array(this.n); for (let i = 0; i < this.n; i++) a[i] = this.area(i); }
      return this._a;
    }
    /* ---------- Filtr: viloyat / tuman ---------- */
    col(label) { const m = this._pick ||= this.full ? pickFields(this.cols.map(c => c.label)) : null; const k = m ? m[label] : label; return this.cols.find(c => c.label === k && c.vals); }
    // Obyektlarni viloyat va tumanga guruhlaydi. Nomlar turlicha yozilgan (rus, kirill, lotin) bo'lsa ham bitta viloyat bo'lib chiqadi.
    // lat(matn) — lotinga o'girish; at([x, y]) — shu nuqtadagi viloyat nomi (ustunlar umuman bo'lmasa)
    groups(lat, at) {
      if (this._g) return this._g;
      const cv = this.col("Viloyat"), ct = this.col("Tuman"), ci = this.col("Mahalla ID"), n = this.n;
      const vil = new Uint8Array(n), tum = new Uint16Array(n), V = [], T = [], vBy = new Map(), tBy = new Map(), byName = new Map();
      const addV = name => { let i = vBy.get(name); if (i == null) { i = V.length; V.push({ name, n: 0 }); vBy.set(name, i); } return i; };
      const addT = (key, v, name) => { let i = tBy.get(key); if (i == null) { i = T.length; T.push({ key, v, name, n: 0, names: new Map() }); tBy.set(key, i); } return i; };
      const approx = !cv && !ci;
      if (approx) {
        const cells = new Map(), C = 100000; // 1 km katak
        for (let i = 0; i < n; i++) {
          const x = Math.floor((this.box[4 * i] + this.box[4 * i + 2]) / 2 / C), y = Math.floor((this.box[4 * i + 1] + this.box[4 * i + 3]) / 2 / C), k = x * 1e6 + y;
          let v = cells.get(k); if (v == null) cells.set(k, v = addV(at([(x + 0.5) * C / 100, (y + 0.5) * C / 100]) || NOVIL));
          vil[i] = v;
        }
      }
      const nv = (cv?.vals.length || 0) + 1, nt = (ct?.vals.length || 0) + 1, combo = new Map();
      const keyAt = i => ((ci ? ci.idx[i] : 0) * nt + (ct ? ct.idx[i] : 0)) * nv + (approx ? vil[i] : cv ? cv.idx[i] : 0);
      const mk = approx ? Math.max(nv, V.length) : nv;
      const ka = approx ? i => ((ct ? ct.idx[i] : 0)) * mk + vil[i] : keyAt;
      for (let i = 0; i < n; i++) { const k = ka(i), c = combo.get(k); if (c) c.n++; else combo.set(k, { i, n: 1 }); }
      const rows = [...combo.values()].map(c => {
        const id = ci ? String(ci.vals[ci.idx[c.i]] ?? "") : "", byId = /^17\d{8}$/.test(id) && SOATO[id.slice(0, 4)];
        const raw = cv ? cv.vals[cv.idx[c.i]] : null, dn = ct ? ct.vals[ct.idx[c.i]] : null;
        // Viloyat nomi ustun: ayrim yozuvlarda mahalla ID boshqa viloyatniki bo'ladi. "Toshkent" (shahar yoki viloyat) ID bo'yicha ajratiladi.
        const nm = vilName(raw, lat), vn = byId && (!nm || (/^Toshkent/.test(nm) && /^Toshkent/.test(byId))) ? byId : nm;
        c.v = approx ? vil[c.i] : addV(vn || NOVIL);
        c.code = byId && byId === vn ? id.slice(0, 7) : null; c.d = dn == null ? "" : lat(String(dn)).replace(/\s+/g, " ").trim();
        return c;
      });
      for (const c of rows) if (c.code) { c.t = addT(c.code, c.v, c.d); const k = c.v + "|" + c.d.toLowerCase(); if (!byName.has(k)) byName.set(k, c.t); }
      for (const t of T) { const o = window.UZ_SOATO?.[t.key]; if (o) byName.set(t.v + "|" + o.toLowerCase(), tBy.get(t.key)); }
      for (const c of rows) {
        if (c.t == null) c.t = byName.get(c.v + "|" + c.d.toLowerCase()) ?? addT(V[c.v].name + "|" + c.d.toLowerCase(), c.v, c.d);
        V[c.v].n += c.n; const t = T[c.t]; t.n += c.n; if (c.d) t.names.set(c.d, (t.names.get(c.d) || 0) + c.n);
      }
      // tuman nomi: SOATO kodi bo'yicha rasmiysi, bo'lmasa eng ko'p uchragani
      for (const t of T) { t.name = window.UZ_SOATO?.[t.key] || [...t.names].sort((a, b) => b[1] - a[1])[0]?.[0] || "(nomsiz)"; delete t.names; }
      for (let i = 0; i < n; i++) { const c = combo.get(ka(i)); vil[i] = c.v; tum[i] = c.t; }
      return this._g = { vil, tum, V, T, approx };
    }
    // f: { v: [viloyat nomlari], t: [tuman kalitlari] } — bo'sh bo'lsa hammasi ko'rinadi
    setFilter(f, lat, at) {
      this._sf = null;
      if (!f?.v?.length) { this.mask = null; this.shown = this.n; this.view = this.extent; }
      else {
        const g = this.groups(lat, at), vs = new Set(f.v), ts = new Set(f.t || []);
        const part = new Set(g.T.filter(t => ts.has(t.key)).map(t => t.v)); // tumanlari alohida tanlangan viloyatlar
        const okT = g.T.map(t => vs.has(g.V[t.v].name) && (!part.has(t.v) || ts.has(t.key)));
        const m = this.mask = new Uint8Array(this.n), b = this.box; let k = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < this.n; i++) if (okT[g.tum[i]]) { m[i] = 1; k++; const o = 4 * i; if (b[o] < x0) x0 = b[o]; if (b[o + 1] < y0) y0 = b[o + 1]; if (b[o + 2] > x1) x1 = b[o + 2]; if (b[o + 3] > y1) y1 = b[o + 3]; }
        this.shown = k; this.view = k ? [x0 / 100, y0 / 100, x1 / 100, y1 / 100] : this.extent;
      }
      this.source?.refresh();
    }
    // Xaritada vaqtincha yashirish (js/hide.js): hisobot, jadval va eksportga ta'sir qilmaydi
    setHide(key, a) {
      const H = this.hides ||= new Map(); if (!a && !H.has(key)) return;
      a ? H.set(key, a) : H.delete(key);
      const v = [...H.values()];
      this.hid = v.length < 2 ? v[0] || null : v[0].map((x, i) => v.some(h => h[i]) ? 1 : 0);
      this.source?.refresh();
    }
    // Filtrdan o'tgan obyektlar (jadval, eksport, hisobot)
    visible() { return this.mask ? this._sf ||= this.features().filter(f => this.mask[f.i]) : this.features(); }
    total() { const a = this.areas(), m = this.mask; let s = 0; for (let i = 0; i < this.n; i++) if (!m || m[i]) s += a[i]; return s; }
    // Atribut jadvali va hisobot uchun: ol.Feature o'rnida yengil ko'rsatkichlar
    features() { if (!this._f) { this._f = new Array(this.n); for (let i = 0; i < this.n; i++) this._f[i] = new Ref(this, i); } return this._f; }

    /* Plitka: shu qismdagi obyektlar. Ekranda 1–2 px dan kichiklari bitta umumiy shaklga yig'iladi. */
    tile(ext, res, exact) {
      if (this.asleep) { this.missed = true; return []; }
      const RF = ol.render.Feature, pad = res * 8, k = 100, out = [], b = this.box, xy = this.xy;
      const x0 = (ext[0] - pad) * k, y0 = (ext[1] - pad) * k, x1 = (ext[2] + pad) * k, y1 = (ext[3] + pad) * k;
      const cell = res * k, W = Math.ceil((x1 - x0) / cell) + 1, H = Math.ceil((y1 - y0) / cell) + 1, tol = exact ? 0 : 0.6 * res * k;
      let grid = null;
      const mask = this.mask, hid = this.hid;
      for (let i = 0; i < this.n; i++) {
        if ((mask && !mask[i]) || (hid && hid[i])) continue;
        const o = 4 * i, a0 = b[o], b0 = b[o + 1], a1 = b[o + 2], b1 = b[o + 3];
        if (a0 > x1 || a1 < x0 || b0 > y1 || b1 < y0 || a0 > a1) continue;
        const t = this.type[i];
        if (!exact && a1 - a0 < cell && b1 - b0 < cell) {
          grid ||= [null, null, null];
          const cx = Math.floor(((a0 + a1) / 2 - x0) / cell), cy = Math.floor(((b0 + b1) / 2 - y0) / cell);
          if (cx >= 0 && cy >= 0 && cx < W && cy < H) (grid[t] ||= new Uint8Array(W * H))[cy * W + cx] = 1;
          continue;
        }
        const flat = [], ends = [], min = t === PG ? 4 : t === LN ? 2 : 1;
        for (let r = this.r0(i); r < this.fEnd[i]; r++) {
          const s = this.v0(r), e = this.rEnd[r], from = flat.length; let px = Infinity, py = Infinity;
          for (let v = s; v < e; v++) {
            const x = xy[2 * v], y = xy[2 * v + 1];
            if (tol && v > s && v < e - 1 && Math.abs(x - px) < tol && Math.abs(y - py) < tol) continue;
            flat.push(x / k, y / k); px = x; py = y;
          }
          if ((flat.length - from) / 2 < min && e - s >= min) { flat.length = from; for (let v = s; v < e; v++) flat.push(xy[2 * v] / k, xy[2 * v + 1] / k); }
          ends.push(flat.length);
        }
        const P = { __i: i };
        if (t === PT) out.push(new RF(flat.length > 2 ? "MultiPoint" : "Point", flat, [], 2, P, i));
        else if (t === LN) out.push(new RF(ends.length > 1 ? "MultiLineString" : "LineString", flat, ends, 2, P, i));
        else out.push(new RF("Polygon", flat, ends, 2, P, i));
      }
      grid?.forEach((g, t) => {
        if (!g) return;
        const flat = [], ends = [], c = cell / k, ox = x0 / k, oy = y0 / k;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
          if (!g[y * W + x]) continue;
          if (t === PT) { flat.push(ox + (x + 0.5) * c, oy + (y + 0.5) * c); continue; }
          let e = x; while (e + 1 < W && g[y * W + e + 1]) e++;
          const l = ox + x * c, r = ox + (e + 1) * c, d = oy + y * c, u = d + c;
          flat.push(l, d, l, u, r, u, r, d, l, d); ends.push(flat.length); x = e;
        }
        out.push(t === PT ? new RF("MultiPoint", flat, [], 2, { __agg: 1 }) : new RF("Polygon", flat, ends, 2, { __agg: 1 }));
      });
      return out;
    }
    olLayer(style, zIndex) {
      const MAXZ = 16;
      // overlaps: false — OpenLayers poligonlarni 200 tadan guruhlab bo'yaydi. Aks holda har biri alohida bo'yaladi: 3,5 mln poligonli
      // qatlamda bitta ko'rinishga 43 ming amal, videokarta (u butun Chrome uchun bitta) soniyalab band bo'lib, boshqa varaqlar ham sekinlashadi.
      const source = this.source = new ol.source.VectorTile({ format: new ol.format.GeoJSON(), wrapX: false, maxZoom: MAXZ, tileSize: 512, overlaps: false,
        tileUrlFunction: c => c.join("/"),
        tileLoadFunction: tile => tile.setLoader((ext, res) => tile.setFeatures(this.tile(ext, res, tile.getTileCoord()[0] >= MAXZ))) });
      source.getFeatures = () => this.visible();
      const layer = new ol.layer.VectorTile({ source, style, zIndex, extent: ol.extent.buffer(this.extent, 1000), declutter: false });
      layer.set("lite", this);
      return layer;
    }

    /* Saqlash: sarlavha (JSON) + massivlar, gzip. Koordinatalar farq ko'rinishida — fayl kichik chiqadi. */
    async pack() {
      const d = new Int32Array(this.xy.length); let px = 0, py = 0;
      for (let i = 0; i < d.length; i += 2) { d[i] = this.xy[i] - px; d[i + 1] = this.xy[i + 1] - py; px = this.xy[i]; py = this.xy[i + 1]; }
      const arrs = [d, this.rEnd, this.fEnd, this.type, ...this.cols.map(c => c.num || c.idx)];
      const head = new TextEncoder().encode(JSON.stringify({ v: 1, outer: this.outer, cols: this.cols.map(c => c.num ? { label: c.label } : { label: c.label, vals: c.vals }), len: arrs.map(a => a.length) }));
      const blob = new Blob(["RPL1", new Uint32Array([head.length]), head, ...arrs]);
      return this.gz = await new Response(blob.stream().pipeThrough(new CompressionStream("gzip"))).blob();
    }
    /* Uyqu: portal boshqa varaq ortida turganda katta massivlar xotiradan diskka (brauzerning yopiq papkasiga) ko'chiriladi,
       qaytilganda o'sha yerdan o'qiladi. Disk ishlamasa — siqilgan nusxadan (sekinroq). Filtr, uslub va tanlovlar o'zgarmaydi. */
    arrays(v) { // v berilsa — massivlarni o'rniga qo'yadi
      const ks = ["xy", "box", "rEnd", "fEnd", "type"];
      if (!v) return [...ks.map(k => this[k]), ...this.cols.map(c => c.num || c.idx)];
      ks.forEach((k, i) => { this[k] = v[i]; });
      this.cols.forEach((c, i) => { c[c.num ? "num" : "idx"] = v[ks.length + i]; });
    }
    async sleep(still) {
      if (this.asleep) return;
      if (!this.disk) this.disk = await Disk.put(this.arrays()).catch(e => (console.error(e), null));
      if (!this.disk && !this.gz) await this.pack();
      if (!still()) return; // yozish paytida foydalanuvchi qaytgan
      this.asleep = true; this.missed = false;
      this._f = this._sf = this._a = null;
      this.arrays(Array(5 + this.cols.length).fill(NOTHING));
    }
    async wake() {
      if (!this.asleep) return;
      let v = this.disk && await Disk.get(this.disk).catch(e => (console.error(e), this.disk = null));
      if (!v) { if (!this.gz) throw new Error("qatlam nusxasi topilmadi"); v = (await unpack(this.gz)).arrays(); }
      this.arrays(v);
      this._f = this._sf = this._a = null; // uyqu paytida hisoblangan bo'lsa — noto'g'ri
      this.asleep = false;
      if (this.missed) this.source?.refresh();
    }
  }
  const NOTHING = new Float64Array(0);
  // Vaqtinchalik disk (OPFS): har varaqning o'z papkasi bor, yopilgan varaqlarniki keyingi ochilishda o'chiriladi
  const Disk = (() => {
    const ME = "r-uyqu-" + crypto.randomUUID(); let dir = null, n = 0;
    const open = () => dir ||= (async () => {
      const root = await navigator.storage.getDirectory();
      await new Promise((ok, no) => { navigator.locks.request(ME, () => { ok(); return new Promise(() => {}); }).catch(no); }); // varaq yopilguncha band
      const busy = new Set((await navigator.locks.query()).held.map(l => l.name));
      for await (const k of root.keys()) if (k.startsWith("r-uyqu-") && !busy.has(k)) await root.removeEntry(k, { recursive: true }).catch(() => {});
      return root.getDirectoryHandle(ME, { create: true });
    })();
    return {
      clean: () => open(),
      async put(arrs) {
        const d = await open(), name = String(++n), h = await d.getFileHandle(name, { create: true }), w = await h.createWritable();
        try { for (const a of arrs) await w.write(a); await w.close(); }
        catch (e) { await w.abort().catch(() => {}); await d.removeEntry(name).catch(() => {}); throw e; }
        return { h, parts: arrs.map(a => [a.constructor, a.byteLength]) };
      },
      async get({ h, parts }) {
        const f = await h.getFile(), out = []; let o = 0;
        if (f.size !== parts.reduce((s, p) => s + p[1], 0)) throw new Error("vaqtinchalik fayl buzilgan");
        for (const [T, len] of parts) { out.push(new T(await f.slice(o, o + len).arrayBuffer())); o += len; }
        return out;
      }
    };
  })();
  Disk.clean().catch(() => {}); // oldingi varaqlardan qolgan vaqtinchalik fayllar
  async function unpack(gz) {
    // Oqimdan to'g'ridan-to'g'ri tayyor massivlarga o'qiladi — ochilgan fayl xotirada ikkinchi nusxa bo'lib turmaydi
    const rd = gz.stream().pipeThrough(new DecompressionStream("gzip")).getReader(); let b = new Uint8Array(0), p = 0;
    const bytes = async n => {
      const out = new Uint8Array(n); let o = 0;
      while (o < n) {
        if (p === b.length) { const { value, done } = await rd.read(); if (done) throw new Error("yengil qatlam fayli buzilgan"); b = value; p = 0; }
        const m = Math.min(n - o, b.length - p); out.set(b.subarray(p, p + m), o); o += m; p += m;
      }
      return out;
    };
    if (String.fromCharCode(...await bytes(4)) !== "RPL1") throw new Error("yengil qatlam fayli buzilgan");
    const h = JSON.parse(new TextDecoder().decode(await bytes(new DataView((await bytes(4)).buffer).getUint32(0, true))));
    let k = 0;
    const next = async T => new T((await bytes(h.len[k++] * T.BYTES_PER_ELEMENT)).buffer);
    const L = new Layer(); L.outer = h.outer;
    const xy = L.xy = await next(Int32Array); for (let i = 2; i < xy.length; i++) xy[i] += xy[i - 2];
    L.rEnd = await next(Uint32Array); L.fEnd = await next(Uint32Array); L.type = await next(Uint8Array); L.n = L.type.length;
    L.cols = [];
    for (const c of h.cols) L.cols.push(c.vals ? { label: c.label, vals: c.vals, idx: await next(Uint32Array) } : { label: c.label, num: await next(Float64Array) });
    L.index(); L.gz = gz;
    return L;
  }
  function signed(r) { let a = 0; const ox = r[0][0], oy = r[0][1]; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - ox) * (r[i][1] - oy) - (r[i][0] - ox) * (r[j][1] - oy); return a / 2; }
  function inside(p, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < (xj - xi) * (p[1] - yi) / (yj - yi) + xi) c = !c; } return c; }

  /* ---------- To'liq qatlam (GeoJSON) — hamma ustunlari bilan ixcham ko'rinishda ---------- */
  function fullBuilder() {
    const bld = new Builder({}), by = new Map();
    return {
      add(f) {
        if (!f?.geometry || !/^(Multi)?(Point|LineString|Polygon)$/.test(f.geometry.type) || !f.geometry.coordinates?.length) return;
        const n = bld.count; bld.geojson(f.geometry);
        for (const k in f.properties) if (!by.has(k)) {
          const c = { label: k, vals: [], map: new Map(), idx: new Grow(Uint32Array) }; by.set(k, c); bld.cols.push(c);
          const z = bld.code(c, null); for (let i = 0; i < n; i++) c.idx.push(z);
        }
        for (const c of bld.cols) c.idx.push(bld.code(c, f.properties?.[c.label] ?? null));
      },
      done() { const L = bld.finish(); L.full = true; return L.project("EPSG:4326"); }
    };
  }
  function fromFeatures(fs) { const b = fullBuilder(); for (const f of fs) b.add(f); return b.done(); }
  // Siqilgan GeoJSON: butun matn va obyektlar xotirada birdaniga turmaydi, har bir obyekt alohida o'qiladi
  async function fromGeojsonGz(gz) {
    const rd = gz.stream().pipeThrough(new DecompressionStream("gzip")).pipeThrough(new TextDecoderStream()).getReader(), b = fullBuilder();
    let s = "", i = 0, start = -1, depth = 0, str = false, inFs = false;
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      s += value;
      if (!inFs) { const k = /"features"\s*:\s*\[/.exec(s); if (!k) continue; i = k.index + k[0].length; inFs = true; }
      for (; i < s.length; i++) {
        const c = s.charCodeAt(i);
        if (str) { if (c === 92) i++; else if (c === 34) str = false; }
        else if (c === 34) str = true;
        else if (c === 123) { if (!depth++) start = i; }
        else if (c === 125 && !--depth) { b.add(JSON.parse(s.slice(start, i + 1))); start = -1; }
        else if (c === 93 && !depth) { rd.cancel().catch(() => {}); return b.done(); }
      }
      const cut = start < 0 ? s.length : start; i -= cut; if (start >= 0) start = 0; s = s.slice(cut);
    }
    return b.done();
  }
  // Yozuvli (__label) va ichki qatlamlarga bo'lingan qatlamlar odatdagidek chiziladi
  const canFull = rec => rec.kind === "vector" && !rec.field && !rec.points && /^(|GDB|GeoJSON)$/.test(rec.fmt || "");

  class Ref {
    constructor(L, i) { this.L = L; this.i = i; }
    get(k) { return this.L.get(this.i, k); }
    getProperties() { return this.L.props(this.i); }
    getGeometry() { return this.L.geometry(this.i); }
    getId() { return this.i + 1; }
    area() { return this.L._a ? this.L._a[this.i] : this.L.area(this.i); }
    hits(ext) { const b = this.L.box, o = 4 * this.i; return b[o] <= ext[2] * 100 && b[o + 2] >= ext[0] * 100 && b[o + 1] <= ext[3] * 100 && b[o + 3] >= ext[1] * 100; }
  }

  /* ---------- Oqimdan ketma-ket o'qish ---------- */
  class Bytes {
    constructor(stream, onBytes) { this.rd = stream.getReader(); this.b = new Uint8Array(0); this.p = 0; this.end = false; this.on = onBytes; }
    has(n) { return this.b.length - this.p >= n; }
    async fill(n) { // buferda kamida n bayt bo'lsin; oqim tugagan bo'lsa false
      if (this.has(n)) return true;
      const parts = [this.b.subarray(this.p)]; let len = parts[0].length;
      while (len < n && !this.end) { const { value, done } = await this.rd.read(); if (done) this.end = true; else { parts.push(value); len += value.length; this.on?.(value.length); } }
      const b = new Uint8Array(len); let o = 0; for (const x of parts) { b.set(x, o); o += x.length; }
      this.b = b; this.p = 0;
      return len >= n;
    }
    take(n) { const s = this.b.subarray(this.p, this.p + n); this.p += n; return s; }
    close() { this.rd.cancel().catch(() => {}); }
  }
  const view = u => new DataView(u.buffer, u.byteOffset, u.byteLength);

  async function dbfHead(B) {
    if (!await B.fill(32)) throw new Error(".dbf fayli buzilgan");
    const h = view(B.take(32)), n = h.getUint32(4, true), hlen = h.getUint16(8, true), rlen = h.getUint16(10, true), ldid = h.getUint8(29);
    if (hlen < 33 || !rlen || !await B.fill(hlen - 32)) throw new Error(".dbf sarlavhasi buzilgan");
    const u = B.take(hlen - 32), fields = []; let off = 1;
    const dec = decoder(null, ldid);
    for (let o = 0; o + 32 <= u.length && u[o] !== 0x0d; o += 32) {
      let e = 0; while (e < 11 && u[o + e]) e++;
      const len = u[o + 16]; fields.push({ name: dec(u.subarray(o, o + e)).trim(), type: String.fromCharCode(u[o + 11]), off, len }); off += len;
    }
    return { n, rlen, ldid, fields };
  }
  // Kodirovka: .cpg bo'lsa — o'sha; bo'lmasa UTF-8, u ham bo'lmasa kirill. Maydon chegarasida kesilgan UTF-8 harf tashlab yuboriladi.
  function decoder(cpg, ldid) {
    const cyr = new TextDecoder(ldid === 0x26 || ldid === 0x65 ? "ibm866" : "windows-1251"), u8 = new TextDecoder("utf-8", { fatal: true });
    let own = null, c = String(cpg || "").trim().toLowerCase();
    if (/^\d{3,5}$/.test(c)) c = c === "65001" ? "utf-8" : c === "866" ? "ibm866" : "windows-" + c;
    if (c && !/^utf-?8$/.test(c)) try { own = new TextDecoder(c); } catch {}
    return b => {
      if (own) return own.decode(b);
      for (let k = 0; k < 4 && k <= b.length; k++) { try { return u8.decode(b.subarray(0, b.length - k)); } catch {} if (b[b.length - 1 - k] < 0x80) break; }
      return cyr.decode(b);
    };
  }

  // Faylni ochmasdan: nechta obyekt, qanday ustunlar, hajmi
  async function peekShp(p) {
    const mb = ((p.shp.size || 0) + (p.dbf?.size || 0)) / 1048576;
    if (!p.dbf) return { count: 0, mb, pick: {}, fields: [] };
    const B = new Bytes(await p.dbf.stream());
    try { const h = await dbfHead(B); return { count: h.n, mb, pick: pickFields(h.fields.map(f => f.name)), fields: h.fields.map(f => f.name) }; } finally { B.close(); }
  }

  async function readShp(p, name, onPct) {
    const total = (p.shp.size || 0) + (p.dbf?.size || 0) || 1; let got = 0, lastT = 0;
    const on = n => { got += n; const t = Date.now(); if (t - lastT > 400) { lastT = t; onPct?.(Math.min(99, Math.round(got / total * 100))); } };
    const warn = [];
    let dbf = null, head = null, pick = {}, cpg = null;
    try {
      if (p.dbf) { dbf = new Bytes(await p.dbf.stream(), on); head = await dbfHead(dbf); cpg = p.cpg ? await p.cpg.text() : null; pick = pickFields(head.fields.map(f => f.name)); pickToifa(pick, head.fields.map(f => f.name), await dbfSample(dbf, head, cpg)); }
      const bld = new Builder(pick), rowOf = new Grow(Uint8Array); // rowOf[qator] = 1 — geometriyasi bor
      await shpGeoms(new Bytes(await p.shp.stream(), on), bld, rowOf, warn);
      if (!bld.count) throw new Error("ichida obyekt topilmadi");
      if (dbf) await dbfRows(dbf, head, pick, cpg, bld, rowOf, warn);
      return result(bld, pick, name, p.prj ? await p.prj.text() : null, warn, "SHP");
    } finally { dbf?.close(); }
  }
  async function shpGeoms(B, bld, rowOf, warn) {
    try {
      if (!await B.fill(100) || view(B.b).getInt32(B.p) !== 9994) throw new Error(".shp fayli buzilgan");
      B.take(100);
      while (B.has(8) || await B.fill(8)) {
        const len = view(B.take(8)).getInt32(4) * 2;
        if (len < 4) { warn.push(".shp ichida buzilgan yozuv bor — undan keyingisi o'qilmadi"); break; }
        if (!B.has(len) && !await B.fill(len)) { warn.push(".shp oxirigacha to'liq emas — mavjud qismi olindi"); break; }
        const v = view(B.take(len)), t = v.getInt32(0, true) % 10;
        const ok = len > 4 && (t === 1 ? point(v, bld) : t === 8 ? multipoint(v, bld) : t === 3 || t === 5 ? parts(v, bld, t === 5 ? PG : LN) : false);
        rowOf.push(ok ? 1 : 0);
      }
    } finally { B.close(); }
  }
  function point(v, bld) { const x = v.getFloat64(4, true), y = v.getFloat64(12, true); if (!isFinite(x) || !isFinite(y)) return false; bld.pt(x, y); bld.ring(); bld.end(PT); return true; }
  function multipoint(v, bld) { const n = v.getInt32(36, true); if (n < 1) return false; for (let i = 0; i < n; i++) bld.pt(v.getFloat64(40 + 16 * i, true), v.getFloat64(48 + 16 * i, true)); bld.ring(); bld.end(PT); return true; }
  function parts(v, bld, type) {
    const np = v.getInt32(36, true), n = v.getInt32(40, true); if (np < 1 || n < 2) return false;
    const o = 44 + 4 * np;
    for (let k = 0; k < np; k++) {
      const s = v.getInt32(44 + 4 * k, true), e = k + 1 < np ? v.getInt32(48 + 4 * k, true) : n;
      for (let i = s; i < e; i++) bld.pt(v.getFloat64(o + 16 * i, true), v.getFloat64(o + 8 + 16 * i, true));
      bld.ring();
    }
    bld.end(type); return true;
  }
  // Boshidagi 2000 qator — oqimdan olib tashlanmaydi, dbfRows ularni qaytadan o'qiydi
  async function dbfSample(B, head, cpg) {
    const n = Math.min(2000, head.n), dec = decoder(cpg, head.ldid), rows = [];
    if (!n) return rows;
    await B.fill(n * head.rlen);
    for (let i = 0; i < n && B.has((i + 1) * head.rlen); i++) {
      const o = B.p + i * head.rlen;
      rows.push(head.fields.map(f => f.type === "C" ? dec(B.b.subarray(o + f.off, o + f.off + f.len)).replace(/\0/g, "").trim() : null));
    }
    return rows;
  }
  async function dbfRows(B, head, pick, cpg, bld, rowOf, warn) {
    const dec = decoder(cpg, head.ldid);
    const cols = bld.cols.map(c => ({ c, f: head.fields.find(f => f.name === pick[c.label]), seen: new Map() }));
    let row = 0;
    for (; row < rowOf.n; row++) {
      if (row >= head.n || (!B.has(head.rlen) && !await B.fill(head.rlen))) break;
      const u = B.take(head.rlen);
      if (!rowOf.a[row]) continue;
      for (const { c, f, seen } of cols) {
        let s = f.off, e = f.off + f.len; while (e > s && (u[e - 1] === 32 || u[e - 1] === 0)) e--; while (s < e && u[s] === 32) s++;
        const raw = u.subarray(s, e), key = String.fromCharCode.apply(null, raw);
        if (c.num) { const v = key === "" ? NaN : Number(key.replace(",", ".")); c.num.push(isFinite(v) ? Math.round(v * 100) / 100 : NaN); continue; }
        let i = seen.get(key);
        if (i == null) { const t = key === "" ? null : dec(raw).trim(); i = bld.code(c, t != null && /[NF]/.test(f.type) && isFinite(t) ? Number(t) : t); seen.set(key, i); }
        c.idx.push(i);
      }
    }
    const n = bld.count; let miss = 0;
    for (const { c } of cols) { const g = c.num || c.idx; while (g.n < n) { g.push(c.num ? NaN : bld.code(c, null)); miss++; } }
    if (miss) warn.push(".dbf da qatorlar .shp dagidan kam — ayrim obyektlar atributsiz");
  }
  // gdb.js uchun: jadval qatorlari birma-bir beriladi
  function fromRows(pick) {
    const bld = new Builder(pick);
    return { want: new Set(Object.values(pick)), add(props, g) {
      bld.geojson(g);
      for (const c of bld.cols) { const v = props[pick[c.label]]; if (c.num) { const x = v == null || v === "" ? NaN : Number(v); c.num.push(isFinite(x) ? Math.round(x * 100) / 100 : NaN); } else c.idx.push(bld.code(c, typeof v === "string" ? v.trim() || null : v ?? null)); }
    }, done: (name, prj, warn) => result(bld, pick, name, prj, warn, "GDB") };
  }
  function result(bld, pick, name, prj, warn, fmt) {
    const lt = bld.finish(), gj = lt.sample(), no = missing(pick);
    const got = Object.keys(pick);
    warn.unshift(`yengil yuklandi (${lt.n} obyekt)${got.length ? `: ${got.join(", ")}` : ""}${no.length ? `. Faylda topilmagan ustun: ${no.join(", ")}` : ""}`);
    return { kind: "vector", name, lt, geojson: gj, prj, sample: [lt.src[0], lt.src[1]], count: lt.n, fmt, warn };
  }

  window.LITE = { pickFields, pickToifa, missing, peekShp, readShp, fromRows, unpack, fromFeatures, fromGeojsonGz, canFull, AREA, AREA_GA, WANT: WANT.map(w => w.label) };
})();
