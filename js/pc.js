/* Kompyuter-server mijozi (server-pc/): fayllar portal egasining kompyuterida saqlanadi.
   Manzil: js/config.js → PORTAL.pc.url. Bo'sh bo'lsa, portal avvalgidek Supabase ombori bilan ishlaydi. */
{
  const LOCAL = "http://localhost:8787", CHUNK = 8 * 1024 * 1024;
  const isLocal = () => localStorage.getItem("gp_pcLocal") === "1"; // server aynan shu kompyuterda: internet orqali aylanib o'tmaydi
  const base = () => isLocal() ? LOCAL : (window.PORTAL.pc?.url || "").replace(/\/+$/, "");
  let token = async () => null, live = null;

  async function ping(b) {
    try { const r = await fetch(b + "/ping", { signal: AbortSignal.timeout(8000), cache: "no-store" }); return r.ok && (await r.json()).app === "r-portal"; }
    catch { return false; }
  }
  // Holat 30 soniya eslab qolinadi — har fayl uchun qayta so'ralmaydi
  async function online(force) {
    const b = base();
    if (!b) return false;
    if (force || !live || live.b !== b || Date.now() - live.t > 30000) live = { b, t: Date.now(), p: ping(b) };
    return live.p;
  }
  async function call(path, opt = {}) {
    const t = await token(), headers = { ...(t ? { Authorization: "Bearer " + t } : {}), ...opt.headers };
    let r;
    try { r = await fetch(base() + path, { ...opt, headers }); }
    catch { live = null; const e = new Error("server kompyuteriga ulanib bo'lmadi (o'chiq yoki internetsiz)"); e.net = true; throw e; }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || "server xatosi " + r.status); e.status = r.status; e.have = j.have; e.done = r.status === 409 && j.done; throw e; }
    return j;
  }
  const q = s => encodeURIComponent(s);

  // Fayl 8 MB bo'laklab yuboriladi; aloqa uzilsa, o'sha bo'lak qayta yuboriladi
  async function put(name, blob) {
    for (let off = 0; off < blob.size; off += CHUNK) {
      for (let n = 1; ; n++) {
        try {
          await call(`/up?name=${q(name)}&off=${off}&size=${blob.size}`, { method: "POST", body: blob.slice(off, off + CHUNK), headers: { "Content-Type": "application/octet-stream" } });
          break;
        } catch (e) {
          if (n > 1 && e.done) break; // oxirgi bo'lak yetib borgan, faqat javobi yo'qolgan edi
          if (!e.net || n >= 4) throw e;
          await new Promise(ok => setTimeout(ok, 1500 * n));
        }
      }
    }
  }

  const signs = new Map(); // nom → { p, exp }
  function sign(name) {
    const k = base() + "|" + name, c = signs.get(k);
    if (c && c.exp > Date.now()) return c.p;
    const p = call("/sign?name=" + q(name));
    signs.set(k, { p, exp: Date.now() + 4 * 3600e3 });
    p.catch(() => signs.delete(k));
    return p;
  }
  const url = async name => base() + (await sign(name)).url;
  // Kichraytirilgan ko'rinish (piramidasiz katta suratlar uchun) — bo'lmasa null
  async function pv(name) {
    const s = await sign(name);
    if (!s.pv) return null;
    const r = await fetch(base() + s.pv);
    return r.ok ? r.blob() : null;
  }
  async function get(name) {
    const r = await fetch(await url(name));
    if (!r.ok) throw new Error("server kompyuteridan olinmadi: " + r.status);
    return r.blob();
  }
  const putPv = (name, blob) => call("/pv?name=" + q(name), { method: "POST", body: blob, headers: { "Content-Type": "image/webp" } }).then(() => { signs.delete(base() + "|" + name); });
  const del = name => call("/del?name=" + q(name), { method: "POST" });
  const roots = () => call("/roots").then(r => r.roots);
  // Shu kompyuterdagi serverga to'g'ridan-to'g'ri ulanish (faqat server o'rnatilgan kompyuterda yoqiladi)
  async function setLocal(on) {
    if (on && !await ping(LOCAL)) return false;
    on ? localStorage.setItem("gp_pcLocal", "1") : localStorage.removeItem("gp_pcLocal");
    live = null; signs.clear();
    return true;
  }
  window.GPPC = { on: () => !!base(), online, isLocal, setLocal, put, url, pv, get, putPv, del, roots, setToken: f => { token = f; } };
}
