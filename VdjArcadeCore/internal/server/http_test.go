package server

import (
	"encoding/json"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"vdjarcade/internal/config"
	"vdjarcade/internal/games"
)

func TestRoutesAndOverrides(t *testing.T) {
	dir := t.TempDir()
	for file, content := range map[string]string{
		"custom/game/arc/game.json": `{"id":"arc","name":"new"}`,
		"custom/game/arc/play.html": "ok", "custom/game/arc/screen.html": "screen",
		"custom/web/admin/index.html": "custom", "custom/web/games/diag_arcade/play.html": "override",
		"config.json": "private",
	} {
		f := filepath.Join(dir, file)
		if err := os.MkdirAll(filepath.Dir(f), 0755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(f, []byte(content), 0644); err != nil {
			t.Fatal(err)
		}
	}
	m := games.New(dir, config.Default().Custom)
	handler := Handler(m, nil)
	get := func(url string, status int) *httptest.ResponseRecorder {
		t.Helper()
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest("GET", url, nil))
		if w.Code != status || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatalf("%s: %d", url, w.Code)
		}
		return w
	}
	var cat games.Catalog
	if err := json.Unmarshal(get("/api/games", 200).Body.Bytes(), &cat); err != nil || len(cat.Games) != 2 {
		t.Fatal(err, cat)
	}
	for route, want := range map[string]string{"/custom/game/arc/play.html?v=1": "ok", "/admin": "custom", "/builtin/game/diag_arcade/play.html": "override"} {
		if got := get(route, 200).Body.String(); got != want {
			t.Fatal(route, got)
		}
	}
	for _, url := range []string{"/screen", "/play/p1", "/play/p2", "/shared/game_sdk.js", "/builtin/game/diag_arcade/screen.html"} {
		get(url, 200)
	}
	for _, url := range []string{"/config.json", "/custom/game/arc/../config.json", "/custom/game/arc/%2e%2e/%2e%2e/config.json", "/custom/game/arc/%5c..%5cconfig.json", "/custom/game/arc/C:%5Cx", "/builtin/game/diag_arcade/../../config.json", "/shared/../config.json", "/custom/game/arc//config.json", "/custom/game/arc/.env-hidden", "/custom/game/UNKNOWN/play.html"} {
		get(url, 404)
	}
}
