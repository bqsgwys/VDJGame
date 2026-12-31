package hub

import (
	"encoding/json"
	"time"
)

// Keep telemetry ephemeral, typed, rate-limited, and visible only to the
// operator. A page cannot claim another player's role or send arbitrary text.
type linkStats struct {
	Probe    uint64  `json:"probe"`
	FPS      uint16  `json:"fps"`
	RTT      *uint32 `json:"rtt"`
	Jitter   uint32  `json:"jitter"`
	Queue    uint16  `json:"queue"`
	Up       uint32  `json:"up"`
	Down     uint32  `json:"down"`
	Lag      *uint32 `json:"lag"`
	Interval uint16  `json:"interval"`
	Skipped  uint32  `json:"skipped"`
	Frames   uint32  `json:"frames"`
	Deltas   uint32  `json:"deltas"`
}

func (h *Hub) report(p *peer, data json.RawMessage, now time.Time) {
	if p.role == "admin" || len(data) > 512 || now.Sub(p.statsAt) < 450*time.Millisecond {
		return
	}
	var stats linkStats
	if json.Unmarshal(data, &stats) != nil {
		return
	}
	p.statsAt = now
	h.send(p, wire("net_echo", "server", stats.Probe, h.room.Round))
	packet := wire("net_stats", p.role, stats, h.room.Round)
	for admin := range h.peers {
		if admin.role == "admin" {
			h.send(admin, packet)
		}
	}
}
