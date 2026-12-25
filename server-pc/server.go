// R-Portal kompyuter-serveri: fayllarni shu kompyuter diskida saqlaydi va portalga beradi.
// Kim o'qishi/yozishini Supabase'dagi portal qoidalari (RLS) hal qiladi — bu yerda alohida parol yo'q.
package main

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"golang.org/x/time/rate"
)

const (
	version   = "1.1"
	maxChunk  = 16 << 20
	maxPv     = 12 << 20
	signFor   = 6 * time.Hour
	trashDays = 30
)

var (
	storedRe = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(tif|png|geojson\.gz|rpl\.gz)$`)
	linkExt  = map[string]string{".tif": "image/tiff", ".tiff": "image/tiff", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}
)

type server struct {
	cfg    config
	secret []byte
	store  *os.Root            // ombor: portaldan yuklangan fayllar
	roots  map[string]*os.Root // ulangan papkalar (faqat o'qish): nomi → papka
	hc     *http.Client
	lim    *rate.Limiter // Supabase'ga so'rovlar chegarasi
	guest  *rate.Limiter // mehmonlarniki alohida: ular ko'payib ketsa ham xodimlar ishlayveradi
	vis    visitors
	free   func(string) (uint64, error)
	mu     sync.Mutex
	cache  map[string]cached
	upMu   sync.Mutex
	upBusy map[string]bool
}

type cached struct {
	val string
	exp time.Time
}

func newServer(cfg config, secret []byte) (*server, error) {
	if err := os.MkdirAll(cfg.Storage, 0o700); err != nil {
		return nil, fmt.Errorf("ombor papkasi ochilmadi: %w", err)
	}
	st, err := os.OpenRoot(cfg.Storage)
	if err != nil {
		return nil, err
	}
	for _, d := range []string{"fayllar", "korinish", "savat", "vaqtincha"} {
		if err := st.Mkdir(d, 0o700); err != nil && !errors.Is(err, fs.ErrExist) {
			return nil, err
		}
	}
	s := &server{cfg: cfg, secret: secret, store: st, roots: map[string]*os.Root{}, hc: &http.Client{Timeout: 20 * time.Second},
		lim: rate.NewLimiter(30, 120), guest: rate.NewLimiter(10, 60), vis: visitors{m: map[string]*visitor{}}, free: diskFree, cache: map[string]cached{}, upBusy: map[string]bool{}}
	for _, p := range cfg.Folders {
		name := filepath.Base(filepath.Clean(p))
		if _, dup := s.roots[name]; dup {
			log.Printf("DIQQAT: %q nomli papka ikki marta yozilgan, faqat birinchisi ulanadi", name)
			continue
		}
		r, err := os.OpenRoot(p)
		if err != nil {
			log.Printf("DIQQAT: papka ochilmadi: %s (%v)", p, err)
			continue
		}
		s.roots[name] = r
	}
	return s, nil
}

/* ---------- Yo'llar ---------- */

func (s *server) handler() http.Handler {
	m := http.NewServeMux()
	m.HandleFunc("GET /ping", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, 200, map[string]any{"ok": true, "app": "r-portal", "v": version})
	})
	m.HandleFunc("GET /roots", s.editor(func(w http.ResponseWriter, r *http.Request, _ string) {
		names := []string{}
		for n := range s.roots {
			names = append(names, n)
		}
		writeJSON(w, 200, map[string]any{"roots": names})
	}))
	m.HandleFunc("GET /sign", s.sign)
	m.HandleFunc("GET /f", s.file)
	m.HandleFunc("POST /up", s.editor(s.upload))
	m.HandleFunc("POST /pv", s.editor(s.preview))
	m.HandleFunc("POST /del", s.editor(s.remove))
	return s.cors(s.vis.guard(m))
}

func (s *server) cors(next http.Handler) http.Handler {
	ok := map[string]bool{}
	for _, o := range s.cfg.Origins {
		ok[strings.TrimRight(o, "/")] = true
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Vary", "Origin")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Content-Security-Policy", "default-src 'none'; sandbox")
		h.Set("Cross-Origin-Resource-Policy", "cross-origin")
		h.Set("Referrer-Policy", "no-referrer")
		if o := r.Header.Get("Origin"); o != "" {
			if !ok[o] {
				writeErr(w, 403, "bu saytga ruxsat yo'q")
				return
			}
			h.Set("Access-Control-Allow-Origin", o)
			h.Set("Access-Control-Expose-Headers", "Content-Range, Content-Length, Accept-Ranges, ETag")
			if r.Method == http.MethodOptions {
				h.Set("Access-Control-Allow-Methods", "GET, POST")
				h.Set("Access-Control-Allow-Headers", "Authorization, Range, Content-Type")
				h.Set("Access-Control-Allow-Private-Network", "true")
				h.Set("Access-Control-Max-Age", "7200")
				w.WriteHeader(204)
				return
			}
		}
		next.ServeHTTP(w, r)
	})
}

/* ---------- Kim? (Supabase orqali) ---------- */

func bearer(r *http.Request) string {
	t, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || len(t) > 8192 {
		return ""
	}
	return t
}

func hashKey(parts ...string) string {
	h := sha256.New()
	for _, p := range parts {
		fmt.Fprintf(h, "%d:%s", len(p), p)
	}
	return hex.EncodeToString(h.Sum(nil))
}

func (s *server) cget(k string) (string, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	c, ok := s.cache[k]
	if !ok || time.Now().After(c.exp) {
		return "", false
	}
	return c.val, true
}

func (s *server) cput(k, v string, d time.Duration) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if len(s.cache) > 5000 {
		clear(s.cache)
	}
	s.cache[k] = cached{v, time.Now().Add(d)}
}

// rest — Supabase REST'dan foydalanuvchining O'Z huquqi bilan o'qish (token soxta bo'lsa Supabase rad etadi)
func (s *server) rest(ctx context.Context, token, q string, out any) error {
	lim := s.lim
	if token == "" {
		lim = s.guest
	}
	if !lim.Allow() {
		return errors.New("so'rovlar juda ko'p")
	}
	method := "GET"
	if strings.HasPrefix(q, "rpc/") {
		method = "POST"
	}
	req, err := http.NewRequestWithContext(ctx, method, strings.TrimRight(s.cfg.SupabaseURL, "/")+"/rest/v1/"+q, nil)
	if err != nil {
		return err
	}
	req.Header.Set("apikey", s.cfg.SupabaseKey)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := s.hc.Do(req)
	if err != nil {
		return errors.New("Supabase'ga ulanib bo'lmadi")
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("Supabase javobi: %d", res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 1<<20)).Decode(out)
}

func tokenSub(t string) string {
	p := strings.Split(t, ".")
	if len(p) != 3 {
		return ""
	}
	b, err := base64.RawURLEncoding.DecodeString(p[1])
	if err != nil {
		return ""
	}
	var c struct {
		Sub string `json:"sub"`
	}
	_ = json.Unmarshal(b, &c)
	return c.Sub
}

var uuidRe = regexp.MustCompile(`^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$`)

// editor — faqat Tahrirlovchi va Administrator o'tadi
func (s *server) editor(next func(http.ResponseWriter, *http.Request, string)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		t := bearer(r)
		uid := tokenSub(t)
		if !uuidRe.MatchString(uid) {
			writeErr(w, 401, "portalga kiring")
			return
		}
		key := hashKey("role", t)
		role, ok := s.cget(key)
		if !ok {
			// my_role ikki bosqichli kirishni ham tekshiradi: kod kiritilmagan bo'lsa "pending" qaytadi
			if err := s.rest(r.Context(), t, "rpc/my_role", &role); err != nil {
				writeErr(w, 401, "ruxsat tekshirilmadi: "+err.Error())
				return
			}
			s.cput(key, role, time.Minute)
		}
		if role != "editor" && role != "admin" {
			writeErr(w, 403, "ruxsat yo'q (tahrirlovchi yoki admin bo'lishi kerak)")
			return
		}
		next(w, r, uid)
	}
}

// visible — shu faylga ulangan va so'rovchi ko'ra oladigan qatlam bormi
func (s *server) visible(ctx context.Context, token, name string) (bool, error) {
	key := hashKey("vis", token, name)
	if v, ok := s.cget(key); ok {
		return v == "1", nil
	}
	var rows []struct {
		ID string `json:"id"`
	}
	if err := s.rest(ctx, token, "layers?select=id&limit=1&data->>pc=eq."+url.QueryEscape(name), &rows); err != nil {
		return false, err
	}
	if len(rows) > 0 {
		s.cput(key, "1", time.Minute)
	} else {
		s.cput(key, "0", 5*time.Second)
	}
	return len(rows) > 0, nil
}

/* ---------- Fayl joyi ---------- */

// locate — nomni ruxsat etilgan papka ichidagi yo'lga aylantiradi. os.Root papkadan tashqariga chiqarmaydi.
func (s *server) locate(name string) (*os.Root, string, string, error) {
	bad := errors.New("fayl nomi noto'g'ri")
	if len(name) > 1000 || strings.ContainsAny(name, "\x00\\") {
		return nil, "", "", bad
	}
	if storedRe.MatchString(name) {
		ct := "application/gzip"
		switch path.Ext(name) {
		case ".tif":
			ct = "image/tiff"
		case ".png":
			ct = "image/png"
		}
		return s.store, "fayllar/" + name, ct, nil
	}
	rest, ok := strings.CutPrefix(name, "@")
	if !ok {
		return nil, "", "", bad
	}
	dir, p, ok := strings.Cut(rest, "/")
	ct := linkExt[strings.ToLower(path.Ext(p))]
	if !ok || ct == "" || !fs.ValidPath(p) || !filepath.IsLocal(filepath.FromSlash(p)) || strings.Contains(p, ":") {
		return nil, "", "", bad
	}
	root := s.roots[dir]
	if root == nil {
		return nil, "", "", fmt.Errorf("papka serverga ulanmagan: %s", dir)
	}
	return root, filepath.FromSlash(p), ct, nil
}

func pvPath(name string) string { return "korinish/" + hashKey("pv", name) + ".webp" }

func (s *server) mac(kind, name, exp string) string {
	h := hmac.New(sha256.New, s.secret)
	fmt.Fprintf(h, "%s|%s|%s", kind, exp, name)
	return base64.RawURLEncoding.EncodeToString(h.Sum(nil))
}

func (s *server) link(kind, name string) string {
	// Muddat soatga yaxlitlanadi — havola bir soat ichida o'zgarmaydi, brauzer keshi ishlaydi
	exp := strconv.FormatInt(time.Now().Add(signFor).Truncate(time.Hour).Unix(), 10)
	return "/f?" + url.Values{"k": {kind}, "n": {name}, "e": {exp}, "s": {s.mac(kind, name, exp)}}.Encode()
}

func (s *server) sign(w http.ResponseWriter, r *http.Request) {
	name := r.URL.Query().Get("name")
	root, p, _, err := s.locate(name)
	if err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	ok, err := s.visible(r.Context(), bearer(r), name)
	if err != nil {
		writeErr(w, 503, err.Error())
		return
	}
	if !ok {
		writeErr(w, 404, "fayl topilmadi yoki ruxsat yo'q")
		return
	}
	st, err := root.Stat(p)
	if err != nil || !st.Mode().IsRegular() {
		writeErr(w, 404, "fayl kompyuterda topilmadi")
		return
	}
	out := map[string]any{"url": s.link("f", name), "size": st.Size()}
	if _, err := s.store.Stat(pvPath(name)); err == nil {
		out["pv"] = s.link("pv", name)
	}
	writeJSON(w, 200, out)
}

func (s *server) file(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	kind, name, exp := q.Get("k"), q.Get("n"), q.Get("e")
	t, _ := strconv.ParseInt(exp, 10, 64)
	if !hmac.Equal([]byte(q.Get("s")), []byte(s.mac(kind, name, exp))) || time.Now().Unix() > t {
		writeErr(w, 403, "havola eskirgan yoki noto'g'ri")
		return
	}
	root, p, ct, err := s.locate(name)
	if err != nil {
		writeErr(w, 404, err.Error())
		return
	}
	if kind == "pv" {
		root, p, ct = s.store, pvPath(name), "image/webp"
	}
	f, err := root.Open(p)
	if err != nil {
		writeErr(w, 404, "fayl kompyuterda topilmadi")
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil || !st.Mode().IsRegular() {
		writeErr(w, 404, "fayl kompyuterda topilmadi")
		return
	}
	h := w.Header()
	h.Set("Content-Type", ct)
	h.Set("Cache-Control", "private, max-age=3600")
	h.Set("ETag", fmt.Sprintf(`"%x-%x"`, st.ModTime().UnixNano(), st.Size()))
	http.ServeContent(w, r, "", st.ModTime(), f)
}

/* ---------- Yozish ---------- */

// upload — fayl bo'laklab keladi: off = shu bo'lak boshi, size = to'liq hajm. Oxirgi bo'lakda joyiga ko'chiriladi.
func (s *server) upload(w http.ResponseWriter, r *http.Request, uid string) {
	q := r.URL.Query()
	name := q.Get("name")
	off, e1 := strconv.ParseInt(q.Get("off"), 10, 64)
	size, e2 := strconv.ParseInt(q.Get("size"), 10, 64)
	if !storedRe.MatchString(name) || !strings.HasPrefix(name, uid+"/") || e1 != nil || e2 != nil || off < 0 || size <= 0 || off >= size {
		writeErr(w, 400, "noto'g'ri so'rov")
		return
	}
	if size > maxFile {
		writeErr(w, 413, "fayl juda katta (20 GB dan oshmasin)")
		return
	}
	if fr, err := s.free(s.cfg.Storage); err == nil && fr < uint64(size-off)+keepFree {
		writeErr(w, 507, "server diskida joy yetarli emas")
		return
	}
	s.upMu.Lock()
	busy := s.upBusy[name]
	s.upBusy[name] = true
	s.upMu.Unlock()
	if busy {
		writeErr(w, 409, "bu fayl hozir yozilmoqda")
		return
	}
	defer func() { s.upMu.Lock(); delete(s.upBusy, name); s.upMu.Unlock() }()

	final, part := "fayllar/"+name, "vaqtincha/"+path.Base(name)
	if _, err := s.store.Stat(final); err == nil {
		writeJSON(w, 409, map[string]any{"error": "bu nomli fayl bor", "done": true})
		return
	}
	flag := os.O_WRONLY | os.O_CREATE
	if off == 0 {
		flag |= os.O_TRUNC
	}
	f, err := s.store.OpenFile(part, flag, 0o600)
	if err != nil {
		s.fail(w, err)
		return
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		s.fail(w, err)
		return
	}
	// Uzilib qolgan bo'lakni qayta yuborish mumkin, lekin orada bo'shliq qolmaydi
	if st.Size() < off {
		writeJSON(w, 409, map[string]any{"error": "bo'lak tartibi buzilgan", "have": st.Size()})
		return
	}
	if err := f.Truncate(off); err != nil {
		s.fail(w, err)
		return
	}
	if _, err := f.Seek(off, io.SeekStart); err != nil {
		s.fail(w, err)
		return
	}
	n, err := io.Copy(f, http.MaxBytesReader(w, r.Body, min(maxChunk, size-off)))
	if err != nil {
		s.fail(w, err)
		return
	}
	if off+n < size {
		writeJSON(w, 200, map[string]any{"have": off + n})
		return
	}
	if err := errors.Join(f.Sync(), f.Close()); err != nil {
		s.fail(w, err)
		return
	}
	if err := s.store.Mkdir("fayllar/"+uid, 0o700); err != nil && !errors.Is(err, fs.ErrExist) {
		s.fail(w, err)
		return
	}
	if err := s.store.Rename(part, final); err != nil {
		s.fail(w, err)
		return
	}
	log.Printf("Yozildi: %s (%.1f MB)", name, float64(size)/(1<<20))
	writeJSON(w, 200, map[string]any{"done": true, "have": size})
}

// preview — katta suratning kichraytirilgan ko'rinishi (egasining brauzeri tayyorlaydi)
func (s *server) preview(w http.ResponseWriter, r *http.Request, _ string) {
	name := r.URL.Query().Get("name")
	if _, _, _, err := s.locate(name); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	if ok, err := s.visible(r.Context(), bearer(r), name); err != nil {
		writeErr(w, 503, err.Error())
		return
	} else if !ok {
		writeErr(w, 404, "fayl topilmadi yoki ruxsat yo'q")
		return
	}
	b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxPv))
	if err != nil {
		s.fail(w, err)
		return
	}
	if len(b) < 12 || string(b[:4]) != "RIFF" || string(b[8:12]) != "WEBP" {
		writeErr(w, 400, "webp kutilgan")
		return
	}
	if err := s.store.WriteFile(pvPath(name), b, 0o600); err != nil {
		s.fail(w, err)
		return
	}
	writeJSON(w, 200, map[string]any{"ok": true})
}

// remove — qatlam o'chirilgach fayli savatga ko'chadi (30 kundan keyin tozalanadi). Ulangan papkadagi asl fayllarga tegilmaydi.
func (s *server) remove(w http.ResponseWriter, r *http.Request, uid string) {
	name := r.URL.Query().Get("name")
	if _, _, _, err := s.locate(name); err != nil {
		writeErr(w, 400, err.Error())
		return
	}
	// Birovning shaxsiy qatlami so'rovchiga ko'rinmaydi — "ishlatilmayapti" deb o'chirib yubormaslik uchun
	if role, _ := s.cget(hashKey("role", bearer(r))); role != "admin" && storedRe.MatchString(name) && !strings.HasPrefix(name, uid+"/") {
		writeErr(w, 403, "faqat o'zingiz yuklagan faylni o'chira olasiz")
		return
	}
	var rows []struct{}
	if err := s.rest(r.Context(), bearer(r), "layers?select=id&limit=1&data->>pc=eq."+url.QueryEscape(name), &rows); err != nil {
		writeErr(w, 503, err.Error())
		return
	}
	if len(rows) > 0 {
		writeErr(w, 409, "fayl hali qatlamda ishlatilmoqda")
		return
	}
	if storedRe.MatchString(name) {
		dst := "savat/" + path.Base(name)
		if err := s.store.Rename("fayllar/"+name, dst); err != nil && !errors.Is(err, fs.ErrNotExist) {
			s.fail(w, err)
			return
		}
		now := time.Now()
		_ = s.store.Chtimes(dst, now, now)
		log.Printf("Savatga: %s", name)
	}
	_ = s.store.Remove(pvPath(name))
	writeJSON(w, 200, map[string]any{"ok": true})
}

// clean — savatdagi 30 kunlik va chala yuklangan eski fayllar
func (s *server) clean() {
	for dir, days := range map[string]int{"savat": trashDays, "vaqtincha": 3} {
		ents, _ := fs.ReadDir(s.store.FS(), dir)
		for _, e := range ents {
			if i, err := e.Info(); err == nil && time.Since(i.ModTime()) > time.Duration(days)*24*time.Hour {
				_ = s.store.Remove(dir + "/" + e.Name())
			}
		}
	}
}

func (s *server) fail(w http.ResponseWriter, err error) {
	log.Printf("XATO: %v", err)
	var mb *http.MaxBytesError
	if errors.As(err, &mb) {
		writeErr(w, 413, "bo'lak juda katta")
		return
	}
	writeErr(w, 500, "server diskiga yozilmadi (joy yetarlimi?)")
}

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}
func writeErr(w http.ResponseWriter, code int, msg string) {
	writeJSON(w, code, map[string]any{"error": msg})
}
