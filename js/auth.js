/* Geoportal: server (Supabase) — kirish, rollar va umumiy qatlamlar.
   Sozlash: js/config.js → PORTAL.supabase { url, key }. Bo'sh bo'lsa, portal avvalgidek serversiz ishlaydi. */
{
  const G = window.geoportal, cfg = window.PORTAL.supabase || {};
  const $ = id => document.getElementById(id), esc = G.esc;
  const ROLES = { pending: "Kutilmoqda", viewer: "Ko'ruvchi", editor: "Tahrirlovchi", admin: "Administrator" };
  const SDK = "lib/vendor/supabase-2.120.1.js";
  let sb = null, user = null, profile = null, remoteLoaded = false;

  const role = () => profile?.role || "pending";
  const canView = () => ["viewer", "editor", "admin"].includes(role());
  const canEdit = () => ["editor", "admin"].includes(role());
  const name = () => profile?.full_name || user?.email || "";

  /* ---------- Sarlavhadagi tugma ---------- */
  const btn = $("authBtn");
  // Chizish va tahrirlash faqat Tahrirlovchi va Administratorga (server ulanmagan bo'lsa — hammaga)
  function paintDraw() {
    const on = !sb && !(cfg.url && cfg.key) ? true : canEdit();
    document.body.classList.toggle("can-draw", on);
    if (!on) G.draw?.stop?.();
  }
  function paintBtn() {
    paintDraw();
    btn.hidden = false;
    btn.classList.toggle("in", !!user);
    $("authVal").textContent = user ? name() : "Kirish";
    btn.title = user ? `${user.email} · ${ROLES[role()]}` : "Tizimga kirish";
    $("authRole").textContent = user ? ROLES[role()] : "";
    $("authRole").hidden = !user;
  }

  btn.addEventListener("click", () => {
    if (!sb) return G.toast("Server hali ulanmagan.", true);
    if (!user) return openLogin("in");
    const items = [];
    if (role() === "admin") items.push({ value: "users", label: "Foydalanuvchilar va rollar", group: `${user.email} · ${ROLES[role()]}` });
    items.push({ value: "reload", label: "Umumiy qatlamlarni yangilash", group: role() === "admin" ? undefined : `${user.email} · ${ROLES[role()]}` });
    items.push({ value: "pass", label: "Parolni o'zgartirish" });
    items.push({ value: "out", label: "Chiqish" });
    G.openDd(btn, items, null, v => {
      if (v === "users") openUsers();
      if (v === "reload") { dropRemote(); loadRemote(true); }
      if (v === "pass") newPassword();
      if (v === "out") sb.auth.signOut();
    });
  });

  /* ---------- Kirish / ro'yxatdan o'tish oynasi ---------- */
  const dlg = $("authDlg");
  let mode = "in";
  function setMode(m) {
    mode = m;
    dlg.querySelectorAll("[data-mode]").forEach(b => b.setAttribute("aria-selected", b.dataset.mode === m));
    $("authNameRow").hidden = m !== "up";
    $("authPassRow").hidden = m === "reset";
    $("authTitle").textContent = { in: "Tizimga kirish", up: "Ro'yxatdan o'tish", reset: "Parolni tiklash" }[m];
    $("authOk").textContent = { in: "Kirish", up: "Ro'yxatdan o'tish", reset: "Havola yuborish" }[m];
    $("authNote").textContent = m === "up" ? "Ro'yxatdan o'tgach, administrator sizga ruxsat (rol) beradi. Shundan keyin umumiy qatlamlar ko'rinadi."
      : m === "reset" ? "Emailingizga parolni tiklash havolasi yuboriladi." : "";
    $("authErr").textContent = "";
  }
  function openLogin(m) { setMode(m); dlg.hidden = false; $("authEmail").focus(); }
  const closeLogin = () => { dlg.hidden = true; $("authPass").value = ""; };
  dlg.addEventListener("click", e => {
    if (e.target === dlg || e.target.closest("#authX")) return closeLogin();
    const m = e.target.closest("[data-mode]")?.dataset.mode;
    if (m) setMode(m);
  });
  dlg.addEventListener("keydown", e => { if (e.key === "Escape") closeLogin(); });
  $("authForm").addEventListener("submit", async e => {
    e.preventDefault();
    const email = $("authEmail").value.trim(), password = $("authPass").value, full_name = $("authName").value.trim();
    const err = $("authErr"), ok = $("authOk");
    err.textContent = ""; ok.disabled = true;
    try {
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        closeLogin();
      } else if (mode === "up") {
        if (password.length < 12) throw new Error("Parol kamida 12 belgidan iborat bo'lsin");
        const { data, error } = await sb.auth.signUp({ email, password, options: { data: { full_name }, emailRedirectTo: location.origin + location.pathname } });
        if (error) throw error;
        closeLogin();
        if (!data.session) G.toast(`<b>${esc(email)}</b> manziliga tasdiqlash xati yuborildi. Xatdagi havolani bosing, so'ng kiring.`, true);
      } else {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        if (error) throw error;
        closeLogin();
        G.toast(`Parolni tiklash havolasi <b>${esc(email)}</b> manziliga yuborildi.`, true);
      }
    } catch (x) { err.textContent = uzErr(x); }
    finally { ok.disabled = false; }
  });

  function uzErr(e) {
    const m = String(e?.message || e);
    if (/Invalid login credentials/i.test(m)) return "Email yoki parol noto'g'ri.";
    if (/Email not confirmed/i.test(m)) return "Email hali tasdiqlanmagan. Pochtangizdagi xatni oching.";
    if (/already registered/i.test(m)) return "Bu email bilan allaqachon ro'yxatdan o'tilgan.";
    if (/rate limit/i.test(m)) return "Juda ko'p urinish. Birozdan keyin qayta urinib ko'ring.";
    if (/Password should be/i.test(m)) return "Parol juda oddiy yoki qisqa.";
    if (/Failed to fetch|NetworkError/i.test(m)) return "Serverga ulanib bo'lmadi. Internetni tekshiring.";
    return m;
  }

  async function newPassword() {
    const p = await G.dialog({ title: "Yangi parol", text: "Kamida 12 belgi.", input: true, type: "password", ok: "Saqlash" });
    if (!p) return;
    if (p.length < 12) return G.toast("Parol kamida 12 belgidan iborat bo'lsin", true);
    const { error } = await sb.auth.updateUser({ password: p });
    G.toast(error ? "Parol o'zgarmadi: " + esc(uzErr(error)) : "Parol yangilandi.", !!error);
  }

  /* ---------- Admin: foydalanuvchilar va rollar ---------- */
  const udlg = $("usersDlg");
  async function openUsers() {
    udlg.hidden = false;
    $("usersList").innerHTML = '<p class="hint">Yuklanmoqda…</p>';
    const { data, error } = await sb.from("profiles").select("id,email,full_name,role,created_at").order("created_at");
    if (error) { $("usersList").innerHTML = `<p class="hint err">${esc(error.message)}</p>`; return; }
    const pend = data.filter(u => u.role === "pending").length;
    $("usersInfo").textContent = `${data.length} ta foydalanuvchi${pend ? ` · ${pend} tasi ruxsat kutmoqda` : ""}`;
    $("usersList").innerHTML = `<table class="utab"><thead><tr><th>F.I.Sh / email</th><th>Sana</th><th>Rol</th><th></th></tr></thead><tbody>${data.map(u => `
      <tr data-id="${u.id}" class="${u.role === "pending" ? "pend" : ""}"><td><b>${esc(u.full_name || "—")}</b><br><small>${esc(u.email)}</small></td>
      <td><small>${new Date(u.created_at).toLocaleDateString("uz")}</small></td>
      <td>${u.id === user.id ? `<span class="rbadge">${ROLES[u.role]}</span>` : `<button type="button" class="dd-btn light sm" data-role="${u.role}">${ROLES[u.role]}</button>`}</td>
      <td>${u.id === user.id ? "" : `<button type="button" class="u-act" data-revoke ${u.role === "pending" ? "disabled" : ""} title="Rolni bekor qilish (Kutilmoqda holatiga)">Rolni olish</button><button type="button" class="u-act danger" data-udel data-name="${esc(u.full_name || u.email)}" title="Foydalanuvchini butunlay o'chirish">O'chirish</button>`}</td></tr>`).join("")}</tbody></table>`;
  }
  udlg.addEventListener("click", e => {
    if (e.target === udlg || e.target.closest("#usersX")) { G.closeDd(); udlg.hidden = true; return; }
    const rv = e.target.closest("button[data-revoke]");
    if (rv) {
      const id = rv.closest("tr").dataset.id;
      return sb.from("profiles").update({ role: "pending" }).eq("id", id).then(({ error }) => { if (error) G.toast("Rol bekor qilinmadi: " + esc(error.message), true); openUsers(); });
    }
    const dl = e.target.closest("button[data-udel]");
    if (dl) {
      const id = dl.closest("tr").dataset.id;
      return G.dialog({ title: "Foydalanuvchini o'chirish", text: `"${dl.dataset.name}" butunlay o'chirilsinmi? Hisobi va chizmalari o'chadi (yuklagan qatlamlari qoladi), qayta tiklab bo'lmaydi. U yana ro'yxatdan o'tsa, "Kutilmoqda" bo'lib qaytadi.`, ok: "O'chirish", danger: true })
        .then(async yes => {
          if (!yes) return;
          const { error } = await sb.rpc("admin_delete_user", { uid: id });
          if (error) return G.toast("O'chirilmadi: " + esc(error.message), true);
          G.toast("Foydalanuvchi o'chirildi"); openUsers();
        });
    }
    const b = e.target.closest("button[data-role]");
    if (!b) return;
    const id = b.closest("tr").dataset.id;
    G.openDd(b, Object.entries(ROLES).map(([value, label]) => ({ value, label })), b.dataset.role, async v => {
      const { error } = await sb.from("profiles").update({ role: v }).eq("id", id);
      if (error) return G.toast("Rol o'zgarmadi: " + esc(error.message), true);
      openUsers();
    });
  });
  udlg.addEventListener("keydown", e => { if (e.key === "Escape") udlg.hidden = true; });

  /* ---------- Umumiy qatlamlar ---------- */
  const MAXF = 50 * 1024 * 1024; // bepul tarif: bitta fayl 50 MB gacha
  const BIGV = 3 * 1024 * 1024;  // bundan katta vektor qatlam jadvalga emas, siqilgan fayl bo'lib omborga yoziladi
  let migrated = true; // 002_sync.sql ishga tushirilganmi
  const noMig = e => /private|workspace|column|relation/i.test(e?.message || "") && (migrated = false, true);

  // Qatlamni serverga yozish. priv=true — faqat egasi ko'radi (boshqa qurilmalari uchun)
  async function upload(rec, priv) {
    const { blob, gjz, orig, pid, remote, srv, vis, op, priv: _p, ...data } = rec;
    data.canRe = false;
    let file = null;
    if (rec.kind === "raster") {
      if (blob.size > MAXF) throw new Error(`rastr ${(blob.size / 1048576).toFixed(0)} MB — bepul tarifda bitta fayl 50 MB gacha`);
      file = `${user.id}/${crypto.randomUUID()}.${rec.cog ? "tif" : "png"}`;
      const { error } = await sb.storage.from("rasters").upload(file, blob, { contentType: rec.cog ? "image/tiff" : "image/png" });
      if (error) throw error;
    } else if (rec.kind === "vector" && gjz) {
      // Katta qatlam brauzerda allaqachon siqilgan — shu fayl o'zi yuboriladi
      if (gjz.size > MAXF) throw new Error(`qatlam siqilgandan keyin ham ${(gjz.size / 1048576).toFixed(0)} MB — bepul tarifda bitta fayl 50 MB gacha. Qatlamni bo'lib yuklang.`);
      file = `${user.id}/${crypto.randomUUID()}.${rec.lite ? "rpl" : "geojson"}.gz`;
      const { error } = await sb.storage.from("rasters").upload(file, gjz, { contentType: "application/gzip" });
      if (error) throw error;
      delete data.gj; data.gjFile = true;
    } else if (rec.kind === "vector" && data.gj) {
      // Katta vektor qatlam (masalan, 150 ming poligon) jadval qatoriga sig'maydi — siqilgan fayl qilib omborga yoziladi
      const json = typeof data.gj === "string" ? data.gj : JSON.stringify(data.gj, (k, v) => typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1e8) / 1e8 : v); // 1e-8° ≈ 1 mm
      if (json.length > BIGV) {
        const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
        if (gz.size > MAXF) throw new Error(`qatlam siqilgandan keyin ham ${(gz.size / 1048576).toFixed(0)} MB — bepul tarifda bitta fayl 50 MB gacha. Qatlamni bo'lib yuklang.`);
        file = `${user.id}/${crypto.randomUUID()}.geojson.gz`;
        const { error } = await sb.storage.from("rasters").upload(file, gz, { contentType: "application/gzip" });
        if (error) throw error;
        delete data.gj; data.gjFile = true;
      }
    }
    const row = { sec: rec.sec, name: rec.name, kind: rec.kind, data, file, author: name() };
    if (priv) row.private = true;
    const { data: r, error } = await sb.from("layers").insert(row).select("id").single();
    if (error) { if (file) sb.storage.from("rasters").remove([file]); throw error; }
    return r.id;
  }

  // Umumiyga chiqarish (tahrirlovchi/admin)
  async function share(rec) {
    if (!canEdit()) throw new Error("Ruxsat yo'q (tahrirlovchi yoki admin bo'lishi kerak)");
    if (rec.srv && rec.priv) {
      const { error } = await sb.from("layers").update({ private: false, author: name() }).eq("id", rec.srv);
      if (error) throw error;
      return rec.srv;
    }
    return upload(rec, false);
  }

  // Yangi yuklangan qatlam: kirgan va ruxsati bor foydalanuvchida shaxsiy nusxa serverga
  async function autoSync(rec) {
    if (!sb || !user || !canEdit() || !migrated || rec.srv || rec.remote || rec.link) return false;
    if (rec.kind === "raster" && rec.blob?.size > MAXF) {
      G.toast(`<b>${esc(rec.name)}</b> ${(rec.blob.size / 1048576).toFixed(0)} MB — 50 MB dan katta, faqat shu qurilmada saqlandi.`, true);
      return false;
    }
    // Tahrirlovchi/admin yuklagani hammaga (mehmonga ham) ko'rinadi
    try { rec.srv = await upload(rec, false); rec.priv = false; rec.author = name(); return true; }
    catch (e) { console.error(e); if (!noMig(e)) G.toast(`<b>${esc(rec.name)}</b> boshqa qurilmalar uchun serverga yozilmadi: ${esc(e.message || e)}`, true); return false; }
  }

  async function remove(id) {
    const { data: row } = await sb.from("layers").select("file").eq("id", id).maybeSingle();
    const { error } = await sb.from("layers").delete().eq("id", id);
    if (error) throw error;
    if (row?.file) await sb.storage.from("rasters").remove([row.file]);
  }

  function dropRemote() {
    for (const s of G.sections) {
      const keep = [];
      for (const it of s.items) it.rec?.remote ? G.map.removeLayer(it.layer) : keep.push(it);
      s.items = keep;
    }
    remoteLoaded = false;
    G.render();
  }

  const urlCache = new Map();
  async function signedUrl(file) {
    const c = urlCache.get(file);
    if (c && c.exp > Date.now()) return c.url;
    const { data, error } = await sb.storage.from("rasters").createSignedUrl(file, 6 * 3600);
    if (error) throw error;
    urlCache.set(file, { url: data.signedUrl, exp: Date.now() + 5 * 3600e3 });
    return data.signedUrl;
  }
  async function loadRemote(force) {
    // Hamma (mehmon ham) umumiy qatlamlarni ko'radi — qaysilari ekanini server (RLS) hal qiladi
    if (!sb || (remoteLoaded && !force)) return;
    remoteLoaded = true;
    let q = await sb.from("layers").select("id,sec,name,kind,data,file,author,created_at,private").order("created_at");
    if (q.error && noMig(q.error)) q = await sb.from("layers").select("id,sec,name,kind,data,file,author,created_at").order("created_at");
    const { data, error } = q;
    if (error) return G.toast("Server qatlamlari yuklanmadi: " + esc(error.message), true);
    const localIt = new Map(G.sections.flatMap(s => s.items.filter(i => i.rec?.srv && !i.rec.remote).map(i => [i.rec.srv, i])));
    let n = 0, m = 0; const big = [];
    for (const row of data) {
      const li = localIt.get(row.id);
      if (li) { if (li.rec.priv !== !!row.private) { li.rec.priv = !!row.private; G.saveRec(li.rec); } continue; }
      const sec = G.sections.find(s => s.id === row.sec && s.upload);
      if (!sec) continue;
      try {
        const rec = { ...row.data, pid: "srv_" + row.id, srv: row.id, remote: true, priv: !!row.private, author: row.author, vis: true, op: 1, canRe: false };
        if (row.kind === "raster") {
          // Rastr sahifa ochilganda yuklab olinmaydi (xotira to'lib qolmasin) — faqat xaritada ko'rinishi kerak bo'lganda
          rec.file = row.file;
          rec.getUrl = () => signedUrl(row.file);
          rec.getBlob = async () => { const { data: b, error: e2 } = await sb.storage.from("rasters").download(row.file); if (e2) throw e2; return b; };
        }
        if (row.kind === "vector" && row.file && !rec.gj) { big.push({ row, rec, sec }); continue; }
        sec.items.push(G.buildItem(rec, sec)); row.private ? m++ : n++;
      } catch (e) { console.error(row.name, e); }
    }
    G.render();
    // Katta vektor qatlamlar (siqilgan fayl) — ro'yxat chiqqandan keyin, birma-bir
    (async () => {
      for (const { row, rec, sec } of big) {
        try {
          const { data: b, error: e2 } = await sb.storage.from("rasters").download(row.file); if (e2) throw e2;
          const lt = rec.lite ? await LITE.unpack(b) : LITE.canFull(rec) && await LITE.fromGeojsonGz(b);
          if (!lt) rec.gj = JSON.parse(await new Response(b.stream().pipeThrough(new DecompressionStream("gzip"))).text());
          if (!remoteLoaded) return;
          sec.items.push(G.buildItem(rec, sec, lt)); rec.gj = null; G.render(); // geometriya endi faqat xaritada
        } catch (e) { console.error(row.name, e); G.toast(`<b>${esc(row.name)}</b> serverdan olinmadi: ${esc(e.message || e)}`, true); }
      }
    })();
    if (n || m) G.toast(`Serverdan yuklandi: ${[m && m + " ta shaxsiy", n && n + " ta umumiy"].filter(Boolean).join(", ")} qatlam`);
  }

  /* ---------- Chizmalar va poligonlar: barcha qurilmalarda bir xil ---------- */
  let synced = null, wsTime = null, pushT = null, pulling = false;
  const empty = s => !s || /"features":\[\]/.test(s);
  async function pullDrawings() {
    if (!sb || !user || !canView() || !migrated || !G.draw || pulling) return;
    pulling = true;
    try {
      const { data, error } = await sb.from("workspace").select("drawings,updated_at").eq("user_id", user.id).maybeSingle();
      if (error) { noMig(error) || console.error(error); return; }
      const local = G.draw.snapshot();
      if (!data) { if (!empty(local)) await pushDrawings(true); else synced = local; return; }
      if (wsTime && data.updated_at <= wsTime) return;
      wsTime = data.updated_at;
      const srv = JSON.stringify(data.drawings);
      if (srv === local) { synced = local; return; }
      if (!empty(local) && synced === null) {
        // Shu qurilmada kirishdan oldin chizilganlar yo'qolmasin: ikkalasi birlashtiriladi
        try { localStorage.setItem("gp_drawings_backup", local); } catch {}
        // Bir xil obyekt xossalari (masalan, tuman nomi yozilishi) farq qilsa ham ikki marta qo'shilmaydi
        const a = JSON.parse(srv), b = JSON.parse(local), key = f => G.draw.featKey(G.draw.fmt.readFeature(f));
        const seen = new Set(a.features.map(key));
        const add = b.features.filter(f => !seen.has(key(f)));
        synced = srv;
        G.draw.replace(JSON.stringify({ ...a, features: a.features.concat(add) }));
        if (add.length) await pushDrawings();
        G.toast(`Chizmalar serverdagi bilan birlashtirildi${add.length ? ` (shu qurilmadan ${add.length} ta qo'shildi)` : ""}`);
        return;
      }
      synced = srv;
      G.draw.replace(srv);
      if (!empty(srv)) G.toast("Chizmalar va poligonlar serverdan (boshqa qurilmadagi holat) yangilandi");
    } finally { pulling = false; }
  }
  // Tahrirlovchi va adminlarning chizmalari — boshqa ruxsatli foydalanuvchilarda faqat ko'rish uchun
  let hasAuthor = true;
  async function loadOthers() {
    // Hamma (ro'yxatdan o'tmagan mehmon ham) ko'radi — server faqat editor/admin chizmalarini beradi
    if (!sb || !migrated || !G.draw) return;
    const sel = cols => { const b = sb.from("workspace").select(cols); return user ? b.neq("user_id", user.id) : b; };
    let q = await sel("user_id,drawings,author,updated_at");
    if (q.error && /author/i.test(q.error.message)) { hasAuthor = false; q = await sel("user_id,drawings,updated_at"); }
    if (q.error) return console.error(q.error);
    const sec = G.sections.find(x => x.id === "imp");
    if (!sec) return;
    for (const it of sec.items.filter(i => i.rec?.ws)) G.map.removeLayer(it.layer);
    sec.items = sec.items.filter(i => !i.rec?.ws);
    for (const row of Array.isArray(q.data) ? q.data : []) {
      const feats = G.draw.fmt.readFeatures(row.drawings || { type: "FeatureCollection", features: [] });
      if (!feats.length) continue;
      feats.forEach(G.draw.relabel);
      const source = new ol.source.Vector({ features: feats });
      const layer = new ol.layer.Vector({ source, style: G.draw.layer.getStyle(), zIndex: 44 });
      const who = row.author || "foydalanuvchi";
      layer.set("title", "Chizmalar — " + who);
      G.map.addLayer(layer);
      const polys = feats.filter(f => f.getGeometry().getType() === "Polygon").length;
      sec.items.push({ id: "ws_" + row.user_id, title: `Chizmalar — ${who}`, layer, color: "#e0115f", extent: source.getExtent(),
        meta: `${feats.length} obyekt (${polys} poligon) · faqat ko'rish · ${new Date(row.updated_at).toLocaleString("uz")}`,
        rec: { ws: true, remote: true, author: who, kind: "vector" } });
    }
    G.render();
  }

  async function pushDrawings(first) {
    // Birinchi tortib olishdan oldin yozilmaydi — yangi qurilmadagi bo'sh holat serverdagini o'chirib yubormasin
    if (!sb || !user || !canEdit() || !migrated || !G.draw || (synced === null && !first)) return;
    const s = G.draw.snapshot();
    if (s === synced) return;
    const row = { user_id: user.id, drawings: JSON.parse(s), updated_at: new Date().toISOString() };
    if (hasAuthor) row.author = name();
    let { data, error } = await sb.from("workspace").upsert(row).select("updated_at").single();
    if (error && /author/i.test(error.message)) { hasAuthor = false; delete row.author; ({ data, error } = await sb.from("workspace").upsert(row).select("updated_at").single()); }
    if (error) { noMig(error) || G.toast("Chizmalar serverga yozilmadi: " + esc(error.message), true); return; }
    synced = s; wsTime = data.updated_at;
  }
  document.addEventListener("gp-draw-changed", () => {
    if (!sb || !user || !canView() || !migrated || pulling) return;
    clearTimeout(pushT); pushT = setTimeout(pushDrawings, 1200);
  });
  // Boshqa qurilmada o'zgargan bo'lsa — oynaga qaytganda yangilanadi
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && user) { clearTimeout(pushT); pushDrawings().finally(pullDrawings); } if (document.visibilityState === "visible") loadOthers(); });

  /* ---------- Holat ---------- */
  async function onSession(session) {
    const was = role();
    user = session?.user || null;
    profile = null;
    if (user) {
      const { data } = await sb.from("profiles").select("id,email,full_name,role").eq("id", user.id).maybeSingle();
      profile = data;
    }
    paintBtn();
    dropRemote();
    if (role() !== was) G.render();
    if (user && role() === "pending") G.toast("Hisobingiz administrator tasdiqlashini kutmoqda. Ruxsat berilgach, umumiy qatlamlar ko'rinadi.", true);
    if (!user) { synced = wsTime = null; }
    await loadRemote(true);
    pullDrawings().then(loadOthers);
    if (canEdit()) syncAllLocal();
  }

  // Faqat shu brauzerda turgan (serverga hali yozilmagan) qatlamlarni serverga chiqarish
  let sweeping = false;
  async function syncAllLocal() {
    if (sweeping || !migrated) return;
    sweeping = true;
    const todo = G.sections.flatMap(s => s.items.filter(i => i.rec && !i.rec.srv && !i.rec.remote && !i.rec.ws && !i.rec.link));
    let ok = 0; const big = [];
    for (const it of todo) {
      if (it.rec.kind === "raster" && it.rec.blob?.size > MAXF) { big.push(it.rec.name); continue; }
      if (await autoSync(it.rec)) { ok++; G.saveRec(it.rec); }
    }
    sweeping = false;
    if (ok) G.render();
    if (ok || big.length) G.toast([ok && `${ok} ta qatlam serverga chiqarildi — endi hamma ko'radi`,
      big.length && `50 MB dan katta, serverga sig'madi (faqat shu kompyuterda): ${big.map(esc).join(", ")}`].filter(Boolean).join("<br>"), !!big.length);
  }

  window.GPAuth = { canEdit, canView, share, remove, autoSync, name, role };

  paintDraw();
  if (cfg.url && cfg.key) {
    G.loadScript(SDK).then(() => {
      sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, detectSessionInUrl: true } });
      sb.auth.onAuthStateChange((ev, session) => {
        if (ev === "PASSWORD_RECOVERY") setTimeout(newPassword, 300);
        if (ev === "TOKEN_REFRESHED" || ev === "USER_UPDATED") return;
        setTimeout(() => onSession(session), 0); // SDK ichida await qilmaslik kerak
      });
      paintBtn();
    }).catch(e => { console.error(e); G.toast("Server kutubxonasi yuklanmadi: " + esc(e.message), true); });
  }
}
