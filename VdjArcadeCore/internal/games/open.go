//go:build go1.24

package games

import "os"

func openLocal(base, path string) (*os.File, error) { return os.OpenInRoot(base, path) }
