package main

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"vdjarcade/internal/config"
	"vdjarcade/internal/store"
)

// Exercise the real listeners, with a mock OBS that stops acknowledging
// transforms. Both shutdown paths must release the ports and flush state.
func TestShutdownWithUnresponsiveOBS(t *testing.T) {
	for _, reason := range []string{"vdj_shutdown", "context"} {
		t.Run(reason, func(t *testing.T) {
			dir := t.TempDir()
			ready := make(chan struct{}, 1)
			restored := make(chan struct{}, 1)
			mock := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				up := websocket.Upgrader{}
				ws, err := up.Upgrade(w, r, nil)
				if err != nil {
					return
				}
				defer ws.Close()
				if ws.WriteJSON(map[string]any{"op": 0, "d": map[string]int{"rpcVersion": 1}}) != nil {
					return
				}
				if _, _, err = ws.ReadMessage(); err != nil {
					return
				}
				if ws.WriteJSON(map[string]int{"op": 2}) != nil {
					return
				}
				transforms := 0
				for {
					var msg struct {
						D struct {
							RequestType string
							RequestID   string
						}
					}
					if ws.ReadJSON(&msg) != nil {
						return
					}
					var data map[string]any
					switch msg.D.RequestType {
					case "GetCurrentProgramScene":
						data = map[string]any{"currentProgramSceneName": "Live"}
					case "GetVideoSettings":
						data = map[string]any{"baseWidth": 1920, "baseHeight": 1080}
					case "GetSceneItemList":
						data = map[string]any{"sceneItems": []any{
							map[string]any{"inputKind": "syphon-input", "sourceName": "VJ", "sceneItemId": 10, "sceneItemEnabled": true},
							map[string]any{"inputKind": "browser_source", "sourceName": "Web", "sceneItemId": 11, "sceneItemIndex": 1, "sceneItemEnabled": true,
								"sceneItemTransform": map[string]any{"alignment": 5, "boundsType": "OBS_BOUNDS_SCALE_INNER", "boundsWidth": 1920, "boundsHeight": 1080}},
						}}
					case "SetSceneItemTransform":
						transforms++
						if transforms == 1 {
							ready <- struct{}{}
						} else if transforms == 2 {
							restored <- struct{}{}
						}
						continue
					}
					if ws.WriteJSON(map[string]any{"op": 7, "d": map[string]any{"requestId": msg.D.RequestID, "requestStatus": map[string]bool{"result": true}, "responseData": data}}) != nil {
						return
					}
				}
			}))
			defer mock.Close()
			listener, err := net.Listen("tcp4", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			c := config.Default()
			c.HTTP.Listen = listener.Addr().String()
			listener.Close()
			udp, err := net.ListenPacket("udp4", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			addr := udp.LocalAddr()
			c.VDJ.UDPListen = addr.String()
			udp.Close()
			c.OBS.URL = "ws" + strings.TrimPrefix(mock.URL, "http")
			c.OBS.AutoRefreshScreen = false
			if err = store.Save(filepath.Join(dir, "config.json"), c); err != nil {
				t.Fatal(err)
			}
			ctx, cancel := context.WithCancel(context.Background())
			defer cancel()
			result := make(chan error, 1)
			go func() { result <- run(ctx, dir) }()
			select {
			case <-ready:
			case err := <-result:
				t.Fatal("early exit", err)
			case <-time.After(3 * time.Second):
				t.Fatal("timeout starting server")
			}
			tx, err := net.Dial("udp4", addr.String())
			if err != nil {
				t.Fatal(err)
			}
			defer tx.Close()
			start := time.Now()
			if reason == "context" {
				cancel()
			} else if _, err = tx.Write([]byte(`{"type":"vdj_shutdown"}`)); err != nil {
				t.Fatal(err)
			}
			select {
			case err := <-result:
				if err != nil {
					t.Fatal(err)
				}
			case <-time.After(time.Second):
				t.Fatal("shutdown exceeded 1000 ms")
			}
			t.Logf("shutdown with stalled OBS took %v", time.Since(start))
			select {
			case <-restored:
			default:
				t.Fatal("restore not attempted")
			}
			for _, name := range []string{"show_state.json", "records.json"} {
				content, err := os.ReadFile(filepath.Join(dir, name))
				if err != nil || !json.Valid(content) {
					t.Fatal(name, err)
				}
			}
			again, err := net.Listen("tcp4", c.HTTP.Listen)
			if err != nil {
				t.Fatal(err)
			}
			again.Close()
			rx, err := net.ListenPacket("udp4", c.VDJ.UDPListen)
			if err != nil {
				t.Fatal(err)
			}
			rx.Close()
		})
	}
}
