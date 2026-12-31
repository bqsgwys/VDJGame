// Host-side transport. Sandboxed games never see the socket or clock probes.
;(() => {
  const text = new TextEncoder()
  const bytes = (data) => (typeof data === 'string' ? text.encode(data).length : data.byteLength)
  window.ArcadeLink = function (ws, role, update) {
    const codec = window.ArcadeCodec()
    let active = false,
      round,
      mode,
      started,
      probe,
      interval,
      stressed = 0,
      clear = 0
    let rtt,
      jitter = 0,
      up = 0,
      down = 0,
      frames = 0,
      deltas = 0,
      skipped = 0,
      lag = null,
      fps = 0,
      lastDraw
    let last = performance.now()
    const times = new Map()
    function cadence(ms) {
      if (interval === ms) return
      interval = ms
      update(ms)
    }
    function room(s, ts) {
      const enabled = s.stream_version === 1
      if (round !== s.round || mode !== s.mode || active !== enabled) {
        active = enabled
        round = s.round
        mode = s.mode
        lag = null
        times.clear()
        stressed = clear = frames = deltas = skipped = up = down = fps = 0
        last = performance.now()
        started = last - (ts - s.started_at)
        cadence(active && mode === '1p' ? 31 : 0)
      }
    }
    function adapt(delay, blocked = false) {
      if (!interval) return
      // A single delayed task must not keep the game in a slower mode.
      if (blocked || delay > 55) {
        clear = 0
        if (++stressed >= 3) {
          cadence(interval === 31 ? 46 : 65)
          stressed = 0
        }
      } else if (delay < 30) {
        stressed = 0
        if (++clear >= 10) {
          cadence(interval === 65 ? 46 : 31)
          clear = 0
        }
      } else clear = stressed = 0
    }
    function read(data) {
      down += bytes(data)
      const packet = typeof data === 'string' ? JSON.parse(data) : codec.decode(data)
      if (!packet) return
      if (packet.type === 'net_echo') {
        if (probe === packet.data) {
          const next = Math.max(0, performance.now() - probe)
          if (rtt != null) jitter += 0.3 * (Math.abs(next - rtt) - jitter)
          rtt = next
          probe = undefined
        }
        return
      }
      if (packet.type === 'snapshot' && packet.round === round) {
        frames++
        if (packet.delta) deltas++
        if (role === 'screen' && Number.isFinite(packet.data?.survived_ms)) {
          const delay = performance.now() - started - packet.data.survived_ms
          lag = Math.max(0, Math.round(delay))
        }
      }
      return packet
    }
    function write(data) {
      ws.send(data)
      up += bytes(data)
    }
    function send(packet, urgent) {
      const now = performance.now()
      const s = packet.data,
        seq = packet.snapshot_seq
      const binary = active && seq && codec.encode(packet, now, urgent, s.ready || s.paused || s.ending)
      if (binary && binary[3] & 1) deltas++
      if (seq && active) {
        if (times.size >= 12) times.delete(times.keys().next().value)
        times.set(seq, now)
      }
      frames++
      write(binary || JSON.stringify(packet))
    }
    function ack(seq) {
      const t = times.get(seq)
      if (t !== undefined) adapt(performance.now() - t)
      times.delete(seq)
    }
    function report(queue) {
      if (!active || ws.readyState !== WebSocket.OPEN) return
      const now = performance.now(),
        sec = (now - last) / 1000
      if (sec < 0.5) return
      probe = Math.floor(now)
      const data = {
        probe,
        rtt: rtt == null ? null : Math.round(rtt),
        jitter: Math.round(jitter),
        queue: Math.min(65535, queue),
        fps: now - lastDraw < 1000 ? fps : 0,
        up: Math.round(up / sec),
        down: Math.round(down / sec),
        interval,
        frames,
        deltas,
        skipped,
        lag,
      }
      last = now
      up = down = frames = deltas = skipped = 0
      lag = null
      write(JSON.stringify({ type: 'net_stats', data, round }))
    }
    return {
      room,
      read,
      write,
      ack,
      send,
      report,
      skip(blocked = true) {
        skipped++
        if (blocked) adapt(0, true)
      },
      draw(n) {
        if (Number.isInteger(n) && n >= 0) {
          fps = Math.min(1000, n)
          lastDraw = performance.now()
        }
      },
      cadence: () => interval,
    }
  }
})()
