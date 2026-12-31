package hub

import (
	"encoding/json"
	"log"
	"math/rand/v2"
	"slices"
	"strings"
	"time"

	"vdjarcade/internal/obs"
	"vdjarcade/internal/store"
	"vdjarcade/internal/vdj"
)

func (h *Hub) standby() {
	g, ok := h.catalog.Get(h.room.GameID)
	if !ok {
		g, ok = h.catalog.Get("diag_arcade")
	}
	if !ok {
		g = h.catalog.List().Games[0]
	}
	h.room.GameID = g.ID
	h.room.Game = g
	h.room.Phase = Standby
	h.room.AutoDemo = false
	h.room.Mode = ""
	h.room.Seed = 0
	h.room.Started = 0
	h.room.Active = []string{}
	h.room.Ready = map[string]bool{"p1": false, "p2": false}
	h.room.Outcome = nil
	h.room.Seq = 0
	h.room.Target = nil
	h.snapshots = nil
	h.finished = nil
	h.drawAt = time.Time{}
	h.resetAt = time.Time{}
	h.apply(obs.Full())
	h.broadcastRoom()
}

func (h *Hub) start(p *peer, mode, slot string) {
	game, ok := h.catalog.Get(h.room.GameID)
	if !ok || !game.Supports(mode) {
		h.fail(p, "当前游戏不支持该模式")
		return
	}
	players := []string{"p1", "p2"}
	if mode == "1p" {
		if slot == "" {
			slot = "p1"
			if h.players["p1"] == nil && h.players["p2"] != nil {
				slot = "p2"
			}
		}
		if slot != "p1" && slot != "p2" {
			h.fail(p, "无效玩家")
			return
		}
		players = []string{slot}
	}
	now := time.Now()
	h.room.Game = game
	h.room.Round++
	h.room.Active = players
	h.room.Mode = mode
	h.room.Phase = Playing
	h.room.AutoDemo = false
	h.room.Seed = rand.Uint32()
	h.room.Started = now.UnixMilli()
	h.room.Seq = 0
	h.room.Target = nil
	h.room.Ready = map[string]bool{"p1": false, "p2": false}
	h.room.Outcome = nil
	h.drawAt = time.Time{}
	h.resetAt = time.Time{}
	h.snapshots = map[string]json.RawMessage{}
	h.finished = map[string]Finish{}
	h.broadcastRoom()
}
func (h *Hub) player(p *peer, msg Message, now time.Time) {
	slot := p.role
	if h.room.Phase != Playing {
		if !h.room.PlayerStart {
			return
		}
		switch msg.Type {
		case "player_start_1p":
			h.start(p, "1p", slot)
		case "player_ready":
			if !h.room.Game.Supports("2p") {
				return
			}
			h.room.Ready[slot] = !h.room.Ready[slot]
			if h.room.Ready["p1"] && h.room.Ready["p2"] && h.room.Online["p1"] && h.room.Online["p2"] {
				h.start(p, "2p", "")
			} else {
				h.broadcastRoom()
			}
		}
		return
	}
	if !slices.Contains(h.room.Active, slot) {
		return
	}
	if _, done := h.finished[slot]; done {
		return
	}
	if !h.drawAt.IsZero() && !now.Before(h.drawAt) {
		h.settle(false, now)
		return
	}
	switch msg.Type {
	case "snapshot":
		if len(msg.Data) == 0 || msg.Data[0] != '{' || p.staleSnapshot(h.room.Round, msg.SnapshotSeq) {
			return
		}
		h.snapshots[slot] = msg.Data
		// Solo phones can pace uploads against actual delivery, including
		// bytes already handed to the OS. Never expose the sequence to games.
		if h.room.Mode == "1p" && msg.SnapshotSeq != 0 {
			p.uploadRound, p.uploadSeq = h.room.Round, msg.SnapshotSeq
			h.send(p, wire("snapshot_ack", "server", msg.SnapshotSeq, h.room.Round))
		}
		// An idle phone can display the active player's score, but cannot write.
		h.relay(p, msg)
	case "game_event":
		var evt struct {
			Kind string `json:"kind"`
			Seq  *int64 `json:"seq"`
			Finish
		}
		if json.Unmarshal(msg.Data, &evt) != nil {
			return
		}
		switch evt.Kind {
		case "attack":
			if h.room.Mode == "2p" {
				h.relay(p, msg)
			}
		case "claim_seq":
			if evt.Seq == nil || *evt.Seq != h.room.Seq {
				return
			}
			h.room.Seq++
			h.room.Target = map[string]any{"kind": "seq_spawn", "seq": h.room.Seq, "x": rand.Float64(), "y": rand.Float64(), "from": slot}
			h.broadcast("game_event", h.room.Target)
		case "finish":
			if evt.Survived < 0 || len(evt.Reason) > 256 {
				return
			}
			h.finish(slot, evt.Finish, now)
		}
	}
}

// New lobby clients only display the active solo player's score. Older
// clients, screens and both competitors still receive full snapshots.
func (h *Hub) spectatorScore(p *peer, slot string, data json.RawMessage) bool {
	if !p.scoreOnly || h.room.Mode != "1p" || p.role == slot || (p.role != "p1" && p.role != "p2") {
		return false
	}
	var state struct {
		Score int64 `json:"score"`
	}
	if json.Unmarshal(data, &state) != nil {
		return false
	}
	if !p.hasScore || p.scoreRound != h.room.Round || state.Score != p.lastScore {
		p.hasScore, p.scoreRound, p.lastScore = true, h.room.Round, state.Score
		p.enqueue(wire("snapshot", slot, state, h.room.Round), slot)
	}
	return true
}

func (h *Hub) relay(p *peer, msg Message) {
	kind, data := msg.Type, msg.Data
	var packet []byte
	for other := range h.peers {
		if other != p && (other.role == "screen" || other.role == "p1" || other.role == "p2") {
			if msg.frame != nil && other.binary && other.role == "screen" {
				other.queue(data, p.role, msg.frame)
				continue
			}
			if kind == "snapshot" && h.spectatorScore(other, p.role, data) {
				continue
			}
			if packet == nil {
				packet = wire(kind, p.role, data, h.room.Round)
			}
			if kind == "snapshot" {
				other.enqueue(packet, p.role)
			} else {
				h.send(other, packet)
			}
		}
	}
}
func (h *Hub) lastScore(slot string) Finish {
	var f Finish
	_ = json.Unmarshal(h.snapshots[slot], &f)
	return f
}
func (h *Hub) hook(local, global string) {
	if strings.TrimSpace(local) == "" {
		local = global
	}
	if h.bridge != nil && local != "" {
		if err := h.bridge.SendCommand(local); err != nil {
			log.Print("VDJ hook failed: ", err)
		}
	}
}
func (h *Hub) finish(slot string, f Finish, now time.Time) {
	h.finished[slot] = f
	h.hook(h.room.Game.Hooks.OnKO, h.cfg.VDJ.OnKO)
	if h.room.Mode == "1p" {
		h.settle(false, now)
		return
	}
	if len(h.finished) == 2 {
		h.settle(true, now)
		return
	}
	h.drawAt = now.Add(time.Duration(h.cfg.Room.DrawMS) * time.Millisecond)
}
func (h *Hub) settle(draw bool, now time.Time) {
	result := &Outcome{Players: h.finished}
	if h.room.Mode == "1p" {
		slot := h.room.Active[0]
		f := h.finished[slot]
		if f.Reason != "offline" && h.room.Records.Submit(h.room.GameID, slot, f.Score, f.Survived) {
			result.NewRecord = true
			if err := store.Save(h.recordsFile, h.room.Records); err != nil {
				log.Printf("records: %v", err)
			}
			h.hook(h.room.Game.Hooks.OnRecord, h.cfg.VDJ.OnRecord)
		}
	} else {
		result.Draw = &draw
		for _, slot := range h.room.Active {
			if _, ko := h.finished[slot]; !ko {
				result.Winner = slot
				result.Players[slot] = h.lastScore(slot)
			}
		}
	}
	h.room.Outcome = result
	h.room.Phase = Result
	h.drawAt = time.Time{}
	h.resetAt = now.Add(time.Duration(h.cfg.Room.ResultMS) * time.Millisecond)
	h.broadcastRoom()
}
func (h *Hub) admin(p *peer, c command) {
	switch c.Action {
	case "select_game":
		if _, ok := h.catalog.Get(c.GameID); !ok {
			h.fail(p, "找不到游戏")
			return
		}
		h.room.GameID = c.GameID
		h.standby()
	case "start", "start_1p", "start_2p":
		if c.Action != "start" {
			c.Mode = strings.TrimPrefix(c.Action, "start_")
		}
		h.start(p, c.Mode, c.Player)
	case "standby":
		h.standby()
	case "auto_demo":
		// An idle screen may demonstrate a game without creating a round,
		// claiming a phone or changing the players' ready flags.
		if h.room.Phase != Standby || (c.GameID != "" && c.GameID != h.room.GameID) {
			h.fail(p, "请在当前游戏待机时操作 AUTO")
			return
		}
		if c.Enabled && !h.room.Game.SupportsAuto {
			h.fail(p, "当前游戏不支持 AUTO 演示")
			return
		}
		if h.room.AutoDemo != c.Enabled {
			h.room.AutoDemo = c.Enabled
			if !c.Enabled {
				h.apply(obs.Full())
			}
			h.broadcastRoom()
		}
	case "clear_records":
		if err := store.Save(h.recordsFile, store.Records{}); err != nil {
			h.fail(p, "无法保存纪录")
			return
		}
		h.room.Records = store.Records{}
		h.broadcastRoom()
	case "reload_games":
		go func() {
			cat := h.catalog.Reload()
			h.mu.Lock()
			defer h.mu.Unlock()
			if h.closed {
				return
			}
			h.broadcast("games_reloaded", cat)
			if h.room.Phase == Standby {
				h.standby()
			}
		}()
	case "update_show", "debug_vj_preview":
		show := h.show
		if c.Action == "debug_vj_preview" {
			show.Preview = c.Enabled
		} else {
			show.Lineup = slices.Clone(h.show.Lineup)
			if json.Unmarshal(c.Show, &show) != nil || len(show.Lineup) > 100 {
				h.fail(p, "演出信息无效")
				return
			}
			if show.Lineup == nil {
				show.Lineup = []store.DJ{}
			}
		}
		if err := store.Save(h.showFile, show); err != nil {
			h.fail(p, "无法写出演出信息")
			return
		}
		h.show = show
		h.updateTrack()
		h.broadcast("show_state", show)
		h.broadcast("vdj_track", h.track())
	case "mock_vdj":
		h.raw = vdj.Track{Title: c.Track.Title, Artist: c.Track.Artist, BPM: vdj.BPM(c.Track.BPM), Deck: "mock", Playing: true, Timestamp: time.Now().UnixMilli()}
		h.mock = true
		h.liveUntil = time.Time{}
		h.updateTrack()
		h.broadcast("vdj_track", h.track())
	case "send_vdj":
		if h.bridge == nil || h.bridge.SendCommand(c.Cmd) != nil {
			h.fail(p, "VDJScript 未发出，请检查长度和目标端口")
			return
		}
	case "refresh_obs_screen":
		h.refresh()
	default:
		h.fail(p, "未知操作")
		return
	}
	h.send(p, wire("ack", "server", map[string]string{"action": c.Action}, h.room.Round))
}
