package hub

import (
	"context"
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"path/filepath"
	"sync"
	"time"

	"github.com/gorilla/websocket"
	"vdjarcade/internal/config"
	"vdjarcade/internal/games"
	"vdjarcade/internal/obs"
	"vdjarcade/internal/store"
	"vdjarcade/internal/vdj"
)

type OBS interface {
	ApplyLayout(obs.VjLayout)
	RefreshBrowserSource() error
}
type Sender interface{ SendCommand(string) error }

// Only the hub assigns a sequence. It survives a phone takeover within a
// round, including a switch away from and back to the same recording.
type effectiveTrack struct {
	vdj.Track
	SongSeq uint64 `json:"song_seq"`
}

// A queued snapshot can be replaced until the socket writer takes it.
// Reliable packets form barriers so a later board never overtakes an event.
type outbound struct {
	data   []byte
	slot   string
	frame  *binaryFrame
	urgent bool
}

type peer struct {
	role        string
	ws          *websocket.Conn
	out         chan *outbound
	queueMu     sync.Mutex
	pending     map[string]*outbound
	scoreOnly   bool
	binary      bool
	screenKey   *reference
	uploadRound uint64
	uploadSeq   uint64
	statsAt     time.Time
	scoreRound  uint64
	lastScore   int64
	hasScore    bool
	done        chan struct{}
	once        sync.Once
	last        time.Time
}

func (p *peer) enqueue(data []byte, slot string) {
	p.queue(data, slot, nil)
}

func (p *peer) queue(data []byte, slot string, frame *binaryFrame) {
	p.queueMu.Lock()
	defer p.queueMu.Unlock()
	urgent := frame != nil && frame.raw[3]&2 != 0
	if slot == "" {
		clear(p.pending)
	} else if queued := p.pending[slot]; queued != nil {
		queued.urgent = queued.urgent || urgent
		queued.data, queued.frame = data, frame
		return
	}
	item := &outbound{data: data, slot: slot, frame: frame, urgent: urgent}
	select {
	case p.out <- item:
		if slot != "" {
			p.pending[slot] = item
		}
	default:
		go p.close(1013)
	}
}

func (p *peer) take(item *outbound) []byte {
	if item.slot != "" {
		p.queueMu.Lock()
		if p.pending[item.slot] == item {
			delete(p.pending, item.slot)
		}
		p.queueMu.Unlock()
	}
	if item.frame != nil {
		return p.screenSnapshot(item)
	}
	return item.data
}

func (p *peer) close(code int) {
	p.once.Do(func() {
		close(p.done)
		_ = p.ws.WriteControl(websocket.CloseMessage, websocket.FormatCloseMessage(code, ""), time.Now().Add(50*time.Millisecond))
		p.ws.Close()
	})
}
func (p *peer) write() {
	defer p.close(1001)
	for {
		select {
		case <-p.done:
			return
		case item := <-p.out:
			data := p.take(item)
			p.ws.SetWriteDeadline(time.Now().Add(time.Second))
			// Compress only after coalescing, outside the room lock. Tiny
			// events and score-only messages cost less to send as-is.
			p.ws.EnableWriteCompression(len(data) >= 384)
			kind := websocket.TextMessage
			if item.frame != nil && data[0] == 'V' {
				kind = websocket.BinaryMessage
			}
			if p.ws.WriteMessage(kind, data) != nil {
				return
			}
		}
	}
}

// All room transitions and peer ownership checks are serialized by mu. Socket
// writes run on a bounded queue per peer, never in the state machine.
type Hub struct {
	mu                    sync.Mutex
	cfg                   config.Config
	catalog               *games.Manager
	bridge                Sender
	controller            OBS
	peers                 map[*peer]bool
	players               map[string]*peer
	room                  RoomState
	layout                obs.VjLayout
	status                obs.Status
	show                  store.ShowState
	raw                   vdj.Track
	effective             effectiveTrack
	liveUntil             time.Time
	mock                  bool
	showFile, recordsFile string
	snapshots             map[string]json.RawMessage
	finished              map[string]Finish
	// The last explicit page load owns the slot even while disconnected.
	owners          map[string]string
	drawAt, resetAt time.Time
	closed          bool
}

func New(base string, c config.Config, m *games.Manager, b Sender) (*Hub, error) {
	h := &Hub{cfg: c, catalog: m, bridge: b, peers: map[*peer]bool{}, players: map[string]*peer{},
		owners: map[string]string{},
		layout: obs.Full(), raw: vdj.Track{BPM: 120}, showFile: filepath.Join(base, c.Room.ShowFile), recordsFile: filepath.Join(base, c.Room.RecordsFile)}
	var err error
	h.show, err = store.LoadShow(h.showFile)
	if err != nil {
		return nil, err
	}
	h.updateTrack()
	records, err := store.LoadRecords(h.recordsFile)
	if err != nil {
		return nil, err
	}
	h.room = RoomState{Records: records, PlayerStart: c.Room.AllowPlayerStart, Online: map[string]bool{"p1": false, "p2": false}, HeartbeatMS: min(1500, max(30, c.Room.OfflineMS/3))}
	if len(m.List().Games) == 0 {
		return nil, errors.New("empty game catalog")
	}
	// Start on the featured game when shipped. A standalone binary or a
	// missing external package still falls back to the built-in diagnostic.
	h.room.GameID = "aniso_match"
	h.room.StreamVersion = 1
	h.standby()
	return h, nil
}
func (h *Hub) BindOBS(o OBS) { h.mu.Lock(); h.controller = o; h.mu.Unlock() }
func (h *Hub) OnOBS(status obs.Status) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return
	}
	discovered := status.Connected && status.BrowserRevision != 0 && status.BrowserRevision != h.status.BrowserRevision
	h.status = status
	h.broadcast("obs_status", status)
	if discovered && h.cfg.OBS.AutoRefreshScreen {
		for p := range h.peers {
			if p.role == "screen" {
				return
			}
		}
		h.refresh()
	}
}
func (h *Hub) refresh() {
	controller := h.controller
	if controller == nil {
		return
	}
	go func() {
		if err := controller.RefreshBrowserSource(); err != nil {
			log.Printf("OBS refresh: %v", err)
		}
	}()
}
func (h *Hub) OnTrack(t vdj.Track) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return
	}
	h.mock = false
	h.raw = t
	h.liveUntil = time.Now().Add(3500 * time.Millisecond)
	h.updateTrack()
	h.broadcast("vdj_track", h.track())
}

func (h *Hub) updateTrack() {
	next := h.show.Effective(h.raw)
	old := h.effective
	// Ignore progress, pitch and play/pause. Manual song plates and some
	// senders have no file path. A blank title means local practice.
	differentFile := next.Filepath != "" && old.Filepath != "" && next.Filepath != old.Filepath
	if old.SongSeq == 0 || next.Title != old.Title || next.Title != "" && (next.Artist != old.Artist || differentFile) {
		h.effective.SongSeq++
	}
	h.effective.Track = next
}

func (h *Hub) track() any {
	return map[string]any{"effective_track": h.effective, "raw_track": h.raw, "online": !h.liveUntil.IsZero(), "mock": h.mock}
}
func (h *Hub) send(p *peer, data []byte) {
	p.enqueue(data, "")
}
func (h *Hub) broadcast(kind string, v any) {
	data := wire(kind, "server", v, h.room.Round)
	for p := range h.peers {
		h.send(p, data)
	}
}
func (h *Hub) broadcastRoom() { h.broadcast("room_state", h.room) }
func (h *Hub) fail(p *peer, message string) {
	h.send(p, wire("error", "server", map[string]string{"message": message}, h.room.Round))
}
func (h *Hub) authorized(r *http.Request, role string) bool {
	q := r.URL.Query()
	var want string
	switch role {
	case "screen":
		return true
	case "p1":
		want = h.cfg.HTTP.P1Key
	case "p2":
		want = h.cfg.HTTP.P2Key
	case "admin":
		want = h.cfg.HTTP.AdminPIN
	default:
		return false
	}
	got := q.Get("key")
	if role == "admin" && q.Has("pin") {
		got = q.Get("pin")
	}
	return want == "" || subtle.ConstantTimeCompare([]byte(got), []byte(want)) == 1
}

const maxMessage = 128 << 10

func (h *Hub) ServeWS(w http.ResponseWriter, r *http.Request) {
	role := r.URL.Query().Get("role")
	if !h.authorized(r, role) {
		http.Error(w, "invalid role or access code", http.StatusForbidden)
		return
	}
	upgrader := websocket.Upgrader{HandshakeTimeout: 3 * time.Second, EnableCompression: role != "admin"}
	ws, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	ws.SetReadLimit(maxMessage)
	query := r.URL.Query()
	p := &peer{role: role, ws: ws, out: make(chan *outbound, 96), done: make(chan struct{}), last: time.Now(),
		binary:  query.Get("stream") == "1",
		pending: make(map[string]*outbound, 2), scoreOnly: query.Get("score_only") == "1"}
	if code := h.join(p, query.Get("page"), query.Has("resume")); code != 0 {
		p.close(code)
		return
	}
	defer h.leave(p)
	go p.write()
	var base *reference
	for {
		kind, reader, err := ws.NextReader()
		if err != nil {
			return
		}
		// SetReadLimit counts wire bytes. Enforce the same limit on the
		// inflated JSON, including trailing whitespace, before dispatch.
		body := &io.LimitedReader{R: reader, N: maxMessage + 1}
		if kind == websocket.BinaryMessage && p.binary {
			raw, err := io.ReadAll(body)
			if err != nil || body.N == 0 {
				return
			}
			if p.staleFrame(raw) {
				continue
			}
			msg, ok := unpackSnapshot(raw, base, p.role)
			if !ok {
				p.close(websocket.CloseInvalidFramePayloadData)
				return
			}
			base = msg.frame.key
			h.receive(p, msg)
			continue
		}
		decoder := json.NewDecoder(body)
		var msg Message
		err = decoder.Decode(&msg)
		if err == nil && decoder.Decode(new(json.RawMessage)) != io.EOF {
			return
		}
		if body.N == 0 {
			p.close(websocket.CloseMessageTooBig)
			return
		}
		if err != nil {
			return
		}
		h.receive(p, msg)
	}
}
func (h *Hub) join(p *peer, page string, resume bool) int {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed {
		return 1001
	}
	var initial any = h.room
	if p.role == "p1" || p.role == "p2" {
		// A reconnect that missed the original close frame must never
		// displace a newer phone. Old clients have no page identifier.
		// A restarted server has no previous owner. Once claimed, even a
		// currently disconnected owner is protected against older retries.
		owner, claimed := h.owners[p.role]
		if len(page) > 64 || (resume && (page == "" || claimed && page != owner)) || (page == "" && owner != "") {
			return 4001
		}
		h.owners[p.role] = page
		if old := h.players[p.role]; old != nil {
			delete(h.peers, old)
			go old.close(4001)
		}
		h.players[p.role] = p
		h.room.Online[p.role] = true
		// Include the current player's snapshot before its iframe can start.
		// The usual snapshot messages still serve screens and spectators.
		initial = struct {
			RoomState
			Resume         json.RawMessage `json:"resume_snapshot,omitempty"`
			SnapshotWindow int             `json:"snapshot_window"`
		}{h.room, h.snapshots[p.role], 2}
	}
	h.peers[p] = true
	for _, v := range []struct {
		kind  string
		value any
	}{
		{"room_state", initial}, {"show_state", h.show}, {"vdj_track", h.track()},
		{"obs_status", h.status}, {"vj_layout", h.layout}, {"games_reloaded", h.catalog.List()},
	} {
		h.send(p, wire(v.kind, "server", v.value, h.room.Round))
	}
	for slot, data := range h.snapshots {
		if !h.spectatorScore(p, slot, data) {
			h.send(p, wire("snapshot", slot, data, h.room.Round))
		}
	}
	if h.players[p.role] == p {
		for other := range h.peers {
			if other != p {
				h.send(other, wire("room_state", "server", h.room, h.room.Round))
			}
		}
	}
	return 0
}
func (h *Hub) leave(p *peer) {
	h.mu.Lock()
	if h.peers[p] {
		delete(h.peers, p)
		if h.players[p.role] == p {
			delete(h.players, p.role)
			h.room.Online[p.role] = false
			h.room.Ready[p.role] = false
			if !h.closed {
				h.broadcastRoom()
			}
		}
	}
	h.mu.Unlock()
	p.close(1001)
}
func (h *Hub) receive(p *peer, msg Message) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if h.closed || !h.peers[p] {
		return
	}
	now := time.Now()
	p.last = now
	if msg.Type == "heartbeat" {
		return
	}
	if msg.Round != 0 && msg.Round != h.room.Round {
		return
	}
	if msg.Type == "net_stats" {
		// Round zero is a real standby sample, not a wildcard.
		if msg.Round == h.room.Round {
			h.report(p, msg.Data, now)
		}
		return
	}
	if msg.frame != nil && h.room.Mode != "1p" {
		return
	}
	switch p.role {
	case "admin":
		if msg.Type != "admin_cmd" {
			return
		}
		var cmd command
		if json.Unmarshal(msg.Data, &cmd) == nil {
			h.admin(p, cmd)
		}
	case "screen":
		if msg.Type != "vj_layout" {
			return
		}
		l := obs.Full()
		if json.Unmarshal(msg.Data, &l) == nil {
			h.apply(l.Clamp())
		}
	case "p1", "p2":
		h.player(p, msg, now)
	}
}
func (h *Hub) apply(l obs.VjLayout) {
	if l == h.layout {
		return
	}
	h.layout = l
	if h.controller != nil {
		h.controller.ApplyLayout(l)
	}
	h.broadcast("vj_layout", l)
}
func (h *Hub) Run(ctx context.Context) {
	tick := time.NewTicker(25 * time.Millisecond)
	defer tick.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-tick.C:
			h.mu.Lock()
			if !h.closed {
				h.tick(now)
			}
			h.mu.Unlock()
		}
	}
}
func (h *Hub) tick(now time.Time) {
	if !h.liveUntil.IsZero() && now.After(h.liveUntil) {
		h.liveUntil = time.Time{}
		h.broadcast("vdj_track", h.track())
	}
	timeout := time.Duration(h.cfg.Room.OfflineMS) * time.Millisecond
	for p := range h.peers {
		expiry := timeout
		if p.role == "screen" || p.role == "admin" {
			expiry = max(6*time.Second, timeout)
		}
		if now.Sub(p.last) > expiry {
			go p.close(4000)
		}
	}
	if h.room.Phase == Playing {
		// Only a real finish event starts the two-player draw window.
		if !h.drawAt.IsZero() && !now.Before(h.drawAt) {
			h.settle(false, now)
		}
	} else if h.room.Phase == Result && !now.Before(h.resetAt) {
		h.standby()
	}
}

// Close also flushes the initial defaults when a session made no edits.
func (h *Hub) Close() {
	h.mu.Lock()
	if h.closed {
		h.mu.Unlock()
		return
	}
	h.closed = true
	for p := range h.peers {
		go p.close(1001)
	}
	err := errors.Join(store.Save(h.showFile, h.show), store.Save(h.recordsFile, h.room.Records))
	h.mu.Unlock()
	if err != nil {
		log.Printf("保存失败: %v", err)
	}
}
