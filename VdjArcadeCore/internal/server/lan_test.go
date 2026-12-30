package server

import (
	"context"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
	"vdjarcade/internal/config"
)

func TestLANAccess(t *testing.T) {
	ip, n, _ := net.ParseCIDR("192.0.2.8/24")
	n.IP = ip
	for remote, ok := range map[string]bool{"192.0.2.9": true, "192.0.3.9": false, "::1": false} {
		if localSubnet(net.ParseIP(remote), ip, []net.Addr{n}) != ok || localSubnet(net.ParseIP(remote), net.ParseIP("192.0.2.10"), []net.Addr{n}) {
			t.Fatal(remote)
		}
	}
	cfg := config.HTTP{LANInterface: "missing", AdminPIN: "test"}
	handler := LAN(cfg, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("pin") != "test" {
			t.Fatal("missing local auth")
		}
		w.WriteHeader(204)
	}))
	for _, v := range []struct {
		host, remote string
		code         int
	}{{"127.0.0.1", "127.0.0.1", 204}, {"example.org", "127.0.0.1", 403}, {"127.0.0.1", "192.0.2.8", 403}} {
		r := httptest.NewRequest("GET", "http://"+v.host+":8080/ws?role=admin", nil)
		r.RemoteAddr = v.remote + ":41000"
		r = r.WithContext(context.WithValue(r.Context(), http.LocalAddrContextKey, &net.TCPAddr{IP: net.ParseIP("127.0.0.1")}))
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		if w.Code != v.code {
			t.Fatal(v, w.Code)
		}
	}
}
