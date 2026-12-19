/* Geoportal: server (Supabase) — kirish, rollar va umumiy qatlamlar.
   Sozlash: js/config.js → PORTAL.supabase { url, key }. Bo'sh bo'lsa, portal avvalgidek serversiz ishlaydi. */
{
  const G = window.geoportal, cfg = window.PORTAL.supabase || {};
  const $ = id => document.getElementById(id), esc = G.esc;
  const ROLES = { pending: "Kutilmoqda", viewer: "Ko'ruvchi", editor: "Tahrirlovchi", admin: "Administrator" };
  const SDK = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.1/dist/umd/supabase.js";
  let sb = null, user = null, profile = null, remoteLoaded = false;

  const role = () => profile?.role || "pending";
  const canView = () => ["viewer", "editor", "admin"].includes(role());
  const canEdit = () => ["editor", "admin"].includes(role());
  const name = () => profile?.full_name || user?.email || "";

  /* ---------- Sarlavhadagi tugma ---------- */
  const btn = $("authBtn");
  function paintBtn() {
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
        if (password.length < 8) throw new Error("Parol kamida 8 belgidan iborat bo'lsin");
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
    const p = await G.dialog({ title: "Yangi parol", text: "Kamida 8 belgi.", input: true, type: "password", ok: "Saqlash" });
    if (!p) return;
    if (p.length < 8) return G.toast("Parol kamida 8 belgidan iborat bo'lsin", true);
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
    $("usersList").innerHTML = `<table class="utab"><thead><tr><th>F.I.Sh / email</th><th>Sana</th><th>Rol</th></tr></thead><tbody>${data.map(u => `
      <tr data-id="${u.id}" class="${u.role === "pending" ? "pend" : ""}"><td><b>${esc(u.full_name || "—")}</b><br><small>${esc(u.email)}</small></td>
      <td><small>${new Date(u.created_at).toLocaleDateString("uz")}</small></td>
      <td>${u.id === user.id ? `<span class="rbadge">${ROLES[u.role]}</span>` : `<button type="button" class="dd-btn light sm" data-role="${u.role}">${ROLES[u.role]}</button>`}</td></tr>`).join("")}</tbody></table>`;
  }
  udlg.addEventListener("click", e => {
    if (e.target === udlg || e.target.closest("#usersX")) { G.closeDd(); udlg.hidden = true; return; }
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
  async function share(rec) {
    if (!canEdit()) throw new Error("Ruxsat yo'q (tahrirlovchi yoki admin bo'lishi kerak)");
    const { blob, orig, pid, remote, srv, vis, op, ...data } = rec;
    data.canRe = false;
    let file = null;
    if (rec.kind === "raster") {
      if (blob.size > 50 * 1024 * 1024) throw new Error(`rastr ${(blob.size / 1048576).toFixed(0)} MB — bepul tarifda bitta fayl 50 MB gacha`);
      file = `${user.id}/${crypto.randomUUID()}.${rec.cog ? "tif" : "png"}`;
      const { error } = await sb.storage.from("rasters").upload(file, blob, { contentType: rec.cog ? "image/tiff" : "image/png" });
      if (error) throw error;
    }
    const { data: row, error } = await sb.from("layers").insert({ sec: rec.sec, name: rec.name, kind: rec.kind, data, file, author: name() }).select("id").single();
    if (error) { if (file) sb.storage.from("rasters").remove([file]); throw error; }
    return row.id;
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

  async function loadRemote(force) {
    if (!canView() || (remoteLoaded && !force)) return;
    remoteLoaded = true;
    const { data, error } = await sb.from("layers").select("id,sec,name,kind,data,file,author,created_at").order("created_at");
    if (error) return G.toast("Umumiy qatlamlar yuklanmadi: " + esc(error.message), true);
    const local = new Set(G.sections.flatMap(s => s.items.map(i => i.rec?.srv).filter(Boolean)));
    let n = 0;
    for (const row of data) {
      if (local.has(row.id)) continue;
      const sec = G.sections.find(s => s.id === row.sec && s.upload);
      if (!sec) continue;
      try {
        const rec = { ...row.data, pid: "srv_" + row.id, srv: row.id, remote: true, author: row.author, vis: true, op: 1, canRe: false };
        if (row.kind === "raster") {
          const { data: b, error: e2 } = await sb.storage.from("rasters").download(row.file);
          if (e2) throw e2;
          rec.blob = b;
        }
        sec.items.push(G.buildItem(rec, sec)); n++;
      } catch (e) { console.error(row.name, e); }
    }
    G.render();
    if (n) G.toast(`Serverdan ${n} ta umumiy qatlam yuklandi`);
  }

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
    if (!user || !canView()) dropRemote();
    if (role() !== was) G.render();
    if (user && role() === "pending") G.toast("Hisobingiz administrator tasdiqlashini kutmoqda. Ruxsat berilgach, umumiy qatlamlar ko'rinadi.", true);
    loadRemote();
  }

  window.GPAuth = { canEdit, canView, share, remove, name, role };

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
