/* Fayllarni o'qish: .zip ochish, .shp (vektor), GeoTIFF / .tif+.tfw / .jpg/.png + world fayl (rastr). */
(function () {
  const RASTER = ["tif", "tiff", "jpg", "jpeg", "png"];
  const WORLD = ["tfw", "tifw", "tiffw", "jgw", "jpgw", "jpegw", "pgw", "pngw", "wld"];
  const MAX_PX = 4096; // brauzerda ko'rsatish uchun rastrning eng katta tomoni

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

  // Asosiy kirish nuqtasi: fayllar → o'qilgan ma'lumotlar ro'yxati
  async function read(files) {
    const notes = [];
    const list = await expand(files, notes);
    const bundles = bundle(list);
    const results = [];
    for (const b of bundles) {
      const p = b.parts;
      try {
        if (p.shp) results.push(await readVector(b));
        else if (RASTER.some(x => p[x])) results.push(await readRaster(b));
        else if (p.dbf || p.shx) notes.push(`${b.name}: .shp fayli yetishmayapti`);
        else if (WORLD.some(x => p[x]) || p.prj) notes.push(`${b.name}: faqat yordamchi fayl (${Object.keys(p).join(", ")}) — asosiy rasm yoki .shp ham kerak`);
      } catch (err) {
        console.error(err);
        notes.push(`${b.name}: ${err.message || err}`);
      }
    }
    return { results, notes };
  }

  window.Loaders = { read, RASTER };
})();
