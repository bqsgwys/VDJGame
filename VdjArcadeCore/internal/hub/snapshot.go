package hub

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"unicode/utf8"
)

// VA1 is a transport for solo snapshots only. The hub keeps full JSON for
// recovery and legacy peers. Decode outside the room lock, with a distinct
// reference frame per socket. Never use a delta as a reference.
const snapshotHeader = 20

type reference struct {
	round, seq uint32
	data       []byte
}

type binaryFrame struct {
	raw []byte
	key *reference
}

// Only this connection's reader advances its cursor, after the room has
// accepted the snapshot. A new phone can therefore restart at sequence 1.
func (p *peer) staleSnapshot(round, seq uint64) bool {
	return round != 0 && seq != 0 && (round < p.uploadRound || round == p.uploadRound && seq <= p.uploadSeq)
}

// Reject a replay before it can replace the decoder's key. A stale delta
// may also reference a key that the decoder has already discarded.
func (p *peer) staleFrame(raw []byte) bool {
	if len(raw) < snapshotHeader || string(raw[:3]) != "VA\x01" || raw[3] > 3 {
		return false
	}
	u32 := binary.LittleEndian.Uint32
	return p.staleSnapshot(uint64(u32(raw[4:])), uint64(u32(raw[8:])))
}

func unpackSnapshot(raw []byte, base *reference, role string) (Message, bool) {
	if len(raw) < snapshotHeader || string(raw[:3]) != "VA\x01" || raw[3] > 3 || (role != "p1" && role != "p2") {
		return Message{}, false
	}
	u32 := binary.LittleEndian.Uint32
	round, seq, key, size := u32(raw[4:]), u32(raw[8:]), u32(raw[12:]), int(u32(raw[16:]))
	if round == 0 || seq == 0 || size < 2 || size > 65535 {
		return Message{}, false
	}
	data := raw[snapshotHeader:]
	if raw[3]&1 == 0 {
		if key != seq || size != len(data) {
			return Message{}, false
		}
		base = &reference{round, seq, data}
	} else {
		if base == nil || base.round != round || base.seq != key || seq <= key {
			return Message{}, false
		}
		out := make([]byte, 0, size)
		for len(data) > 0 {
			op := data[0]
			n := int(op & 127)
			data = data[1:]
			if n == 0 || len(out)+n > size {
				return Message{}, false
			}
			if op&128 != 0 {
				if len(data) < 2 {
					return Message{}, false
				}
				off := int(binary.LittleEndian.Uint16(data))
				if off+n > len(base.data) {
					return Message{}, false
				}
				out = append(out, base.data[off:off+n]...)
				data = data[2:]
			} else {
				if len(data) < n {
					return Message{}, false
				}
				out = append(out, data[:n]...)
				data = data[n:]
			}
		}
		if len(out) != size {
			return Message{}, false
		}
		data = out
	}
	if data[0] != '{' || !utf8.Valid(data) || !json.Valid(data) {
		return Message{}, false
	}
	// Sender identity comes from the authenticated connection.
	if role == "p2" {
		raw[3] |= 4
	}
	return Message{Type: "snapshot", Round: uint64(round), SnapshotSeq: uint64(seq), Data: data, frame: &binaryFrame{raw, base}}, true
}

// Only the socket writer knows which keys survived coalescing. A late
// screen, a takeover or a superseded key needs a complete board until the
// next key arrives. Compare references, since another phone can reuse a seq.
func (p *peer) screenSnapshot(item *outbound) []byte {
	frame := item.frame
	if frame.raw[3]&1 == 0 {
		p.screenKey = frame.key
	} else if p.screenKey != frame.key {
		return wirePriority("snapshot", item.slot, json.RawMessage(item.data), uint64(frame.key.round), item.urgent)
	}
	if item.urgent && frame.raw[3]&2 == 0 {
		// The same payload may already be in another screen's writer.
		raw := bytes.Clone(frame.raw)
		raw[3] |= 2
		return raw
	}
	return frame.raw
}
