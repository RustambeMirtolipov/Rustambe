/* Fayllarni o'qish: .zip ochish, .shp (vektor), GeoTIFF / .tif+.tfw / .jpg/.png + world fayl (rastr). */
(function () {
  const RASTER = ["tif", "tiff", "jpg", "jpeg", "png"];
  const WORLD = ["tfw", "tifw", "tiffw", "jgw", "jpgw", "jpegw", "pgw", "pngw", "wld"];
  const MAX_PX = 4096; // brauzerda ko'rsatish uchun rastrning eng katta tomoni
  const TABLE = ["txt", "csv", "xyz", "xlsx", "xls", "ods"];
  const VEC = ["kml", "kmz", "gpx", "geojson", "json", "dxf"];
  // Brauzerda o'qib bo'lmaydigan formatlar uchun tushuntirish
  const NOTE = {
    dwg: "DWG — AutoCAD'ning yopiq formati, brauzerda o'qilmaydi. AutoCAD'da Save As → \"AutoCAD DXF\" qilib, .dxf ni yuklang",
    map: ".map ikki xil bo'ladi (MapInfo yoki OziExplorer). Qaysi dasturdan ekanini ayting, ulab beraman. Hozircha MapInfo'dan .shp/.kml ga eksport qiling",
    tab: "MapInfo .tab hozircha o'qilmaydi — MapInfo'da .shp yoki .kml ga eksport qiling",
    gdb: "ArcGIS geobazasi (.gdb) brauzerda o'qilmaydi — ArcGIS'da qatlamni .shp yoki .kml ga eksport qiling",
    lyr: "ArcGIS .lyr faqat uslub fayli, ichida ma'lumot yo'q — asl .shp ni yuklang",
    lyrx: "ArcGIS .lyrx faqat uslub fayli, ichida ma'lumot yo'q — asl .shp ni yuklang",
    mxd: "ArcMap loyiha fayli (.mxd) ichida ma'lumot yo'q — qatlamlarni .shp/.kml qilib eksport qiling",
    aprx: "ArcGIS Pro loyiha fayli (.aprx) ichida ma'lumot yo'q — qatlamlarni .shp/.kml qilib eksport qiling",
    qgz: "QGIS loyiha fayli (.qgz) ichida ma'lumot yo'q — qatlamni o'ng tugma → Export → Save Features As (.shp, .kml, .geojson yoki .dxf) qiling",
    qgs: "QGIS loyiha fayli (.qgs) ichida ma'lumot yo'q — qatlamni Export → Save Features As (.shp, .kml, .geojson) qiling",
    gpkg: "GeoPackage (.gpkg) hozircha ulanmagan — QGIS'da .shp yoki .geojson ga eksport qiling (kerak bo'lsa keyin qo'shamiz)"
  };

  const ext = n => (n.toLowerCase().match(/\.([a-z0-9-]+)$/) || [, ""])[1];
  const base = n => n.replace(/^.*[\\/]/, "").replace(/\.aux\.xml$/i, "").replace(/\.[^.]+$/, "").toLowerCase();
  const short = n => n.replace(/^.*[\\/]/, "");

  // Fayllar ro'yxatini (zip ichidagilar bilan) yagona ko'rinishga keltirish
  async function expand(files, notes) {
    const out = [];
    for (const f of files) {
      const e = ext(f.name);
      if (e === "zip") {
        const zip = await JSZip.loadAsync(f);
        const entries = Object.values(zip.files).filter(z => !z.dir && !/__MACOSX|\/\._/.test(z.name));
        for (const z of entries) {
          if (ext(z.name) === "zip") { notes.push(`${short(z.name)}: zip ichidagi zip ochilmaydi`); continue; }
          out.push({ name: short(z.name), blob: () => z.async("blob"), text: () => z.async("string"), buf: () => z.async("arraybuffer") });
        }
      } else if (NOTE[e]) {
        notes.push(`${f.name}: ${NOTE[e]}`);
      } else if (e === "rar") {
        notes.push(`${f.name}: .rar hozircha qo'llab-quvvatlanmaydi — .zip ga o'tkazib yuklang`);
      } else if (e === "x-feat") {
        notes.push(`${f.name}: .x-feat formati hali ulanmagan — namunasini yuboring`);
      } else {
        out.push({ name: f.name, blob: async () => f, text: () => f.text(), buf: () => f.arrayBuffer() });
      }
    }
    return out;
  }

  // Bir xil nomli fayllarni to'plamlarga ajratish (masalan uchastka.shp/.dbf/.prj)
  function bundle(list) {
    const m = new Map();
    for (const f of list) {
      const b = base(f.name);
      if (!m.has(b)) m.set(b, { name: b, parts: {} });
      const key = /\.aux\.xml$/i.test(f.name) ? "aux" : ext(f.name);
      m.get(b).parts[key] = f;
    }
    return [...m.values()];
  }

  function parseWorld(txt) {
    const v = txt.trim().split(/\s+/).map(Number);
    if (v.length < 6 || v.some(x => !isFinite(x))) throw new Error("world fayl noto'g'ri");
    return { A: v[0], D: v[1], B: v[2], E: v[3], C: v[4], F: v[5] };
  }
  function worldExtent(w, width, height) {
    const minx = w.C - w.A / 2, maxy = w.F - w.E / 2;
    const maxx = minx + w.A * width, miny = maxy + w.E * height;
    return [Math.min(minx, maxx), Math.min(miny, maxy), Math.max(minx, maxx), Math.max(miny, maxy)];
  }

  async function readVector(b) {
    const p = b.parts;
    const shpBuf = await p.shp.buf();
    const obj = { shp: shpBuf };
    if (p.dbf) {
      obj.dbf = await p.dbf.buf();
      if (p.cpg) obj.cpg = (await p.cpg.text()).trim();
      else {
        // .cpg yo'q: UTF-8 bo'lmasa, kirill (windows-1251) deb olamiz
        try { new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(obj.dbf).slice(0, 200000)); obj.cpg = "UTF-8"; }
        catch { obj.cpg = "windows-1251"; }
      }
    }
    const gj = await shp(obj);
    gj.features = (gj.features || []).filter(f => f.geometry);
    let first = null;
    const find = c => { if (first) return; if (typeof c[0] === "number") first = c; else c.forEach(find); };
    gj.features.slice(0, 5).forEach(f => find(f.geometry.coordinates));
    return { kind: "vector", name: b.name, geojson: gj, prj: p.prj ? await p.prj.text() : null, sample: first, count: gj.features.length };
  }

  async function readRaster(b) {
    const p = b.parts;
    const e = RASTER.find(x => p[x]);
    const file = p[e];
    const wf = WORLD.find(x => p[x]);
    const world = wf ? parseWorld(await p[wf].text()) : null;
    const prj = p.prj ? await p.prj.text() : null;
    const warn = [];
    if (world && (world.B || world.D)) warn.push("world faylda burilish bor — taxminiy joylashtirildi");

    let canvas, extent, epsg = null, width, height;
    if (e === "tif" || e === "tiff") {
      const tiff = await GeoTIFF.fromBlob(await file.blob());
      const img = await tiff.getImage();
      width = img.getWidth(); height = img.getHeight();
      if (!world) {
        try { extent = img.getBoundingBox(); } catch { extent = null; }
      }
      const gk = img.getGeoKeys ? img.getGeoKeys() : null;
      if (gk) {
        const code = gk.ProjectedCSTypeGeoKey || gk.GeographicTypeGeoKey;
        if (code && code !== 32767) epsg = "EPSG:" + code;
      }
      const s = Math.min(1, MAX_PX / Math.max(width, height));
      const w2 = Math.max(1, Math.round(width * s)), h2 = Math.max(1, Math.round(height * s));
      canvas = await tiffToCanvas(img, w2, h2);
      if (s < 1) warn.push(`ko'rsatish uchun ${w2}×${h2} px gacha kichraytirildi`);
    } else {
      const url = URL.createObjectURL(await file.blob());
      const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("rasm ochilmadi")); i.src = url; });
      width = im.naturalWidth; height = im.naturalHeight;
      canvas = document.createElement("canvas");
      canvas.width = width; canvas.height = height;
      canvas.getContext("2d").drawImage(im, 0, 0);
      URL.revokeObjectURL(url);
    }
    if (world) extent = worldExtent(world, width, height);
    if (!extent) throw new Error(`${short(file.name)}: geobog'lanish topilmadi — .tfw/.jgw/.pgw (world fayl) qo'shing`);
    return { kind: "raster", name: b.name, canvas, extent, prj, epsg, sample: [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2], warn, size: [width, height] };
  }

  async function tiffToCanvas(img, w, h) {
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const ctx = cv.getContext("2d");
    const out = ctx.createImageData(w, h);
    const nd = img.getGDALNoData ? img.getGDALNoData() : null;
    const spp = img.getSamplesPerPixel();
    const bits = (img.getBitsPerSample && img.getBitsPerSample()) || 8;
    const fmt = img.getSampleFormat ? img.getSampleFormat() : 1;
    if (bits === 8 && fmt === 1) {
      // Oddiy rangli/kulrang tasvir: readRGB fotometrik turini o'zi hisobga oladi
      const rgb = await img.readRGB({ width: w, height: h, interleave: true, enableAlpha: spp === 4 });
      const n = w * h, st = rgb.length / n;
      for (let i = 0; i < n; i++) {
        const r = rgb[i * st], g = rgb[i * st + 1], b = rgb[i * st + 2];
        out.data[i * 4] = r; out.data[i * 4 + 1] = g; out.data[i * 4 + 2] = b;
        let a = st === 4 ? rgb[i * st + 3] : 255;
        if (nd !== null && r === nd && g === nd && b === nd) a = 0;
        out.data[i * 4 + 3] = a;
      }
    } else {
      // Bir kanalli (masalan, relyef/DEM yoki 16-bit): kulrang shkalaga cho'zamiz
      const [band] = await img.readRasters({ width: w, height: h, samples: [0] });
      let mn = Infinity, mx = -Infinity;
      for (const v of band) if (v !== nd && isFinite(v)) { if (v < mn) mn = v; if (v > mx) mx = v; }
      const k = mx > mn ? 255 / (mx - mn) : 0;
      for (let i = 0; i < band.length; i++) {
        const v = band[i], ok = v !== nd && isFinite(v);
        const c = ok ? Math.round((v - mn) * k) : 0;
        out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = c;
        out.data[i * 4 + 3] = ok ? 255 : 0;
      }
    }
    ctx.putImageData(out, 0, 0);
    return cv;
  }

  /* ---------- KML / KMZ / GPX / GeoJSON ---------- */
  const gjW = () => new ol.format.GeoJSON();
  function firstCoord(gj) {
    let first = null;
    const find = c => { if (first || !c) return; if (typeof c[0] === "number") first = c; else c.forEach(find); };
    for (const f of gj.features) { if (first) break; if (f.geometry) find(f.geometry.coordinates || (f.geometry.geometries || []).map(g => g.coordinates)); }
    return first;
  }
  function vecResult(name, gj, extra) {
    gj.features = (gj.features || []).filter(f => f && f.geometry);
    if (!gj.features.length) throw new Error("ichida obyekt topilmadi");
    return { kind: "vector", name, geojson: gj, prj: null, sample: firstCoord(gj), count: gj.features.length, ...extra };
  }
  function kmlText(txt, name) {
    const feats = new ol.format.KML({ extractStyles: false, showPointNames: false }).readFeatures(txt);
    feats.forEach(f => { const n = f.get("name"); if (n != null && n !== "") f.set("__label", String(n)); });
    return vecResult(name, gjW().writeFeaturesObject(feats), { epsg: "EPSG:4326", sure: true, fmt: "KML" });
  }
  async function readKmz(f, name) {
    const zip = await JSZip.loadAsync(await f.blob());
    const k = Object.values(zip.files).filter(z => !z.dir && /\.kml$/i.test(z.name)).sort((a, b) => (/doc\.kml$/i.test(b.name) ? 1 : 0) - (/doc\.kml$/i.test(a.name) ? 1 : 0))[0];
    if (!k) throw new Error("KMZ ichida .kml topilmadi");
    const r = kmlText(await k.async("string"), name); r.fmt = "KMZ"; return r;
  }
  function readGpx(txt, name) {
    const feats = new ol.format.GPX().readFeatures(txt);
    feats.forEach(f => { const n = f.get("name"); if (n) f.set("__label", String(n)); });
    return vecResult(name, gjW().writeFeaturesObject(feats), { epsg: "EPSG:4326", sure: true, fmt: "GPX" });
  }
  function readGeojson(txt, name) {
    let gj = JSON.parse(txt);
    if (gj.type === "Feature") gj = { type: "FeatureCollection", features: [gj] };
    else if (gj.type && gj.type !== "FeatureCollection") gj = { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: gj }] };
    if (!Array.isArray(gj.features)) throw new Error("GeoJSON emas");
    const cn = gj.crs?.properties?.name || "";
    const m = /EPSG:{1,2}(\d+)/i.exec(cn);
    const r = vecResult(name, gj, { fmt: "GeoJSON" });
    if (m && m[1] !== "4326" && m[1] !== "CRS84") r.epsg = "EPSG:" + m[1];
    return r;
  }

  /* ---------- DXF (AutoCAD) ---------- */
  let dxfLoading;
  const needDxf = () => window.DxfParser ? Promise.resolve() : dxfLoading || (dxfLoading = loadJs("https://cdn.jsdelivr.net/npm/dxf-parser@1.1.2/dist/dxf-parser.js"));
  function decodeText(buf) {
    try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
    catch { return new TextDecoder("windows-1251").decode(buf); }
  }
  const cadText = t => String(t || "").replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\[PX]/g, " ").replace(/\\[A-Za-z][^;\\{}]*;/g, "").replace(/[{}]/g, "").replace(/%%[cC]/g, "⌀").replace(/%%[dD]/g, "°").trim();
  function arcPts(c, r, a1, a2, n) {
    if (a2 <= a1) a2 += Math.PI * 2;
    const k = Math.max(8, Math.ceil(n * (a2 - a1) / (Math.PI * 2))), out = [];
    for (let i = 0; i <= k; i++) { const a = a1 + (a2 - a1) * i / k; out.push([c.x + r * Math.cos(a), c.y + r * Math.sin(a)]); }
    return out;
  }
  // LWPOLYLINE dagi bulge (yoy) larni nuqtalarga aylantirish
  function bulgeSeg(p1, p2, b, out) {
    if (!b) return;
    const d = Math.hypot(p2.x - p1.x, p2.y - p1.y); if (!d) return;
    const th = 4 * Math.atan(b), r = d / (2 * Math.sin(th / 2));
    const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2, h = r * Math.cos(th / 2);
    const ux = -(p2.y - p1.y) / d, uy = (p2.x - p1.x) / d;
    const cx = mx + ux * h, cy = my + uy * h;
    const a1 = Math.atan2(p1.y - cy, p1.x - cx);
    const n = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 18)));
    for (let i = 1; i < n; i++) { const a = a1 + th * i / n; out.push([cx + Math.abs(r) * Math.cos(a), cy + Math.abs(r) * Math.sin(a)]); }
  }
  function dxfEntity(e, feats, layerOf) {
    const props = { Qatlam: e.layer || "0", Turi: e.type };
    const push = (geometry, extra) => feats.push({ type: "Feature", properties: { ...props, ...extra }, geometry });
    const P = v => [v.x, v.y];
    switch (e.type) {
      case "LINE": if (e.vertices?.length >= 2) push({ type: "LineString", coordinates: e.vertices.map(P) }); break;
      case "LWPOLYLINE": case "POLYLINE": {
        const vs = (e.vertices || []).filter(v => isFinite(v.x) && isFinite(v.y));
        if (vs.length < 2) break;
        const pts = [];
        const closed = !!(e.shape || e.closed);
        vs.forEach((v, i) => { pts.push(P(v)); const nx = vs[i + 1] || (closed ? vs[0] : null); if (nx) bulgeSeg(v, nx, v.bulge, pts); });
        const same = pts.length > 2 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1];
        if ((closed || same) && pts.length >= 3) { if (!same) pts.push(pts[0].slice()); push({ type: "Polygon", coordinates: [pts] }); }
        else push({ type: "LineString", coordinates: pts });
        break;
      }
      case "POINT": if (e.position) push({ type: "Point", coordinates: P(e.position) }); break;
      case "CIRCLE": if (e.center) { const p = arcPts(e.center, e.radius, 0, Math.PI * 2, 72); push({ type: "Polygon", coordinates: [p] }, { Radius: +e.radius.toFixed(3) }); } break;
      case "ARC": if (e.center) push({ type: "LineString", coordinates: arcPts(e.center, e.radius, e.startAngle, e.endAngle, 72) }); break;
      case "SPLINE": { const v = (e.fitPoints?.length ? e.fitPoints : e.controlPoints) || []; if (v.length >= 2) push({ type: "LineString", coordinates: v.map(P) }); break; }
      case "TEXT": case "MTEXT": case "ATTDEF": {
        const p = e.startPoint || e.position; const t = cadText(e.text);
        if (p && t) push({ type: "Point", coordinates: P(p) }, { Matn: t, __label: t, __text: 1 });
        break;
      }
      case "INSERT": if (e.position) push({ type: "Point", coordinates: P(e.position) }, { Blok: e.name }); break;
      case "3DFACE": case "SOLID": { const v = (e.vertices || []).map(P); if (v.length >= 3) { v.push(v[0].slice()); push({ type: "Polygon", coordinates: [v] }); } break; }
    }
  }
  async function readDxf(f, name) {
    await needDxf();
    const txt = decodeText(new Uint8Array(await f.buf()));
    let d;
    try { d = new DxfParser().parseSync(txt); } catch (e) { throw new Error("DXF o'qilmadi (" + (e.message || e) + "). AutoCAD'da ASCII DXF qilib saqlang"); }
    const feats = [];
    (d.entities || []).forEach(e => { try { dxfEntity(e, feats); } catch {} });
    const r = vecResult(name, { type: "FeatureCollection", features: feats }, { fmt: "DXF", splitBy: "Qatlam" });
    return r;
  }

  /* ---------- TXT / CSV / Excel: nuqtalar (No, X, Y, H) ---------- */
  let xlsxLoading;
  const needXlsx = () => window.XLSX ? Promise.resolve() : xlsxLoading || (xlsxLoading = loadJs("https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js"));
  function loadJs(src) {
    return new Promise((ok, no) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => no(new Error("modul yuklanmadi: " + src)); document.head.appendChild(s); });
  }
  const num = v => {
    if (typeof v === "number") return v;
    const t = String(v ?? "").trim().replace(/\s+/g, "").replace(",", ".");
    return /^[-+]?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(t) ? +t : NaN;
  };
  function splitLine(line) {
    const t = line.trim();
    if (/[;\t]/.test(t)) return t.split(/\s*[;\t]\s*/);
    if (/,\s/.test(t) || (/,/.test(t) && /\d\.\d/.test(t)) || !/\s/.test(t)) return t.split(/\s*,\s*/);
    return t.split(/\s+/); // bo'shliq bilan ajratilgan, vergul — o'nlik belgi
  }
  const RX = {
    no: /^(no|n|№|nom|nomer|номер|raqam|t\/r|tr|#|id|pt|point|nuqta|name|nomi|имя|punkt|пункт|n°|nn)\.?$/i,
    x: /^(x|х|north|northing|shimol|север)$/i,
    y: /^(y|у|east|easting|sharq|восток)$/i,
    h: /^(h|z|elev|elevation|height|balandlik|отметка|высота|alt|altitude|abs)$/i,
    lat: /^(lat|latitude|kenglik|широта|b|phi)$/i,
    lon: /^(lon|lng|long|longitude|uzunlik|долгота|l|lambda)$/i
  };
  function tableToPoints(rows, name, fmt) {
    rows = rows.map(r => r.map(c => (c == null ? "" : c))).filter(r => r.some(c => String(c).trim() !== ""));
    if (!rows.length) throw new Error("bo'sh fayl");
    // Sarlavha qatori (raqam bo'lmagan matnlar) bormi?
    let col = {}, start = 0;
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      const r = rows[i].map(c => String(c).trim());
      const m = {};
      r.forEach((c, j) => { for (const k in RX) if (m[k] == null && RX[k].test(c)) { m[k] = j; break; } });
      if ((m.x != null && m.y != null) || (m.lat != null && m.lon != null)) { col = m; start = i + 1; break; }
    }
    const data = rows.slice(start);
    if (col.x == null && col.lat == null) {
      // Sarlavhasiz: raqamli ustunlarni topamiz
      const sample = data.slice(0, 50);
      const w = Math.max(...sample.map(r => r.length));
      const numeric = [];
      for (let j = 0; j < w; j++) { const ok = sample.filter(r => isFinite(num(r[j]))).length; if (ok >= sample.length * 0.8) numeric.push(j); }
      const isIdx = j => sample.every(r => Number.isInteger(num(r[j])) && Math.abs(num(r[j])) < 1e6);
      let nc = numeric.slice();
      if (!numeric.includes(0) && w > 2) col.no = 0;
      else if (nc.length >= 3 && isIdx(nc[0]) && Math.abs(num(sample[0][nc[1]])) > 30) col.no = nc.shift();
      if (nc.length < 2) throw new Error("X va Y ustunlari topilmadi (kutilgan tartib: No, X, Y, H)");
      col.x = nc[0]; col.y = nc[1]; if (nc[2] != null) col.h = nc[2];
    }
    const feats = [];
    let skip = 0;
    data.forEach((r, i) => {
      let x, y;
      if (col.lat != null) { y = num(r[col.lat]); x = num(r[col.lon]); }
      else { const X = num(r[col.x]), Y = num(r[col.y]); x = Y; y = X; } // geodeziyada X — shimol, Y — sharq
      if (!isFinite(x) || !isFinite(y)) { skip++; return; }
      const no = col.no != null ? String(r[col.no]).trim() : String(feats.length + 1);
      const h = col.h != null ? num(r[col.h]) : NaN;
      const props = { No: no };
      if (col.lat == null) { props.X = num(r[col.x]); props.Y = num(r[col.y]); } else { props.Kenglik = y; props.Uzunlik = x; }
      if (isFinite(h)) props.H = h;
      props.__label = no + (isFinite(h) ? ` (${h})` : "");
      feats.push({ type: "Feature", properties: props, geometry: { type: "Point", coordinates: [x, y] } });
    });
    const r = vecResult(name, { type: "FeatureCollection", features: feats }, { fmt, points: true });
    if (col.lat != null) { r.epsg = "EPSG:4326"; r.sure = true; }
    if (skip) r.warn = [`${skip} ta qator o'qilmadi`];
    return r;
  }
  async function readTable(f, e, name) {
    if (e === "xlsx" || e === "xls" || e === "ods") {
      await needXlsx();
      const wb = XLSX.read(new Uint8Array(await f.buf()), { type: "array" });
      for (const sn of wb.SheetNames) {
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: "" });
        try { const r = tableToPoints(rows, name, "Excel"); if (wb.SheetNames.length > 1) r.name = `${name} · ${sn}`; return r; } catch (err) { if (sn === wb.SheetNames.at(-1)) throw err; }
      }
    }
    const txt = decodeText(new Uint8Array(await f.buf()));
    return tableToPoints(txt.split(/\r?\n/).map(splitLine), name, e.toUpperCase());
  }

  // Asosiy kirish nuqtasi: fayllar → o'qilgan ma'lumotlar ro'yxati
  async function read(files) {
    const notes = [];
    const list = await expand(files, notes);
    const bundles = bundle(list);
    const results = [];
    for (const b of bundles) {
      const p = b.parts;
      try {
        const vk = VEC.find(x => p[x]), tk = TABLE.find(x => p[x]);
        const prj = p.prj ? await p.prj.text() : null;
        const add = r => { if (prj && !r.sure) r.prj = prj; results.push(r); };
        if (p.shp) results.push(await readVector(b));
        else if (vk) {
          // bir xil nomli bir nechta format (masalan joy.kml va joy.kmz) — har biri alohida
          const ks = VEC.filter(x => p[x]), many = ks.length > 1;
          for (const k of ks) {
            const f = p[k], nm = many ? `${b.name}.${k}` : b.name;
            try {
              if (k === "kml") add(kmlText(await f.text(), nm));
              else if (k === "kmz") add(await readKmz(f, nm));
              else if (k === "gpx") add(readGpx(await f.text(), nm));
              else if (k === "dxf") add(await readDxf(f, nm));
              else add(readGeojson(await f.text(), nm));
            } catch (err) { notes.push(`${nm}: ${err.message || err}`); }
          }
        }
        else if (RASTER.some(x => p[x])) results.push(await readRaster(b));
        else if (tk && !RASTER.some(x => p[x])) add(await readTable(p[tk], tk, b.name));
        else if (p.dbf || p.shx) notes.push(`${b.name}: .shp fayli yetishmayapti`);
        else if (WORLD.some(x => p[x]) || p.prj) notes.push(`${b.name}: faqat yordamchi fayl (${Object.keys(p).join(", ")}) — asosiy rasm yoki .shp ham kerak`);
      } catch (err) {
        console.error(err);
        notes.push(`${b.name}: ${err.message || err}`);
      }
    }
    return { results, notes };
  }

  window.Loaders = { read, RASTER, tableToPoints };
})();
