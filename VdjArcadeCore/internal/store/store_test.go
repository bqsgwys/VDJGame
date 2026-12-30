package store

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"vdjarcade/internal/vdj"
)

func TestAtomicShowAndRecords(t *testing.T) {
	d := t.TempDir()
	showFile := filepath.Join(d, "show_state.json")
	recFile := filepath.Join(d, "records.json")
	s, err := LoadShow(showFile)
	if err != nil {
		t.Fatal(err)
	}
	s.DJName = "测试 🎧"
	s.Lineup = []DJ{{"夏", "LIVE"}}
	if err = Save(showFile, s); err != nil {
		t.Fatal(err)
	}
	r := Records{}
	if !r.Submit("tap", "p2", 15, 400) || r.Submit("tap", "p1", 14, 600) || !r.Submit("tap", "p1", 15, 401) {
		t.Fatal("record comparison")
	}
	for i := 0; i < 3; i++ {
		if err = Save(recFile, r); err != nil {
			t.Fatal(err)
		}
	}
	if err = Save(showFile, make(chan int)); err == nil {
		t.Fatal("expected encoder failure")
	}
	again, err := LoadShow(showFile)
	if err != nil || !reflect.DeepEqual(s, again) {
		t.Fatalf("%+v %v", again, err)
	}
	records, err := LoadRecords(recFile)
	if err != nil || !reflect.DeepEqual(records, r) || records["tap"].Holder != "P1" {
		t.Fatal(records, err)
	}
	if files, _ := os.ReadDir(d); len(files) != 2 {
		t.Fatal("temp files left behind")
	}
}
func TestManualTrackAndClear(t *testing.T) {
	raw := vdj.Track{Title: "元の曲", BPM: 165, Artist: "原唱", Position: .7, Playing: true}
	s := ShowState{TrackOverride: Override{Title: "覆盖", BPM: "not bpm"}}
	if got := s.Effective(raw); got.Title != "覆盖" || got.Artist != "" || got.BPM != 120 || got.Position != 0 {
		t.Fatal(got)
	}
	s.TrackOverride = Override{"New", "DJ", "130.50"}
	if got := s.Effective(raw); got.BPM != 130.5 || got.Artist != "DJ" {
		t.Fatal(got)
	}
	s.TrackOverride.Title = "  "
	if got := s.Effective(raw); got != raw {
		t.Fatal("manual fields leaked")
	}
}
