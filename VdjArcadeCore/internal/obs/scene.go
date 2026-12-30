package obs

import (
	"context"
	"errors"
	"strconv"
	"strings"
)

var errNoPair = errors.New("OBS 节目场景需要一个浏览器源和一个 Spout 或 Syphon 源")

type sceneItem struct {
	ID          int    `json:"sceneItemId"`
	Index       int    `json:"sceneItemIndex"`
	Name        string `json:"sourceName"`
	UUID        string `json:"sourceUuid"`
	Kind        string `json:"inputKind"`
	Unversioned string `json:"unversionedInputKind"`
	Enabled     bool   `json:"sceneItemEnabled"`
	Transform   struct {
		transform
		SourceWidth  float64 `json:"sourceWidth"`
		SourceHeight float64 `json:"sourceHeight"`
	} `json:"sceneItemTransform"`
}

// Only OBS input types select the sources. Display names are opaque API
// addresses for refresh and filter calls, never discovery criteria.
func (i sceneItem) kind() string {
	k := i.Unversioned
	if k == "" {
		k = i.Kind
	}
	k = strings.ReplaceAll(strings.ToLower(k), "-", "_")
	if p := strings.LastIndex(k, "_v"); p > 0 {
		if _, err := strconv.Atoi(k[p+2:]); err == nil {
			k = k[:p]
		}
	}
	return k
}
func pair(items []sceneItem) (browser, video sceneItem, err error) {
	var nb, nv int
	for _, i := range items {
		switch i.kind() {
		case "browser_source":
			browser = i
			nb++
		case "spout_capture", "win_spout_source", "spout_source", "syphon_input":
			video = i
			nv++
		}
	}
	if nb != 1 || nv != 1 || browser.ID == video.ID {
		return sceneItem{}, sceneItem{}, errNoPair
	}
	return browser, video, nil
}

type itemRef struct {
	id         int
	name, uuid string
}

func (i sceneItem) ref() itemRef { return itemRef{i.ID, i.Name, i.UUID} }

type binding struct {
	scene          string
	base           canvas
	browser, video itemRef
	filter         string
}
type observation struct {
	binding
	screen, vj sceneItem
	blurred    bool
}

func (s *connection) observe(ctx context.Context, filter string) (observation, error) {
	var o observation
	program, err := s.request(ctx, "GetCurrentProgramScene", nil, true)
	if err != nil {
		return o, err
	}
	o.scene = program.Data.CurrentProgramSceneName
	if o.scene == "" {
		return o, errNoPair
	}
	settings, err := s.request(ctx, "GetVideoSettings", nil, true)
	if err != nil {
		return o, err
	}
	o.base = canvas{settings.Data.BaseWidth, settings.Data.BaseHeight}
	if o.base.width <= 0 || o.base.height <= 0 {
		return o, errors.New("OBS 基础画布尺寸不可用")
	}
	list, err := s.request(ctx, "GetSceneItemList", map[string]any{"sceneName": o.scene}, true)
	if err != nil {
		return o, err
	}
	o.screen, o.vj, err = pair(list.Data.Items)
	if err != nil {
		return o, err
	}
	o.browser, o.video = o.screen.ref(), o.vj.ref()
	if filter != "" {
		filters, err := s.request(ctx, "GetSourceFilterList", map[string]any{"sourceName": o.video.name}, true)
		if err == nil {
			for _, f := range filters.Data.Filters {
				if f.Name == filter {
					o.filter, o.blurred = f.Name, f.Enabled
					break
				}
			}
		}
	}
	return o, nil
}

func (b binding) move(ctx context.Context, s *connection, item itemRef, t transform, wait bool) {
	_, _ = s.request(ctx, "SetSceneItemTransform", map[string]any{"sceneName": b.scene, "sceneItemId": item.id, "sceneItemTransform": t}, wait)
}
func (b binding) enable(ctx context.Context, s *connection, item itemRef, enabled bool) {
	_, _ = s.request(ctx, "SetSceneItemEnabled", map[string]any{"sceneName": b.scene, "sceneItemId": item.id, "sceneItemEnabled": enabled}, false)
}
func (b binding) blur(ctx context.Context, s *connection, enabled bool) {
	_, _ = s.request(ctx, "SetSourceFilterEnabled", map[string]any{"sourceName": b.video.name, "filterName": b.filter, "filterEnabled": enabled}, false)
}

// Return true only for a matching readback, never just a successful write.
// A pending tween owns the video transform until it reaches its endpoint.
func (o observation) reconcile(ctx context.Context, s *connection, l VjLayout, tweening bool) bool {
	ok := !tweening
	w, h := o.screen.Transform.SourceWidth, o.screen.Transform.SourceHeight
	if w > 0 && h > 0 && w*float64(o.base.height) != h*float64(o.base.width) {
		// A different viewport aspect would letterbox the HTML stage twice.
		// Preserve the browser URL, CSS and all other existing settings.
		_, _ = s.request(ctx, "SetInputSettings", map[string]any{"inputName": o.browser.name, "overlay": true,
			"inputSettings": map[string]int{"width": o.base.width, "height": o.base.height}}, false)
		ok = false
	}
	if t := o.base.place(Full()); !o.screen.Transform.matches(t) {
		o.move(ctx, s, o.browser, t, false)
		ok = false
	}
	if o.screen.Index < o.vj.Index {
		_, _ = s.request(ctx, "SetSceneItemIndex", map[string]any{"sceneName": o.scene, "sceneItemId": o.browser.id, "sceneItemIndex": o.vj.Index}, false)
		ok = false
	}
	if !o.screen.Enabled {
		o.enable(ctx, s, o.browser, true)
		ok = false
	}
	if t := o.base.place(l); !tweening && !o.vj.Transform.matches(t) {
		o.move(ctx, s, o.video, t, false)
		ok = false
	}
	if o.vj.Enabled != l.Visible {
		o.enable(ctx, s, o.video, l.Visible)
		ok = false
	}
	if o.filter != "" && o.blurred != l.Blur {
		o.blur(ctx, s, l.Blur)
		ok = false
	}
	return ok
}
