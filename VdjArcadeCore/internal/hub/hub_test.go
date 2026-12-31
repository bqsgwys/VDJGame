package hub

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"vdjarcade/internal/config"
	"vdjarcade/internal/games"
	"vdjarcade/internal/obs"
	"vdjarcade/internal/store"
	"vdjarcade/internal/vdj"
)

type controls struct {
	refresh chan struct{}
	layouts chan obs.VjLayout
	scripts chan string
}

func (f *controls) RefreshBrowserSource() error { f.refresh <- struct{}{}; return nil }
func (f *controls) ApplyLayout(l obs.VjLayout)  { f.layouts <- l }
func (f *controls) SendCommand(s string) error  { f.scripts <- s; return nil }

type rig struct {
	t *testing.T
	*Hub
	*controls
	dir, url string
}

func setup(t *testing.T, edit ...func(*config.Config)) *rig {
	t.Helper()
	dir := t.TempDir()
	cfg := config.Default()
	cfg.VDJ.OnKO = "global ko"
	cfg.VDJ.OnRecord = "global record"
	for _, change := range edit {
		change(&cfg)
	}
	d := filepath.Join(dir, cfg.Custom.GameDir, "solo")
	if err := os.MkdirAll(d, 0755); err != nil {
		t.Fatal(err)
	}
	for name, body := range map[string]string{"game.json": `{"id":"solo","name":"Solo","supports_auto":true,"supported_modes":["1p"],"vdj_hooks":{"on_ko_cmd":"local ko"}}`, "screen.html": "screen", "play.html": "play"} {
		if err := os.WriteFile(filepath.Join(d, name), []byte(body), 0644); err != nil {
			t.Fatal(err)
		}
	}
	f := &controls{make(chan struct{}, 16), make(chan obs.VjLayout, 16), make(chan string, 16)}
	h, err := New(dir, cfg, games.New(dir, cfg.Custom), f)
	if err != nil {
		t.Fatal(err)
	}
	h.BindOBS(f)
	server := httptest.NewServer(http.HandlerFunc(h.ServeWS))
	ctx, cancel := context.WithCancel(context.Background())
	go h.Run(ctx)
	t.Cleanup(func() { cancel(); h.Close(); server.Close() })
	return &rig{t, h, f, dir, "ws" + strings.TrimPrefix(server.URL, "http") + "/ws?role="}
}

type browser struct {
	*websocket.Conn
	t       *testing.T
	initial RoomState
}

func (r *rig) connect(role string) *browser {
	r.t.Helper()
	return r.dial(role, false)
}
func (r *rig) dial(role string, compress bool) *browser {
	r.t.Helper()
	ws, response, err := (&websocket.Dialer{EnableCompression: compress}).Dial(r.url+role, nil)
	if err != nil {
		r.t.Fatal(err)
	}
	r.t.Cleanup(func() { ws.Close() })
	extensions := response.Header.Get("Sec-WebSocket-Extensions")
	if compress && (!strings.Contains(extensions, "permessage-deflate") ||
		!strings.Contains(extensions, "server_no_context_takeover") ||
		!strings.Contains(extensions, "client_no_context_takeover")) {
		r.t.Fatal("missing independent message compression", extensions)
	}
	if !compress && extensions != "" {
		r.t.Fatal("unexpected extension", extensions)
	}
	b := &browser{Conn: ws, t: r.t}
	for _, kind := range []string{"room_state", "show_state", "vdj_track", "obs_status", "vj_layout", "games_reloaded"} {
		m := b.next()
		if m.Type != kind || m.From != "server" || m.TS == 0 {
			r.t.Fatalf("expected %s, got %+v", kind, m)
		}
		if kind == "room_state" {
			decode(r.t, m, &b.initial)
		}
	}
	return b
}
func decode(t *testing.T, m Message, v any) {
	t.Helper()
	if err := json.Unmarshal(m.Data, v); err != nil {
		t.Fatal(err)
	}
}
func (b *browser) next() Message {
	b.t.Helper()
	b.SetReadDeadline(time.Now().Add(3 * time.Second))
	var m Message
	if err := b.ReadJSON(&m); err != nil {
		b.t.Fatal(err)
	}
	return m
}
func (b *browser) wait(kind string) Message {
	b.t.Helper()
	for {
		m := b.next()
		if m.Type == kind {
			return m
		}
		if m.Type == "error" {
			b.t.Fatalf("expected %s, got %s", kind, m.Data)
		}
	}
}
func (b *browser) room(phase string) RoomState {
	b.t.Helper()
	for {
		var state RoomState
		decode(b.t, b.wait("room_state"), &state)
		if state.Phase == phase {
			return state
		}
	}
}
func (b *browser) send(kind string, data any) {
	b.t.Helper()
	if err := b.WriteMessage(websocket.TextMessage, wire(kind, "spoofed", data, 0)); err != nil {
		b.t.Fatal(err)
	}
}

type data = map[string]any

func (b *browser) cmd(action string) {
	b.t.Helper()
	b.send("admin_cmd", data{"action": action})
	b.wait("ack")
}
func (b *browser) solo() {
	b.t.Helper()
	b.send("admin_cmd", data{"action": "select_game", "game_id": "solo"})
	b.wait("ack")
}

func TestEffectiveSongSequence(t *testing.T) {
	r := setup(t)
	screen, admin := r.connect("screen"), r.connect("admin")
	next := func() uint64 {
		t.Helper()
		var msg struct {
			Track struct {
				Seq uint64 `json:"song_seq"`
			} `json:"effective_track"`
		}
		decode(t, screen.wait("vdj_track"), &msg)
		return msg.Track.Seq
	}
	song := vdj.Track{Title: "A", Artist: "Test", Filepath: "mix-a", BPM: 120, Playing: true}
	r.OnTrack(song)
	first := next()
	song.BPM, song.Playing, song.Position = 165, false, 0.5
	r.OnTrack(song)
	if first == 0 || next() != first {
		t.Fatal("tempo and transport must preserve the song")
	}
	song.Filepath = "mix-b"
	r.OnTrack(song)
	second := next()
	if second <= first {
		t.Fatal("different recordings with identical tags must start a new song")
	}
	admin.send("admin_cmd", data{"action": "update_show", "show_state": data{"track_override": data{"title": "B"}}})
	manual := next()
	song.Filepath = "mix-a"
	r.OnTrack(song)
	if manual <= second || next() != manual {
		t.Fatal("manual title must mask deck changes")
	}
	admin.send("admin_cmd", data{"action": "update_show", "show_state": data{"track_override": data{"title": ""}}})
	if next() <= manual {
		t.Fatal("returning to A must not restore the first A's score")
	}
}

func read[T any](t *testing.T, ch chan T) T {
	t.Helper()
	select {
	case got := <-ch:
		return got
	case <-time.After(2 * time.Second):
		t.Fatal("missing callback")
		var zero T
		return zero
	}
}
func quiet[T any](t *testing.T, ch chan T) {
	t.Helper()
	select {
	case got := <-ch:
		t.Fatalf("unexpected callback: %+v", got)
	case <-time.After(50 * time.Millisecond):
	}
}
func TestSoloUploadAcknowledgement(t *testing.T) {
	r := setup(t)
	screen := r.connect("screen")
	phone := r.dial("p1", true)
	phone.send("player_start_1p", data{})
	round := phone.room(Playing).Round
	for seq := uint64(1); seq <= 3; seq++ {
		err := phone.WriteJSON(packet[any]{Type: "snapshot", Round: round, SnapshotSeq: seq, Data: data{"score": seq}})
		if err != nil {
			t.Fatal(err)
		}
		ack := phone.wait("snapshot_ack")
		var got uint64
		decode(t, ack, &got)
		if got != seq || ack.Round != round || ack.From != "server" {
			t.Fatal(ack)
		}
		m := screen.wait("snapshot")
		if m.SnapshotSeq != 0 || strings.Contains(string(m.Data), "snapshot_seq") {
			t.Fatal("transport metadata leaked into the game")
		}
	}
}

func TestCompressedSnapshotsAndDecodedSizeLimit(t *testing.T) {
	r := setup(t)
	phone := r.dial("p1", true)
	screen, legacy := r.dial("screen", true), r.connect("screen")
	phone.send("player_start_1p", data{})
	phone.room(Playing)
	const prefix = `{"type":"snapshot","data":{"score":17,"board":"`
	const suffix = `"}}`
	board := strings.Repeat("x", maxMessage-len(prefix)-len(suffix))
	packet := prefix + board + suffix
	if err := phone.WriteMessage(websocket.TextMessage, []byte(packet)); err != nil {
		t.Fatal(err)
	}
	for _, client := range []*browser{screen, legacy} {
		var got struct {
			Board string
			Score int
		}
		decode(t, client.wait("snapshot"), &got)
		if got.Board != board || got.Score != 17 {
			t.Fatal("truncated snapshot")
		}
	}
	// The compressed payload is tiny. The inflated message, including
	// trailing whitespace, crosses the limit by exactly one byte.
	if err := phone.WriteMessage(websocket.TextMessage, []byte(packet+" ")); err != nil {
		t.Fatal(err)
	}
	phone.SetReadDeadline(time.Now().Add(2 * time.Second))
	for {
		if _, _, err := phone.ReadMessage(); err != nil {
			if !websocket.IsCloseError(err, websocket.CloseMessageTooBig) {
				t.Fatal(err)
			}
			break
		}
	}
}

func TestAccessAndTakeover(t *testing.T) {
	r := setup(t, func(c *config.Config) { c.HTTP.P1Key = "first"; c.HTTP.P2Key = "second"; c.HTTP.AdminPIN = "demo" })
	for _, role := range []string{"p1", "p2&key=first", "admin&pin=wrong", "unknown"} {
		ws, resp, err := (&websocket.Dialer{Proxy: nil}).Dial(r.url+role, nil)
		if err == nil {
			ws.Close()
			t.Fatal("accepted", role)
		}
		if resp == nil || resp.StatusCode != 403 {
			t.Fatal(err)
		}
		resp.Body.Close()
	}
	a := r.connect("admin&pin=demo")
	a.send("admin_cmd", data{"action": "mock_vdj", "track": data{"title": "live", "bpm": "125.5"}})
	a.wait("ack")
	p := r.connect("p1&key=first")
	p.send("player_start_1p", data{})
	first := p.room(Playing)
	p.send("snapshot", data{"score": 42})
	s := r.connect("screen")
	if snap := s.wait("snapshot"); snap.From != "p1" || !strings.Contains(string(snap.Data), "42") {
		t.Fatal(snap)
	}
	replacement := r.connect("p1&key=first")
	if replacement.initial.Seed != first.Seed || replacement.initial.Round != first.Round || replacement.initial.Phase != Playing {
		t.Fatal(replacement.initial)
	}
	if snap := replacement.wait("snapshot"); snap.From != "p1" {
		t.Fatal(snap)
	}
	p.SetReadDeadline(time.Now().Add(time.Second))
	for {
		_, _, err := p.ReadMessage()
		if err != nil {
			if !websocket.IsCloseError(err, 4001) {
				t.Fatal(err)
			}
			break
		}
	}
	replacement.send("game_event", data{"kind": "finish", "score": 45})
	if got := a.room(Result); got.Outcome.Players["p1"].Score != 45 {
		t.Fatal(got)
	}
}
func TestOBSConditionalRefreshManualAndLayoutDedup(t *testing.T) {
	r := setup(t)
	a := r.connect("admin")
	up := obs.Status{Connected: true, FilterAvailable: true, BrowserRevision: 1}
	r.OnOBS(up)
	read(t, r.controls.refresh)
	r.OnOBS(obs.Status{Connected: true, BrowserRevision: 1, Synced: true})
	quiet(t, r.controls.refresh)
	r.OnOBS(obs.Status{})
	r.OnOBS(up)
	read(t, r.controls.refresh)
	s := r.connect("screen")
	r.OnOBS(obs.Status{})
	r.OnOBS(up)
	quiet(t, r.controls.refresh)
	a.cmd("refresh_obs_screen")
	read(t, r.controls.refresh)
	l := obs.VjLayout{X: 5, Y: 40, W: 1000, H: 780, Visible: true, Fit: "outer", Dim: .2}
	s.send("vj_layout", l)
	s.send("vj_layout", l)
	if got := read(t, r.layouts); got != l {
		t.Fatal(got)
	}
	var echo obs.VjLayout
	decode(t, a.wait("vj_layout"), &echo)
	if echo != l {
		t.Fatal(echo)
	}
	quiet(t, r.layouts)
	a.cmd("standby")
	if got := read(t, r.layouts); got != obs.Full() {
		t.Fatal(got)
	}
}
func TestOBSRefreshWaitsForDiscoveryAndIgnoresLegacyName(t *testing.T) {
	r := setup(t, func(c *config.Config) { c.OBS.ScreenSourceName = "" })
	r.OnOBS(obs.Status{Connected: true})
	quiet(t, r.controls.refresh)
	r.OnOBS(obs.Status{Connected: true, BrowserRevision: 1})
	read(t, r.controls.refresh)
	r.OnOBS(obs.Status{Connected: true, BrowserRevision: 2})
	read(t, r.controls.refresh)
	disabled := setup(t, func(c *config.Config) { c.OBS.AutoRefreshScreen = false })
	disabled.OnOBS(obs.Status{Connected: true, BrowserRevision: 1})
	quiet(t, disabled.controls.refresh)
}
func TestAutoDemoIsScreenOnlyStandby(t *testing.T) {
	r := setup(t)
	a := r.connect("admin")
	on := data{"action": "auto_demo", "enabled": true}
	// A legacy manifest is still playable but cannot enter AUTO.
	a.send("admin_cmd", on)
	a.wait("error")
	a.solo()
	a.send("admin_cmd", data{"action": "auto_demo", "game_id": "diag_arcade", "enabled": true})
	a.wait("error")
	a.send("admin_cmd", on)
	a.wait("ack")
	s := r.connect("screen")
	if st := s.initial; !st.AutoDemo || st.Phase != Standby || st.Round != 0 || len(st.Active) != 0 || st.Started != 0 {
		t.Fatal(st)
	}
	layout := obs.VjLayout{X: 600, W: 1320, H: 1080, Visible: true, Fit: "outer"}
	s.send("vj_layout", layout)
	if read(t, r.layouts) != layout {
		t.Fatal("demo did not apply VJ slot")
	}
	p := r.connect("p2")
	p.send("admin_cmd", data{"action": "auto_demo", "enabled": false})
	p.send("game_event", data{"kind": "finish", "score": 999})
	s.send("game_event", data{"kind": "finish", "score": 999})
	quiet(t, r.scripts)
	if st := r.connect("admin").initial; !st.AutoDemo || st.Outcome != nil || len(st.Records) != 0 {
		t.Fatal(st)
	}
	a.cmd("auto_demo")
	if read(t, r.layouts) != obs.Full() {
		t.Fatal("stopping AUTO did not restore fullscreen")
	}
	a.send("admin_cmd", on)
	a.wait("ack")
	p.send("player_start_1p", data{})
	if st := s.room(Playing); st.AutoDemo || st.Round != 1 || !slices.Equal(st.Active, []string{"p2"}) {
		t.Fatal(st)
	}
	a.send("admin_cmd", on)
	a.wait("error")
	p.send("game_event", data{"kind": "finish", "score": 10})
	if st := s.room(Result); st.AutoDemo || st.Records["solo"].Score != 10 {
		t.Fatal(st)
	}
	a.send("admin_cmd", on)
	a.wait("error")
	a.cmd("standby")
	a.send("admin_cmd", on)
	a.wait("ack")
	a.cmd("standby")
	if st := r.connect("screen").initial; st.AutoDemo || st.Phase != Standby || st.Round != 1 {
		t.Fatal(st)
	}
}

func TestPureSoloIgnoresOtherPhoneAndPersistsRecord(t *testing.T) {
	r := setup(t, func(c *config.Config) { c.Room.OfflineMS = 400; c.Room.ResultMS = 400 })
	a := r.connect("admin")
	a.solo()
	a.send("admin_cmd", data{"action": "start_2p"})
	a.wait("error")
	p, q := r.connect("p1"), r.connect("p2")
	p.send("player_start_1p", data{})
	if s := p.room(Playing); s.Mode != "1p" || !slices.Equal(s.Active, []string{"p1"}) {
		t.Fatal(s)
	}
	q.room(Playing)
	q.send("snapshot", data{"score": 999})
	for _, kind := range []string{"attack", "claim_seq", "finish"} {
		q.send("game_event", data{"kind": kind, "score": 999, "seq": 0})
	}
	q.Close()
	for i := 0; i < 6; i++ {
		p.send("heartbeat", data{})
		time.Sleep(90 * time.Millisecond)
	}
	r.mu.Lock()
	ok := !r.room.Online["p2"] && r.room.Phase == Playing && r.room.Seq == 0 && len(r.finished) == 0 && len(r.snapshots) == 0
	r.mu.Unlock()
	if !ok {
		t.Fatal("inactive player changed match")
	}
	p.send("game_event", data{"kind": "finish", "score": 50, "survived_ms": 800, "reason": "time"})
	res := p.room(Result)
	if !res.Outcome.NewRecord || res.Outcome.Draw != nil || res.Outcome.Winner != "" {
		t.Fatal(res.Outcome)
	}
	raw, _ := json.Marshal(res.Outcome)
	if strings.Contains(string(raw), "winner") || strings.Contains(string(raw), "draw") {
		t.Fatal(string(raw))
	}
	records, err := store.LoadRecords(filepath.Join(r.dir, "records.json"))
	if err != nil || records["solo"].Score != 50 || records["solo"].Holder != "P1" || records["solo"].Survived != 800 {
		t.Fatal(err, records)
	}
	if read(t, r.scripts) != "local ko" || read(t, r.scripts) != "global record" {
		t.Fatal("hook priority")
	}
	if s := a.room(Standby); s.Active == nil || len(s.Active) > 0 || s.Ready["p1"] || s.Ready["p2"] {
		t.Fatal(s)
	}
	a.cmd("clear_records")
	records, err = store.LoadRecords(filepath.Join(r.dir, "records.json"))
	if err != nil || len(records) != 0 {
		t.Fatal(err, records)
	}
}
func TestP2SoloAndAdminFallback(t *testing.T) {
	r := setup(t)
	a := r.connect("admin")
	a.solo()
	q := r.connect("p2")
	q.send("player_start_1p", data{})
	if s := q.room(Playing); !slices.Equal(s.Active, []string{"p2"}) {
		t.Fatal(s)
	}
	a.cmd("standby")
	a.cmd("start_1p")
	if s := q.room(Playing); !slices.Equal(s.Active, []string{"p2"}) {
		t.Fatal(s)
	}
	p := r.connect("p1")
	a.cmd("start_1p")
	if s := p.room(Playing); !slices.Equal(s.Active, []string{"p1"}) {
		t.Fatal(s)
	}
	a.send("admin_cmd", data{"action": "start_1p", "player": "p2"})
	if s := p.room(Playing); !slices.Equal(s.Active, []string{"p2"}) {
		t.Fatal(s)
	}
}
func TestDualCapableStillStartsSoloAndReload(t *testing.T) {
	r := setup(t)
	p, q := r.connect("p1"), r.connect("p2")
	a := r.connect("admin")
	p.send("player_start_1p", data{})
	if s := q.room(Playing); s.Mode != "1p" || !slices.Equal(s.Active, []string{"p1"}) || !s.Online["p2"] || !s.Game.Supports("2p") {
		t.Fatal(s)
	}
	if err := os.Mkdir(filepath.Join(r.dir, "custom/game/incomplete"), 0755); err != nil {
		t.Fatal(err)
	}
	a.send("admin_cmd", data{"action": "reload_games"})
	for _, b := range []*browser{a, p, q} {
		var list games.Catalog
		decode(t, b.wait("games_reloaded"), &list)
		if len(list.Warnings) != 1 || list.Warnings[0].Dir != "incomplete" {
			t.Fatal(list)
		}
	}
	p.send("game_event", data{"kind": "finish", "score": 11})
	q.room(Result)
	q.send("player_start_1p", data{})
	if s := q.room(Playing); s.Round != 2 || !slices.Equal(s.Active, []string{"p2"}) {
		t.Fatal(s)
	}
}
func TestSnapshotQueueRetainsLatestPerPlayerAndEventOrder(t *testing.T) {
	p := &peer{out: make(chan *outbound, 5), pending: make(map[string]*outbound)}
	for i := 0; i < 1000; i++ {
		p.enqueue([]byte{byte(i % 100)}, "p1")
		p.enqueue([]byte{byte(i % 10)}, "p2")
	}
	p.enqueue([]byte("attack"), "")
	p.enqueue([]byte("old"), "p1")
	p.enqueue([]byte("last"), "p1")
	p.enqueue([]byte("result"), "")
	if len(p.out) != 5 {
		t.Fatal(len(p.out))
	}
	for _, want := range []string{string([]byte{99}), string([]byte{9}), "attack", "last", "result"} {
		if got := string(p.take(<-p.out)); got != want {
			t.Fatalf("got %q, want %q", got, want)
		}
	}
	p.enqueue([]byte("new round"), "p1")
	if len(p.out) != 1 {
		t.Fatal("new snapshot merged across result")
	}
}

func TestSoloScoreSubscription(t *testing.T) {
	r := setup(t)
	p, q, s := r.connect("p1"), r.connect("p2&score_only=1"), r.connect("screen&score_only=1")
	p.send("player_start_1p", data{})
	p.room(Playing)
	q.room(Playing)
	s.room(Playing)
	for i, score := range []int{0, 0, 42} {
		p.send("snapshot", data{"score": score, "board": i})
		if !strings.Contains(string(s.wait("snapshot").Data), "board") {
			t.Fatal("screen lost board")
		}
		if i == 1 {
			continue
		}
		var state map[string]int
		decode(t, q.wait("snapshot"), &state)
		if len(state) != 1 || state["score"] != score {
			t.Fatal(state)
		}
	}
	q.Close()
	rejoined := r.connect("p2&score_only=1")
	if got := string(rejoined.wait("snapshot").Data); got != `{"score":42}` {
		t.Fatal(got)
	}
	p.Close()
	back := r.connect("p1&score_only=1")
	if !strings.Contains(string(back.wait("snapshot").Data), "board") {
		t.Fatal("resume lost board")
	}
}

func TestDualReadyAttacksConcurrentClaimsDrawAndWinner(t *testing.T) {
	r := setup(t)
	p, q, s := r.connect("p1"), r.connect("p2"), r.connect("screen")
	p.send("player_ready", data{})
	if ready := q.room(Standby); !ready.Ready["p1"] || ready.Ready["p2"] {
		t.Fatal(ready)
	}
	q.send("player_ready", data{})
	first := p.room(Playing)
	if first.Mode != "2p" || !slices.Equal(first.Active, []string{"p1", "p2"}) || first.Seed != q.room(Playing).Seed {
		t.Fatal(first)
	}
	p.send("snapshot", data{"score": 20, "board": []int{2, 3}})
	p.send("game_event", data{"kind": "attack", "power": 5})
	for _, b := range []*browser{s, q} {
		if m := b.wait("snapshot"); m.From != "p1" || !strings.Contains(string(m.Data), "[2,3]") {
			t.Fatal(m)
		}
		if m := b.wait("game_event"); m.From != "p1" || !strings.Contains(string(m.Data), "attack") {
			t.Fatal(m)
		}
	}
	var wg sync.WaitGroup
	for _, b := range []*browser{p, q} {
		wg.Add(1)
		go func(b *browser) {
			defer wg.Done()
			for i := 0; i < 20; i++ {
				if err := b.WriteJSON(data{"type": "game_event", "data": data{"kind": "claim_seq", "seq": 0}}); err != nil {
					t.Error(err)
					return
				}
			}
		}(b)
	}
	wg.Wait()
	var spawn struct {
		Kind string
		Seq  int
		X, Y float64
	}
	decode(t, s.wait("game_event"), &spawn)
	if spawn.Kind != "seq_spawn" || spawn.Seq != 1 || spawn.X < 0 || spawn.X >= 1 || spawn.Y < 0 || spawn.Y >= 1 {
		t.Fatal(spawn)
	}
	p.send("game_event", data{"kind": "finish", "score": 20})
	time.Sleep(65 * time.Millisecond)
	q.send("game_event", data{"kind": "finish", "score": 30})
	if m := s.next(); m.Type != "room_state" {
		t.Fatalf("duplicate spawn: %s", m.Data)
	} else {
		var res RoomState
		decode(t, m, &res)
		if res.Phase != Result || res.Seq != 1 || res.Outcome.Draw == nil || !*res.Outcome.Draw || res.Outcome.Winner != "" {
			t.Fatal(res)
		}
	}
	a := r.connect("admin")
	a.cmd("start_2p")
	if state := s.room(Playing); state.Seq != 0 || state.Round != 2 {
		t.Fatal(state)
	}
	q.send("snapshot", data{"score": 77})
	s.wait("snapshot")
	start := time.Now()
	p.send("game_event", data{"kind": "finish", "score": 90})
	out := s.room(Result).Outcome
	if time.Since(start) < 200*time.Millisecond || out.Draw == nil || *out.Draw || out.Winner != "p2" || out.Players["p2"].Score != 77 {
		t.Fatal(out)
	}
}
func TestIdleAndDisconnectedPlayersKeepTheRound(t *testing.T) {
	for _, disconnect := range []bool{false, true} {
		r := setup(t, func(c *config.Config) { c.Room.OfflineMS = 200 })
		p, s := r.connect("p1&page=phone"), r.connect("screen")
		p.send("player_start_1p", data{})
		first := p.room(Playing)
		p.send("snapshot", data{"score": 3})
		s.wait("snapshot")
		if disconnect {
			p.Close()
		}
		time.Sleep(500 * time.Millisecond)
		quiet(t, r.controls.scripts)
		back := r.connect("p1&page=phone&resume=1")
		if back.initial.Phase != Playing || back.initial.Round != first.Round ||
			back.initial.Seed != first.Seed || back.initial.Outcome != nil {
			t.Fatal(back.initial)
		}
		var state Finish
		decode(t, back.wait("snapshot"), &state)
		if state.Score != 3 {
			t.Fatal(state)
		}
		back.send("game_event", data{"kind": "finish", "score": 6})
		if s.room(Result).Outcome.Players["p1"].Score != 6 {
			t.Fatal("could not finish after resuming")
		}
	}
}

func TestFreshServerAllowsReconnectToUnclaimedSlot(t *testing.T) {
	r := setup(t)
	phone := r.connect("p1&page=returning&resume=1")
	if !phone.initial.Online["p1"] {
		t.Fatal("unclaimed slot did not come online")
	}
	phone.send("player_start_1p", data{})
	phone.room(Playing)
}

func TestOldReconnectCannotReclaimSlot(t *testing.T) {
	r := setup(t)
	screen, old := r.connect("screen"), r.connect("p1&page=old")
	old.send("player_start_1p", data{})
	old.room(Playing)
	old.send("snapshot", data{"score": 42})
	screen.wait("snapshot")
	old.Close() // offline before the new device connected, missed the close code
	newer := r.connect("p1&page=new")
	reject := func(role string) {
		t.Helper()
		ws, _, err := (&websocket.Dialer{Proxy: nil}).Dial(r.url+role, nil)
		if err != nil {
			t.Fatal(err)
		}
		defer ws.Close()
		ws.SetReadDeadline(time.Now().Add(time.Second))
		if _, _, err := ws.ReadMessage(); !websocket.IsCloseError(err, 4001) {
			t.Fatalf("stale page %s: %v", role, err)
		}
	}
	reject("p1&page=old&resume=1")
	reject("p1")
	newer.send("snapshot", data{"score": 55})
	var latest Finish
	decode(t, screen.wait("snapshot"), &latest)
	if latest.Score != 55 {
		t.Fatal(latest)
	}
	newer.Close()
	reject("p1&page=old&resume=1")
	back := r.connect("p1&page=new&resume=1")
	decode(t, back.wait("snapshot"), &latest)
	if latest.Score != 55 {
		t.Fatal(latest)
	}
	refreshed := r.connect("p1&page=refresh")
	refreshed.send("game_event", data{"kind": "finish", "score": 70})
	if screen.room(Result).Outcome.Players["p1"].Score != 70 {
		t.Fatal("manual refresh should take control")
	}
}

func TestDuoDoesNotAwardIdleWin(t *testing.T) {
	r := setup(t, func(c *config.Config) { c.Room.OfflineMS = 200 })
	admin := r.connect("admin")
	p, q := r.connect("p1&page=one"), r.connect("p2&page=two")
	admin.cmd("start_2p")
	first := p.room(Playing)
	q.Close()
	time.Sleep(500 * time.Millisecond)
	quiet(t, r.controls.scripts)
	q = r.connect("p2&page=two&resume=1")
	if q.initial.Phase != Playing || q.initial.Round != first.Round || q.initial.Outcome != nil {
		t.Fatal(q.initial)
	}
	admin.cmd("standby")
	q.room(Standby)
}
