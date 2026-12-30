/* Ko'rinish filtri: obyektlarni xaritada vaqtincha yashirish (qatlam, hisobot va fayllar o'zgarmaydi).
   Manbalar: "toifa" — Yer hisobotidagi ko'z tugmalari, "jadval" — atribut jadvalidagi ustun filtri. Sahifa yangilansa hammasi ko'rinadi. */
{
  const G = window.geoportal, esc = G.esc, act = new Map(); // kalit → { label, lts, feats, reset }
  const has = f => { for (const h of act.values()) if (h.feats?.has(f)) return true; return false; };
  const chip = document.createElement("div");
  chip.id = "fltChip"; chip.hidden = true; chip.setAttribute("role", "status");
  document.getElementById("mapWrap").appendChild(chip);
  function show() {
    chip.hidden = !act.size;
    if (act.size) chip.innerHTML = `<span title="${esc([...act.values()].map(h => h.label).join(" · "))}">Filtr: ${esc([...act.values()].map(h => h.label).join(" · "))}</span><button type="button">Hammasini ko'rsatish</button>`;
  }
  chip.addEventListener("click", e => { if (e.target.closest("button")) for (const h of [...act.values()]) h.reset(); });
  // Uslubi o'zimizniki bo'lmagan qatlam (chizmalar, WFS): uslubi yashirishni tekshiradigan funksiyaga o'raladi
  function guard(l) {
    const own = l.getStyleFunction?.(); if (!own || own.__hide) return;
    const fn = (f, r) => has(f) ? null : own(f, r); fn.__hide = true; l.setStyle(fn);
  }
  // o: { label, lts: [[yengil qatlam, Uint8Array(1 — yashirin)]], feats: Set, layers: [vektor qatlamlar], reset() }; null — olib tashlash
  function set(key, o) {
    const old = act.get(key); if (!old && !o) return;
    if (o) act.set(key, o); else act.delete(key);
    const now = new Map(o?.lts || []);
    for (const [lt] of old?.lts || []) if (!now.has(lt)) lt.setHide(key, null);
    for (const [lt, a] of now) lt.setHide(key, a);
    for (const l of new Set([...(old?.layers || []), ...(o?.layers || [])])) { guard(l); l.changed(); }
    show();
  }
  G.hide = { set, has };
}
