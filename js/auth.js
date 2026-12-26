/* Geoportal: server (Supabase) — kirish, rollar va umumiy qatlamlar.
   Sozlash: js/config.js → PORTAL.supabase { url, key }. Bo'sh bo'lsa, portal avvalgidek serversiz ishlaydi. */
{
  const G = window.geoportal, cfg = window.PORTAL.supabase || {};
  const $ = id => document.getElementById(id), esc = G.esc;
  const ROLES = { pending: "Kutilmoqda", viewer: "Ko'ruvchi", editor: "Tahrirlovchi", admin: "Administrator" };
  const SDK = "lib/vendor/supabase-2.120.1.js";
  let sb = null, user = null, profile = null, remoteLoaded = false, mayDl = false;

  const role = () => profile?.role || "pending";
  const canView = () => ["viewer", "editor", "admin"].includes(role());
  const canEdit = () => ["editor", "admin"].includes(role());
  const name = () => profile?.full_name || user?.email || "";

  /* ---------- Sarlavhadagi tugma ---------- */
  const btn = $("authBtn"), noServer = () => !sb && !(cfg.url && cfg.key);
  // Chizish va tahrirlash faqat Tahrirlovchi va Administratorga (server ulanmagan bo'lsa — hammaga)
  function paintDraw() {
    const on = noServer() || canEdit();
    document.body.classList.toggle("can-draw", on);
    if (!on) G.draw?.stop?.();
    document.body.classList.toggle("can-dl", noServer() || mayDl); // yuklab olish tugmalari (.dl)
    if (!noServer() && !mayDl) window.GPPrint?.close();
  }

  /* ---------- Yuklab olish ruxsati: faqat administrator va u ruxsat berganlar (supabase/010_download.sql) ---------- */
  async function checkDl() {
    if (!sb || !user) return false;
    const { data, error } = await sb.rpc("may_download");
    if (!error) return data === true;
    if (error.code === "PGRST202") return role() === "admin"; // 010 hali ishga tushirilmagan: faqat administrator
    throw error;
  }
  // Har yuklab olishdan oldin serverdan qayta so'raladi: ruxsat olib qo'yilgan bo'lsa, sahifa yangilanmasa ham to'xtaydi.
  // Qaytaradi: rad sababi yoki "" (mumkin)
  async function noDownload() {
    if (noServer()) return "";
    try { mayDl = await checkDl(); }
    catch (e) { console.error(e); return "Yuklab olish ruxsatini server tekshira olmadi. Internetni tekshirib, qayta urinib ko'ring."; }
    paintDraw();
    return mayDl ? "" : "Yuklab olish faqat administrator ruxsati bilan. Ruxsat uchun administratorga murojaat qiling.";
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
    if (canEdit()) items.push({ value: "pcloc", label: PC.isLocal() ? "☑ Server shu kompyuterda" : "☐ Server shu kompyuterda" });
    if (role() === "admin" && PC.on()) items.push({ value: "pcmig", label: "Eski fayllarni kompyuter-serverga ko'chirish" });
    items.push({ value: "mfa", label: "Ikki bosqichli kirish (telefon kodi)" });
    items.push({ value: "pass", label: "Parolni o'zgartirish" });
    items.push({ value: "out", label: "Chiqish" });
    G.openDd(btn, items, null, v => {
      if (v === "users") openUsers();
      if (v === "reload") { dropRemote(); loadRemote(true); }
      if (v === "pcmig") migrate();
      if (v === "pcloc") PC.setLocal(!PC.isLocal()).then(done => {
        if (!done) return G.toast("Bu kompyuterda R-Portal server topilmadi. Avval dasturni ishga tushiring; brauzer ruxsat so'rasa, ruxsat bering.", true);
        G.toast(PC.isLocal() ? "Shu kompyuterdagi serverga ulandi." : "Uzildi: server endi internet manzili orqali ishlatiladi.");
        dropRemote(); loadRemote(true).then(syncAllLocal);
      });
      if (v === "mfa") mfaSetup().catch(e => G.toast(esc(uzErr(e)), true));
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

  /* ---------- Ikki bosqichli kirish (TOTP: Google Authenticator va shunga o'xshash ilovalar) ----------
     Yoqilgan bo'lsa, kod kiritilmaguncha baza rolni "pending" deb hisoblaydi (supabase/009_mfa_guard.sql). */
  const askCode = text => G.dialog({ title: "Telefondagi kod", text, input: true, type: "text", ok: "Tasdiqlash", cancel: "Bekor qilish" });
  const verified = async () => { const { data, error } = await sb.auth.mfa.listFactors(); if (error) throw error; return data; };
  async function checkCode(factorId, text) {
    for (let t = text; ;) {
      const code = await askCode(t);
      if (code == null) return false;
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\D/g, "") });
      if (!error) return true;
      t = /rate|too many/i.test(error.message) ? "Juda ko'p urinish. Birozdan keyin qayta kiriting." : "Kod noto'g'ri yoki eskirgan. Ilovadagi yangi 6 xonali kodni kiriting.";
    }
  }
  // Parol to'g'ri, lekin kod hali kiritilmagan bo'lsa — kod so'raladi. Bir vaqtda faqat bitta oyna.
  let gateP = null;
  const mfaGate = () => gateP || (gateP = (async () => {
    const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) throw error;
    if (data.nextLevel !== "aal2" || data.currentLevel === "aal2") return true;
    const f = (await verified()).totp[0];
    return !f || checkCode(f.id, "Autentifikator ilovasidagi 6 xonali kodni kiriting.");
  })().finally(() => { gateP = null; }));

  async function mfaSetup() {
    const all = await verified(), on = all.totp[0];
    if (on) {
      if (!await G.dialog({ title: "Ikki bosqichli kirish yoqilgan", text: "O'chirsangiz, hisobingizni faqat parol himoya qiladi. O'chirilsinmi?", ok: "O'chirish", danger: true })) return;
      if (!await mfaGate()) return;
      const { error } = await sb.auth.mfa.unenroll({ factorId: on.id });
      if (error) throw error;
      return G.toast("Ikki bosqichli kirish o'chirildi.", true);
    }
    for (const f of all.all) if (f.status !== "verified") await sb.auth.mfa.unenroll({ factorId: f.id }); // oxirigacha yetmagan urinish
    const { data, error } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: "R-Portal", issuer: "R-Portal" });
    if (error) throw error;
    const m = document.createElement("div");
    m.className = "modal"; m.id = "mfaDlg";
    m.innerHTML = `<div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="mfaT"><h3 id="mfaT">Ikki bosqichli kirish</h3>
      <p>1. Telefonga Google Authenticator yoki Microsoft Authenticator ilovasini o'rnating.<br>2. Ilovada + ni bosib, shu QR kodni skanerlang.</p>
      <img class="mfa-qr" alt="QR kod" width="200" height="200">
      <p>Skaner ishlamasa, ilovaga shu kalitni yozing: <code class="mfa-key"></code></p>
      <div class="modal-actions"><button type="button" class="btn ghost" data-m="x">Bekor qilish</button><button type="button" class="btn" data-m="ok">Skanerladim</button></div></div>`;
    m.querySelector("img").src = data.totp.qr_code;
    m.querySelector("code").textContent = data.totp.secret;
    document.body.appendChild(m);
    m.querySelector("[data-m=ok]").focus();
    const go = await new Promise(done => {
      m.addEventListener("click", e => { const b = e.target.closest("[data-m]"); if (b) done(b.dataset.m === "ok"); });
      m.addEventListener("keydown", e => { if (e.key === "Escape") done(false); });
    });
    m.remove();
    if (!go || !await checkCode(data.id, "Ilovada chiqqan 6 xonali kodni kiriting.")) { await sb.auth.mfa.unenroll({ factorId: data.id }); return G.toast("Ikki bosqichli kirish yoqilmadi."); }
    G.toast("Ikki bosqichli kirish yoqildi. Endi har kirishda paroldan keyin telefondagi kod so'raladi.", true);
  }

  async function newPassword() {
    if (!await mfaGate().catch(() => false)) return;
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
    const { data, error } = await sb.from("profiles").select("*").order("created_at");
    if (error) { $("usersList").innerHTML = `<p class="hint err">${esc(error.message)}</p>`; return; }
    const pend = data.filter(u => u.role === "pending").length;
    $("usersInfo").textContent = `${data.length} ta foydalanuvchi${pend ? ` · ${pend} tasi ruxsat kutmoqda` : ""}`;
    $("usersList").innerHTML = `<table class="utab"><thead><tr><th>F.I.Sh / email</th><th>Sana</th><th>Rol</th><th>Yuklab olish</th><th></th></tr></thead><tbody>${data.map(u => `
      <tr data-id="${u.id}" class="${u.role === "pending" ? "pend" : ""}"><td><b>${esc(u.full_name || "—")}</b><br><small>${esc(u.email)}</small></td>
      <td><small>${new Date(u.created_at).toLocaleDateString("uz")}</small></td>
      <td>${u.id === user.id ? `<span class="rbadge">${ROLES[u.role]}</span>` : `<button type="button" class="dd-btn light sm" data-role="${u.role}">${ROLES[u.role]}</button>`}</td>
      <td>${u.role === "admin" ? `<span class="rbadge">Doim</span>` : `<button type="button" class="u-act u-dl" data-dl aria-pressed="${!!u.can_download}" ${u.role === "pending" ? "disabled" : ""} title="${u.role === "pending" ? "Avval rol bering" : u.can_download ? "Ruxsatni olib qo'yish" : "Yuklab olishga ruxsat berish"}">${u.can_download ? "Ruxsat bor" : "Ruxsat yo'q"}</button>`}</td>
      <td>${u.id === user.id ? "" : `<button type="button" class="u-act" data-revoke ${u.role === "pending" ? "disabled" : ""} title="Rolni bekor qilish (Kutilmoqda holatiga)">Rolni olish</button><button type="button" class="u-act danger" data-udel data-name="${esc(u.full_name || u.email)}" title="Foydalanuvchini butunlay o'chirish">O'chirish</button>`}</td></tr>`).join("")}</tbody></table>`;
  }
  udlg.addEventListener("click", e => {
    if (e.target === udlg || e.target.closest("#usersX")) { G.closeDd(); udlg.hidden = true; return; }
    const rv = e.target.closest("button[data-revoke]");
    if (rv) {
      const id = rv.closest("tr").dataset.id;
      return sb.from("profiles").update({ role: "pending" }).eq("id", id).then(({ error }) => { if (error) G.toast("Rol bekor qilinmadi: " + esc(error.message), true); openUsers(); });
    }
    const pd = e.target.closest("button[data-dl]");
    if (pd) {
      const on = pd.getAttribute("aria-pressed") !== "true";
      pd.disabled = true;
      return sb.from("profiles").update({ can_download: on }).eq("id", pd.closest("tr").dataset.id).then(({ error }) => { if (error) G.toast("Ruxsat o'zgarmadi: " + esc(error.message), true); openUsers(); });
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

  const PC = window.GPPC;
  // Faylni omborga yozish: kompyuter-server ulangan bo'lsa — unga (hajm chegarasiz), aks holda Supabase'ga
  async function putFile(blob, ext, type, data, what) {
    if (PC.on()) {
      if (!await PC.online()) throw new Error("server kompyuteri o'chiq yoki internetga ulanmagan");
      data.pc = `${user.id}/${crypto.randomUUID()}.${ext}`;
      await PC.put(data.pc, blob);
      return null;
    }
    if (blob.size > MAXF) throw new Error(`${what} ${(blob.size / 1048576).toFixed(0)} MB — bepul tarifda bitta fayl 50 MB gacha`);
    const file = `${user.id}/${crypto.randomUUID()}.${ext}`;
    const { error } = await sb.storage.from("rasters").upload(file, blob, { contentType: type });
    if (error) throw error;
    return file;
  }
  const dropFile = (file, pc) => { if (file) sb.storage.from("rasters").remove([file]); if (pc) PC.del(pc).catch(e => console.error(e)); };
  // Piramidasiz katta surat: boshqalarda tez ochilishi uchun kichraytirilgan ko'rinishi ham serverga qo'yiladi
  async function pushPv(rec, pc) {
    const b = await G.linkPreview(rec);
    if (b) await PC.putPv(pc, b);
  }

  // Qatlamni serverga yozish. priv=true — faqat egasi ko'radi (boshqa qurilmalari uchun)
  async function upload(rec, priv) {
    const { blob, gjz, orig, pid, remote, srv, vis, op, priv: _p, ...data } = rec;
    data.canRe = false;
    let file = null;
    if (rec.link) {
      // Kompyuterdagi papka: nusxa olinmaydi, server faylni o'sha papkaning o'zidan beradi
      delete data.link; data.pc = G.linkName(rec);
    } else if (rec.kind === "raster") {
      file = await putFile(blob, rec.cog ? "tif" : "png", rec.cog ? "image/tiff" : "image/png", data, "rastr");
    } else if (rec.kind === "vector" && gjz) {
      // Katta qatlam brauzerda allaqachon siqilgan — shu fayl o'zi yuboriladi
      file = await putFile(gjz, (rec.lite ? "rpl" : "geojson") + ".gz", "application/gzip", data, "qatlam siqilgandan keyin ham");
      delete data.gj; data.gjFile = true;
    } else if (rec.kind === "vector" && data.gj) {
      // Katta vektor qatlam (masalan, 150 ming poligon) jadval qatoriga sig'maydi — siqilgan fayl qilib omborga yoziladi.
      // Kompyuter-server ulangan bo'lsa, kichigi ham o'sha yerda saqlanadi.
      const json = typeof data.gj === "string" ? data.gj : JSON.stringify(data.gj, (k, v) => typeof v === "number" && !Number.isInteger(v) ? Math.round(v * 1e8) / 1e8 : v); // 1e-8° ≈ 1 mm
      if (json.length > BIGV || PC.on()) {
        const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).blob();
        file = await putFile(gz, "geojson.gz", "application/gzip", data, "qatlam siqilgandan keyin ham");
        delete data.gj; data.gjFile = true;
        if (json.length <= BIGV) data.small = true;
      }
    }
    const row = { sec: rec.sec, name: rec.name, kind: rec.kind, data, file, author: name() };
    if (priv) row.private = true;
    const { data: r, error } = await sb.from("layers").insert(row).select("id").single();
    if (error) { dropFile(file, rec.link ? null : data.pc); throw error; }
    if (data.pc && rec.kind === "raster") await pushPv(rec, data.pc).catch(e => console.error(rec.name, e)); // ko'rinishsiz ham ishlaydi, faqat sekinroq
    return r.id;
  }

  // Umumiyga chiqarish (tahrirlovchi/admin)
  async function share(rec) {
    if (!canEdit()) throw new Error("Ruxsat yo'q (tahrirlovchi yoki admin bo'lishi kerak)");
    if (rec.acl) throw new Error("bu karta faqat ruxsatli foydalanuvchilar uchun");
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
    if (!PC.on() && rec.kind === "raster" && rec.blob?.size > MAXF) {
      G.toast(`<b>${esc(rec.name)}</b> ${(rec.blob.size / 1048576).toFixed(0)} MB — 50 MB dan katta, faqat shu qurilmada saqlandi.`, true);
      return false;
    }
    // Tahrirlovchi/admin yuklagani rol berilgan hamma foydalanuvchiga ko'rinadi
    // Qishloq xo'jaligi kartasi (xizmat xaritasi) qaysi yo'l bilan yuklanmasin — faqat rol berilganlarga
    const acl = rec.sec === "qx";
    if (acl) rec.acl = "role";
    try { rec.srv = await upload(rec, acl); rec.priv = acl; rec.author = name(); return true; }
    catch (e) { console.error(e); if (!noMig(e)) G.toast(`<b>${esc(rec.name)}</b> boshqa qurilmalar uchun serverga yozilmadi: ${esc(e.message || e)}`, true); return false; }
  }

  async function remove(id) {
    const { data: row } = await sb.from("layers").select("file,pc:data->>pc").eq("id", id).maybeSingle();
    const { error } = await sb.from("layers").delete().eq("id", id);
    if (error) throw error;
    if (row?.file) await sb.storage.from("rasters").remove([row.file]);
    if (row?.pc && PC.on()) await PC.del(row.pc).catch(e => console.error(e)); // qatlam o'chdi; fayl serverda savatga ko'chadi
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
  async function sbGet(file) { const { data, error } = await sb.storage.from("rasters").download(file); if (error) throw error; return data; }
  async function loadRemote(force) {
    // Qatlamlar faqat rol berilganlarga (supabase/011_no_guest.sql) — qaysilari ekanini server (RLS) hal qiladi
    if (!sb || !canView() || (remoteLoaded && !force)) return;
    remoteLoaded = true;
    let q = await sb.from("layers").select("id,sec,name,kind,data,file,author,created_at,private").order("created_at");
    if (q.error && noMig(q.error)) q = await sb.from("layers").select("id,sec,name,kind,data,file,author,created_at").order("created_at");
    const { data, error } = q;
    if (error) return G.toast("Server qatlamlari yuklanmadi: " + esc(error.message), true);
    const localIt = new Map(G.sections.flatMap(s => s.items.filter(i => i.rec?.srv && !i.rec.remote).map(i => [i.rec.srv, i])));
    let n = 0, m = 0, off = 0; const big = [];
    const pcUp = data.some(r => r.data?.pc) && await PC.online(true);
    for (const row of data) {
      const li = localIt.get(row.id);
      if (li) { if (li.rec.priv !== !!row.private) { li.rec.priv = !!row.private; G.saveRec(li.rec); } continue; }
      const sec = G.sections.find(s => s.id === row.sec && s.upload);
      if (!sec) continue;
      // Fayli kompyuter-serverda; u o'chiq bo'lsa Supabase'dagi eski nusxasi (agar bor bo'lsa) ishlatiladi
      const pc = pcUp && row.data?.pc;
      if (row.data?.pc && !pc && !row.file) { off++; continue; }
      try {
        const rec = { ...row.data, pid: "srv_" + row.id, srv: row.id, remote: true, priv: !!row.private, author: row.author, vis: true, op: 1, canRe: false };
        if (row.kind === "raster") {
          // Rastr sahifa ochilganda yuklab olinmaydi (xotira to'lib qolmasin) — faqat xaritada ko'rinishi kerak bo'lganda
          rec.file = row.file;
          rec.getUrl = () => pc ? PC.url(pc) : signedUrl(row.file);
          rec.getBlob = () => pc ? PC.get(pc) : sbGet(row.file);
          if (pc) rec.getPv = () => PC.pv(pc);
        }
        if (row.kind === "vector" && (row.file || pc) && !rec.gj) { big.push({ row, rec, sec, pc }); continue; }
        sec.items.push(G.buildItem(rec, sec)); row.private ? m++ : n++;
      } catch (e) { console.error(row.name, e); }
    }
    G.render();
    // Katta vektor qatlamlar (siqilgan fayl) — ro'yxat chiqqandan keyin, birma-bir
    (async () => {
      for (const { row, rec, sec, pc } of big) {
        await G.awake();
        try {
          const b = pc ? await PC.get(pc) : await sbGet(row.file);
          const lt = rec.lite ? await LITE.unpack(b) : !rec.small && LITE.canFull(rec) && await LITE.fromGeojsonGz(b);
          if (!lt) rec.gj = JSON.parse(await new Response(b.stream().pipeThrough(new DecompressionStream("gzip"))).text());
          if (!remoteLoaded) return;
          sec.items.push(G.buildItem(rec, sec, lt)); if (!rec.small) rec.gj = null; G.render(); // geometriya endi faqat xaritada
        } catch (e) { console.error(row.name, e); G.toast(`<b>${esc(row.name)}</b> serverdan olinmadi: ${esc(e.message || e)}`, true); }
      }
    })();
    if (off) G.toast(`${off} ta qatlam hozir ko'rinmaydi: ma'lumot saqlanadigan server kompyuteri o'chiq yoki internetga ulanmagan.`, true);
    else if (n || m) G.toast(`Serverdan yuklandi: ${[m && m + " ta shaxsiy", n && n + " ta umumiy"].filter(Boolean).join(", ")} qatlam`);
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
  const sec = () => G.sections.find(x => x.id === "imp");
  function dropWs() {
    for (const it of sec().items.filter(i => i.rec?.ws)) G.map.removeLayer(it.layer);
    sec().items = sec().items.filter(i => !i.rec?.ws);
  }
  async function loadOthers() {
    if (!sb || !migrated || !G.draw) return;
    if (!canView()) { dropWs(); return G.render(); }
    const sel = cols => { const b = sb.from("workspace").select(cols); return user ? b.neq("user_id", user.id) : b; };
    let q = await sel("user_id,drawings,author,updated_at");
    if (q.error && /author/i.test(q.error.message)) { hasAuthor = false; q = await sel("user_id,drawings,updated_at"); }
    if (q.error) return console.error(q.error);
    dropWs();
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
      sec().items.push({ id: "ws_" + row.user_id, title: `Chizmalar — ${who}`, layer, color: "#e0115f", extent: source.getExtent(),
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
    // Oynaga qaytilganda SDK shu foydalanuvchi uchun SIGNED_IN ni takrorlaydi: rol yangi javob kelguncha saqlanadi,
    // aloqa uzilgan bo'lsa hisobdan chiqarilmaydi (huquqni baribir server tekshiradi)
    const same = !!profile && session?.user?.id === profile.id;
    user = session?.user || null;
    if (!same) profile = null;
    if (user) {
      let pass = false;
      try { pass = await mfaGate(); } catch (e) { console.error(e); if (same) return; G.toast("Kirish tekshirilmadi: " + esc(uzErr(e)), true); }
      if (!pass) return sb.auth.signOut({ scope: "local" });
      const { data, error } = await sb.from("profiles").select("id,email,full_name,role").eq("id", user.id).maybeSingle();
      if (error && same) return;
      profile = data;
    }
    mayDl = await checkDl().catch(e => { console.error(e); return same && mayDl; });
    paintBtn();
    dropRemote();
    if (role() !== was) G.render();
    if (user && role() === "pending") G.toast("Hisobingiz administrator tasdiqlashini kutmoqda. Ruxsat berilgach, umumiy qatlamlar ko'rinadi.", true);
    if (!user) { synced = wsTime = null; G.toast("Qatlam va chizmalarni ko'rish uchun tizimga kiring."); }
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
    if (PC.on() && !await PC.online(true)) { sweeping = false; if (todo.length) G.toast(`${todo.length} ta qatlam hali serverga yozilmadi: server kompyuteri o'chiq. Yoqilgach o'zi yoziladi.`, true); return; }
    let ok = 0; const big = [];
    for (const it of todo) {
      if (!PC.on() && it.rec.kind === "raster" && it.rec.blob?.size > MAXF) { big.push(it.rec.name); continue; }
      if (await autoSync(it.rec)) { ok++; G.saveRec(it.rec); }
    }
    const lk = await syncLinks().catch(e => { console.error(e); G.toast("Ulangan papkalar serverga chiqarilmadi: " + esc(e.message || e), true); return 0; });
    ok += lk;
    sweeping = false;
    if (ok) G.render();
    if (ok || big.length) G.toast([ok && `${ok} ta qatlam serverga chiqarildi — endi rol berilgan foydalanuvchilar ham ko'radi`,
      big.length && `50 MB dan katta, serverga sig'madi (faqat shu kompyuterda): ${big.map(esc).join(", ")}`].filter(Boolean).join("<br>"), !!big.length);
  }

  // Papkadan ulangan suratlar: papka serverga ham ulangan bo'lsa, boshqalarga ham ko'rsatiladi (nusxa olinmaydi).
  // Ortofoto — hammaga. QX kartasi (xizmat xaritasi) — faqat rol berilgan foydalanuvchilarga: private + data.acl = "role"
  // (008_role_layers.sql). U SQL ishga tushirilmagan bo'lsa, faqat egasi ko'radi — mehmonga hech qachon ochilmaydi.
  async function syncLinks() {
    if (!PC.on()) return 0;
    const its = G.sections.flatMap(s => s.items.filter(i => i.rec?.link && !i.rec.srv && !i.rec.remote));
    if (!its.length) return 0;
    const roots = new Set(await PC.roots()), miss = new Set();
    let ok = 0, wait = 0, i = 0; const bad = [];
    for (const it of its) {
      const nm = G.linkName(it.rec), dir = nm?.slice(1).split("/")[0];
      if (!nm) continue;
      if (!roots.has(dir)) { miss.add(dir); continue; }
      if (!await G.linkReady(it.rec)) { wait++; continue; }
      G.toast(`Suratlar serverga ulanmoqda: ${++i} — <b>${esc(it.rec.name)}</b>`);
      const acl = it.rec.sec === "qx";
      if (acl) it.rec.acl = "role";
      try { it.rec.srv = await upload(it.rec, acl); it.rec.priv = acl; it.rec.author = name(); await G.saveRec(it.rec); ok++; }
      catch (e) { console.error(e); bad.push(`${it.rec.name}: ${e.message || e}`); if (e.net) break; }
    }
    if (miss.size) G.toast(`Boshqalarga ko'rinmaydigan papka: ${[...miss].map(esc).join(", ")}. Server dasturining sozlamasiga shu papkani qo'shing.`, true);
    if (wait) G.toast(`${wait} ta surat uchun papkaga ruxsat kerak — xaritadagi ruxsat tugmasini bosing.`, true);
    if (bad.length) G.toast(`Serverga ulanmadi: ${bad.length} ta<br>${bad.slice(0, 5).map(esc).join("<br>")}`, true);
    return ok;
  }

  // Supabase'dagi eski fayllarni kompyuter-serverga nusxalash. Supabase'dagi asli o'chirilmaydi.
  async function migrate() {
    if (!await PC.online(true)) return G.toast("Server kompyuteri o'chiq yoki internetga ulanmagan.", true);
    const { data, error } = await sb.from("layers").select("id,name,data,file").not("file", "is", null).order("created_at");
    if (error) return G.toast("Ro'yxat olinmadi: " + esc(error.message), true);
    const todo = data.filter(r => !r.data?.pc);
    if (!todo.length) return G.toast("Hamma fayl allaqachon kompyuter-serverda.");
    if (!await G.dialog({ title: "Fayllarni ko'chirish", text: `${todo.length} ta fayl kompyuter-serverga nusxalanadi. Supabase'dagi asli o'chirilmaydi. Tugaguncha sahifani yopmang; to'xtab qolsa, qayta bossangiz qolganidan davom etadi.`, ok: "Boshlash" })) return;
    const local = new Map(G.sections.flatMap(s => s.items.filter(i => i.rec?.srv && !i.rec.remote).map(i => [i.rec.srv, i.rec])));
    let ok = 0; const bad = [];
    for (const [i, row] of todo.entries()) {
      G.toast(`Ko'chirilmoqda: ${i + 1}/${todo.length} — <b>${esc(row.name)}</b>`);
      const pc = `${user.id}/${crypto.randomUUID()}.${row.file.split("/").pop().split(".").slice(1).join(".")}`;
      try {
        // Shu brauzerda nusxasi bo'lsa, Supabase'dan qayta yuklab olinmaydi (oylik trafik chegarasi)
        const l = local.get(row.id);
        const blob = (row.data.kind === "raster" ? l?.blob : null) || await sbGet(row.file);
        await PC.put(pc, blob);
        const { data: u, error: e2 } = await sb.from("layers").update({ data: { ...row.data, pc } }).eq("id", row.id).select("id");
        if (e2 || !u?.length) { PC.del(pc).catch(() => {}); throw e2 || new Error("yozuv yangilanmadi (ruxsat yo'q)"); }
        if (row.data.kind === "raster") await pushPv({ ...row.data, blob }, pc).catch(e => console.error(e));
        ok++;
      } catch (e) { console.error(row.name, e); bad.push(`${row.name}: ${e.message || e}`); if (e.net) break; }
    }
    G.toast(`<b>${ok}/${todo.length}</b> ta fayl kompyuter-serverga ko'chirildi.${bad.length ? `<br>Ko'chmadi (${bad.length}):<br>${bad.slice(0, 6).map(esc).join("<br>")}` : ""}`, true);
    if (ok) { dropRemote(); loadRemote(true); }
  }

  window.GPAuth = { noDownload, syncAll: () => { if (user && canEdit()) return syncAllLocal(); }, canEdit, canView, share, remove, autoSync, name, role };

  paintDraw();
  if (cfg.url && cfg.key) {
    G.loadScript(SDK).then(() => {
      sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, detectSessionInUrl: true } });
      sb.auth.onAuthStateChange((ev, session) => {
        if (ev === "PASSWORD_RECOVERY") setTimeout(newPassword, 300);
        if (ev === "TOKEN_REFRESHED" || ev === "USER_UPDATED") return;
        setTimeout(() => onSession(session), 0); // SDK ichida await qilmaslik kerak
      });
      PC.setToken(async () => (await sb.auth.getSession()).data.session?.access_token || null);
      paintBtn();
    }).catch(e => { console.error(e); G.toast("Server kutubxonasi yuklanmadi: " + esc(e.message), true); });
  }
}
