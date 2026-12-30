package store

import (
	"strings"
	"time"
)

type Record struct {
	Score    int64     `json:"best_score"`
	Survived int64     `json:"best_survived_ms"`
	Holder   string    `json:"holder"`
	Updated  time.Time `json:"updated_at"`
}
type Records map[string]Record

func LoadRecords(path string) (Records, error) {
	r := Records{}
	err := read(path, &r)
	if r == nil {
		r = Records{}
	}
	return r, err
}

// Higher score wins. At equal scores retain the longest survival.
func (r Records) Submit(id, slot string, score, ms int64) bool {
	old, ok := r[id]
	if ok && (score < old.Score || score == old.Score && ms <= old.Survived) {
		return false
	}
	r[id] = Record{score, ms, strings.ToUpper(slot), time.Now().UTC()}
	return true
}
