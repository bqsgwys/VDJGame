package config

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strings"
)

type HTTP struct {
	LANInterface string `json:"lan_interface,omitempty"`
	Listen       string `json:"listen"`
	P1Key        string `json:"p1_key"`
	P2Key        string `json:"p2_key"`
	AdminPIN     string `json:"admin_pin"`
}

type Hooks struct {
	OnKO     string `json:"on_ko_cmd"`
	OnRecord string `json:"on_record_cmd"`
}

type VDJ struct {
	UDPListen string `json:"udp_listen"`
	CmdTarget string `json:"udp_cmd_target"`
	Hooks
}

type OBS struct {
	CanvasWidth       int    `json:"canvas_width,omitempty"`
	CanvasHeight      int    `json:"canvas_height,omitempty"`
	UseLocalConfig    bool   `json:"use_local_config"`
	Enabled           bool   `json:"enabled"`
	URL               string `json:"url"`
	Password          string `json:"password"`
	Scene             string `json:"scene_name"`
	Source            string `json:"source_name"`
	Filter            string `json:"filter_name"`
	ScreenSourceName  string `json:"screen_source_name"`
	AutoRefreshScreen bool   `json:"auto_refresh_screen"`
	TweenMS           int    `json:"tween_ms"`
	TweenFPS          int    `json:"tween_fps"`
	ReconnectMS       int    `json:"reconnect_interval_ms"`
}

type Room struct {
	OfflineMS        int    `json:"offline_timeout_ms"`
	DrawMS           int    `json:"draw_grace_ms"`
	ResultMS         int    `json:"result_auto_standby_ms"`
	AllowPlayerStart bool   `json:"allow_player_start"`
	RecordsFile      string `json:"records_file"`
	ShowFile         string `json:"show_state_file"`
}
type Custom struct {
	GameDir string `json:"game_dir"`
	WebDir  string `json:"web_dir"`
}
type Config struct {
	HTTP   HTTP   `json:"http"`
	VDJ    VDJ    `json:"vdj"`
	OBS    OBS    `json:"obs"`
	Room   Room   `json:"room"`
	Custom Custom `json:"custom"`
}

func Default() Config {
	return Config{
		HTTP:   HTTP{Listen: "0.0.0.0:8080"},
		VDJ:    VDJ{UDPListen: "127.0.0.1:19527", CmdTarget: "127.0.0.1:19528"},
		OBS:    OBS{Enabled: true, UseLocalConfig: true, URL: "ws://127.0.0.1:4455", Scene: "Main", Source: "VDJ_Spout", Filter: "GameBlur", ScreenSourceName: "Game_Screen", AutoRefreshScreen: true, TweenMS: 300, TweenFPS: 60, ReconnectMS: 3000},
		Room:   Room{OfflineMS: 5000, DrawMS: 200, ResultMS: 8000, AllowPlayerStart: true, RecordsFile: "records.json", ShowFile: "show_state.json"},
		Custom: Custom{GameDir: "custom/game", WebDir: "custom/web"},
	}
}
func Load(dir string) (Config, error) {
	c := Default()
	data, err := os.ReadFile(filepath.Join(dir, "config.json"))
	if err == nil {
		err = json.Unmarshal(bytes.TrimPrefix(data, []byte{0xef, 0xbb, 0xbf}), &c)
	}
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return c, fmt.Errorf("config.json: %w", err)
	}
	if c.HTTP.LANInterface != "" && (c.HTTP.P1Key == "" || c.HTTP.P2Key == "" || c.HTTP.AdminPIN == "" || c.HTTP.P1Key == c.HTTP.P2Key || c.HTTP.P1Key == c.HTTP.AdminPIN || c.HTTP.P2Key == c.HTTP.AdminPIN) {
		return c, errors.New("LAN mode requires three distinct access codes")
	}
	if (c.OBS.CanvasWidth == 0) != (c.OBS.CanvasHeight == 0) || c.OBS.CanvasWidth < 0 || c.OBS.CanvasHeight < 0 {
		return c, errors.New("invalid canvas size")
	}
	for _, addr := range []string{c.VDJ.UDPListen, c.VDJ.CmdTarget} {
		host, _, err := net.SplitHostPort(addr)
		if err != nil || host != "127.0.0.1" {
			return c, errors.New("VDJ UDP must use 127.0.0.1")
		}
	}
	for _, name := range []string{c.Custom.GameDir, c.Custom.WebDir, c.Room.RecordsFile, c.Room.ShowFile} {
		if !filepath.IsLocal(name) || filepath.Clean(name) == "." || strings.Contains(name, "..") || strings.Contains(name, ":") {
			return c, errors.New("custom and state locations must be local paths below the exe")
		}
	}
	if c.Room.OfflineMS < 100 || c.Room.DrawMS < 0 || c.Room.ResultMS < 100 || c.OBS.TweenMS < 0 || c.OBS.TweenMS > 60000 || c.OBS.TweenFPS < 1 || c.OBS.TweenFPS > 240 || c.OBS.ReconnectMS < 50 {
		return c, errors.New("invalid room or OBS timings")
	}
	return c, nil
}
