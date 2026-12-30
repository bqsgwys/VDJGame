package obs

import (
	"context"
	"fmt"
	"log"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"vdjarcade/internal/config"
)

const authentication = "UmjtXi+jGMKIqc4B93AexhSKnKep++MxvEBk2459Xys="

func TestAuthenticationAndLayoutMath(t *testing.T) {
	if auth("demo", "salt", "challenge") != authentication {
		t.Fatal("OBS v5 auth mismatch")
	}
	to := VjLayout{X: 800, Y: 400, W: 600, H: 500}
	mid := interpolate(Full(), to, .5)
	if mid.X != 700 || mid.Y != 350 || interpolate(Full(), to, 1) != to {
		t.Fatalf("easeOutCubic: %+v", mid)
	}
	bad := VjLayout{X: math.NaN(), Y: 1200, W: -90, H: 200, Dim: 3, Fit: "broken"}.Clamp()
	if bad.X != 0 || bad.Y != 1079 || bad.W != 1 || bad.H != 1 || bad.Dim != 1 || bad.Fit != "inner" {
		t.Fatal(bad)
	}
}

type call struct {
	Name string         `json:"requestType"`
	ID   string         `json:"requestId"`
	Data map[string]any `json:"requestData"`
}
type obsMock struct {
	mu           sync.Mutex
	calls        []call
	session      atomic.Int32
	ws           *websocket.Conn
	unresponsive atomic.Bool
	reply        func(call) map[string]any
}

func (m *obsMock) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	up := websocket.Upgrader{}
	ws, err := up.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	defer ws.Close()
	if ws.WriteJSON(map[string]any{"op": 0, "d": map[string]any{"rpcVersion": 1, "authentication": map[string]string{"salt": "salt", "challenge": "challenge"}}}) != nil {
		return
	}
	var identify struct {
		Op int
		D  struct {
			Authentication string
			RpcVersion     int
		}
	}
	if ws.ReadJSON(&identify) != nil || identify.Op != 1 || identify.D.Authentication != authentication || identify.D.RpcVersion != 1 {
		return
	}
	id := 40 + m.session.Add(1)
	m.mu.Lock()
	m.ws = ws
	m.mu.Unlock()
	if ws.WriteJSON(map[string]any{"op": 2, "d": map[string]int{"negotiatedRpcVersion": 1}}) != nil {
		return
	}
	for {
		var frame struct {
			Op int
			D  call
		}
		if ws.ReadJSON(&frame) != nil || frame.Op != 6 || frame.D.ID == "" {
			return
		}
		m.mu.Lock()
		m.calls = append(m.calls, frame.D)
		var data map[string]any
		if m.reply != nil {
			data = m.reply(frame.D)
		} else {
			switch frame.D.Name {
			case "GetCurrentProgramScene":
				data = map[string]any{"currentProgramSceneName": "现场 A"}
			case "GetVideoSettings":
				data = map[string]any{"baseWidth": 1920, "baseHeight": 1080}
			case "GetSceneItemList":
				data = map[string]any{"sceneItems": []any{
					map[string]any{"sceneItemId": id, "sourceName": "演出", "inputKind": "spout_capture", "sceneItemEnabled": true},
					map[string]any{"sceneItemId": 90, "sourceName": "投影", "inputKind": "browser_source", "sceneItemIndex": 1, "sceneItemEnabled": true, "sceneItemTransform": (canvas{1920, 1080}).place(Full())},
				}}
			case "GetSourceFilterList":
				data = map[string]any{"filters": []any{map[string]any{"filterName": "GameBlur", "filterEnabled": false}}}
			}
		}
		m.mu.Unlock()
		if m.unresponsive.Load() {
			continue
		}
		code := 100
		if frame.D.Name == "PressInputPropertiesButton" {
			code = 600
		}
		if ws.WriteJSON(map[string]any{"op": 7, "d": map[string]any{"requestType": frame.D.Name, "requestId": frame.D.ID, "requestStatus": map[string]any{"result": code == 100, "code": code}, "responseData": data}}) != nil {
			return
		}
	}
}
func (m *obsMock) list() []call {
	m.mu.Lock()
	defer m.mu.Unlock()
	return append([]call(nil), m.calls...)
}
func (m *obsMock) wait(t *testing.T, from int, match func(call) bool) call {
	t.Helper()
	until := time.Now().Add(3 * time.Second)
	for time.Now().Before(until) {
		for _, v := range m.list()[from:] {
			if match(v) {
				return v
			}
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("missing OBS request since #%d, saw %v", from, m.list()[from:])
	return call{}
}
func transformFrame(v call) map[string]any {
	f, _ := v.Data["sceneItemTransform"].(map[string]any)
	return f
}
func target(id, x float64, bounds string) func(call) bool {
	return func(v call) bool {
		f := transformFrame(v)
		return v.Name == "SetSceneItemTransform" && v.Data["sceneName"] == "现场 A" && v.Data["sceneItemId"] == id && f["positionX"] == x && f["boundsType"] == "OBS_BOUNDS_"+bounds
	}
}

type logCapture struct {
	mu  sync.Mutex
	buf strings.Builder
}

func (l *logCapture) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.buf.Write(p)
}
func (l *logCapture) String() string { l.mu.Lock(); defer l.mu.Unlock(); return l.buf.String() }

func TestOBSRequestsTweenPreemptionReconnectAndRefresh(t *testing.T) {
	var logs logCapture
	old := log.Writer()
	log.SetOutput(&logs)
	defer log.SetOutput(old)
	mock := new(obsMock)
	srv := httptest.NewServer(mock)
	defer srv.Close()
	cfg := config.Default().OBS
	// Exercise the same local discovery and auth path the VDJ launcher uses.
	appData := testConfigRoot(t)
	folder := filepath.Join(appData, "obs-studio", "plugin_config", "obs-websocket")
	if err := os.MkdirAll(folder, 0755); err != nil {
		t.Fatal(err)
	}
	port := strings.TrimPrefix(srv.URL, "http://127.0.0.1:")
	body := fmt.Sprintf(`{"server_port":%s,"auth_required":true,"server_password":"demo"}`, port)
	if err := os.WriteFile(filepath.Join(folder, "config.json"), []byte(body), 0600); err != nil {
		t.Fatal(err)
	}
	cfg.TweenMS = 200
	cfg.ReconnectMS = 80
	if cfg.TweenFPS != 60 {
		t.Fatal("expected 60 Hz")
	}
	statuses := make(chan Status, 32)
	c := New(cfg, func(s Status) { statuses <- s })
	if c.cfg.Password != "" {
		t.Fatal("private runtime value persisted")
	}
	ctx, cancel := context.WithCancel(context.Background())
	stopped := make(chan struct{})
	go func() { defer close(stopped); c.Run(ctx) }()
	defer func() { cancel(); <-stopped }()
	lookup := mock.wait(t, 0, func(v call) bool { return v.Name == "GetSceneItemList" })
	if lookup.Data["sceneName"] != "现场 A" {
		t.Fatal(lookup)
	}
	mock.wait(t, 0, target(41, 0, "SCALE_INNER"))
	{
		want := Status{Connected: true, FilterAvailable: true, BrowserRevision: 1}
		select {
		case got := <-statuses:
			if got != want {
				t.Fatal(got)
			}
		case <-time.After(2 * time.Second):
			t.Fatal("missing connection/filter status")
		}
	}
	for i := 0; i < 2; i++ {
		if err := c.RefreshBrowserSource(); err != nil {
			t.Fatal(err)
		}
	}
	count := 0
	for _, v := range mock.list() {
		if v.Name == "PressInputPropertiesButton" {
			if len(v.Data) != 2 || v.Data["inputName"] != "投影" || v.Data["propertyName"] != "refreshnocache" {
				t.Fatal(v)
			}
			count++
		}
	}
	if count != 2 || strings.Count(logs.String(), "未找到浏览器源") != 1 {
		t.Fatal(count, logs.String())
	}
	before := len(mock.list())
	outer := VjLayout{X: 300, Y: 80, W: 780, H: 700, Fit: "outer", Blur: true, Visible: false}
	c.ApplyLayout(outer)
	last := mock.wait(t, before, target(41, 300, "SCALE_OUTER"))
	f := transformFrame(last)
	if f["positionY"] != 80.0 || f["boundsWidth"] != 780.0 || f["boundsHeight"] != 700.0 {
		t.Fatal(f)
	}
	mock.wait(t, before, func(v call) bool {
		return v.Name == "SetSceneItemEnabled" && v.Data["sceneItemEnabled"] == false && v.Data["sceneItemId"] == 41.0
	})
	mock.wait(t, before, func(v call) bool {
		return v.Name == "SetSourceFilterEnabled" && v.Data["sourceName"] == "演出" && v.Data["filterEnabled"] == true && v.Data["filterName"] == "GameBlur"
	})
	n := 0
	for _, v := range mock.list()[before:] {
		if v.Name == "SetSceneItemTransform" {
			f := transformFrame(v)
			if f["alignment"] != 5.0 || f["boundsAlignment"] != 0.0 || f["boundsType"] != "OBS_BOUNDS_SCALE_OUTER" {
				t.Fatal(f)
			}
			n++
		}
	}
	if n < 4 {
		t.Fatalf("only %d tween frames", n)
	}
	t.Logf("%d transforms in a %d ms tween at 60 Hz", n, cfg.TweenMS)
	before = len(mock.list())
	next := VjLayout{X: 50, W: 400, H: 800, Fit: "inner", Visible: true}
	c.ApplyLayout(next)
	mock.wait(t, before, func(v call) bool {
		f := transformFrame(v)
		return f["boundsType"] == "OBS_BOUNDS_SCALE_INNER" && f["positionX"].(float64) < 299
	})
	next.Fit = "stretch"
	next.X = 670
	c.ApplyLayout(next)
	mock.wait(t, before, target(41, 670, "STRETCH"))
	for _, v := range mock.list()[before:] {
		if target(41, 50, "SCALE_INNER")(v) {
			t.Fatal("cancelled tween reached stale endpoint")
		}
	}
	mock.mu.Lock()
	ws := mock.ws
	mock.mu.Unlock()
	ws.Close()
	mock.wait(t, before, target(42, 670, "STRETCH"))
	before = len(mock.list())
	mock.unresponsive.Store(true)
	restore, done := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer done()
	start := time.Now()
	c.Restore(restore)
	if elapsed := time.Since(start); elapsed > 500*time.Millisecond {
		t.Fatal(fmt.Sprint("restore stalled: ", elapsed))
	}
	mock.wait(t, before, target(42, 0, "SCALE_INNER"))
	mock.wait(t, before, func(v call) bool { return v.Name == "SetSourceFilterEnabled" && v.Data["filterEnabled"] == false })
	mock.wait(t, before, func(v call) bool { return v.Name == "SetSceneItemEnabled" && v.Data["sceneItemEnabled"] == true })
}

func TestCenteredCanvas(t *testing.T) {
	l := Full().onCanvas(1440, 900)
	if l.X != 0 || l.Y != 45 || l.W != 1440 || l.H != 810 || Full().onCanvas(0, 0) != Full() {
		t.Fatal(l)
	}
	s := VjLayout{X: 650, Y: 100, W: 432, H: 160}.onCanvas(1440, 900)
	if s.X != 487.5 || s.Y != 120 || s.W != 324 || s.H != 120 {
		t.Fatal(s)
	}
}
