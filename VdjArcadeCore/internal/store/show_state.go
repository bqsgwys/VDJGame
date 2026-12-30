package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"

	"vdjarcade/internal/vdj"
)

type DJ struct {
	Name     string `json:"name"`
	Subtitle string `json:"subtitle"`
}
type Override struct {
	Title  string `json:"title"`
	Artist string `json:"artist"`
	BPM    string `json:"bpm"`
}
type ShowState struct {
	DJName        string   `json:"dj_name"`
	DJSubtitle    string   `json:"dj_subtitle"`
	Lineup        []DJ     `json:"dj_lineup"`
	Notice        string   `json:"notice"`
	TrackOverride Override `json:"track_override"`
	Preview       bool     `json:"debug_vj_preview"`
}

func (s ShowState) Effective(raw vdj.Track) vdj.Track {
	o := s.TrackOverride
	if strings.TrimSpace(o.Title) == "" {
		return raw
	}
	return vdj.Track{Title: o.Title, Artist: o.Artist, BPM: vdj.BPM(o.BPM), Timestamp: raw.Timestamp}
}
func LoadShow(path string) (ShowState, error) {
	s := ShowState{Lineup: []DJ{{Name: "DJ SAMPLE", Subtitle: "OPENING SET"}}}
	err := read(path, &s)
	if s.Lineup == nil {
		s.Lineup = []DJ{}
	}
	return s, err
}
func read(path string, dst any) error {
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return json.Unmarshal(data, dst)
}

// Write on the same volume and close the flushed file before Windows rename.
func Save(path string, value any) error {
	dir := filepath.Dir(path)
	if err := os.MkdirAll(dir, 0755); err != nil {
		return err
	}
	f, err := os.CreateTemp(dir, ".arcade-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	enc := json.NewEncoder(f)
	enc.SetIndent("", "  ")
	err = enc.Encode(value)
	if err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), path)
}
