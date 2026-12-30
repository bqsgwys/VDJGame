package obs

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"log"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"github.com/gorilla/websocket"
	"vdjarcade/internal/config"
)

const notFound = 600

var errDisconnected = errors.New("OBS 未连接")

type Status struct {
	Connected       bool `json:"connected"`
	FilterAvailable bool `json:"filter_available"`
}
type Client struct {
	cfg                                         config.OBS
	mu                                          sync.Mutex
	session                                     *connection
	item                                        int
	current, target                             VjLayout
	cancel                                      context.CancelFunc
	closing                                     bool
	status                                      Status
	notify                                      func(Status)
	missingScreen, missingFilter, missingSource sync.Once
}
type response struct {
	ID   string `json:"requestId"`
	Data struct {
		Item int `json:"sceneItemId"`
	} `json:"responseData"`
	Status struct {
		OK   bool `json:"result"`
		Code int  `json:"code"`
	} `json:"requestStatus"`
}
type connection struct {
	ws      *websocket.Conn
	writer  sync.Mutex
	next    atomic.Uint64
	pending sync.Map
	done    chan struct{}
}

func New(cfg config.OBS, notify func(Status)) *Client {
	return &Client{cfg: cfg, notify: notify, item: -1, current: Full(), target: Full()}
}
func auth(password, salt, challenge string) string {
	hash := func(s string) string { h := sha256.Sum256([]byte(s)); return base64.StdEncoding.EncodeToString(h[:]) }
	return hash(hash(password+salt) + challenge)
}
func connect(ctx context.Context, cfg config.OBS) (*connection, error) {
	d := websocket.Dialer{Proxy: nil, HandshakeTimeout: 2 * time.Second}
	ws, resp, err := d.DialContext(ctx, cfg.URL, nil)
	if err != nil {
		if resp != nil {
			resp.Body.Close()
		}
		return nil, err
	}
	ok := false
	defer func() {
		if !ok {
			ws.Close()
		}
	}()
	ws.SetReadLimit(2 << 20)
	ws.SetReadDeadline(time.Now().Add(2 * time.Second))
	ws.SetWriteDeadline(time.Now().Add(time.Second))
	var hello struct {
		Op int `json:"op"`
		D  struct {
			Authentication *struct {
				Salt      string `json:"salt"`
				Challenge string `json:"challenge"`
			} `json:"authentication"`
		} `json:"d"`
	}
	if err = ws.ReadJSON(&hello); err != nil || hello.Op != 0 {
		return nil, errors.New("invalid OBS Hello")
	}
	identify := map[string]any{"rpcVersion": 1, "eventSubscriptions": 0}
	if a := hello.D.Authentication; a != nil {
		identify["authentication"] = auth(cfg.Password, a.Salt, a.Challenge)
	}
	if err = ws.WriteJSON(map[string]any{"op": 1, "d": identify}); err != nil {
		return nil, err
	}
	var identified struct {
		Op int `json:"op"`
	}
	if err = ws.ReadJSON(&identified); err != nil || identified.Op != 2 {
		return nil, errors.New("OBS authentication failed")
	}
	// A half-open TCP socket can accept writes long after OBS stops responding.
	// Require a pong within several polling intervals to resume reconnects.
	aliveFor := max(6*time.Second, 3*time.Duration(cfg.ReconnectMS)*time.Millisecond)
	ws.SetReadDeadline(time.Now().Add(aliveFor))
	ws.SetPongHandler(func(string) error { return ws.SetReadDeadline(time.Now().Add(aliveFor)) })
	s := &connection{ws: ws, done: make(chan struct{})}
	ok = true
	go s.read()
	return s, nil
}
func (s *connection) read() {
	defer close(s.done)
	defer s.ws.Close()
	for {
		var frame struct {
			Op int      `json:"op"`
			D  response `json:"d"`
		}
		if s.ws.ReadJSON(&frame) != nil {
			return
		}
		if frame.Op == 7 {
			if entry, ok := s.pending.LoadAndDelete(frame.D.ID); ok {
				entry.(chan response) <- frame.D
			}
		}
	}
}

// Correlate replies by requestId. Interpolated frames use one-way writes so
// slow replies cannot queue old transforms behind the next layout change.
func (s *connection) request(ctx context.Context, name string, data any, wait bool) (response, error) {
	var result response
	id := strconv.FormatUint(s.next.Add(1), 10)
	var ch chan response
	if wait {
		ch = make(chan response, 1)
		s.pending.Store(id, ch)
		defer s.pending.Delete(id)
	}
	msg := map[string]any{"op": 6, "d": map[string]any{"requestType": name, "requestId": id, "requestData": data}}
	s.writer.Lock()
	if ctx.Err() != nil {
		s.writer.Unlock()
		return result, ctx.Err()
	}
	deadline := time.Now().Add(180 * time.Millisecond)
	if d, ok := ctx.Deadline(); ok && d.Before(deadline) {
		deadline = d
	}
	s.ws.SetWriteDeadline(deadline)
	err := s.ws.WriteJSON(msg)
	s.writer.Unlock()
	if err != nil {
		s.ws.Close()
		return result, err
	}
	if !wait {
		return result, nil
	}
	select {
	case result = <-ch:
		if !result.Status.OK {
			return result, fmt.Errorf("%s: OBS %d", name, result.Status.Code)
		}
		return result, nil
	case <-ctx.Done():
		return result, ctx.Err()
	case <-s.done:
		return result, errDisconnected
	}
}
func (c *Client) publish(status Status) {
	if c.notify != nil {
		c.notify(status)
	}
}
func (c *Client) Run(ctx context.Context) {
	if !c.cfg.Enabled {
		return
	}
	for ctx.Err() == nil {
		conn, err := connect(ctx, localEndpoint(c.cfg))
		if err == nil {
			c.mu.Lock()
			if c.closing {
				c.mu.Unlock()
				conn.ws.Close()
				return
			}
			c.session = conn
			c.item = -1
			c.status = Status{Connected: true, FilterAvailable: c.cfg.Filter != ""}
			status := c.status
			c.mu.Unlock()
			// Browser refresh is independent of whether the Spout scene item exists.
			c.publish(status)
			c.serve(ctx, conn)
			c.mu.Lock()
			if c.cancel != nil {
				c.cancel()
			}
			c.session = nil
			c.item = -1
			c.status = Status{}
			c.mu.Unlock()
			conn.ws.Close()
			c.publish(Status{})
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Duration(c.cfg.ReconnectMS) * time.Millisecond):
		}
	}
}
func (c *Client) serve(ctx context.Context, s *connection) {
	tick := time.NewTicker(time.Duration(c.cfg.ReconnectMS) * time.Millisecond)
	defer tick.Stop()
	for {
		c.mu.Lock()
		needsItem := c.item < 0 && !c.closing
		c.mu.Unlock()
		if needsItem {
			lookup, cancel := context.WithTimeout(ctx, 2*time.Second)
			res, err := s.request(lookup, "GetSceneItemId", map[string]any{"sceneName": c.cfg.Scene, "sourceName": c.cfg.Source}, true)
			cancel()
			if err == nil {
				c.mu.Lock()
				c.item = res.Data.Item
				if !c.closing {
					c.animateLocked()
				}
				c.mu.Unlock()
			} else {
				c.missingSource.Do(func() { log.Printf("OBS 场景或源暂不可用，等待重试 (%v)", err) })
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-s.done:
			return
		case <-tick.C:
			if s.ws.WriteControl(websocket.PingMessage, nil, time.Now().Add(200*time.Millisecond)) != nil {
				return
			}
		}
	}
}
func (c *Client) RefreshBrowserSource(inputName string) error {
	if inputName == "" {
		return nil
	}
	c.mu.Lock()
	s := c.session
	c.mu.Unlock()
	if s == nil {
		return errDisconnected
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	r, err := s.request(ctx, "PressInputPropertiesButton", map[string]any{"inputName": inputName, "propertyName": "refreshnocache"}, true)
	if r.Status.Code == notFound {
		c.missingScreen.Do(func() { log.Print("OBS 未找到浏览器源，已跳过刷新") })
		return nil
	}
	return err
}
func (c *Client) ApplyLayout(target VjLayout) {
	c.mu.Lock()
	defer c.mu.Unlock()
	target = target.Clamp()
	if c.closing || target == c.target {
		return
	}
	c.target = target
	if c.session != nil && c.item >= 0 {
		c.animateLocked()
	}
}
func (c *Client) animateLocked() {
	if c.cancel != nil {
		c.cancel()
	}
	ctx, cancel := context.WithCancel(context.Background())
	c.cancel = cancel
	from, to, s, item := c.current, c.target, c.session, c.item
	go c.switches(ctx, s, item, to, true)
	go func() {
		start := time.Now()
		duration := time.Duration(c.cfg.TweenMS) * time.Millisecond
		ticks := time.NewTicker(time.Second / time.Duration(c.cfg.TweenFPS))
		defer ticks.Stop()
		for {
			t := 1.0
			if duration > 0 && from != to {
				t = float64(time.Since(start)) / float64(duration)
			}
			frame := interpolate(from, to, t)
			if err := c.transform(ctx, s, item, frame, false); err != nil {
				return
			}
			c.mu.Lock()
			if ctx.Err() == nil {
				c.current = frame
			}
			c.mu.Unlock()
			if t >= 1 {
				return
			}
			select {
			case <-ctx.Done():
				return
			case <-ticks.C:
			}
		}
	}()
}
func (c *Client) transform(ctx context.Context, s *connection, id int, l VjLayout, wait bool) error {
	_, err := s.request(ctx, "SetSceneItemTransform", map[string]any{"sceneName": c.cfg.Scene, "sceneItemId": id, "sceneItemTransform": l.onCanvas(c.cfg.CanvasWidth, c.cfg.CanvasHeight).transform()}, wait)
	return err
}
func (c *Client) switches(ctx context.Context, s *connection, id int, l VjLayout, monitor bool) {
	_, _ = s.request(ctx, "SetSceneItemEnabled", map[string]any{"sceneName": c.cfg.Scene, "sceneItemId": id, "sceneItemEnabled": l.Visible}, false)
	if c.cfg.Filter == "" {
		return
	}
	deadline, cancel := context.WithTimeout(ctx, time.Second)
	defer cancel()
	r, err := s.request(deadline, "SetSourceFilterEnabled", map[string]any{"sourceName": c.cfg.Source, "filterName": c.cfg.Filter, "filterEnabled": l.Blur}, monitor)
	if !monitor || ctx.Err() != nil {
		return
	}
	available := err == nil
	if !available {
		c.missingFilter.Do(func() { log.Printf("OBS 滤镜不可用，使用网页压暗 (%d)", r.Status.Code) })
	}
	c.mu.Lock()
	if c.session != s || ctx.Err() != nil || c.status.FilterAvailable == available {
		c.mu.Unlock()
		return
	}
	c.status.FilterAvailable = available
	status := c.status
	c.mu.Unlock()
	c.publish(status)
}

// Restore cancels outstanding animations before the final three ordered writes.
func (c *Client) Restore(ctx context.Context) {
	c.mu.Lock()
	c.closing = true
	if c.cancel != nil {
		c.cancel()
	}
	s, id := c.session, c.item
	c.mu.Unlock()
	if s == nil || id < 0 {
		return
	}
	c.switches(ctx, s, id, Full(), false)
	_ = c.transform(ctx, s, id, Full(), true)
}
