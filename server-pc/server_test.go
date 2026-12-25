package main

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

const (
	uEd  = "11111111-1111-1111-1111-111111111111"
	uVw  = "22222222-2222-2222-2222-222222222222"
	uE2  = "33333333-3333-3333-3333-333333333333"
	uAd  = "44444444-4444-4444-4444-444444444444"
	fid  = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"
	site = "https://portal.test"
)

func tok(uid string) string {
	return "h." + base64.RawURLEncoding.EncodeToString([]byte(`{"sub":"`+uid+`"}`)) + ".ok"
}

type env struct {
	t    *testing.T
	s    *server
	h    http.Handler
	dir  string
	rows map[string]bool // pc nomi → umumiymi (false — faqat egasi)
}

func setup(t *testing.T) *env {
	e := &env{t: t, dir: t.TempDir(), rows: map[string]bool{}}
	roles := map[string]string{uEd: "editor", uVw: "viewer", uE2: "editor", uAd: "admin"}
	sb := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		a := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if a != "" && !strings.HasSuffix(a, ".ok") {
			w.WriteHeader(401) // imzosi soxta token
			return
		}
		if strings.HasSuffix(r.URL.Path, "/rpc/my_role") && r.Method == "POST" {
			json.NewEncoder(w).Encode(roles[tokenSub(a)])
			return
		}
		pub, ok := e.rows[strings.TrimPrefix(r.URL.Query().Get("data->>pc"), "eq.")]
		if ok && (pub || tokenSub(a) == uEd) {
			io.WriteString(w, `[{"id":"x"}]`)
		} else {
			io.WriteString(w, `[]`)
		}
	}))
	t.Cleanup(sb.Close)
	orto := filepath.Join(e.dir, "Орто 2024")
	os.MkdirAll(filepath.Join(orto, "a"), 0o755)
	os.WriteFile(filepath.Join(orto, "a", "k 1.tif"), []byte("0123456789"), 0o644)
	os.WriteFile(filepath.Join(orto, "parol.txt"), []byte("sir"), 0o644)
	os.WriteFile(filepath.Join(e.dir, "tashqi.tif"), []byte("sir"), 0o644)
	os.Symlink(filepath.Join(e.dir, "tashqi.tif"), filepath.Join(orto, "havola.tif"))
	s, err := newServer(config{Storage: filepath.Join(e.dir, "ombor"), Folders: []string{orto}, Origins: []string{site}, SupabaseURL: sb.URL, SupabaseKey: "k"}, []byte("0123456789012345678901234567890123"))
	if err != nil {
		t.Fatal(err)
	}
	e.s, e.h = s, s.handler()
	return e
}

func (e *env) do(method, p, token, body string, hdr ...string) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, p, strings.NewReader(body))
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	for i := 0; i+1 < len(hdr); i += 2 {
		r.Header.Set(hdr[i], hdr[i+1])
	}
	w := httptest.NewRecorder()
	e.h.ServeHTTP(w, r)
	return w
}

func (e *env) want(code int, w *httptest.ResponseRecorder) *httptest.ResponseRecorder {
	e.t.Helper()
	if w.Code != code {
		e.t.Fatalf("kutilgan %d, kelgan %d: %s", code, w.Code, w.Body)
	}
	return w
}

func up(name string, off, size int) string {
	return fmt.Sprintf("/up?name=%s&off=%d&size=%d", url.QueryEscape(name), off, size)
}
func sign(name string) string { return "/sign?name=" + url.QueryEscape(name) }
func link(w *httptest.ResponseRecorder) string {
	var o struct{ URL string }
	json.Unmarshal(w.Body.Bytes(), &o)
	return o.URL
}

func TestYozishFaqatTahrirlovchiga(t *testing.T) {
	t.Parallel()
	e := setup(t)
	n := uEd + "/" + fid + ".tif"
	e.want(401, e.do("POST", up(n, 0, 3), "", "abc"))
	e.want(401, e.do("POST", up(n, 0, 3), strings.TrimSuffix(tok(uEd), "ok")+"soxta", "abc"))
	e.want(403, e.do("POST", up(uVw+"/"+fid+".tif", 0, 3), tok(uVw), "abc"))
	e.want(400, e.do("POST", up(uVw+"/"+fid+".tif", 0, 3), tok(uEd), "abc")) // birovning papkasi
	for _, bad := range []string{"../x.tif", uEd + "/../../x.tif", uEd + "/" + fid + ".exe", "@Орто 2024/a/k 1.tif"} {
		e.want(400, e.do("POST", up(bad, 0, 3), tok(uEd), "abc"))
	}
	e.want(403, e.do("GET", "/roots", tok(uVw), ""))
}

func TestBolaklabYozishVaOqish(t *testing.T) {
	t.Parallel()
	e := setup(t)
	n := uEd + "/" + fid + ".tif"
	e.want(409, e.do("POST", up(n, 4, 8), tok(uEd), "efgh")) // bo'shliq
	e.want(200, e.do("POST", up(n, 0, 8), tok(uEd), "abcd"))
	e.want(200, e.do("POST", up(n, 0, 8), tok(uEd), "abcd")) // takror
	e.want(200, e.do("POST", up(n, 4, 8), tok(uEd), "efgh"))
	e.want(409, e.do("POST", up(n, 0, 8), tok(uEd), "XXXX")) // ustidan yozilmaydi
	e.want(404, e.do("GET", sign(n), "", ""))                // qatlam hali yo'q
	e.rows[n] = true
	time.Sleep(5100 * time.Millisecond) // rad javobi 5 s eslab qolinadi
	u := link(e.want(200, e.do("GET", sign(n), "", "")))
	w := e.want(206, e.do("GET", u, "", "", "Range", "bytes=2-5", "Origin", site))
	if w.Body.String() != "cdef" || w.Header().Get("Access-Control-Allow-Origin") != site {
		t.Fatal(w.Body, w.Header())
	}
	e.want(403, e.do("GET", u+"x", "", ""))
	e.want(403, e.do("GET", strings.Replace(u, "k=f", "k=pv", 1), "", ""))
	e.want(403, e.do("GET", u, "", "", "Origin", "https://begona.test"))
	e.want(409, e.do("POST", "/del?name="+url.QueryEscape(n), tok(uEd), "")) // hali ishlatilmoqda
	delete(e.rows, n)
	e.want(200, e.do("POST", "/del?name="+url.QueryEscape(n), tok(uEd), ""))
	e.want(404, e.do("GET", u, "", ""))
	if b, _ := os.ReadFile(filepath.Join(e.dir, "ombor", "savat", fid+".tif")); string(b) != "abcdefgh" {
		t.Fatal("savatda yo'q")
	}
}

func TestUlanganPapka(t *testing.T) {
	t.Parallel()
	e := setup(t)
	n := "@Орто 2024/a/k 1.tif"
	e.want(404, e.do("GET", sign(n), "", "")) // qatlam qilib qo'shilmagan fayl berilmaydi
	for _, bad := range []string{"@Орто 2024/parol.txt", "@Орто 2024/../tashqi.tif", "@Орто 2024/a\\..\\..\\tashqi.tif", "@Boshqa/x.tif", "@Орто 2024/C:/x.tif"} {
		e.rows[bad] = true
		if w := e.do("GET", sign(bad), "", ""); w.Code == 200 {
			t.Fatal("ochildi:", bad)
		}
	}
	e.rows["@Орто 2024/havola.tif"] = true
	e.want(404, e.do("GET", sign("@Орто 2024/havola.tif"), "", "")) // papkadan tashqariga havola
	e.rows["@Орто 2024/a/k 1.tif"] = false
	e.want(200, e.do("GET", sign(n), tok(uEd), ""))
	time.Sleep(5100 * time.Millisecond)
	e.want(404, e.do("GET", sign(n), "", "")) // shaxsiy: mehmonga yo'q
	e.want(400, e.do("POST", "/pv?name="+url.QueryEscape(n), tok(uEd), "<script>"))
	e.want(200, e.do("POST", "/pv?name="+url.QueryEscape(n), tok(uEd), "RIFFxxxxWEBPdata"))
	delete(e.rows, n)
	e.want(200, e.do("POST", "/del?name="+url.QueryEscape(n), tok(uEd), ""))
	if _, err := os.Stat(filepath.Join(e.dir, "Орто 2024", "a", "k 1.tif")); err != nil {
		t.Fatal("asl fayl o'chib ketdi!")
	}
}

func TestBoshqaTahrirlovchiZararQilaOlmaydi(t *testing.T) {
	t.Parallel()
	e := setup(t)
	n := uEd + "/" + fid + ".tif"
	e.want(200, e.do("POST", up(n, 0, 3), tok(uEd), "abc"))
	e.rows[n] = false // shaxsiy qatlam: boshqalarga ko'rinmaydi
	del, pv := "/del?name="+url.QueryEscape(n), "/pv?name="+url.QueryEscape(n)
	e.want(403, e.do("POST", del, tok(uE2), ""))
	e.want(404, e.do("POST", pv, tok(uE2), "RIFFxxxxWEBPdata"))
	e.want(404, e.do("POST", "/pv?name="+url.QueryEscape("@Орто 2024/a/k 1.tif"), tok(uE2), "RIFFxxxxWEBPdata"))
	e.want(200, e.do("POST", pv, tok(uEd), "RIFFxxxxWEBPdata"))
	delete(e.rows, n)
	e.want(200, e.do("POST", del, tok(uAd), "")) // administrator o'chira oladi
}

func TestDiskToldirilmaydi(t *testing.T) {
	t.Parallel()
	e := setup(t)
	n := uEd + "/" + fid + ".tif"
	e.want(413, e.do("POST", up(n, 0, maxFile+1), tok(uEd), "abc"))
	e.s.free = func(string) (uint64, error) { return keepFree + 2, nil }
	e.want(507, e.do("POST", up(n, 0, 3), tok(uEd), "abc"))
	e.s.free = func(string) (uint64, error) { return keepFree + 3, nil }
	e.want(200, e.do("POST", up(n, 0, 3), tok(uEd), "abc"))
}

func TestBirManzilServerniBandQilaOlmaydi(t *testing.T) {
	t.Parallel()
	e := setup(t)
	hit := func(addr string) int {
		r := httptest.NewRequest("GET", "/ping", nil)
		r.RemoteAddr = addr
		w := httptest.NewRecorder()
		e.h.ServeHTTP(w, r)
		return w.Code
	}
	bad := 0
	for range ipBurst + 100 {
		if hit("203.0.113.5:1000") == 429 {
			bad++
		}
	}
	if bad < 50 || hit("203.0.113.6:1000") != 200 || hit("127.0.0.1:1000") != 200 {
		t.Fatal("chegara ishlamadi yoki boshqalarga ham tegdi:", bad)
	}
}
