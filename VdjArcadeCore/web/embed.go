// Package web contains the default shell and the built-in game bundle.
package web

import "embed"

//go:embed shared screen play admin games
var Files embed.FS
