package server

import (
	"net"
	"net/http"
	"vdjarcade/internal/config"
)

// LAN mode accepts only the selected interface's directly attached IPv4
// subnet. Recheck after DHCP changes; never trust proxy headers.
func localSubnet(remote, local net.IP, addrs []net.Addr) bool {
	for _, addr := range addrs {
		ipnet, ok := addr.(*net.IPNet)
		if ok && ipnet.IP.To4() != nil && ipnet.IP.Equal(local) && ipnet.Contains(remote) {
			return true
		}
	}
	return false
}

func LAN(cfg config.HTTP, next http.Handler) http.Handler {
	if cfg.LANInterface == "" {
		return next
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		host, _, _ := net.SplitHostPort(r.RemoteAddr)
		remote := net.ParseIP(host)
		local, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
		if !ok || remote == nil {
			http.Error(w, "Forbidden", 403)
			return
		}
		if remote.IsLoopback() && local.IP.IsLoopback() {
			// Only the explicit local host may use the local console without a code.
			name, _, _ := net.SplitHostPort(r.Host)
			if name != "127.0.0.1" && name != "localhost" && name != "::1" {
				http.Error(w, "Forbidden", 403)
				return
			}
			if r.URL.Path == "/ws" {
				q := r.URL.Query()
				switch q.Get("role") {
				case "admin":
					q.Set("pin", cfg.AdminPIN)
				case "p1":
					q.Set("key", cfg.P1Key)
				case "p2":
					q.Set("key", cfg.P2Key)
				}
				r.URL.RawQuery = q.Encode()
			}
			next.ServeHTTP(w, r)
			return
		}
		if dev, err := net.InterfaceByName(cfg.LANInterface); err == nil && dev.Flags&net.FlagUp != 0 {
			if addrs, err := dev.Addrs(); err == nil && localSubnet(remote, local.IP, addrs) &&
				!(r.URL.Path == "/ws" && r.URL.Query().Get("role") == "screen") {
				next.ServeHTTP(w, r)
				return
			}
		}
		http.Error(w, "Forbidden", 403)
	})
}
