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
    map: "Panorama .map uchun yonidagi fayllar ham kerak (.hdr, .dat, .sem va .rsc) — butun papkani .zip qilib yuklang",
    tab: "MapInfo .tab hozircha o'qilmaydi — MapInfo'da .shp yoki .kml ga eksport qiling",
    gdb: "papkaning o'zi kelmadi — .gdb papkasini xaritaga sudrab tashlang, .zip/.rar qilib yuklang yoki ichidagi hamma fayllarni belgilab tanlang",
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

  // Arxiv ichidagi nomlar: UTF-8 belgisi bo'lmasa — Windows kirill (cp866), so'ng cp437
  const decodeName = bytes => {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    try { return new TextDecoder("utf-8", { fatal: true }).decode(u); } catch {}
    try { return new TextDecoder("ibm866").decode(u); } catch { return String.fromCharCode(...u); }
  };
  // RAR: UnRAR (WebAssembly) alohida worker'da ochiladi — lib/unrar/worker.js
  async function rarEntries(f) {
    const data = await (f.file ? (await f.file()).arrayBuffer() : f.arrayBuffer());
    const w = new Worker("lib/unrar/worker.js");
    try {
      const files = await new Promise((ok, no) => {
        w.onmessage = e => e.data.error ? no(new Error(e.data.error)) : ok(e.data.files);
        w.onerror = e => no(new Error("RAR moduli yuklanmadi: " + (e.message || "")));
        w.postMessage(data, [data]);
      });
      return files.map(x => ({ name: x.name, file: async () => x.blob }));
    } finally { w.terminate(); }
  }

  // Arxiv ichidagi fayl oqimi: brauzerning o'zi ochadi, katta .dbf xotiraga to'liq chiqmaydi
  async function zipStream(z) {
    const d = z._data, m = d?.compression?.magic;
    if (d?.compressedContent && m === "\x08\x00" && typeof DecompressionStream !== "undefined") {
      try { return new Blob([d.compressedContent]).stream().pipeThrough(new DecompressionStream("deflate-raw")); } catch {}
    }
    return (await z.async("blob")).stream();
  }

  // Fayllar ro'yxatini (zip ichidagilar bilan, ichma-ich zip va papkalar ham) yagona ko'rinishga keltirish
  async function expand(files, notes, depth = 0, prefix = "") {
    const out = [];
    const all = files.map(f => f.name);
    for (const f of files) {
      const e = ext(f.name), nm = short(f.name);
      if (e === "zip") {
        if (depth > 3) { notes.push(`${nm}: arxiv juda chuqur joylashgan`); continue; }
        let zip;
        try { zip = await JSZip.loadAsync(f.file ? await f.file() : f, { decodeFileName: decodeName }); }
        catch (err) { console.error(err); notes.push(`${nm}: arxiv ochilmadi — fayl buzilgan, parolli yoki .zip emas`); continue; }
        const entries = Object.values(zip.files).filter(z => !z.dir && !/(^|\/)__MACOSX\/|(^|\/)\._|(^|\/)(Thumbs\.db|desktop\.ini|\.DS_Store)$/i.test(z.name));
        if (!entries.length) { notes.push(`${nm}: arxiv bo'sh`); continue; }
        const inner = entries.map(z => ({ name: z.name, file: () => z.async("blob"), zipEntry: z }));
        out.push(...await expand(inner, notes, depth + 1, prefix + base(nm) + "/"));
        continue;
      }
      if (NOTE[e] && !(e === "map" && all.some(g => /\.(hdr|dat)$/i.test(g)))) { notes.push(`${nm}: ${NOTE[e]}`); continue; }
      if (e === "rar") {
        if (depth > 3) { notes.push(`${nm}: arxiv juda chuqur joylashgan`); continue; }
        let inner;
        try { inner = await rarEntries(f); }
        catch (err) {
          console.error(err);
          const m = String(err?.reason || err?.message || err);
          notes.push(`${nm}: .rar ochilmadi — ${/password|encrypt/i.test(m) ? "arxiv parolli" : /volume|multi/i.test(m) ? "ko'p qismli arxivning hamma qismlarini (.part1, .part2…) bitta qilib yuklang" : /memory|alloc/i.test(m) ? "arxiv brauzer xotirasiga sig'madi, .tif ni to'g'ridan-to'g'ri yuklang" : "fayl buzilgan yoki .rar emas"}`);
          continue;
        }
        inner = inner.filter(z => !/(^|\/)__MACOSX\/|(^|\/)\._|(^|\/)(Thumbs\.db|desktop\.ini|\.DS_Store)$/i.test(z.name));
        if (!inner.length) { notes.push(`${nm}: arxiv bo'sh`); continue; }
        out.push(...await expand(inner, notes, depth + 1, prefix + base(nm) + "/"));
        continue;
      }
      if (e === "x-feat") { notes.push(`${nm}: .x-feat formati hali ulanmagan — namunasini yuboring`); continue; }
      // papka yo'li saqlanadi: turli papkadagi bir xil nomli fayllar aralashib ketmasin
      const dir = prefix + f.name.replace(/[^\\/]*$/, "");
      if (f.zipEntry) { const z = f.zipEntry; out.push({ name: nm, dir, size: z._data?.uncompressedSize || 0, stream: () => zipStream(z), blob: () => z.async("blob"), text: () => z.async("string"), buf: () => z.async("arraybuffer") }); }
      else if (f.file) { const g = f.file; out.push({ name: nm, dir, stream: async () => (await g()).stream(), blob: g, text: async () => (await g()).text(), buf: async () => (await g()).arrayBuffer() }); }
      else out.push({ name: nm, dir, src: f, size: f.size, stream: async () => f.stream(), blob: async () => f, text: () => f.text(), buf: () => f.arrayBuffer() });
    }
    return out;
  }

  // Bir xil nomli fayllarni to'plamlarga ajratish (masalan uchastka.shp/.dbf/.prj)
  function bundle(list) {
    const m = new Map();
    for (const f of list) {
      const b = base(f.name), k = (f.dir || "") + b;
      if (!m.has(k)) m.set(k, { name: b, parts: {} });
      const key = /\.aux\.xml$/i.test(f.name) ? "aux" : ext(f.name);
      m.get(k).parts[key] = f;
    }
    // turli papkadagi bir xil nomlar: nomiga papka qo'shiladi (A/plan, B/plan)
    const vals = [...m.entries()], cnt = {};
    vals.forEach(([, v]) => { cnt[v.name] = (cnt[v.name] || 0) + 1; });
    vals.forEach(([k, v]) => { if (cnt[v.name] > 1) { const d = k.slice(0, -v.name.length).replace(/\/$/, "").split("/").pop(); if (d) v.name = `${d}/${v.name}`; } });
    return vals.map(([, v]) => v);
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
      const blob = await file.blob();
      const tiff = await GeoTIFF.fromBlob(blob);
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
      // Ichki geobog'lanishli GeoTIFF: to'liq aniqlikda, plitkalab (faqat ko'rinayotgan qismi o'qiladi).
      // Overview (piramida) bo'lmasa va rasm juda katta bo'lsa — kichraytirilgan nusxaga o'tamiz.
      const fd = img.fileDirectory || {};
      const geoTags = fd.hasTag ? fd.hasTag("ModelTiepoint") || fd.hasTag("ModelTransformation") : !!(fd.ModelTiepoint || fd.ModelTransformation);
      const levels = await tiff.getImageCount().catch(() => 1);
      const big = Math.max(width, height) > 10000;
      if (!world && extent && geoTags && (levels > 1 || !big)) {
        if (levels === 1 && Math.max(width, height) > MAX_PX) warn.push("faylda overview (piramida) yo'q — kichik masshtabda sekinroq ochiladi; COG ga o'tkazish tavsiya etiladi");
        return { kind: "raster", cog: true, name: b.name, blob, extent, prj, epsg, sample: [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2], warn, size: [width, height], levels };
      }
      if (big && levels === 1) warn.push("katta fayl, overview (piramida) yo'q — to'liq aniqlikda ochish uchun COG ga o'tkazing: gdal_translate -of COG kirish.tif chiqish.tif");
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
  const needDxf = () => window.DxfParser ? Promise.resolve() : dxfLoading || (dxfLoading = loadJs("lib/vendor/dxf-parser-1.1.2.js"));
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
  const eachPt = (c, fn) => typeof c[0] === "number" ? fn(c) : c.forEach(x => eachPt(x, fn));
  const isReal = c => { const d = CRS.detect(c[0], c[1]); return !!d && d.kind !== "gradus"; };
  const MAX_FEATS = 400000, SYMBOL = 30; // blok shu o'lchamdan (chizma birligi) kichik bo'lsa — shartli belgi, bitta nuqta bo'lib qoladi
  // Obyekt → geometriya. Teskari ekstruziya (0,0,-1) — X ishorasi almashadi; INSERT — ichidagi chizma o'z joyiga yoyiladi
  function dxfAdd(e, feats, blocks, depth = 0) {
    if (e.inPaperSpace) return;
    const from = feats.length;
    if (e.type === "INSERT" && depth < 5) {
      const b = blocks[e.name], p = e.position;
      if (b?.entities?.length && p) {
        const inner = [];
        for (const x of b.entities) { try { dxfAdd(x, inner, blocks, depth + 1); } catch {} if (inner.length > MAX_FEATS) break; }
        const a = (e.rotation || 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a), sx = e.xScale || 1, sy = e.yScale || 1, bx = b.position?.x || 0, by = b.position?.y || 0;
        const box = [Infinity, Infinity, -Infinity, -Infinity];
        inner.forEach(g => eachPt(g.geometry.coordinates, c => {
          const x = (c[0] - bx) * sx, y = (c[1] - by) * sy;
          c[0] = p.x + x * cos - y * sin; c[1] = p.y + x * sin + y * cos;
          box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]); box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]);
        }));
        const big = Math.hypot(box[2] - box[0], box[3] - box[1]) > SYMBOL || (!isReal([p.x, p.y]) && isReal([box[0], box[1]]));
        if (inner.length && big && feats.length + inner.length <= MAX_FEATS) {
          for (const g of inner) { if (g.properties.Qatlam === "0" && e.layer) g.properties.Qatlam = e.layer; g.properties.Blok ??= e.name; feats.push(g); }
        }
      }
    }
    if (feats.length === from) dxfEntity(e, feats);
    const ez = e.extrusionDirectionZ ?? e.extrusionDirection?.z;
    if (ez < 0 && !/^(LINE|POINT|SPLINE|MTEXT|3DFACE)$/.test(e.type)) for (let i = from; i < feats.length; i++) eachPt(feats[i].geometry.coordinates, c => { c[0] = -c[0]; });
  }
  // AutoCAD GEOGRAPHICLOCATION qo'yilgan bo'lsa, tizim kodi (EPSG) faylning o'zida yoziladi
  function dxfGeoData(txt) {
    const i = txt.search(/\n\s*0\r?\nGEODATA\r?\n/); if (i < 0) return null;
    const xml = txt.slice(i, i + 40000).replace(/\r?\n\s*30[13]\r?\n/g, "");
    const m = /<Alias id="(\d{4,5})" type="CoordinateSystem"/.exec(xml);
    return m && proj4.defs("EPSG:" + m[1]) ? "EPSG:" + m[1] : null;
  }
  // Bir faylda haqiqiy koordinatadagi chizma bilan birga mahalliy (0,0 atrofidagi) qism ham bo'lishi mumkin (IndorCAD va b.).
  // Ikkalasida bir xil shaklli chiziq bo'lsa, undan masshtab va siljish topilib, mahalliy qism ham joyiga qo'yiladi.
  function fixLocal(feats, blocks) {
    const first = c => (typeof c[0] === "number" ? c : first(c[0]));
    const real = [], local = [];
    feats.forEach(f => (isReal(first(f.geometry.coordinates)) ? real : local).push(f));
    if (!real.length || !local.length) return { feats, warn: [] };
    // shakl belgisi: birinchi nuqtadan nisbiy siljishlar (o'lchamga bo'lingan)
    const shape = vs => {
      let L = 0; for (let i = 1; i < vs.length; i++) L += Math.hypot(vs[i].x - vs[i - 1].x, vs[i].y - vs[i - 1].y);
      return L > 0 ? { L, key: vs.length + ":" + vs.slice(1).map(v => Math.round((v.x - vs[0].x) / L * 1e4) + "," + Math.round((v.y - vs[0].y) / L * 1e4)).join(";") } : null;
    };
    const polys = es => (es || []).filter(e => /POLYLINE$/.test(e.type) && e.vertices?.length >= 5).map(e => ({ v: e.vertices, ...shape(e.vertices) })).filter(o => o.key);
    const known = new Map(), loc = [];
    const all = [].concat(...Object.keys(blocks).filter(k => k).map(k => polys(blocks[k].entities || [])));
    // dastlab asosiy chizmadagi (blocks[""]) haqiqiy chiziqlar, bloklardagisi emas — eski nusxa bo'lishi mumkin
    polys(blocks[""]).forEach(o => isReal([o.v[0].x, o.v[0].y]) && !known.has(o.key) && known.set(o.key, o));
    all.forEach(o => { if (!isReal([o.v[0].x, o.v[0].y]) && known.has(o.key)) loc.push(o); });
    const pts = new Set(), id = (x, y) => Math.round(x * 100) + "_" + Math.round(y * 100);
    local.forEach(f => eachPt(f.geometry.coordinates, c => pts.add(id(c[0], c[1]))));
    let best = null;
    for (const o of loc) { // mahalliy qism bilan umumiy uchlari bor nusxa — o'sha tizimda chizilgan
      const n = o.v.filter(v => pts.has(id(v.x, v.y))).length;
      if (n && (!best || n > best.n)) { const k = known.get(o.key), s = k.L / o.L; best = { n, s, dx: k.v[0].x - o.v[0].x * s, dy: k.v[0].y - o.v[0].y * s }; }
    }
    if (best) {
      const box = [Infinity, Infinity, -Infinity, -Infinity];
      real.forEach(f => eachPt(f.geometry.coordinates, c => { box[0] = Math.min(box[0], c[0]); box[1] = Math.min(box[1], c[1]); box[2] = Math.max(box[2], c[0]); box[3] = Math.max(box[3], c[1]); }));
      const m = 0.1 * Math.max(box[2] - box[0], box[3] - box[1]), T = c => [c[0] * best.s + best.dx, c[1] * best.s + best.dy];
      const inside = local.filter(f => { const [x, y] = T(first(f.geometry.coordinates)); return x > box[0] - m && x < box[2] + m && y > box[1] - m && y < box[3] + m; });
      if (inside.length >= local.length * 0.9) {
        inside.forEach(f => eachPt(f.geometry.coordinates, c => { [c[0], c[1]] = T(c); }));
        const drop = local.length - inside.length, put = new Set(inside);
        return { feats: drop ? feats.filter(f => put.has(f) || isReal(first(f.geometry.coordinates))) : feats,
          warn: [`mahalliy koordinatadagi ${inside.length} ta obyekt ham joyiga qo'yildi`].concat(drop ? [`${drop} ta obyektning joyi noma'lum — ko'rsatilmadi`] : []) };
      }
    }
    return { feats: real, warn: [`mahalliy koordinatadagi ${local.length} ta obyekt (ramka, shtamp yoki to'r) joyi noma'lum — ko'rsatilmadi`] };
  }
  async function readDxf(f, name) {
    await needDxf();
    const txt = decodeText(new Uint8Array(await f.buf()));
    let d;
    try { d = new DxfParser().parseSync(txt); } catch (e) { throw new Error("DXF o'qilmadi (" + (e.message || e) + "). AutoCAD'da ASCII DXF qilib saqlang"); }
    const blocks = d.blocks || {}, ents = d.entities || [];
    let feats = [];
    ents.forEach(e => { try { dxfAdd(e, feats, blocks); } catch {} });
    feats = feats.filter(g => { let ok = true; eachPt(g.geometry.coordinates, c => { if (!isFinite(c[0]) || !isFinite(c[1])) ok = false; }); return ok; });
    // Chizma millimetrda bo'lsa (koordinatalar 1000 marta katta) — metrga
    const first = c => (typeof c[0] === "number" ? c : first(c[0]));
    const heads = feats.map(g => first(g.geometry.coordinates)), warn = [];
    if (heads.length && !heads.some(isReal) && heads.filter(c => isReal([c[0] / 1000, c[1] / 1000])).length > heads.length / 2) {
      feats.forEach(g => eachPt(g.geometry.coordinates, c => { c[0] /= 1000; c[1] /= 1000; }));
      warn.push("chizma millimetrda — metrga o'tkazildi");
    }
    const fx = fixLocal(feats, { ...blocks, "": ents });
    const r = vecResult(name, { type: "FeatureCollection", features: fx.feats }, { fmt: "DXF", splitBy: "Qatlam", warn: warn.concat(fx.warn) });
    const epsg = dxfGeoData(txt);
    if (epsg) r.epsg = epsg;
    return r;
  }

  /* ---------- GIS Panorama: .sit/.map (+ .shd/.hdr, .sda/.dat, .sse/.sem, klassifikator .rsc) ---------- */
  const PAN = { pass: ["sit", "map"], hdr: ["shd", "hdr"], dat: ["sda", "dat"], sem: ["sse", "sem"] };
  const isPan = p => PAN.pass.some(x => p[x]) && PAN.hdr.some(x => p[x]) && PAN.dat.some(x => p[x]);
  function rscNames(buf) {
    // klassifikator: 112 baytli obyekt yozuvlari, ichki kod → nomi
    const dv = new DataView(buf), u8 = new Uint8Array(buf), dec = new TextDecoder("windows-1251"), out = {};
    const str = (o, n) => { let e = o; while (e < o + n && u8[e]) e++; return dec.decode(u8.subarray(o, e)); };
    // birinchi yozuvni izlaymiz: incode=1, keyin 2, 3 … 112 bayt oralig'ida
    for (let T = 64; T < Math.min(buf.byteLength - 336, 200000); T += 4) {
      if (dv.getUint32(T, true) === 1 && dv.getUint32(T + 112, true) === 2 && dv.getUint32(T + 224, true) === 3 && /^[A-Z0-9_]/.test(String.fromCharCode(u8[T + 8]))) {
        for (let i = 0; T + i * 112 + 112 <= buf.byteLength; i++) {
          const o = T + i * 112;
          if (dv.getUint32(o, true) !== i + 1) break;
          out[i + 1] = { kod: dv.getUint32(o + 4, true), nomi: str(o + 40, 32) || str(o + 8, 32) };
        }
        break;
      }
    }
    return out;
  }
  const SEM_NAME = { 4: "H", 9: "Nomi", 1: "Kod" };
  function panSem(dv, u8, o, dec) {
    const props = {};
    if (!o || o + 4 > dv.byteLength || dv.getUint16(o, true) !== 0x7fff) return props;
    const end = Math.min(dv.byteLength, o + dv.getUint16(o + 2, true));
    let p = o + 4;
    while (p + 4 <= end) {
      const code = dv.getUint16(p, true), type = u8[p + 2], sz = u8[p + 3]; p += 4;
      let v, n = sz;
      if (type === 0 || type === 126) { n = type === 126 ? sz + 1 : sz; let e = p; while (e < p + n && u8[e]) e++; v = dec.decode(u8.subarray(p, e)); }
      else if (type === 127) { n = sz * 2 + 2; v = new TextDecoder("utf-16le").decode(u8.subarray(p, p + sz * 2)); }
      else if (type === 1) v = dv.getInt8(p);
      else if (type === 2) v = dv.getInt16(p, true);
      else if (type === 4) v = dv.getInt32(p, true);
      else if (type === 8) v = +dv.getFloat64(p, true).toFixed(3);
      else break; // noma'lum tur — qolganini o'tkazib yuboramiz
      p += n;
      if (code >= 0x8000 || code === 12800) continue; // ichki xizmat kodlari
      props[SEM_NAME[code] || "S" + code] = v;
    }
    return props;
  }
  async function readPanorama(b, rscBuf) {
    const p = b.parts, pk = k => p[PAN[k].find(x => p[x])];
    const [pas, hdr, dat] = await Promise.all([pk("pass").buf(), pk("hdr").buf(), pk("dat").buf()]);
    const sem = pk("sem") ? await pk("sem").buf() : null;
    const P = new DataView(pas), H = new DataView(hdr), D = new DataView(dat), S = sem ? new DataView(sem) : null, SU = sem ? new Uint8Array(sem) : null, DU = new Uint8Array(dat);
    const dec = new TextDecoder("windows-1251");
    const names = rscBuf ? rscNames(rscBuf) : {};
    // Pasport: chegaralar (X,Y), ellipsoid va datum parametrlari
    const box = [48, 56, 64, 72].map(o => P.getFloat64(o, true));
    const a = pas.byteLength > 624 ? P.getFloat64(616, true) : 0;
    const tw = pas.byteLength > 608 ? [552, 560, 568, 576, 584, 592, 600].map(o => P.getFloat64(o, true)) : null;
    const n = Math.floor((hdr.byteLength - 48) / 48);
    if (n <= 0 || n > 5e6) throw new Error("Panorama sarlavha fayli o'qilmadi");
    const LOC = ["Chiziq", "Maydon", "Nuqta", "Yozuv", "Vektor", "Shablon"];
    const feats = [];
    let skip = 0;
    for (let i = 0; i < n; i++) {
      const r = 48 + i * 48;
      const f2 = H.getUint32(r + 8, true), loc = f2 & 0xff, inc = f2 >>> 16;
      const so = H.getUint32(r + 36, true), mo = H.getUint32(r + 40, true);
      if (mo + 16 > dat.byteLength) { skip++; continue; }
      const sig = D.getUint16(mo, true), len = D.getUint32(mo + 4, true);
      const dim = sig === 0x7ff8 ? 3 : sig === 0x7ffc ? 2 : 0;
      if (!dim || len < 16 || mo + len > dat.byteLength) { skip++; continue; }
      const nsub = D.getUint16(mo + 12, true), np = D.getUint16(mo + 14, true), st = dim * 8;
      const read = (o, k) => { const a2 = []; for (let j = 0; j < k; j++) { const q = o + j * st; a2.push([D.getFloat64(q + 8, true), D.getFloat64(q, true)]); } return a2; }; // [Y(sharq), X(shimol)]
      let o = mo + 16;
      const parts = [read(o, np)]; o += np * st;
      let h0 = dim === 3 && np ? D.getFloat64(mo + 32, true) : null;
      for (let k = 0; k < nsub && o + 4 <= mo + len; k++) { const c = D.getUint16(o + 2, true); o += 4; parts.push(read(o, c)); o += c * st; }
      if (!parts[0].length) { skip++; continue; }
      const props = { Turi: LOC[loc] || "?", Klass: names[inc]?.nomi || (inc ? "Kod " + inc : "Klassifikatsiyasiz"), ...(S ? panSem(S, SU, so, dec) : {}) };
      if (h0 != null && isFinite(h0) && props.H == null && Math.abs(h0) > 1e-9 && Math.abs(h0) < 9000) props.H = +h0.toFixed(3);
      let geometry;
      if (loc === 3) {
        // yozuv: nuqtalardan keyin matn
        let e = o + 1; while (e < mo + len && DU[e]) e++;
        const t = dec.decode(DU.subarray(o + 1, e)).trim();
        if (!t) { skip++; continue; }
        props.Matn = t; props.__label = t; props.__text = 1;
        geometry = { type: "Point", coordinates: parts[0][0] };
      } else if (loc === 2 || (loc === 4 && parts[0].length <= 2) || parts[0].length === 1) {
        geometry = { type: "Point", coordinates: parts[0][0] };
        if (props.H != null) props.__label = String(props.H);
      } else if (loc === 1) {
        const rings = parts.filter(q => q.length >= 3).map(q => { const a2 = q.slice(); const f = a2[0], l = a2.at(-1); if (f[0] !== l[0] || f[1] !== l[1]) a2.push(f.slice()); return a2; });
        if (!rings.length) { skip++; continue; }
        geometry = { type: "Polygon", coordinates: rings };
      } else {
        const ls = parts.filter(q => q.length >= 2);
        if (!ls.length) { skip++; continue; }
        geometry = ls.length === 1 ? { type: "LineString", coordinates: ls[0] } : { type: "MultiLineString", coordinates: ls };
      }
      feats.push({ type: "Feature", properties: props, geometry });
    }
    const r = vecResult(b.name, { type: "FeatureCollection", features: feats }, { fmt: "Panorama", splitBy: "Klass" });
    // Krasovskiy + Y oldida zona raqami bo'lsa — tizimni pasportdan quramiz
    const zone = Math.floor(Math.max(box[1], box[3]) / 1e6);
    if (Math.abs(a - 6378245) < 1 && zone >= 1 && zone <= 60 && box[1] > 1e6) {
      // Panorama parametrlari "coordinate frame" ko'rinishida — proj4 uchun burilish ishoralari almashtiriladi
      const okTw = tw && tw.every(isFinite) && Math.abs(tw[0]) < 1000 && Math.abs(tw[0]) + Math.abs(tw[1]) > 1;
      const t = okTw ? [tw[0], tw[1], tw[2], -tw[3], -tw[4], -tw[5], +(tw[6] * 1e6).toFixed(4)].map(v => +(+v).toFixed(4)).join(",") : null;
      r.prj = `+proj=tmerc +lat_0=0 +lon_0=${zone * 6 - 3} +k=1 +x_0=${zone * 1e6 + 5e5} +y_0=0 +ellps=krass ${t ? "+towgs84=" + t : ""} +units=m +no_defs`;
      r.crsTitle = `SK-42 Gauss-Kryuger ${zone}-zona (Panorama pasportidan)`;
    }
    if (skip) r.warn = [`${skip} ta obyekt o'qilmadi`];
    r.count = feats.length;
    return r;
  }

  /* ---------- TXT / CSV / Excel: nuqtalar (No, X, Y, H) ---------- */
  let xlsxLoading;
  const needXlsx = () => window.XLSX ? Promise.resolve() : xlsxLoading || (xlsxLoading = loadJs("lib/vendor/xlsx-0.20.3.full.min.js"));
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
  // onResult(r): har bir qatlam o'qilishi bilan darhol beriladi (keyingisini o'qishdan oldin kutiladi);
  // onStep(i, n, name): jarayon ko'rsatkichi. Bitta fayldagi xato qolganlarini to'xtatmaydi.
  // askLite({name, count, mb, pick}): katta vektor qatlam yengil rejimda (js/lite.js) o'qilsinmi; onPct(name, foiz)
  async function read(files, onResult, onStep, askLite, onPct) {
    const notes = [];
    let list = await expand(files, notes);
    // ESRI File Geodatabase: a00000009.gdbtable va h.k. — papka bo'yicha guruhlanadi
    const isGdb = f => /^a[0-9a-f]{8}\.(.+\.)?(gdbtable|gdbtablx|gdbindexes|atx|spx|freelist|horizon)$/i.test(f.name);
    const gdbs = new Map();
    for (const f of list) if (isGdb(f)) { const d = f.dir || ""; gdbs.has(d) || gdbs.set(d, []); gdbs.get(d).push(f); }
    if (gdbs.size) list = list.filter(f => !isGdb(f));
    const bundles = bundle(list);
    const results = [];
    if (onResult) results.push = async (...rs) => { for (const r of rs) { try { await onResult(r); } catch (e) { console.error(e); notes.push(`${r.name}: ${e.message || e}`); } } };
    let step = 0;
    for (const [d, fs] of gdbs) {
      const gname = (d.replace(/[\\/]+$/, "").split(/[\\/]/).pop() || "Geobaza").replace(/\.gdb$/i, "");
      onStep?.(++step, bundles.length + gdbs.size, gname + ".gdb");
      try {
        // Har qatlam o'qilishi bilan qo'shiladi — hammasi birdaniga xotirada turmaydi
        const g = await window.GDB.read(fs, gname, r => results.push(r), askLite);
        notes.push(...g.notes);
      } catch (err) { console.error(err); notes.push(`${gname}.gdb: o'qilmadi — ${err.message || err}`); }
    }
    const rscF = list.find(f => ext(f.name) === "rsc");
    let rscBuf = null;
    for (const b of bundles) {
      const p = b.parts;
      onStep?.(++step, bundles.length + gdbs.size, b.name);
      try {
        const vk = VEC.find(x => p[x]), tk = TABLE.find(x => p[x]);
        const prj = p.prj ? await p.prj.text() : null;
        const add = r => { if (prj && !r.sure) r.prj = prj; return results.push(r); };
        if (p.shp) {
          const pk = askLite && await LITE.peekShp(p).catch(e => (console.warn(e), null));
          const lite = pk && await askLite({ name: b.name, ...pk });
          await results.push(lite ? await LITE.readShp(p, b.name, n => onPct?.(b.name, n)) : await readVector(b));
        }
        else if (isPan(p)) {
          if (rscF && !rscBuf) rscBuf = await rscF.buf();
          await results.push(await readPanorama(b, rscBuf));
        }
        else if (vk) {
          // bir xil nomli bir nechta format (masalan joy.kml va joy.kmz) — har biri alohida
          const ks = VEC.filter(x => p[x]), many = ks.length > 1;
          for (const k of ks) {
            const f = p[k], nm = many ? `${b.name}.${k}` : b.name;
            try {
              if (k === "kml") await add(kmlText(await f.text(), nm));
              else if (k === "kmz") await add(await readKmz(f, nm));
              else if (k === "gpx") await add(readGpx(await f.text(), nm));
              else if (k === "dxf") await add(await readDxf(f, nm));
              else await add(readGeojson(await f.text(), nm));
            } catch (err) { notes.push(`${nm}: ${err.message || err}`); }
          }
        }
        else if (RASTER.some(x => p[x])) await results.push(await readRaster(b));
        else if (tk && !RASTER.some(x => p[x])) await add(await readTable(p[tk], tk, b.name));
        else if (p.dbf || p.shx) notes.push(`${b.name}: .shp fayli yetishmayapti`);
        else if (WORLD.some(x => p[x]) || p.prj) notes.push(`${b.name}: faqat yordamchi fayl (${Object.keys(p).join(", ")}) — asosiy rasm yoki .shp ham kerak`);
      } catch (err) {
        console.error(err);
        notes.push(`${b.name}: ${err.message || err}`);
      }
    }
    return { results, notes };
  }

  /* ---------- Kompyuterdagi papkaga ulash: rasm o'qilmaydi, faqat joylashuvi (sarlavha) ---------- */
  async function rasterMeta(b) {
    const p = b.parts;
    const e = RASTER.find(x => p[x]);
    const file = p[e];
    const wf = WORLD.find(x => p[x]);
    const world = wf ? parseWorld(await p[wf].text()) : null;
    const prj = p.prj ? await p.prj.text() : null;
    const warn = [];
    let extent = null, epsg = null, width, height, cog = false, levels = 1;
    if (e === "tif" || e === "tiff") {
      const tiff = await GeoTIFF.fromBlob(await file.blob());
      const img = await tiff.getImage();
      width = img.getWidth(); height = img.getHeight();
      if (!world) { try { extent = img.getBoundingBox(); } catch { extent = null; } }
      const gk = img.getGeoKeys ? img.getGeoKeys() : null;
      if (gk) { const code = gk.ProjectedCSTypeGeoKey || gk.GeographicTypeGeoKey; if (code && code !== 32767) epsg = "EPSG:" + code; }
      const fd = img.fileDirectory || {};
      const geoTags = fd.hasTag ? fd.hasTag("ModelTiepoint") || fd.hasTag("ModelTransformation") : !!(fd.ModelTiepoint || fd.ModelTransformation);
      levels = await tiff.getImageCount().catch(() => 1);
      cog = !world && !!extent && geoTags;
      if (!cog && Math.max(width, height) > 10000) warn.push("katta fayl, ichki geobog'lanish yo'q — har ochilganda kichraytirib o'qiladi (sekin)");
      if (cog && levels === 1 && Math.max(width, height) > MAX_PX) warn.push("overview (piramida) yo'q — kichik masshtabda sekinroq");
    } else {
      const url = URL.createObjectURL(await file.blob());
      try {
        const im = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error("rasm ochilmadi")); i.src = url; });
        width = im.naturalWidth; height = im.naturalHeight;
      } finally { URL.revokeObjectURL(url); }
    }
    if (world) extent = worldExtent(world, width, height);
    if (!extent) throw new Error("geobog'lanish topilmadi — .tfw/.jgw/.pgw (world fayl) kerak");
    return { kind: "raster", name: b.name, cog, decode: cog ? null : (e === "tif" || e === "tiff" ? "tif" : "img"), path: file.src?.name || file.name,
      extent, prj, epsg, sample: [(extent[0] + extent[2]) / 2, (extent[1] + extent[3]) / 2], warn, size: [width, height], levels };
  }
  async function linkScan(files, onStep) {
    const notes = [];
    const list = await expand(files, notes);
    const bundles = bundle(list).filter(b => RASTER.some(x => b.parts[x]));
    const results = []; let i = 0;
    for (const b of bundles) {
      onStep?.(++i, bundles.length, b.name);
      try { results.push(await rasterMeta(b)); } catch (err) { console.error(err); notes.push(`${b.name}: ${err.message || err}`); }
    }
    return { results, notes };
  }
  // Ulangan .tif (ichki geobog'lanishsiz) — ko'rsatish uchun kichraytirib o'qish
  async function decodeTif(file) {
    const tiff = await GeoTIFF.fromBlob(file);
    const img = await tiff.getImage();
    const w = img.getWidth(), h = img.getHeight(), s = Math.min(1, MAX_PX / Math.max(w, h));
    return tiffToCanvas(img, Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
  }

  window.Loaders = { read, RASTER, tableToPoints, linkScan, decodeTif };
})();
