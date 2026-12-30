package games

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
)

// disk exposes a directory relative to the executable. Do not follow links,
// including a redirect of custom/ or the game folder itself.
type disk struct{ base, dir string }

func ValidPath(name string) bool {
	if !fs.ValidPath(name) || name == "." || strings.ContainsAny(name, "\\:\x00") || !filepath.IsLocal(name) {
		return false
	}
	for _, s := range strings.Split(name, "/") {
		if strings.HasPrefix(s, ".") || strings.HasSuffix(s, ".") || strings.HasSuffix(s, " ") {
			return false
		}
	}
	return true
}
func (d disk) Open(name string) (fs.File, error) {
	if name != "." && !ValidPath(name) {
		return nil, fs.ErrInvalid
	}
	rel := filepath.Join(d.dir, filepath.FromSlash(name))
	if !ValidPath(filepath.ToSlash(rel)) {
		return nil, fs.ErrInvalid
	}
	p := d.base
	for _, part := range strings.Split(filepath.ToSlash(rel), "/") {
		p = filepath.Join(p, part)
		info, err := os.Lstat(p)
		if err != nil {
			return nil, err
		}
		if info.Mode()&fs.ModeSymlink != 0 || (!info.IsDir() && !info.Mode().IsRegular()) {
			return nil, fs.ErrPermission
		}
	}
	return openLocal(d.base, rel)
}

type overlay struct {
	local   disk
	builtin fs.FS
}

func (o overlay) Open(name string) (fs.File, error) {
	if name != "." && !ValidPath(name) {
		return nil, fs.ErrInvalid
	}
	f, err := o.local.Open(name)
	if errors.Is(err, fs.ErrNotExist) {
		return o.builtin.Open(name)
	}
	return f, err
}
