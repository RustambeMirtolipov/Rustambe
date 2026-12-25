/* Zonasi ko'rsatilmagan X,Y ning haqiqiy joyini aniqlash.
   Bir xil raqam SK-42 va WGS-84 (UTM) da ~1,8 km, qo'shni zonada ~500 km farq qiladi, shuning uchun nomzodlar joyning o'zi bilan solishtiriladi:
   1) balandlik: fayldagi otmetkalar ↔ ochiq relyef modeli (Terrarium); 2) chiziqlar ↔ sputnik suratidagi yo'l, dala va bino chetlari. */
(function () {
  "use strict";
  const DEM_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  const SAT_URL = (z, x, y) => `https://mt${(x + y) % 4}.google.com/vt/lyrs=s&x=${x}&y=${y}&z=${z}`;
  const TILE = 256, DEM_Z = 12, SAT_Z = 17;
  const DEM_MAX = 60;    // eng yaxshi nomzod relyefdan bundan ko'p farq qilsa, balandlikka ishonilmaydi (shartli otmetka)
  const DEM_GAP = 30;    // eng yaxshisidan shuncha metr yomon bo'lgan nomzod tashlanadi
  const CELL = 200, CELLS = 9, CELL_PTS = 1200; // suratda tekshiriladigan kataklar (m), soni va har biridagi nuqtalar
  const SHIFT = 40, STEP = 2, NEAR = 12;        // siljitib solishtirish oynasi va ruxsat etilgan xato (piksel, ~0,9 m)
  const FIT_MIN = 0.25, FIT_GAP = 0.12;         // moslik ishonchli deb olinadigan chegara va ikkinchi nomzoddan ustunlik

  const toPx = (ll, z) => {
    const n = 2 ** z * TILE, s = Math.sin(ll[1] * Math.PI / 180);
    return [(ll[0] + 180) / 360 * n, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n];
  };
  const median = a => a.length ? [...a].sort((p, q) => p - q)[a.length >> 1] : NaN;

  function loadTile(url, cache, signal) {
    if (!cache.has(url)) cache.set(url, (async () => {
      const r = await fetch(url, { signal });
      if (!r.ok) throw new Error("plitka " + r.status);
      const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
      const c = document.createElement("canvas"); c.width = c.height = TILE;
      const g = c.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0, TILE, TILE); bmp.close();
      return g.getImageData(0, 0, TILE, TILE).data;
    })());
    return cache.get(url);
  }

  /* ---------- Balandlik ---------- */
  // Otmetkalar: nuqtaning Z si, H ustuni yoki "294,27" ko'rinishidagi yozuv
  function elevations(gj) {
    const out = [];
    const num = v => typeof v === "number" ? v : /^\s*-?\d{1,4}[.,]\d{1,3}\s*$/.test(v || "") ? parseFloat(String(v).replace(",", ".")) : NaN;
    for (const f of gj.features) {
      if (f.geometry?.type !== "Point") continue;
      const c = f.geometry.coordinates, p = f.properties || {};
      const h = [p.H, p.Matn, c[2]].map(num).find(v => isFinite(v) && v !== 0);
      if (h > 20 && h < 5000) out.push([c[0], c[1], h]);
    }
    const step = Math.max(1, Math.ceil(out.length / 200));
    return out.filter((_, i) => i % step === 0);
  }
  async function demDiff(code, elev, cache, signal) {
    const t = proj4(code, "EPSG:4326"), d = [];
    await Promise.all(elev.map(async ([x, y, h]) => {
      const [px, py] = toPx(t.forward([x, y]), DEM_Z), tx = Math.floor(px / TILE), ty = Math.floor(py / TILE);
      const a = await loadTile(DEM_URL(DEM_Z, tx, ty), cache, signal);
      const i = (Math.floor(py - ty * TILE) * TILE + Math.floor(px - tx * TILE)) * 4;
      d.push(Math.abs(a[i] * 256 + a[i + 1] + a[i + 2] / 256 - 32768 - h));
    }));
    return median(d);
  }

  /* ---------- Sputnik surati ---------- */
  // Chiziqlar bo'ylab nuqtalar [x, y, normalX, normalY] — eng zich kataklar bo'yicha
  function edgeCells(gj) {
    const cells = new Map();
    const line = cs => {
      for (let i = 1; i < cs.length; i++) {
        const [x1, y1] = cs[i - 1], [x2, y2] = cs[i], L = Math.hypot(x2 - x1, y2 - y1);
        if (!(L > 3) || L > 20000) continue;
        const nx = -(y2 - y1) / L, ny = (x2 - x1) / L, n = Math.max(1, Math.floor(L / 3));
        for (let k = 0; k < n; k++) {
          const s = (k + 0.5) / n, x = x1 + (x2 - x1) * s, y = y1 + (y2 - y1) * s, key = Math.floor(x / CELL) + "_" + Math.floor(y / CELL);
          let c = cells.get(key); if (!c) cells.set(key, c = []);
          if (c.length < 20000) c.push([x, y, nx, ny]);
        }
      }
    };
    for (const f of gj.features) {
      const g = f.geometry; if (!g) continue;
      if (g.type === "LineString") line(g.coordinates);
      else if (g.type === "Polygon" || g.type === "MultiLineString") g.coordinates.forEach(line);
      else if (g.type === "MultiPolygon") g.coordinates.forEach(p => p.forEach(line));
    }
    return [...cells.values()].filter(c => c.length >= 40).sort((a, b) => b.length - a.length).slice(0, CELLS)
      .map(c => { const s = Math.ceil(c.length / CELL_PTS); return c.filter((_, i) => i % s === 0); });
  }
  async function cellScore(t, cell, cache, signal, sum) {
    const P = cell.map(([x, y, nx, ny]) => {
      const a = toPx(t.forward([x, y]), SAT_Z), b = toPx(t.forward([x + nx, y + ny]), SAT_Z), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [a[0], a[1], (b[0] - a[0]) / L, (b[1] - a[1]) / L];
    });
    const M = SHIFT + 3, xs = P.map(p => p[0]), ys = P.map(p => p[1]);
    const x0 = Math.floor(Math.min(...xs)) - M, y0 = Math.floor(Math.min(...ys)) - M;
    const w = Math.ceil(Math.max(...xs)) + M - x0 + 1, h = Math.ceil(Math.max(...ys)) + M - y0 + 1;
    const g = new Float32Array(w * h), jobs = [];
    for (let tx = Math.floor(x0 / TILE); tx <= (x0 + w - 1) / TILE; tx++) for (let ty = Math.floor(y0 / TILE); ty <= (y0 + h - 1) / TILE; ty++)
      jobs.push(loadTile(SAT_URL(SAT_Z, tx, ty), cache, signal).then(a => {
        const ox = tx * TILE - x0, oy = ty * TILE - y0;
        for (let j = Math.max(0, -oy); j < TILE && j + oy < h; j++) for (let i = Math.max(0, -ox); i < TILE && i + ox < w; i++) {
          const k = (j * TILE + i) * 4; g[(j + oy) * w + i + ox] = (a[k] * 3 + a[k + 1] * 6 + a[k + 2]) / 10;
        }
      }));
    await Promise.all(jobs);
    // Sobel gradienti; o'ta yorqin tomlar bosib ketmasligi uchun kattaligi cheklanadi
    const gx = new Float32Array(w * h), gy = new Float32Array(w * h);
    for (let j = 1; j < h - 1; j++) for (let i = 1; i < w - 1; i++) {
      const k = j * w + i, a = g[k - w - 1], b = g[k - w], c = g[k - w + 1], d = g[k - 1], e = g[k + 1], f = g[k + w - 1], q = g[k + w], r = g[k + w + 1];
      const X = c + 2 * e + r - a - 2 * d - f, Y = f + 2 * q + r - a - 2 * b - c, m = Math.hypot(X, Y), s = m > 0 ? Math.min(1, 120 / m) : 0;
      gx[k] = X * s; gy[k] = Y * s;
    }
    const loc = new Float64Array(sum.length); let mean = 0, n = 0;
    for (let dy = -SHIFT; dy <= SHIFT; dy += STEP) for (let dx = -SHIFT; dx <= SHIFT; dx += STEP, n++) {
      let s = 0;
      for (const p of P) { const k = Math.round(p[1] - y0 + dy) * w + Math.round(p[0] - x0 + dx); s += Math.abs(gx[k] * p[2] + gy[k] * p[3]); }
      loc[n] = s; mean += s;
    }
    mean /= n;
    if (mean > 0) for (let i = 0; i < n; i++) sum[i] += loc[i] / mean * P.length;
  }
  // Chiziqlar o'z joyida turganda chetlarga moslik atrofga siljitilgandagidan qancha yuqori (0 — farqi yo'q)
  async function satScore(code, cells, cache, signal) {
    const t = proj4(code, "EPSG:4326"), K = SHIFT / STEP * 2 + 1, sum = new Float64Array(K * K);
    for (const c of cells) await cellScore(t, c, cache, signal, sum);
    let near = 0, all = 0;
    for (let j = 0; j < K; j++) for (let i = 0; i < K; i++) {
      const v = sum[j * K + i]; all += v;
      if (Math.hypot(i * STEP - SHIFT, j * STEP - SHIFT) <= NEAR) near = Math.max(near, v);
    }
    return all > 0 ? near / (all / (K * K)) - 1 : 0;
  }

  // cands: [{code, …}] — oldingi mo'ljal bo'yicha tartiblangan. Qaytaradi: {cands, by} — by: "surat" | "relyef" | null
  async function refine(cands, gj, ms = 25000) {
    if (cands.length < 2) return { cands, by: null };
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), ms), cache = new Map();
    let left = cands, by = null;
    try {
      const elev = elevations(gj);
      if (elev.length >= 8) {
        const d = await Promise.all(left.map(k => demDiff(k.code, elev, cache, ctl.signal))), best = Math.min(...d);
        if (best < DEM_MAX) {
          const keep = left.filter((_, i) => d[i] <= best + DEM_GAP);
          if (keep.length < left.length) by = "relyef";
          left = keep;
        }
      }
      const cells = left.length > 1 ? edgeCells(gj) : [];
      if (cells.length) {
        const s = [];
        for (const k of left) s.push(await satScore(k.code, cells, cache, ctl.signal));
        const ord = left.map((k, i) => ({ k, s: s[i] })).sort((a, b) => b.s - a.s);
        if (ord[0].s >= FIT_MIN && ord[0].s - ord[1].s >= FIT_GAP) { left = [ord[0].k, ...left.filter(k => k !== ord[0].k)]; by = "surat"; }
      }
    } catch (e) { console.warn("Joylashuvni surat/relyef bilan tekshirib bo'lmadi:", e); }
    finally { clearTimeout(timer); }
    return { cands: left, by };
  }

  window.LOCATE = { refine, elevations, edgeCells, satScore, demDiff };
})();
