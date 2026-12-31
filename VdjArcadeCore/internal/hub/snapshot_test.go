package hub

import (
	"encoding/binary"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
)

func frameBytes(flags byte, round, seq, key, size uint32, body []byte) []byte {
	raw := make([]byte, snapshotHeader)
	copy(raw, "VA\x01")
	raw[3] = flags
	for i, v := range []uint32{round, seq, key, size} {
		binary.LittleEndian.PutUint32(raw[4+i*4:], v)
	}
	return append(raw, body...)
}

func TestBinaryRecoveryAndLateScreens(t *testing.T) {
	r := setup(t)
	player, screen, legacy := r.dial("p2&stream=1", true), r.connect("screen&stream=1"), r.connect("screen")
	player.send("player_start_1p", data{})
	round := uint32(player.room(Playing).Round)
	screen.room(Playing)
	legacy.room(Playing)
	key := []byte(`{"score":1}`)
	send := func(raw []byte) {
		t.Helper()
		if err := player.WriteMessage(websocket.BinaryMessage, raw); err != nil {
			t.Fatal(err)
		}
		player.wait("snapshot_ack")
	}
	checkFrame := func(flags byte) {
		t.Helper()
		screen.SetReadDeadline(time.Now().Add(2 * time.Second))
		typ, raw, err := screen.ReadMessage()
		if err != nil || typ != websocket.BinaryMessage || len(raw) <= snapshotHeader || raw[3] != flags {
			t.Fatal("missing P2 binary frame", err)
		}
	}
	send(frameBytes(0, round, 1, 1, 11, key))
	checkFrame(4)
	if string(legacy.wait("snapshot").Data) != string(key) {
		t.Fatal("legacy key")
	}
	late := r.connect("screen&stream=1")
	late.wait("snapshot")
	// Skip a sequence. This patch depends on the key alone.
	send(frameBytes(3, round, 3, 1, 11, []byte{137, 0, 0, 2, '7', '}'}))
	checkFrame(7)
	for _, c := range []*browser{legacy, late} {
		m := c.wait("snapshot")
		if m.From != "p2" || string(m.Data) != `{"score":7}` {
			t.Fatal("missing full state", m)
		}
	}
	replacement := r.connect("p2")
	if string(replacement.wait("snapshot").Data) != `{"score":7}` {
		t.Fatal("takeover did not retain the decoded board")
	}
}

func TestRejectInvalidBinarySnapshots(t *testing.T) {
	base := &reference{round: 9, seq: 1, data: []byte("{}")}
	for _, raw := range [][]byte{
		{}, frameBytes(4, 9, 1, 1, 2, []byte("{}")),
		frameBytes(0, 9, 1, 1, 2, []byte("[]")),
		frameBytes(1, 10, 2, 1, 2, []byte{130, 0, 0}),
		frameBytes(1, 9, 2, 1, 2, []byte{130, 1, 0}),
		frameBytes(1, 9, 2, 1, 2, []byte{130, 0}),
		frameBytes(1, 9, 2, 1, 2, []byte{0}),
		frameBytes(1, 9, 2, 1, 2, []byte{5, 1, 1}),
		frameBytes(1, 9, 2, 1, 65536, []byte{130, 0, 0}),
		frameBytes(1, 9, 2, 1, 2, []byte{130, 0, 0, 1, 1}),
	} {
		if _, ok := unpackSnapshot(raw, base, "p1"); ok {
			t.Fatal("accepted malformed frame", raw)
		}
	}
}

func TestScreenSkipsSupersededKeys(t *testing.T) {
	p := &peer{out: make(chan *outbound, 4), pending: make(map[string]*outbound)}
	key := &reference{round: 9, seq: 1, data: []byte(`{"score":1}`)}
	enqueue := func(k *reference, delta byte, board string) {
		p.queue([]byte(board), "p1", &binaryFrame{raw: []byte{'V', 'A', 1, delta}, key: k})
	}
	for i := 0; i < 300; i++ {
		enqueue(key, 0, string(key.data))
	}
	enqueue(key, 1, `{"score":7}`)
	p.enqueue([]byte("event"), "")
	enqueue(key, 0, string(key.data))
	if len(p.out) != 3 {
		t.Fatal("obsolete frames queued", len(p.out))
	}
	var m Message
	if json.Unmarshal(p.take(<-p.out), &m) != nil || m.Round != 9 || m.From != "p1" || string(m.Data) != `{"score":7}` {
		t.Fatal("missing key did not fall back to the newest board", m)
	}
	if string(p.take(<-p.out)) != "event" || p.take(<-p.out)[0] != 'V' {
		t.Fatal("event reordered")
	}
	enqueue(key, 1, `{"score":8}`)
	if p.take(<-p.out)[0] != 'V' {
		t.Fatal("delta did not resume")
	}
	other := *key
	enqueue(&other, 1, `{"score":9}`)
	if p.take(<-p.out)[0] != '{' {
		t.Fatal("reused sequence from a different phone")
	}
}

func TestMetricsOnlyReachAdmin(t *testing.T) {
	r := setup(t)
	admin, phone, screen := r.connect("admin"), r.connect("p1"), r.connect("screen")
	phone.send("net_stats", data{"fps": 60, "probe": 123, "extra": "ignored"})
	phone.wait("net_echo")
	m := admin.wait("net_stats")
	var stats linkStats
	if m.From != "p1" || json.Unmarshal(m.Data, &stats) != nil || stats.FPS != 60 || strings.Contains(string(m.Data), "ignored") {
		t.Fatal("bad report", m)
	}
	phone.send("player_start_1p", data{})
	if m := screen.next(); m.Type != "room_state" {
		t.Fatal("report leaked to screen", m.Type)
	}
}
