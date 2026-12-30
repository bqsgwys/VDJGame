package hub

import (
	"encoding/json"
	"time"

	"vdjarcade/internal/games"
	"vdjarcade/internal/store"
)

const (
	Standby = "STANDBY"
	Playing = "PLAYING"
	Result  = "RESULT"
)

type Message struct {
	Type  string          `json:"type"`
	From  string          `json:"from"`
	TS    int64           `json:"ts"`
	Data  json.RawMessage `json:"data"`
	Round uint64          `json:"round,omitempty"`
}

func wire(kind, from string, value any, round uint64) []byte {
	data, _ := json.Marshal(value)
	packet, _ := json.Marshal(Message{kind, from, time.Now().UnixMilli(), data, round})
	return packet
}

type Finish struct {
	Score    int64  `json:"score"`
	Survived int64  `json:"survived_ms"`
	Reason   string `json:"reason"`
}
type Outcome struct {
	Players   map[string]Finish `json:"players"`
	Winner    string            `json:"winner,omitempty"`
	Draw      *bool             `json:"draw,omitempty"`
	NewRecord bool              `json:"new_record"`
}
type RoomState struct {
	Phase       string          `json:"phase"`
	AutoDemo    bool            `json:"auto_demo,omitempty"`
	GameID      string          `json:"game_id"`
	Game        games.Game      `json:"game"`
	Mode        string          `json:"mode"`
	Seed        uint32          `json:"seed"`
	Round       uint64          `json:"round"`
	Started     int64           `json:"started_at"`
	Active      []string        `json:"active_players"`
	Ready       map[string]bool `json:"ready"`
	Online      map[string]bool `json:"online"`
	Seq         int64           `json:"claim_seq"`
	Target      map[string]any  `json:"target,omitempty"`
	Records     store.Records   `json:"records"`
	Outcome     *Outcome        `json:"result,omitempty"`
	PlayerStart bool            `json:"allow_player_start"`
	HeartbeatMS int             `json:"heartbeat_ms"`
}
type command struct {
	Action  string          `json:"action"`
	GameID  string          `json:"game_id"`
	Mode    string          `json:"mode"`
	Player  string          `json:"player"`
	Show    json.RawMessage `json:"show_state"`
	Track   store.Override  `json:"track"`
	Cmd     string          `json:"cmd"`
	Enabled bool            `json:"enabled"`
}
