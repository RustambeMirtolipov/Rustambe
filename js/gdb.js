/* ESRI File Geodatabase (.gdb papkasi) o'quvchisi — OpenFileGDB formati (ArcGIS 10+).
   Format tavsifi: GDAL OpenFileGDB hujjati (Even Rouault). Faqat o'qish; egri segmentlar (yoy) to'g'ri chiziq bilan olinadi. */
(function () {
  "use strict";
  const td16 = new TextDecoder("utf-16le"), td8 = new TextDecoder("utf-8");

  class R {
    constructor(buf, pos = 0) { this.b = new Uint8Array(buf); this.v = new DataView(buf); this.p = pos; }
    u8() { return this.b[this.p++]; }
    u16() { const x = this.v.getUint16(this.p, true); this.p += 2; return x; }
    i16() { const x = this.v.getInt16(this.p, true); this.p += 2; return x; }
    i32() { const x = this.v.getInt32(this.p, true); this.p += 4; return x; }
    u32() { const x = this.v.getUint32(this.p, true); this.p += 4; return x; }
    f32() { const x = this.v.getFloat32(this.p, true); this.p += 4; return x; }
    f64() { const x = this.v.getFloat64(this.p, true); this.p += 8; return x; }
    i64() { const lo = this.v.getUint32(this.p, true), hi = this.v.getInt32(this.p + 4, true); this.p += 8; return hi * 4294967296 + lo; }
    str16(n) { const s = td16.decode(this.b.subarray(this.p, this.p + n * 2)); this.p += n * 2; return s; }
    bytes(n) { const s = this.b.subarray(this.p, this.p + n); this.p += n; return s; }
    vu() { let r = 0, m = 1, c; do { c = this.b[this.p++]; r += (c & 0x7f) * m; m *= 128; } while (c & 0x80); return r; }
    vi() { let c = this.b[this.p++]; const neg = c & 0x40; let r = c & 0x3f, m = 64; while (c & 0x80) { c = this.b[this.p++]; r += (c & 0x7f) * m; m *= 128; } return neg ? -r : r; }
  }

  let utf8 = true; // jadval sarlavhasida: matnlar UTF-8 yoki UTF-16
  const T = { I16: 0, I32: 1, F32: 2, F64: 3, STR: 4, DATE: 5, OID: 6, GEOM: 7, BIN: 8, RASTER: 9, GUID: 10, GLOBALID: 11, XML: 12, I64: 13, DATEONLY: 14, TIMEONLY: 15, DATETZ: 16 };

  // alwaysDef: standart qiymat uzunligi baytlari doim yoziladi (ArcGIS/GDAL) — aks holda faqat flag & 4 bo'lsa
  function readFields(r, alwaysDef = true) {
    const start = r.p, hsize = r.i32(); // header size
    const ver = r.i32();
    if (ver !== 4 && ver !== 6) throw new Error(`geobaza versiyasi qo'llab-quvvatlanmaydi (${ver}) — ArcGIS 10 yoki undan yangi kerak`);
    const flags = r.u32();
    const tHasM = !!(flags & (1 << 30)), tHasZ = !!(flags & (1 << 31));
    utf8 = !!(flags & 0x100);
    const n = r.u16();
    const fields = []; let geom = null;
    for (let i = 0; i < n; i++) {
      const name = r.str16(r.u8()); r.str16(r.u8());
      const type = r.u8(); const f = { name, type, nullable: false };
      if (type === T.OID) { r.u8(); r.u8(); }
      else if (type === T.GEOM || type === T.RASTER) {
        // GDAL filegdbtable.cpp bilan bir xil tartibda
        r.u8(); f.nullable = !!(r.u8() & 1);
        if (type === T.RASTER) r.str16(r.u8());
        const wl = r.u16(); f.wkt = td16.decode(r.bytes(wl));
        const gf = r.u8(); f.hasM = !!(gf & 2); f.hasZ = !!(gf & 4);
        if (type === T.GEOM || gf > 0) {
          f.xo = r.f64(); f.yo = r.f64(); f.xys = r.f64();
          if (f.hasM) { f.mo = r.f64(); f.ms = r.f64(); }
          if (f.hasZ) { f.zo = r.f64(); f.zs = r.f64(); }
          r.f64(); if (f.hasM) r.f64(); if (f.hasZ) r.f64(); // tolerances
        }
        if (type === T.RASTER) { f.rtype = r.u8(); }
        else {
          r.f64(); r.f64(); r.f64(); r.f64(); // xmin ymin xmax ymax
          if (tHasZ) { r.f64(); r.f64(); }
          if (tHasM) { r.f64(); r.f64(); }
          r.u8(); const g = r.u32(); if (g < 1 || g > 3) throw new Error("fazoviy indeks to'ri o'qilmadi"); r.p += 8 * g;
          geom = f;
        }
      } else if (type === T.STR) { r.i32(); const fl = r.u8(); f.nullable = !!(fl & 1); if (alwaysDef || fl & 4) { const n = r.vu(); r.p += n; } }
      else if (type === T.BIN || type === T.GUID || type === T.GLOBALID || type === T.XML) { r.u8(); f.nullable = !!(r.u8() & 1); }
      else { r.u8(); const fl = r.u8(); f.nullable = !!(fl & 1); if (alwaysDef || fl & 4) { const n = r.u8(); r.p += n; } }
      fields.push(f);
    }
    // Tekshiruv: maydonlar bo'limi sarlavhadagi o'lchamda tugashi kerak
    const ok = Math.abs(r.p - (start + 4 + hsize)) <= 2 && fields.every(f => f.name && /^[^\u0000-\u001f]+$/.test(f.name));
    return { fields, geom, gtype: flags & 0xff, ok, ver };
  }

  // .gdbtablx: qator raqami → .gdbtable dagi siljish (0 = o'chirilgan)
  function offsets(xbuf) {
    const r = new R(xbuf);
    r.i32(); const n1024 = r.i32(), nRows = r.i32(), sz = r.i32();
    const get = i => { const o = 16 + i * sz; let v = 0, m = 1; for (let k = 0; k < sz; k++) { v += r.b[o + k] * m; m *= 256; } return v; };
    const out = [];
    const tail = 16 + n1024 * 1024 * sz;
    let sparse = null;
    if (n1024 && xbuf.byteLength >= tail + 16) {
      const t = new R(xbuf, tail), words = t.i32(), nb = t.i32(); t.i32(); t.i32(); // nb — jami bloklar (bitmap bitlari)
      if (words) { sparse = []; for (let b = 0; b < nb; b++) if (r.b[tail + 16 + (b >> 3)] & (1 << (b & 7))) sparse.push(b); }
    }
    if (sparse) {
      let idx = 0;
      for (const blk of sparse) for (let k = 0; k < 1024; k++, idx++) { const o = get(idx); if (o) out.push([blk * 1024 + k + 1, o]); }
    } else for (let i = 0; i < nRows; i++) { const o = get(i); if (o) out.push([i + 1, o]); }
    return out;
  }

  function ringArea(r) { let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return a / 2; } // <0: soat yo'nalishida
  function inRing(pt, r) { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; }

  function readGeom(buf, g) {
    const r = new R(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
    const t = r.vu(), base = t % 256;
    const hasZ = g.hasZ && (t & 0x80000000 || [9, 11, 10, 13, 19, 15, 20, 18, 54].includes(base));
    const hasM = g.hasM && (t & 0x40000000 || [21, 11, 23, 13, 25, 15, 28, 18].includes(base));
    const X = v => v / g.xys + g.xo, Y = v => v / g.xys + g.yo;
    const kind = [1, 9, 11, 21, 52].includes(base) ? "pt" : [8, 20, 18, 28, 53].includes(base) ? "mpt" : [3, 10, 13, 23, 50].includes(base) ? "line" : [5, 19, 15, 25, 51].includes(base) ? "poly" : null;
    if (!kind) return null; // multipatch va h.k.
    if (kind === "pt") {
      const x = r.vu(); if (x === 0) return null; const y = r.vu();
      const c = [(x - 1) / g.xys + g.xo, (y - 1) / g.xys + g.yo];
      if (hasZ) c.push((r.vu() - 1) / g.zs + g.zo);
      return { type: "Point", coordinates: c };
    }
    const np = r.vu(); if (!np) return null;
    const nparts = kind === "mpt" ? 1 : r.vu();
    if (t & 0x20000000) r.vu(); // egri segmentlar soni
    r.vu(); r.vu(); r.vu(); r.vu(); // bbox
    const cnt = []; let s = 0;
    for (let i = 0; i < nparts - 1; i++) { const c = r.vu(); cnt.push(c); s += c; }
    cnt.push(np - s);
    const pts = new Array(np); let dx = 0, dy = 0;
    for (let i = 0; i < np; i++) { dx += r.vi(); dy += r.vi(); pts[i] = [X(dx), Y(dy)]; }
    if (hasZ) { let dz = 0; for (let i = 0; i < np; i++) { dz += r.vi(); pts[i].push(dz / g.zs + g.zo); } }
    if (kind === "mpt") return np === 1 ? { type: "Point", coordinates: pts[0] } : { type: "MultiPoint", coordinates: pts };
    const parts = []; let o = 0; for (const c of cnt) { parts.push(pts.slice(o, o + c)); o += c; }
    if (kind === "line") return parts.length === 1 ? { type: "LineString", coordinates: parts[0] } : { type: "MultiLineString", coordinates: parts };
    // Ko'pburchak: ESRI'da tashqi halqa soat yo'nalishida (ringArea < 0), teshik — teskari
    const outer = [], holes = [];
    for (const p of parts) { if (p.length < 4) continue; (ringArea(p) < 0 ? outer : holes).push(p); }
    if (!outer.length) { outer.push(...holes.splice(0)); }
    const polys = outer.map(o => [o]);
    for (const h of holes) { const k = outer.findIndex(o => inRing(h[0], o)); if (k >= 0) polys[k].push(h); else polys.push([h]); }
    // GeoJSON (RFC 7946): tashqi halqa soat teskari, teshik soat bo'yicha
    for (const p of polys) p.forEach((ring, i) => { const a = ringArea(ring); if (i === 0 ? a < 0 : a > 0) ring.reverse(); });
    if (!polys.length) return null;
    return polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys };
  }

  const pad2 = n => String(n).padStart(2, "0");
  function oleDate(d, dateOnly) {
    const ms = Math.round((d - 25569) * 86400000); const t = new Date(ms);
    if (!isFinite(ms)) return null;
    const s = `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
    return dateOnly || (t.getUTCHours() + t.getUTCMinutes() + t.getUTCSeconds() === 0) ? s : `${s} ${pad2(t.getUTCHours())}:${pad2(t.getUTCMinutes())}:${pad2(t.getUTCSeconds())}`;
  }
  const guid = b => { const h = [...b].map(x => x.toString(16).padStart(2, "0")); const o = [3, 2, 1, 0, 5, 4, 7, 6, 8, 9, 10, 11, 12, 13, 14, 15].map(i => h[i]); return `{${o.slice(0, 4).join("")}-${o.slice(4, 6).join("")}-${o.slice(6, 8).join("")}-${o.slice(8, 10).join("")}-${o.slice(10).join("")}}`.toUpperCase(); };

  // Bitta jadval: { name, fields, geom, rows: [{oid, props, geometry}] }
  // lite: { want: Set(ustunlar), add(props, geometry) } — faqat kerakli ustunlar o'qilib, qator darhol uzatiladi (rows yig'ilmaydi)
  function readTable(tbuf, xbuf, limit = Infinity, lite = null) {
    const r = new R(tbuf);
    r.i32(); r.i32(); r.i32(); r.i32(); r.i32(); r.i32(); r.i64();
    const fdo = r.i64(); r.p = fdo;
    let h, err1; try { h = readFields(r, true); } catch (e) { h = { ok: false }; err1 = e; }
    if (!h.ok) { r.p = fdo; let h2; try { h2 = readFields(r, false); } catch (e) { h2 = { ok: false }; } if (h2.ok || !h.fields) h = h2; }
    if (!h.fields) throw err1 || new Error("maydonlar tavsifi o'qilmadi");
    const { fields, geom, gtype } = h;
    const nNull = fields.filter(f => f.nullable).length, nb = Math.ceil(nNull / 8);
    const rows = [], offs = offsets(xbuf); let seen = 0, noGeom = 0, badGeom = 0, badRow = 0, firstErr = "";
    for (const [oid, off] of offs) {
      if (rows.length >= limit) break;
      r.p = off;
      const size = r.i32(); if (size <= 0) continue;
      const end = r.p + size;
      const nulls = r.bytes(nb);
      let ni = 0; const props = {}; let g = null;
      for (const f of fields) {
        if (f.type === T.OID) { props[f.name] = oid; continue; }
        if (f.nullable) { const isNull = nulls[ni >> 3] & (1 << (ni & 7)); ni++; if (isNull) { if (f.type !== T.GEOM) props[f.name] = null; continue; } }
        switch (f.type) {
          case T.I16: props[f.name] = r.i16(); break;
          case T.I32: props[f.name] = r.i32(); break;
          case T.F32: props[f.name] = r.f32(); break;
          case T.F64: props[f.name] = r.f64(); break;
          case T.I64: props[f.name] = r.i64(); break;
          case T.DATE: case T.DATEONLY: props[f.name] = oleDate(r.f64(), f.type === T.DATEONLY); break;
          case T.TIMEONLY: { const d = r.f64(); props[f.name] = oleDate(d).slice(11) || "00:00:00"; break; }
          case T.DATETZ: props[f.name] = oleDate(r.f64()); r.i16(); break;
          case T.STR: case T.XML: { const n = r.vu(); if (lite && !lite.want.has(f.name)) { r.p += n; break; } props[f.name] = (utf8 || f.type === T.XML ? td8 : td16).decode(r.bytes(n)); break; }
          case T.GUID: case T.GLOBALID: props[f.name] = guid(r.bytes(16)); break;
          case T.GEOM: { const n = r.vu(); try { g = readGeom(r.bytes(n), f); } catch (e) { g = null; badGeom++; if (badGeom === 1) console.warn("gdb geometriya", e); } break; }
          case T.RASTER: { if (f.rtype === 1) r.p += 4; else { const n = r.vu(); r.p += n; } break; }
          default: { const n = r.vu(); r.p += n; } // binary
        }
        if (r.p > end) break;
      }
      if (r.p > end) { badRow++; firstErr ||= `qator ${oid}: uzunligi ${size}, o'qildi ${r.p - end + size}`; continue; }
      seen++;
      if (lite) { if (g) lite.add(props, g); else noGeom++; continue; }
      rows.push({ oid, props, geometry: g });
    }
    if (!seen && badRow) throw new Error(`jadval qatorlari o'qilmadi (${badRow} ta) — ${firstErr}. v${h.ver}${h.ok ? "" : ", sarlavha mos emas"}; maydon turlari: ${fields.map(f => f.name + ":" + f.type + (f.nullable ? "?" : "")).join(", ")}`);
    return { fields, geom, gtype, rows, badGeom, badRow, noGeom, total: offs.length };
  }

  // files: [{ name: "a00000009.gdbtable", buf: () => Promise<ArrayBuffer> }] — bitta .gdb papkasidagilar
  async function read(files, gdbName, onLayer, askLite) {
    try { return await read1(files, gdbName, onLayer, askLite); }
    catch (e) { return { results: [], notes: [`${gdbName}: o'qilmadi — ${e.message || e}`] }; }
  }
  async function read1(files, gdbName, onLayer, askLite) {
    const by = new Map(files.map(f => [f.name.toLowerCase(), f]));
    const get = n => by.get(n);
    const cat1 = get("a00000001.gdbtable"), cat2 = get("a00000001.gdbtablx");
    const notes = [], results = []; let got = 0;
    let list;
    if (cat1 && cat2) {
      const cat = readTable(await cat1.buf(), await cat2.buf());
      list = cat.rows.map(rw => ({ id: rw.oid, name: rw.props.Name ?? rw.props.name, fmt: rw.props.FileFormat ?? 0 }))
        .filter(x => x.name && !/^GDB_/i.test(x.name) && x.fmt === 0);
    } else {
      list = [...by.keys()].map(k => /^a([0-9a-f]{8})\.gdbtable$/.exec(k)).filter(Boolean).map(m => ({ id: parseInt(m[1], 16), name: null })).filter(x => x.id > 8);
      notes.push(`${gdbName}: katalog (a00000001) yo'q — jadval nomlari raqam bilan`);
    }
    for (const it of list) {
      const fn = "a" + it.id.toString(16).padStart(8, "0");
      const tb = get(fn + ".gdbtable"), tx = get(fn + ".gdbtablx");
      const nm = it.name || fn;
      if (!tb || !tx) { notes.push(`${gdbName}/${nm}: fayli yetishmayapti (${fn}.gdbtable / .gdbtablx)`); continue; }
      try {
        const tbuf = await tb.buf(), xbuf = await tx.buf();
        const prjOf = g => g.wkt && !/^\{B286C06B/i.test(g.wkt) ? g.wkt : null;
        if (askLite) {
          const h = readTable(tbuf, xbuf, 0);
          const pick = h.geom && LITE.pickFields(h.fields.filter(f => f.type !== T.GEOM).map(f => f.name));
          if (pick && await askLite({ name: nm, count: h.total, mb: tbuf.byteLength / 1048576, pick })) {
            const cn = h.fields.filter(f => f.type === T.STR).map(f => f.name);
            LITE.pickToifa(pick, cn, readTable(tbuf, xbuf, 2000).rows.map(r => cn.map(n => r.props[n])));
            const L = LITE.fromRows(pick), t = readTable(tbuf, xbuf, Infinity, L), warn = [];
            if (t.badRow) warn.push(`${t.badRow} ta qator o'qilmadi`);
            if (t.noGeom) warn.push(`${t.noGeom} ta yozuvda geometriya yo'q`);
            const res = L.done(nm, prjOf(t.geom), warn);
            if (!res.count) { notes.push(`${gdbName}/${nm}: qatlam bo'sh`); continue; }
            if (onLayer) { got++; await onLayer(res); } else results.push(res);
            continue;
          }
        }
        const t = readTable(tbuf, xbuf);
        if (!t.geom) { notes.push(`${gdbName}/${nm}: geometriyasiz jadval (${t.rows.length} qator) — o'tkazib yuborildi`); continue; }
        const feats = t.rows.filter(rw => rw.geometry).map(rw => ({ type: "Feature", properties: rw.props, geometry: rw.geometry }));
        const noG = t.rows.length - feats.length;
        if (t.badRow) notes.push(`${gdbName}/${nm}: ${t.badRow} ta qator o'qilmadi`);
        if (t.badGeom) notes.push(`${gdbName}/${nm}: ${t.badGeom} ta obyekt geometriyasi o'qilmadi`);
        if (!feats.length) { notes.push(`${gdbName}/${nm}: ${t.rows.length ? `${t.rows.length} ta yozuv bor, lekin geometriyasi bo'sh` : "qatlam bo'sh (0 ta yozuv)"}`); continue; }
        if (noG - t.badGeom > 0) notes.push(`${gdbName}/${nm}: ${noG - t.badGeom} ta yozuvda geometriya yo'q — o'tkazib yuborildi`);
        let first = null;
        const find = c => { if (first) return; if (typeof c[0] === "number") first = c; else c.forEach(find); };
        feats.slice(0, 5).forEach(f => find(f.geometry.coordinates));
        const res = { kind: "vector", name: nm, geojson: { type: "FeatureCollection", features: feats }, prj: prjOf(t.geom), sample: first, count: feats.length, fmt: "GDB" }; t.rows = null;
        if (onLayer) { got++; await onLayer(res); } else results.push(res);
      } catch (e) { console.error(e); notes.push(`${gdbName}/${nm}: o'qilmadi — ${e.message || e}`); }
    }
    if (!results.length && !got && !notes.length) notes.push(`${gdbName}: geobazada xarita qatlami topilmadi`);
    return { results, notes };
  }

  window.GDB = { read, readTable };
})();
