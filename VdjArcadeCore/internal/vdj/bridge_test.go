package vdj

import (
	"net"
	"strings"
	"testing"
	"time"
	"vdjarcade/internal/config"
)

func TestLoopback(t *testing.T) {
	rx, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	defer rx.Close()
	b, err := Listen(config.VDJ{UDPListen: "127.0.0.1:0", CmdTarget: rx.LocalAddr().String()})
	if err != nil {
		t.Fatal(err)
	}
	defer b.Close()
	tracks, exit := make(chan Track, 2), make(chan struct{})
	go b.Run(func(v Track) { tracks <- v }, func() { close(exit) })
	send := func(packet string) {
		if _, err := rx.WriteTo([]byte(packet), b.conn.LocalAddr()); err != nil {
			t.Fatal(err)
		}
	}
	send(`{"type":"track_state","deck":"1","playing":true,"position":0.375,"title":"日本語 🎧","artist":"中文","bpm":"165.60","ts_ms":123,"filepath":"D:\\乐曲.mp3"}`)
	select {
	case v := <-tracks:
		if v.Artist != "中文" || v.Title != "日本語 🎧" || v.Filepath != `D:\乐曲.mp3` || v.BPM != 165.6 || !v.Playing || v.Position != .375 || v.Timestamp != 123 {
			t.Fatalf("%+v", v)
		}
	case <-time.After(time.Second):
		t.Fatal("no data")
	}
	send(`{"type":"track_state","bpm":"NaN"}`)
	select {
	case v := <-tracks:
		if v.BPM != 120 {
			t.Fatal(v)
		}
	case <-time.After(time.Second):
		t.Fatal("no fallback")
	}
	if err = b.SendCommand("sampler_play 1"); err != nil {
		t.Fatal(err)
	}
	data := make([]byte, 512)
	rx.SetReadDeadline(time.Now().Add(time.Second))
	n, _, err := rx.ReadFrom(data)
	if err != nil || string(data[:n]) != `{"cmd":"sampler_play 1"}` {
		t.Fatal(err, string(data[:n]))
	}
	if b.SendCommand(strings.Repeat("x", 510)) == nil {
		t.Fatal("oversized command")
	}
	send(`{"type":"vdj_shutdown"}`)
	select {
	case <-exit:
	case <-time.After(time.Second):
		t.Fatal("shutdown never called")
	}
}
