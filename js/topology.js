/* Topologiya nazorati: asosiy poligonlar bir-birining ustiga tushmasligi kerak (dopusk 1%).
   Binolar (№42/001) o'z poligoni ichida bo'ladi — ular tekshirilmaydi.
   - Yangi chizilgan poligon qo'shnisiga 1% dan ortiq kirsa — kirgan qismi avtomatik kesiladi (Ctrl+Z bilan qaytariladi).
   - Tahrirlash/ko'chirishdan keyin — faqat ogohlantirish.
   - "Tekshirish" tugmasi — barcha juftliklar, ustma-ust tushganlar ro'yxatda belgilanadi. */
{
  const G = window.geoportal, D = G.draw, esc = G.esc;
  const TOL = 0.01; // 1%
  const TURF = "https://cdn.jsdelivr.net/npm/@turf/turf@7.2.0/turf.min.js";
  const ensureTurf = async () => { if (!window.turf) await G.loadScript(TURF); };
  const api = () => G.polyApi;
  const isMain = f => f.getGeometry()?.getType() === "Polygon" && f.get(api().PARENT) == null && f.get("Turi") !== "Matn";
  const gj = f => D.fmt.writeFeatureObject(f);
  const area = f => Math.abs(ol.sphere.getArea(f.getGeometry()));
  // Kesishma maydoni (m², ellipsoidda) va kichigiga nisbatan ulushi
  function overlap(a, b) {
    if (!ol.extent.intersects(a.getGeometry().getExtent(), b.getGeometry().getExtent())) return null;
    let x;
    try { x = turf.intersect(turf.featureCollection([gj(a), gj(b)])); } catch { return null; }
    if (!x) return null;
    const m2 = Math.abs(ol.sphere.getArea(D.fmt.readFeature(x).getGeometry()));
    const sa = m2 / area(a), sb = m2 / area(b);
    // Biri ikkinchisining ichida (≥90%) — bu bino, topologiya xatosi emas (u №N/001 bo'lib biriktiriladi)
    if (sa >= 0.9 || sb >= 0.9) return null;
    return { m2, share: Math.max(sa, sb) };
  }
  const neighbours = f => api().polys().filter(q => q !== f && isMain(q));
  const pct = v => (v * 100).toFixed(v < 0.1 ? 1 : 0) + "%";

  // Bitta poligonni tekshirish; fresh=true — yangi chizilgan (kesib to'g'rilanadi)
  async function check(f, fresh) {
    if (!f || !isMain(f) || !D.src.hasFeature(f)) return;
    await ensureTurf();
    const bad = [];
    for (const q of neighbours(f)) { const o = overlap(f, q); if (o && o.share > TOL) bad.push({ q, ...o }); }
    if (!bad.length) return;
    const names = bad.map(b => `№${b.q.get("№")} (${pct(b.share)})`).join(", ");
    if (fresh) {
      let g = gj(f);
      try { for (const b of bad) { const d = turf.difference(turf.featureCollection([g, gj(b.q)])); if (!d) { g = null; break; } g = d; } } catch { g = null; }
      // Ko'p bo'lakka bo'linsa — eng kattasi qoldiriladi
      let geom = g && D.fmt.readFeature(g).getGeometry();
      if (geom?.getType() === "MultiPolygon") geom = geom.getPolygons().sort((a, b) => Math.abs(ol.sphere.getArea(b)) - Math.abs(ol.sphere.getArea(a)))[0];
      if (geom && Math.abs(ol.sphere.getArea(geom)) >= area(f) * 0.3) {
        f.setGeometry(geom); D.relabel(f); D.save();
        return G.toast(`№${esc(f.get("№"))} qo'shni ${esc(names)} ga kirib qolgan edi — kirgan qismi kesildi (dopusk 1%). Qaytarish: Ctrl+Z`);
      }
    }
    G.toast(`Topologiya: №${esc(f.get("№"))} qo'shni ${esc(names)} bilan ustma-ust tushadi (dopusk 1%). Chegarani to'g'rilang.`, true);
  }

  // Barcha asosiy poligonlarni tekshirish
  async function all() {
    await ensureTurf();
    const fs = api().polys().filter(isMain), pairs = [];
    for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
      const o = overlap(fs[i], fs[j]); if (o && o.share > TOL) pairs.push([fs[i], fs[j], o]);
    }
    const { checked, render } = api();
    if (!pairs.length) return G.toast(`Topologiya to'g'ri: ${fs.length} ta asosiy poligonda 1% dan ortiq ustma-ust tushish yo'q.`);
    checked.clear();
    pairs.forEach(([a, b]) => { checked.add(ol.util.getUid(a)); checked.add(ol.util.getUid(b)); });
    render();
    const list = pairs.slice(0, 15).map(([a, b, o]) => `№${a.get("№")} ↔ №${b.get("№")}: ${o.m2.toFixed(1)} m² (${pct(o.share)})`).join("\n");
    G.dialog({ title: `Topologiya: ${pairs.length} ta ustma-ust tushish`, text: `${list}${pairs.length > 15 ? `\n… yana ${pairs.length - 15} ta` : ""}\n\nUlar ro'yxatda belgilandi. Tugunlarni tahrirlash asbobi bilan chegaralarni to'g'rilang.` });
  }

  G.topoCheck = (f, fresh) => check(f, fresh).catch(e => console.error(e));
  G.topoAll = () => all().catch(e => { console.error(e); G.toast("Topologiya tekshiruvi xatosi: " + esc(e.message), true); });
}
