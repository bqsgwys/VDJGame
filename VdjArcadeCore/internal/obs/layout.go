package obs

import "math"

type VjLayout struct {
	X       float64 `json:"x"`
	Y       float64 `json:"y"`
	W       float64 `json:"w"`
	H       float64 `json:"h"`
	Fit     string  `json:"fit"`
	Blur    bool    `json:"blur"`
	Dim     float64 `json:"dim"`
	Visible bool    `json:"visible"`
}

func Full() VjLayout { return VjLayout{W: 1920, H: 1080, Fit: "inner", Visible: true} }
func bounded(v, lo, hi float64) float64 {
	if math.IsNaN(v) || math.IsInf(v, 0) {
		return lo
	}
	return max(lo, min(hi, v))
}
func (l VjLayout) Clamp() VjLayout {
	l.X = bounded(l.X, 0, 1919)
	l.Y = bounded(l.Y, 0, 1079)
	l.W = bounded(l.W, 1, 1920-l.X)
	l.H = bounded(l.H, 1, 1080-l.Y)
	l.Dim = bounded(l.Dim, 0, 1)
	if l.Fit != "outer" && l.Fit != "stretch" {
		l.Fit = "inner"
	}
	return l
}
func interpolate(a, b VjLayout, t float64) VjLayout {
	if t >= 1 {
		return b
	}
	r := 1 - t
	k := 1 - r*r*r
	b.X = a.X + (b.X-a.X)*k
	b.Y = a.Y + (b.Y-a.Y)*k
	b.W = a.W + (b.W-a.W)*k
	b.H = a.H + (b.H-a.H)*k
	return b
}

type canvas struct{ width, height int }

type transform struct {
	Alignment       int     `json:"alignment"`
	BoundsAlignment int     `json:"boundsAlignment"`
	BoundsType      string  `json:"boundsType"`
	X               float64 `json:"positionX"`
	Y               float64 `json:"positionY"`
	W               float64 `json:"boundsWidth"`
	H               float64 `json:"boundsHeight"`
	Rotation        float64 `json:"rotation"`
	ScaleX          float64 `json:"scaleX"`
	ScaleY          float64 `json:"scaleY"`
	CropLeft        int     `json:"cropLeft"`
	CropRight       int     `json:"cropRight"`
	CropTop         int     `json:"cropTop"`
	CropBottom      int     `json:"cropBottom"`
	CropToBounds    *bool   `json:"cropToBounds,omitempty"`
}

// Mirror /screen's centered logical stage. Round edges, not widths, so
// adjacent slots share the same pixel and the right edge stays flush.
func (base canvas) place(l VjLayout) transform {
	w, h := float64(base.width), float64(base.height)
	slot := l.onCanvas(base.width, base.height)
	x, y := math.Round(slot.X), math.Round(slot.Y)
	right, bottom := math.Round(slot.X+slot.W), math.Round(slot.Y+slot.H)
	if l.X == 0 && l.Y == 0 && l.W == 1920 && l.H == 1080 {
		x, y, right, bottom = 0, 0, w, h
	}
	bounds := "OBS_BOUNDS_SCALE_INNER"
	crop := l.Fit == "outer"
	switch l.Fit {
	case "outer":
		bounds = "OBS_BOUNDS_SCALE_OUTER"
	case "stretch":
		bounds = "OBS_BOUNDS_STRETCH"
	}
	return transform{Alignment: 5, BoundsType: bounds, X: x, Y: y, W: max(1, right-x), H: max(1, bottom-y),
		ScaleX: 1, ScaleY: 1, CropToBounds: &crop}
}

func (actual transform) matches(want transform) bool {
	// OBS computes the positive scale from the bounds and source resolution.
	// Old WebSocket versions omit cropToBounds from the readback.
	return actual.Alignment == want.Alignment && actual.BoundsAlignment == want.BoundsAlignment &&
		actual.BoundsType == want.BoundsType && math.Abs(actual.X-want.X) < 0.5 && math.Abs(actual.Y-want.Y) < 0.5 &&
		math.Abs(actual.W-want.W) < 0.5 && math.Abs(actual.H-want.H) < 0.5 &&
		math.Abs(actual.Rotation) < 0.01 && actual.ScaleX >= 0 && actual.ScaleY >= 0 &&
		actual.CropLeft == 0 && actual.CropRight == 0 && actual.CropTop == 0 && actual.CropBottom == 0 &&
		(actual.CropToBounds == nil || *actual.CropToBounds == *want.CropToBounds)
}

// Match the centered, aspect-preserving fit of the 1920x1080 browser source.
func (l VjLayout) onCanvas(width, height int) VjLayout {
	if width <= 0 || height <= 0 {
		return l
	}
	w, h := float64(width), float64(height)
	scale := math.Min(w/1920, h/1080)
	l.X, l.Y = (w-1920*scale)/2+l.X*scale, (h-1080*scale)/2+l.Y*scale
	l.W, l.H = l.W*scale, l.H*scale
	return l
}
