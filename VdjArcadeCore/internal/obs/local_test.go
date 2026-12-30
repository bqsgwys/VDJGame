package obs

import (
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"vdjarcade/internal/config"
)

func testConfigRoot(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	if runtime.GOOS == "darwin" {
		t.Setenv("HOME", dir)
		return filepath.Join(dir, "Library", "Application Support")
	}
	t.Setenv("APPDATA", dir)
	return dir
}
func TestLocalOBSIsolationAndRefresh(t *testing.T) {
	dir := testConfigRoot(t)
	c := config.Default().OBS
	if localEndpoint(c) != c {
		t.Fatal("missing config changed defaults")
	}
	path := filepath.Join(dir, "obs-studio", "plugin_config", "obs-websocket", "config.json")
	if err := os.MkdirAll(filepath.Dir(path), 0755); err != nil {
		t.Fatal(err)
	}
	write := func(data string) {
		if err := os.WriteFile(path, []byte(data), 0600); err != nil {
			t.Fatal(err)
		}
	}
	write(`{"server_port":4567,"auth_required":true,"server_password":"synthetic"}`)
	tmp := localEndpoint(c)
	if tmp.URL != "ws://127.0.0.1:4567" || tmp.Password != "synthetic" || c.Password != "" {
		t.Fatal("runtime resolution")
	}
	for _, url := range []string{"ws://example.invalid:4455", "ws://127.0.0.1:8001", "wss://example.invalid/"} {
		alt := c
		alt.URL = url
		if localEndpoint(alt) != alt {
			t.Fatal("credential used for another endpoint")
		}
	}
	manual := c
	manual.Password = "manual"
	if localEndpoint(manual) != manual {
		t.Fatal("manual setting overridden")
	}
	manual = c
	manual.UseLocalConfig = false
	if localEndpoint(manual) != manual {
		t.Fatal("user opt-out ignored")
	}
	write(`{"server_port":4568,"auth_required":false,"server_password":"ignored"}`)
	if fresh := localEndpoint(c); fresh.URL != "ws://127.0.0.1:4568" || fresh.Password != "" {
		t.Fatal("stale local settings")
	}
	write(`{"server_port":99999}`)
	if localEndpoint(c) != c {
		t.Fatal("invalid settings changed defaults")
	}
}
