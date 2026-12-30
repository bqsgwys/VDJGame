package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"vdjarcade/internal/config"
	"vdjarcade/internal/games"
	"vdjarcade/internal/hub"
	"vdjarcade/internal/obs"
	"vdjarcade/internal/server"
	"vdjarcade/internal/vdj"
)

func main() {
	exe, err := os.Executable()
	if err != nil {
		log.Fatal(err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err = run(ctx, filepath.Dir(exe)); err != nil {
		log.Fatal(err)
	}
}
func run(ctx context.Context, base string) error {
	c, err := config.Load(base)
	if err != nil {
		return err
	}
	catalog := games.New(base, c.Custom)
	for _, w := range catalog.List().Warnings {
		log.Printf("%s: %s", w.Dir, w.Error)
	}
	bridge, err := vdj.Listen(c.VDJ)
	if err != nil {
		return fmt.Errorf("VDJ UDP: %w", err)
	}
	defer bridge.Close()
	h, err := hub.New(base, c, catalog, bridge)
	if err != nil {
		return err
	}
	controller := obs.New(c.OBS, h.OnOBS)
	h.BindOBS(controller)
	network := "tcp"
	if c.HTTP.LANInterface != "" {
		network = "tcp4"
	}
	listener, err := net.Listen(network, c.HTTP.Listen)
	if err != nil {
		return fmt.Errorf("HTTP: %w", err)
	}
	svc := &http.Server{Handler: server.LAN(c.HTTP, server.Handler(catalog, h)), ReadHeaderTimeout: 4 * time.Second, IdleTimeout: 30 * time.Second}
	stopped, stop := context.WithCancel(ctx)
	defer stop()
	obsContext, endOBS := context.WithCancel(context.Background())
	defer endOBS()
	go controller.Run(obsContext)
	go h.Run(stopped)
	go bridge.Run(h.OnTrack, stop)
	serveErr := make(chan error, 1)
	go func() { serveErr <- svc.Serve(listener) }()
	log.Printf("VdjArcadeCore ready HTTP %s UDP %s", listener.Addr(), c.VDJ.UDPListen)
	select {
	case <-stopped.Done():
	case e := <-serveErr:
		if !errors.Is(e, http.ErrServerClosed) {
			err = e
		}
	}
	// HTTP hijacks (WebSockets) are owned by Hub, not http.Server.
	start := time.Now()
	stop()
	bridge.Close()
	budget, cancel := context.WithTimeout(context.Background(), 880*time.Millisecond)
	defer cancel()
	restore, done := context.WithTimeout(budget, 300*time.Millisecond)
	defer done()
	flushed := make(chan struct{})
	go func() { h.Close(); close(flushed) }()
	go svc.Close()
	restored := make(chan struct{})
	go func() { controller.Restore(restore); close(restored) }()
	select {
	case <-restored:
	case <-restore.Done():
	}
	endOBS()
	select {
	case <-flushed:
	case <-budget.Done():
		log.Print("persistence deadline exceeded")
	}
	log.Printf("VdjArcadeCore stopped in %s", time.Since(start))
	return err
}
