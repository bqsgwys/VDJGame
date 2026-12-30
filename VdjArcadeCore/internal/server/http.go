package server

import (
	"encoding/json"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"

	"vdjarcade/internal/games"
	"vdjarcade/internal/hub"
)

// Match the original decoded path directly. ServeMux's automatic path cleanup
// could turn a rejected game traversal into a redirect to a different route.
func Handler(m *games.Manager, h *hub.Hub) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if r.Method != "GET" && r.Method != "HEAD" {
			http.Error(w, "GET only", 405)
			return
		}
		name := strings.TrimPrefix(r.URL.Path, "/")
		switch name {
		case "ws":
			h.ServeWS(w, r)
			return
		case "api/games":
			w.Header().Set("Content-Type", "application/json; charset=utf-8")
			_ = json.NewEncoder(w).Encode(m.List())
			return
		case "":
			http.Redirect(w, r, "/admin", http.StatusFound)
			return
		case "screen", "admin":
			name += "/index.html"
		case "play/p1", "play/p2":
			name = "play/index.html"
		}
		if !games.ValidPath(name) {
			http.NotFound(w, r)
			return
		}
		var f fs.File
		var err error
		parts := strings.SplitN(name, "/", 4)
		if len(parts) == 4 && parts[1] == "game" && (parts[0] == "builtin" || parts[0] == "custom") {
			src := "builtin"
			if parts[0] == "custom" {
				src = "external"
			}
			f, err = m.GameFile(src, parts[2], parts[3])
			// A sandboxed game has an opaque origin. Allow module scripts,
			// fonts and fetch() for public game assets only.
			w.Header().Set("Access-Control-Allow-Origin", "*")
		} else {
			switch parts[0] {
			case "screen", "play", "shared", "admin":
				f, err = m.WebFile(name)
				if parts[0] == "shared" {
					w.Header().Set("Access-Control-Allow-Origin", "*")
				}
			default:
				http.NotFound(w, r)
				return
			}
		}
		if err != nil {
			http.NotFound(w, r)
			return
		}
		defer f.Close()
		stat, err := f.Stat()
		if err != nil || !stat.Mode().IsRegular() {
			http.NotFound(w, r)
			return
		}
		typ := mime.TypeByExtension(path.Ext(name))
		if typ != "" {
			w.Header().Set("Content-Type", typ)
		}
		if content, ok := f.(io.ReadSeeker); ok {
			// Revalidate artwork on each load. Pages and code must always
			// reflect the current game pack, including after a hot reload.
			if len(parts) == 4 && parts[0] == "custom" && parts[1] == "game" &&
				strings.HasPrefix(parts[3], "assets/") && !stat.ModTime().IsZero() {
				switch strings.ToLower(path.Ext(name)) {
				case ".png", ".webp", ".jpg", ".jpeg":
					w.Header().Set("Cache-Control", "private, no-cache")
					w.Header().Set("ETag", fmt.Sprintf(`W/"%x-%x"`, stat.ModTime().UnixNano(), stat.Size()))
				}
			}
			http.ServeContent(w, r, name, stat.ModTime(), content)
			return
		}
		_, _ = io.Copy(w, f)
	})
}
