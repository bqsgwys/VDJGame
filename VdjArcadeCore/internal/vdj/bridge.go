package vdj

import (
	"encoding/json"
	"errors"
	"math"
	"net"
	"strconv"
	"strings"
	"unicode/utf8"

	"vdjarcade/internal/config"
)

type Track struct {
	Deck      string  `json:"deck"`
	Playing   bool    `json:"playing"`
	Position  float64 `json:"position"`
	Title     string  `json:"title"`
	Artist    string  `json:"artist"`
	BPM       float64 `json:"bpm"`
	Elapsed   string  `json:"elapsed"`
	Remain    string  `json:"remain"`
	Filepath  string  `json:"filepath"`
	Timestamp int64   `json:"ts_ms"`
}

func BPM(value string) float64 {
	n, err := strconv.ParseFloat(strings.TrimSpace(value), 64)
	if err != nil || n <= 0 || math.IsNaN(n) || math.IsInf(n, 0) {
		return 120
	}
	return n
}

type Bridge struct {
	conn   *net.UDPConn
	target *net.UDPAddr
}

func Listen(c config.VDJ) (*Bridge, error) {
	addr, err := net.ResolveUDPAddr("udp4", c.UDPListen)
	if err != nil {
		return nil, err
	}
	target, err := net.ResolveUDPAddr("udp4", c.CmdTarget)
	if err != nil {
		return nil, err
	}
	if addr.IP.String() != "127.0.0.1" || target.IP.String() != "127.0.0.1" {
		return nil, errors.New("only VDJ loopback supported")
	}
	conn, err := net.ListenUDP("udp4", addr)
	if err != nil {
		return nil, err
	}
	return &Bridge{conn, target}, nil
}
func (b *Bridge) Close() { b.conn.Close() }
func (b *Bridge) SendCommand(cmd string) error {
	if strings.TrimSpace(cmd) == "" || !utf8.ValidString(cmd) || strings.ContainsAny(cmd, "\r\n\x00") {
		return errors.New("invalid command")
	}
	payload, err := json.Marshal(map[string]string{"cmd": cmd})
	if err != nil || len(payload) > 512 {
		return errors.New("command exceeds 512 bytes")
	}
	_, err = b.conn.WriteToUDP(payload, b.target)
	return err
}
func (b *Bridge) Run(track func(Track), shutdown func()) {
	data := make([]byte, 65535)
	for {
		n, src, err := b.conn.ReadFromUDP(data)
		if errors.Is(err, net.ErrClosed) {
			return
		}
		if err != nil || src.IP.String() != "127.0.0.1" || !utf8.Valid(data[:n]) {
			continue
		}
		var msg struct {
			Track
			Type   string          `json:"type"`
			RawBPM json.RawMessage `json:"bpm"`
		}
		if json.Unmarshal(data[:n], &msg) != nil {
			continue
		}
		switch msg.Type {
		case "vdj_shutdown":
			shutdown()
			return
		case "track_state":
			var value string
			if json.Unmarshal(msg.RawBPM, &value) != nil {
				value = string(msg.RawBPM)
			}
			msg.BPM = BPM(value)
			msg.Position = max(0, min(1, msg.Position))
			track(msg.Track)
		}
	}
}
