//go:build !go1.24

package games

import (
	"os"
	"path/filepath"
)

// Go 1.22/1.23: disk.Open has already checked each path component.
func openLocal(base, path string) (*os.File, error) { return os.Open(filepath.Join(base, path)) }
