package obs

import (
	"context"
	"log"
	"time"

	"github.com/gorilla/websocket"
)

const checkInterval = 750 * time.Millisecond

// Discovery, correction and tween frames share one writer loop. A delayed
// readback cannot run after a newer animation or after a scene rebind.
func (c *Client) serve(ctx context.Context, s *connection) {
	poll := time.NewTicker(checkInterval)
	defer poll.Stop()
	var ticker *time.Ticker
	var frames <-chan time.Time
	stopTween := func() {
		if ticker != nil {
			ticker.Stop()
			ticker = nil
			frames = nil
		}
	}
	defer stopTween()
	var b binding
	var start time.Time
	var from, current, to VjLayout
	var status Status
	var revision uint64
	duration := time.Duration(c.cfg.TweenMS) * time.Millisecond
	update := func(next Status) {
		if status != next {
			status = next
			c.publish(next)
		}
	}
	check := func() {
		lookup, cancel := context.WithTimeout(ctx, 1500*time.Millisecond)
		o, err := s.observe(lookup, c.cfg.Filter)
		cancel()
		if ctx.Err() != nil {
			return
		}
		if err != nil {
			if !status.Connected || b.scene != "" {
				log.Printf("OBS 暂停布局，自动重试 (%v)", err)
			}
			o = observation{}
		}
		c.mu.Lock()
		c.binding = o.binding
		target := c.target
		c.mu.Unlock()
		if b.scene != o.scene || b.browser != o.browser || b.video != o.video || b.base != o.base {
			stopTween()
			current, to = target, target
			revision++
		}
		b = o.binding
		next := Status{Connected: true}
		if b.scene != "" {
			next.BrowserRevision = revision
			next.FilterAvailable = b.filter != ""
			next.Synced = o.reconcile(ctx, s, to, frames != nil)
		}
		update(next)
	}
	check()
	for {
		select {
		case <-ctx.Done():
			return
		case <-s.done:
			return
		case <-poll.C:
			if s.ws.WriteControl(websocket.PingMessage, nil, time.Now().Add(200*time.Millisecond)) != nil {
				return
			}
			check()
		case <-c.changed:
			c.mu.Lock()
			target := c.target
			c.mu.Unlock()
			if b.scene == "" || target == to {
				continue
			}
			next := status
			next.Synced = false
			update(next)
			stopTween()
			if target.Visible != to.Visible {
				b.enable(ctx, s, b.video, target.Visible)
			}
			if b.filter != "" && target.Blur != to.Blur {
				b.blur(ctx, s, target.Blur)
			}
			from, to = current, target
			end := b.base.place(to)
			if b.base.place(current).matches(end) {
				current = to
				continue
			}
			if duration == 0 {
				b.move(ctx, s, b.video, end, false)
				current = to
				continue
			}
			start = time.Now()
			ticker = time.NewTicker(time.Second / time.Duration(c.cfg.TweenFPS))
			frames = ticker.C
		case <-frames:
			t := float64(time.Since(start)) / float64(duration)
			frame := interpolate(from, to, t)
			if tr := b.base.place(frame); !b.base.place(current).matches(tr) {
				b.move(ctx, s, b.video, tr, false)
			}
			current = frame
			if t >= 1 {
				stopTween()
			}
		}
	}
}
