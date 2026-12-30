package config

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func TestDefaultsExampleOverridesAndValidation(t *testing.T) {
	dir := t.TempDir()
	c, err := Load(dir)
	if err != nil || c != Default() || !c.OBS.AutoRefreshScreen || c.OBS.ScreenSourceName != "" || c.OBS.Scene != "" || c.OBS.Source != "" {
		t.Fatal("invalid defaults", err)
	}
	body, err := os.ReadFile("../../config.example.json")
	if err != nil {
		t.Fatal(err)
	}
	var example Config
	if err = json.Unmarshal(body, &example); err != nil || example != c {
		t.Fatal("example drift", err)
	}
	write := func(data string) {
		t.Helper()
		if err := os.WriteFile(filepath.Join(dir, "config.json"), []byte(data), 0644); err != nil {
			t.Fatal(err)
		}
	}
	write("\ufeff" + `{"obs":{"auto_refresh_screen":false,"screen_source_name":"Custom"},"room":{"allow_player_start":false}}`)
	c, err = Load(dir)
	if err != nil || c.OBS.AutoRefreshScreen || c.OBS.ScreenSourceName != "Custom" || c.OBS.TweenFPS != 60 || c.Room.AllowPlayerStart {
		t.Fatal("bad config merge", err)
	}
	for _, bad := range []string{`{`, `{"room":{"show_state_file":"../escape"}}`, `{"custom":{"game_dir":"C:/outside"}}`, `{"vdj":{"udp_cmd_target":"0.0.0.0:42"}}`, `{"obs":{"tween_fps":0}}`, `{"room":{"offline_timeout_ms":-1}}`} {
		write(bad)
		if _, err = Load(dir); err == nil {
			t.Error("accepted invalid config", bad)
		}
	}
}
