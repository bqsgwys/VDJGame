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
func (l VjLayout) transform() map[string]any {
	bounds := map[string]string{"inner": "OBS_BOUNDS_SCALE_INNER", "outer": "OBS_BOUNDS_SCALE_OUTER", "stretch": "OBS_BOUNDS_STRETCH"}
	return map[string]any{"alignment": 5, "boundsAlignment": 0, "boundsType": bounds[l.Fit],
		"positionX": l.X, "positionY": l.Y, "boundsWidth": l.W, "boundsHeight": l.H}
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
