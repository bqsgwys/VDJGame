package obs

import (
	"context"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"vdjarcade/internal/config"
)

func TestPairUsesOnlyInputTypes(t *testing.T) {
	web := sceneItem{ID: 1, Name: "VDJ_Spout", Kind: "browser_source"}
	other := sceneItem{ID: 2, Name: "Game_Screen", Kind: "image_source"}
	for _, kind := range []string{"spout_capture", "syphon-input", "syphon-input_v2"} {
		vj := sceneItem{ID: 3, Name: "另一台电脑", Kind: kind}
		b, v, err := pair([]sceneItem{web, other, vj})
		if err != nil || b.ID != 1 || v.ID != 3 {
			t.Fatal(kind, b, v, err)
		}
		for _, bad := range [][]sceneItem{{web, other}, {other, vj}, {web, web, vj}, {web, vj, vj}} {
			if _, _, err := pair(bad); err == nil {
				t.Fatal("ambiguous selection", bad)
			}
		}
	}
}

func TestDynamicCanvas(t *testing.T) {
	slot := VjLayout{X: 614.390625, W: 1305.609375, H: 1080, Fit: "outer"}
	for _, base := range []canvas{{1280, 720}, {2560, 1440}, {3840, 2160}} {
		got := base.place(slot)
		if got.X+got.W != float64(base.width) || got.H != float64(base.height) || !*got.CropToBounds {
			t.Fatal(base, got)
		}
	}
	wide := canvas{2560, 1080}
	if got := wide.place(slot); got.X != 934 || got.X+got.W != 2240 || wide.place(Full()).W != 2560 {
		t.Fatal(got)
	}
}

// On the same WS connection: a correct readback, drift, ambiguous scene,
// then new IDs, source kinds, names and canvas. No further game messages.
func TestSceneWatchAndRepair(t *testing.T) {
	m := new(obsMock)
	slot := VjLayout{X: 480, W: 1440, H: 1080, Fit: "outer", Visible: true}
	n := 0
	m.reply = func(req call) map[string]any {
		if req.Name == "GetCurrentProgramScene" {
			n++
		}
		base, scene, id, kind := canvas{2560, 1440}, "直播", 7, "spout_capture"
		if n >= 4 {
			base, scene, id, kind = canvas{1280, 720}, "其他节目", 47, "syphon-input"
		}
		switch req.Name {
		case "GetCurrentProgramScene":
			return map[string]any{"currentProgramSceneName": scene}
		case "GetVideoSettings":
			return map[string]any{"baseWidth": base.width, "baseHeight": base.height, "outputWidth": 960, "outputHeight": 540}
		case "GetSceneItemList":
			b := map[string]any{"sourceName": scene + "网页", "inputKind": "browser_source", "sceneItemId": id + 1, "sceneItemIndex": 1, "sceneItemEnabled": true, "sceneItemTransform": base.place(Full())}
			v := map[string]any{"sourceName": "输入", "inputKind": kind, "sceneItemId": id, "sceneItemIndex": 0, "sceneItemEnabled": true, "sceneItemTransform": base.place(slot)}
			if n == 2 || n >= 4 {
				v["sceneItemTransform"] = base.place(Full())
			}
			if n == 2 {
				b["sceneItemIndex"], v["sceneItemIndex"] = 0, 1
				b["sceneItemEnabled"] = false
				b["sceneItemTransform"] = map[string]any{"sourceWidth": 800, "sourceHeight": 600}
			}
			if n == 3 {
				return map[string]any{"sceneItems": []any{v, b, b}}
			}
			return map[string]any{"sceneItems": []any{v, b}}
		}
		return nil
	}
	srv := httptest.NewServer(m)
	defer srv.Close()
	cfg := config.Default().OBS
	// A Mac upgraded from a fixed-canvas configuration must follow OBS.
	cfg.CanvasWidth, cfg.CanvasHeight = 1440, 900
	cfg.Scene, cfg.Source, cfg.ScreenSourceName = "Main", "VDJ_Spout", "Game_Screen"
	cfg.URL = "ws" + strings.TrimPrefix(srv.URL, "http")
	cfg.Password = "demo"
	events := make(chan Status, 16)
	c := New(cfg, func(s Status) { events <- s })
	c.ApplyLayout(slot)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go c.Run(ctx)
	next := func() Status {
		t.Helper()
		select {
		case e := <-events:
			return e
		case <-time.After(2 * time.Second):
			t.Fatal("missing status")
			return Status{}
		}
	}
	if e := next(); !e.Synced || e.FilterAvailable {
		t.Fatal(e)
	}
	if e := next(); e.Synced || e.BrowserRevision == 0 {
		t.Fatal(e)
	}
	if e := next(); e.BrowserRevision != 0 || e.Synced {
		t.Fatal(e)
	}
	if err := c.RefreshBrowserSource(); err != errNoPair {
		t.Fatal("stale browser", err)
	}
	if e := next(); e.BrowserRevision == 0 {
		t.Fatal(e)
	}
	m.wait(t, 0, func(v call) bool {
		return v.Name == "SetSceneItemTransform" && v.Data["sceneName"] == "其他节目" && v.Data["sceneItemId"] == 47.0 && transformFrame(v)["positionX"] == 320.0
	})
	if err := c.RefreshBrowserSource(); err != nil {
		t.Fatal(err)
	}
	poll := 0
	fixed := map[string]bool{}
	for _, v := range m.list() {
		if v.Name == "GetCurrentProgramScene" {
			poll++
		}
		if strings.HasPrefix(v.Name, "Set") {
			if poll == 1 || poll == 3 {
				t.Fatal("wrote to aligned or ambiguous scene", v)
			}
			if poll == 2 {
				fixed[v.Name] = true
				if v.Data["sceneItemId"] == 7.0 && transformFrame(v)["positionX"] == 640.0 {
					fixed["video"] = true
				}
			}
		}
		if v.Name == "PressInputPropertiesButton" && v.Data["inputName"] != "其他节目网页" {
			t.Fatal(v)
		}
	}
	for _, k := range []string{"video", "SetSceneItemIndex", "SetSceneItemEnabled", "SetInputSettings"} {
		if !fixed[k] {
			t.Fatal("missing repair", k)
		}
	}
}
