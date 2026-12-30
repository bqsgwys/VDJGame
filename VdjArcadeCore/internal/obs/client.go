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
	Synced          bool `json:"synced"`
	// Session-local discovery token. Never expose OBS names to the web clients.
	BrowserRevision uint64 `json:"-"`
}
type Client struct {
	cfg           config.OBS
	notify        func(Status)
	changed       chan struct{}
	mu            sync.Mutex
	session       *connection
	binding       binding
	target        VjLayout
	stop          context.CancelFunc
	closing       bool
	missingScreen sync.Once
}
type response struct {
	ID   string `json:"requestId"`
	Data struct {
		CurrentProgramSceneName string      `json:"currentProgramSceneName"`
		BaseWidth               int         `json:"baseWidth"`
		BaseHeight              int         `json:"baseHeight"`
		Items                   []sceneItem `json:"sceneItems"`
		Filters                 []struct {
			Name    string `json:"filterName"`
			Enabled bool   `json:"filterEnabled"`
		} `json:"filters"`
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
	return &Client{cfg: cfg, notify: notify, changed: make(chan struct{}, 1), target: Full()}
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
			control, stop := context.WithCancel(ctx)
			c.mu.Lock()
			if c.closing {
				c.mu.Unlock()
				stop()
				conn.ws.Close()
				return
			}
			c.session, c.stop = conn, stop
			c.mu.Unlock()
			c.serve(control, conn)
			stop()
			c.mu.Lock()
			closing := c.closing
			c.session, c.binding = nil, binding{}
			c.mu.Unlock()
			// Restore owns the socket until the caller ends the OBS context.
			if closing {
				select {
				case <-ctx.Done():
				case <-conn.done:
				}
			}
			conn.ws.Close()
			c.publish(Status{})
			if closing {
				return
			}
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Duration(c.cfg.ReconnectMS) * time.Millisecond):
		}
	}
}

func (c *Client) RefreshBrowserSource() error {
	c.mu.Lock()
	s, b, closing := c.session, c.binding, c.closing
	c.mu.Unlock()
	if s == nil || closing {
		return errDisconnected
	}
	if b.scene == "" {
		return errNoPair
	}
	ctx, cancel := context.WithTimeout(context.Background(), time.Second)
	defer cancel()
	r, err := s.request(ctx, "PressInputPropertiesButton", map[string]any{"inputName": b.browser.name, "propertyName": "refreshnocache"}, true)
	if r.Status.Code == notFound {
		c.missingScreen.Do(func() { log.Print("OBS 未找到浏览器源，已跳过刷新") })
		return nil
	}
	return err
}

// Coalesce updates from Hub without waiting for OBS or blocking the room.
func (c *Client) ApplyLayout(target VjLayout) {
	c.mu.Lock()
	defer c.mu.Unlock()
	target = target.Clamp()
	if c.closing || target == c.target {
		return
	}
	c.target = target
	select {
	case c.changed <- struct{}{}:
	default:
	}
}

func (c *Client) Restore(ctx context.Context) {
	c.mu.Lock()
	if c.closing {
		c.mu.Unlock()
		return
	}
	c.closing = true
	if c.stop != nil {
		c.stop()
	}
	s, b := c.session, c.binding
	c.mu.Unlock()
	if s == nil || b.scene == "" {
		return
	}
	// request checks cancellation under the writer lock, so no late animation
	// or reconciliation write can overtake this final full-screen transform.
	b.enable(ctx, s, b.video, true)
	if b.filter != "" {
		b.blur(ctx, s, false)
	}
	b.move(ctx, s, b.video, b.base.place(Full()), true)
}
