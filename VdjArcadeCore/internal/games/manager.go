package games

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"net/url"
	"path/filepath"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"sync"

	"vdjarcade/internal/config"
	"vdjarcade/web"
)

var idPattern = regexp.MustCompile("^[a-z0-9_-]+$")

type Game struct {
	ID           string       `json:"id"`
	Name         string       `json:"name"`
	Version      string       `json:"version"`
	Description  string       `json:"description"`
	Modes        []string     `json:"supported_modes"`
	SupportsAuto bool         `json:"supports_auto,omitempty"`
	Orientation  string       `json:"preferred_orientation"`
	ScreenPage   string       `json:"screen_page"`
	PlayPage     string       `json:"play_page"`
	Hooks        config.Hooks `json:"vdj_hooks"`
	ScreenURL    string       `json:"screen_url"`
	PlayURL      string       `json:"play_url"`
	BaseURL      string       `json:"base_url"`
	Source       string       `json:"source"`
	Revision     string       `json:"revision"`
}

func (g Game) Supports(mode string) bool { return slices.Contains(g.Modes, mode) }

type Warning struct {
	Dir   string `json:"dir"`
	Error string `json:"error"`
}
type Catalog struct {
	Games    []Game    `json:"games"`
	Warnings []Warning `json:"warnings"`
}
type Manager struct {
	mu       sync.RWMutex
	catalog  Catalog
	byID     map[string]Game
	external disk
	shell    overlay
}

func New(base string, c config.Custom) *Manager {
	m := &Manager{external: disk{base, c.GameDir}, shell: overlay{disk{base, c.WebDir}, web.Files}}
	m.Reload()
	return m
}
func (m *Manager) List() Catalog { m.mu.RLock(); defer m.mu.RUnlock(); return m.catalog }
func (m *Manager) Get(id string) (Game, bool) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	g, ok := m.byID[id]
	return g, ok
}
func (m *Manager) WebFile(name string) (fs.File, error) { return m.shell.Open(name) }
func (m *Manager) GameFile(source, id, name string) (fs.File, error) {
	if !idPattern.MatchString(id) || !ValidPath(name) {
		return nil, fs.ErrInvalid
	}
	if source == "external" {
		if g, ok := m.Get(id); !ok || g.Source != "external" {
			return nil, fs.ErrNotExist
		}
		return m.external.Open(id + "/" + name)
	}
	if source != "builtin" {
		return nil, fs.ErrInvalid
	}
	if _, err := fs.Stat(web.Files, "games/"+id+"/game.json"); err != nil {
		return nil, fs.ErrNotExist
	}
	return m.shell.Open("games/" + id + "/" + name)
}

// Build a new immutable catalog off the hot path, then publish it in one swap.
func (m *Manager) Reload() Catalog {
	index := map[string]Game{}
	result := Catalog{Games: []Game{}, Warnings: []Warning{}}
	warn := func(dir, why string) { result.Warnings = append(result.Warnings, Warning{dir, why}) }
	builtin, _ := fs.ReadDir(web.Files, "games")
	for _, entry := range builtin {
		if !entry.IsDir() {
			continue
		}
		id := entry.Name()
		g, err := scan(m.shell, "games/"+id, id, "builtin")
		if err != nil {
			warn("games/"+id, err.Error())
			g, err = scan(web.Files, "games/"+id, id, "builtin")
		}
		if err == nil {
			index[id] = g
		}
	}
	external, err := fs.ReadDir(m.external, ".")
	if err != nil && !errors.Is(err, fs.ErrNotExist) {
		warn(m.external.dir, "无法读取外部游戏目录或目录为链接")
	}
	for _, entry := range external {
		id := entry.Name()
		if entry.Type()&fs.ModeSymlink != 0 {
			warn(id, "拒绝游戏目录链接")
			continue
		}
		if !entry.IsDir() {
			continue
		}
		g, err := scan(m.external, id, id, "external")
		if err != nil {
			warn(id, err.Error())
			continue
		}
		index[id] = g
	}
	for _, g := range index {
		result.Games = append(result.Games, g)
	}
	sort.Slice(result.Games, func(i, j int) bool { return result.Games[i].ID < result.Games[j].ID })
	m.mu.Lock()
	m.byID = index
	m.catalog = result
	m.mu.Unlock()
	return result
}
func scan(root fs.FS, prefix, id, source string) (Game, error) {
	var g Game
	if !idPattern.MatchString(id) {
		return g, errors.New("非法游戏目录名")
	}
	f, err := root.Open(prefix + "/game.json")
	if err != nil {
		return g, errors.New("缺少或无法读取 game.json")
	}
	data, err := io.ReadAll(io.LimitReader(f, 65537))
	f.Close()
	if err != nil || len(data) > 65536 || json.Unmarshal(data, &g) != nil {
		return g, errors.New("game.json 无效或超过 64 KiB")
	}
	if g.ID != id || strings.TrimSpace(g.Name) == "" {
		return g, errors.New("id 必须与目录名相同且 name 必填")
	}
	modes := []string{}
	if len(g.Modes) == 0 {
		g.Modes = []string{"1p"}
	}
	for _, mode := range g.Modes {
		if mode != "1p" && mode != "2p" {
			return g, errors.New("supported_modes 仅允许 1p / 2p")
		}
		if !slices.Contains(modes, mode) {
			modes = append(modes, mode)
		}
	}
	g.Modes = modes
	if g.Orientation == "" {
		g.Orientation = "portrait"
	}
	if !slices.Contains([]string{"portrait", "landscape", "any"}, g.Orientation) {
		return g, errors.New("preferred_orientation 无效")
	}
	if g.ScreenPage == "" {
		g.ScreenPage = "screen.html"
	}
	if g.PlayPage == "" {
		g.PlayPage = "play.html"
	}
	var newest int64
	for _, page := range []string{g.ScreenPage, g.PlayPage, "game.json"} {
		if !ValidPath(page) {
			return g, errors.New("页面路径越界")
		}
		stat, err := fs.Stat(root, prefix+"/"+page)
		if err != nil || !stat.Mode().IsRegular() {
			return g, fmt.Errorf("缺少或无法读取 %s", page)
		}
		if !stat.ModTime().IsZero() {
			newest = max(newest, stat.ModTime().UnixNano())
		}
	}
	if source == "external" {
		err = fs.WalkDir(root, prefix, func(name string, e fs.DirEntry, err error) error {
			if err != nil || e.Type()&fs.ModeSymlink != 0 || !ValidPath(name) {
				return fs.ErrPermission
			}
			info, err := e.Info()
			if err != nil {
				return err
			}
			newest = max(newest, info.ModTime().UnixNano())
			return nil
		})
		if err != nil {
			return g, errors.New("游戏目录含链接、隐藏路径或不可读文件")
		}
	}
	g.Revision = strconv.FormatInt(newest, 10)
	g.Source = source
	kind := "custom"
	if source == "builtin" {
		kind = "builtin"
	}
	g.BaseURL = "/" + kind + "/game/" + id + "/"
	address := func(page string) string {
		u := url.URL{Path: g.BaseURL + filepath.ToSlash(page), RawQuery: "v=" + g.Revision}
		return u.String()
	}
	g.ScreenURL = address(g.ScreenPage)
	g.PlayURL = address(g.PlayPage)
	return g, nil
}
