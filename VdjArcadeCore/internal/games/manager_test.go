package games

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"slices"
	"testing"
	"time"
	"vdjarcade/internal/config"
)

func write(t *testing.T, dir, name, value string) {
	t.Helper()
	file := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(file), 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(file, []byte(value), 0644); err != nil {
		t.Fatal(err)
	}
}
func TestCatalogReloadAndValidation(t *testing.T) {
	dir := t.TempDir()
	c := config.Default().Custom
	m := New(dir, c)
	if g, ok := m.Get("diag_arcade"); !ok || g.Source != "builtin" || !g.Supports("2p") {
		t.Fatalf("bad built-in: %+v", g)
	}
	d := filepath.Join(dir, c.GameDir)
	for _, id := range []string{"diag_arcade", "empty", "dual", "missing_s", "missing_p", "wrong", "mismatch", "traverse", "absolute", "name", "orientation", "Upper", "broken"} {
		extra := map[string]string{"empty": `,"supported_modes":[]`, "dual": `,"supported_modes":["2p","2p"]`, "wrong": `,"supported_modes":["3p"]`, "orientation": `,"preferred_orientation":"diagonal"`, "traverse": `,"screen_page":"../play.html"`, "absolute": `,"play_page":"C:/page"`}[id]
		manifest := `{"id":"` + id + `","name":"Test"` + extra + `}`
		if id == "mismatch" {
			manifest = `{"id":"abc","name":"x"}`
		}
		if id == "name" {
			manifest = `{"id":"name","name":"  "}`
		}
		if id == "broken" {
			manifest = "{"
		}
		write(t, d, id+"/game.json", manifest)
		if id != "missing_s" {
			write(t, d, id+"/screen.html", "screen")
		}
		if id != "missing_p" {
			write(t, d, id+"/play.html", "play")
		}
	}
	list := m.Reload()
	if len(list.Games) != 3 || len(list.Warnings) != 10 {
		t.Fatalf("%+v", list)
	}
	for _, id := range []string{"diag_arcade", "empty"} {
		g, _ := m.Get(id)
		if g.Source != "external" || !slices.Equal(g.Modes, []string{"1p"}) || g.Orientation != "portrait" || g.BaseURL != "/custom/game/"+id+"/" {
			t.Fatalf("%+v", g)
		}
	}
	g, _ := m.Get("dual")
	if !slices.Equal(g.Modes, []string{"2p"}) {
		t.Fatal(g)
	}
	asset := filepath.Join(d, "dual", "assets", "a.js")
	write(t, d, "dual/assets/a.js", "new")
	later := time.Now().Add(5 * time.Second)
	if err := os.Chtimes(asset, later, later); err != nil {
		t.Fatal(err)
	}
	m.Reload()
	next, _ := m.Get("dual")
	if next.Revision == g.Revision || next.ScreenURL == g.ScreenURL || next.PlayURL == g.PlayURL {
		t.Fatal("stale revision")
	}
	for _, bad := range []string{`..\x`, "/screen.html", "a/../b", "a:b", "C:/x", "../../config.json", ".git/config"} {
		if f, err := m.GameFile("external", "dual", bad); err == nil {
			f.Close()
			t.Fatal(bad)
		}
	}
}
func TestSymlinkEscape(t *testing.T) {
	dir := t.TempDir()
	c := config.Default().Custom
	write(t, dir, "outside/test.html", "private")
	write(t, dir, "custom/game/unsafe/game.json", `{"id":"unsafe","name":"Test"}`)
	write(t, dir, "custom/game/unsafe/play.html", "play")
	if err := os.Symlink(filepath.Join(dir, "outside", "test.html"), filepath.Join(dir, c.GameDir, "unsafe/screen.html")); err != nil {
		if runtime.GOOS != "windows" {
			t.Fatal(err)
		}
		// Junctions need no Developer Mode or elevated symbolic-link privilege.
		write(t, dir, "custom/game/unsafe/screen.html", "screen")
		link := filepath.Join(dir, c.GameDir, "unsafe/assets")
		if output, err := exec.Command("cmd.exe", "/d", "/c", "mklink", "/J", link, filepath.Join(dir, "outside")).CombinedOutput(); err != nil {
			t.Fatalf("junction: %s %v", output, err)
		}
		defer os.Remove(link)
		local := disk{dir, c.GameDir}
		if f, err := local.Open("unsafe/assets/test.html"); err == nil {
			f.Close()
			t.Fatal("followed directory link")
		}
	}
	m := New(dir, c)
	if _, ok := m.Get("unsafe"); ok || len(m.List().Warnings) != 1 {
		t.Fatal("link accepted")
	}
}
