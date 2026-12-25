package main

import (
	"bufio"
	"context"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"tailscale.com/tsnet"
)

type config struct {
	Storage     string   `json:"ombor"`    // portalga yuklangan fayllar shu yerda saqlanadi
	Folders     []string `json:"papkalar"` // portalda ko'rsatiladigan ortofoto papkalari (faqat o'qiladi)
	Internet    bool     `json:"internet"` // true — boshqa kompyuterlardan ko'rinadi (Tailscale Funnel)
	Name        string   `json:"nom"`      // internet manzilining boshi
	Port        int      `json:"port"`     // shu kompyuterdagi port
	Origins     []string `json:"saytlar"`  // serverdan foydalana oladigan saytlar
	SupabaseURL string   `json:"supabase_url"`
	SupabaseKey string   `json:"supabase_key"` // ochiq (publishable) kalit
}

func defaults(dir string) config {
	return config{Storage: filepath.Join(dir, "ombor"), Folders: []string{}, Name: "r-portal", Port: 8787,
		Origins:     []string{"https://rustambemirtolipov.github.io"},
		SupabaseURL: "https://bdnsgvkadgqteklaswwx.supabase.co",
		SupabaseKey: "sb_publishable_X5lOP69cu6Uw_RoEs2QeQA__4PNgzW3"}
}

func main() {
	log.SetFlags(log.Ldate | log.Ltime)
	if err := run(); err != nil {
		fmt.Println("\nXATO:", err)
		fmt.Println("Yopish uchun Enter bosing.")
		bufio.NewReader(os.Stdin).ReadString('\n')
		os.Exit(1)
	}
}

func run() error {
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	dir := filepath.Dir(exe)
	if d := os.Getenv("RPORTAL_DIR"); d != "" {
		dir = d
	}
	fmt.Println("R-Portal server", version)
	cfgPath := filepath.Join(dir, "sozlama.json")
	cfg := defaults(dir)
	b, err := os.ReadFile(cfgPath)
	switch {
	case errors.Is(err, os.ErrNotExist), err == nil && len(os.Args) > 1 && os.Args[1] == "sozlash":
		if err == nil {
			_ = json.Unmarshal(b, &cfg)
		}
		wizard(&cfg, exe)
		if err := saveJSON(cfgPath, cfg); err != nil {
			return fmt.Errorf("sozlama yozilmadi: %w", err)
		}
		fmt.Println("\nSozlama saqlandi:", cfgPath)
	case err != nil:
		return err
	default:
		if err := json.Unmarshal(b, &cfg); err != nil {
			return fmt.Errorf("sozlama.json buzilgan (yo'llarda \\ o'rniga \\\\ yoziladi): %w", err)
		}
	}

	secret, err := loadSecret(filepath.Join(dir, "maxfiy.key"))
	if err != nil {
		return err
	}
	s, err := newServer(cfg, secret)
	if err != nil {
		return err
	}
	go func() {
		for {
			s.clean()
			time.Sleep(12 * time.Hour)
		}
	}()

	// Faqat shu kompyuterning o'zi (127.0.0.1); tashqaridan bu portga ulanib bo'lmaydi
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", cfg.Port))
	if err != nil {
		return fmt.Errorf("%d-port band — server allaqachon ishlab turgan bo'lishi mumkin: %w", cfg.Port, err)
	}
	hs := &http.Server{Handler: s.handler(), ReadHeaderTimeout: 15 * time.Second, ReadTimeout: 10 * time.Minute, WriteTimeout: 30 * time.Minute, ConnContext: connIP, IdleTimeout: 2 * time.Minute, MaxHeaderBytes: 32 << 10}
	keepAwake()
	fmt.Println("\nOmbor:   ", cfg.Storage)
	for n := range s.roots {
		fmt.Println("Papka:   ", n)
	}
	fmt.Printf("Shu kompyuterda ishlayapti: http://localhost:%d\n", cfg.Port)
	if cfg.Internet {
		go func() {
			for {
				if err := funnel(cfg, filepath.Join(dir, "tarmoq"), hs); err != nil {
					log.Printf("Internetga ulanmadi: %v", err)
					log.Printf("60 soniyadan keyin qayta urinadi. Havola ko'rsatilgan bo'lsa, uni ochib ruxsat bering.")
				}
				time.Sleep(time.Minute)
			}
		}()
	} else {
		fmt.Println("Internet: o'chiq — boshqa kompyuterlardan ko'rinmaydi.")
	}
	fmt.Println("Bu oynani yopmang: yopilsa, server to'xtaydi.")
	return hs.Serve(ln)
}

var loginRe = regexp.MustCompile(`https://login\.tailscale\.com/\S+`)

// funnel — routerni sozlamasdan, port ochmasdan doimiy https manzil (Tailscale Funnel)
func funnel(cfg config, state string, hs *http.Server) error {
	if err := os.MkdirAll(state, 0o700); err != nil {
		return err
	}
	opened := ""
	ts := &tsnet.Server{Dir: state, Hostname: cfg.Name, Logf: func(string, ...any) {}, UserLogf: func(f string, a ...any) {
		m := fmt.Sprintf(f, a...)
		if u := loginRe.FindString(m); u != "" {
			if u != opened {
				opened = u
				fmt.Println("\nBir marta kirish kerak. Brauzerda oching:", u)
				openBrowser(u)
			}
			return
		}
		log.Print(m)
	}}
	defer ts.Close()
	if _, err := ts.Up(context.Background()); err != nil {
		return err
	}
	ln, err := ts.ListenFunnel("tcp", ":443", tsnet.FunnelOnly())
	if err != nil {
		return err
	}
	if d := ts.CertDomains(); len(d) > 0 {
		fmt.Printf("\n=== INTERNET MANZILI: https://%s ===\n\n", d[0])
	}
	return hs.Serve(ln)
}

func loadSecret(p string) ([]byte, error) {
	b, err := os.ReadFile(p)
	if err == nil && len(b) >= 32 {
		return b, nil
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, err
	}
	b = make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return nil, err
	}
	return b, os.WriteFile(p, b, 0o600)
}

func saveJSON(p string, v any) error {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		return err
	}
	return os.WriteFile(p, b, 0o600)
}

/* ---------- Birinchi sozlash ---------- */

func wizard(cfg *config, exe string) {
	in := bufio.NewReader(os.Stdin)
	ask := func(q string) string {
		fmt.Print(q)
		t, _ := in.ReadString('\n')
		return strings.Trim(strings.TrimSpace(t), `"`)
	}
	yes := func(q string) bool { return strings.HasPrefix(strings.ToLower(ask(q+" (ha/yo'q) [yo'q]: ")), "h") }

	fmt.Println("\n1) Portalga yuklangan fayllar qaysi papkada saqlansin? Diskda joy ko'p bo'lsin.")
	if v := ask("   Papka [" + cfg.Storage + "]: "); v != "" {
		cfg.Storage = v
	}
	fmt.Println("\n2) Ortofoto papkalari (portalda \"Papkani ulash\" bilan ulaganingiz). Fayllar ko'chirilmaydi, faqat o'qiladi.")
	fmt.Println("   Manzilini joylab Enter bosing. Tugagach, bo'sh Enter.")
	for {
		v := ask("   Papka: ")
		if v == "" {
			break
		}
		if st, err := os.Stat(v); err != nil || !st.IsDir() {
			fmt.Println("   Bunday papka topilmadi, qayta yozing.")
			continue
		}
		cfg.Folders = append(cfg.Folders, filepath.Clean(v))
	}
	fmt.Println("\n3) Boshqa kompyuterlardan ko'rinsinmi? Ish kompyuteri bo'lsa, avval axborot xavfsizligi bo'limi bilan kelishing.")
	cfg.Internet = yes("   Internetga ochilsinmi?")
	fmt.Println("\n4) Windows yoqilganda server o'zi ishga tushsinmi?")
	if err := autostart(exe, yes("   Avtomatik ishga tushsinmi?")); err != nil {
		fmt.Println("   Avtomatik ishga tushirish sozlanmadi:", err)
	}
}
