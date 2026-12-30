package obs

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"runtime"
	"strconv"

	"vdjarcade/internal/config"
)

// Only use OBS's credentials for the local loopback endpoint. A custom URL
// or an explicitly supplied password is always a separate manual connection.
// Return a transient copy so the credential never enters hub or disk state.
func localEndpoint(c config.OBS) config.OBS {
	if !c.UseLocalConfig || c.URL != "ws://127.0.0.1:4455" || c.Password != "" {
		return c
	}
	root := os.Getenv("APPDATA")
	if runtime.GOOS == "darwin" && root == "" {
		root, _ = os.UserConfigDir()
	}
	if !filepath.IsAbs(root) {
		return c
	}
	file := filepath.Join(root, "obs-studio", "plugin_config", "obs-websocket", "config.json")
	info, err := os.Lstat(file)
	if err != nil || !info.Mode().IsRegular() || info.Size() > 64*1024 {
		return c
	}
	raw, err := os.ReadFile(file)
	if err != nil {
		return c
	}
	defer clear(raw)
	var local struct {
		Port     uint16 `json:"server_port"`
		Auth     *bool  `json:"auth_required"`
		Password string `json:"server_password"`
	}
	if json.Unmarshal(bytes.TrimPrefix(raw, []byte{0xef, 0xbb, 0xbf}), &local) != nil {
		return c
	}
	if local.Port > 0 {
		c.URL = "ws://127.0.0.1:" + strconv.Itoa(int(local.Port))
	}
	if local.Auth == nil || *local.Auth {
		c.Password = local.Password
	}
	return c
}
