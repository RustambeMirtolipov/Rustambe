package main

import (
	"context"
	"crypto/tls"
	"net"
	"net/http"
	"sync"

	"golang.org/x/time/rate"
	"tailscale.com/ipn"
)

// Har manzil (IP) uchun chegaralar: bitta odam yoki dastur serverni band qilib qo'ya olmaydi.
const (
	ipRate   = 10  // soniyasiga so'rov (ruxsat tekshiruvi va yozish)
	ipBurst  = 200 // portal ochilganda birdan ketadigan so'rovlar
	ipBusy   = 64  // bir vaqtda ochiq so'rov
	maxIPs   = 10000
	maxFile  = 20 << 30 // bitta fayl
	keepFree = 5 << 30  // diskda doim qoladigan joy
)

type visitor struct {
	lim  *rate.Limiter
	busy int
}

type visitors struct {
	mu sync.Mutex
	m  map[string]*visitor
}

type ipKey struct{}

// connIP — Funnel orqali kelganda haqiqiy mijoz manzili (Tailscale oraliq serveriniki emas)
func connIP(ctx context.Context, c net.Conn) context.Context {
	inner := c
	if t, ok := c.(*tls.Conn); ok {
		inner = t.NetConn()
	}
	if f, ok := inner.(*ipn.FunnelConn); ok {
		return context.WithValue(ctx, ipKey{}, f.Src.Addr().Unmap().String())
	}
	return ctx
}

func clientIP(r *http.Request) string {
	if v, ok := r.Context().Value(ipKey{}).(string); ok {
		return v
	}
	h, _, _ := net.SplitHostPort(r.RemoteAddr)
	return h
}

func (v *visitors) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ip := clientIP(r)
		if p := net.ParseIP(ip); p != nil && p.IsLoopback() { // shu kompyuterning o'zi
			next.ServeHTTP(w, r)
			return
		}
		v.mu.Lock()
		c := v.m[ip]
		if c == nil {
			if len(v.m) >= maxIPs {
				for k, x := range v.m {
					if x.busy == 0 {
						delete(v.m, k)
					}
				}
			}
			c = &visitor{lim: rate.NewLimiter(ipRate, ipBurst)}
			v.m[ip] = c
		}
		// Imzoli havola (/f) xaritani surganda ko'p so'raladi va arzon — faqat bir vaqtdagi soni cheklanadi
		ok := c.busy < ipBusy && (r.URL.Path == "/f" || c.lim.Allow())
		if ok {
			c.busy++
		}
		v.mu.Unlock()
		if !ok {
			w.Header().Set("Retry-After", "5")
			writeErr(w, http.StatusTooManyRequests, "so'rovlar juda ko'p, birozdan keyin urining")
			return
		}
		defer func() { v.mu.Lock(); c.busy--; v.mu.Unlock() }()
		next.ServeHTTP(w, r)
	})
}
