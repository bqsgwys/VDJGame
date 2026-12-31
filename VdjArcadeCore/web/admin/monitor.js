;(() => {
  const net = ArcadeSocket,
    $ = (id) => document.getElementById(id)
  const roles = ['p1', 'p2', 'screen'],
    samples = new Map()
  let room
  const rate = (n) => (n == null ? '—' : (n / 1024).toFixed(1) + ' KB/s')
  function render() {
    const now = performance.now()
    const stats = {}
    for (const role of roles) {
      const row = $('perf-' + role)
      const sample = samples.get(role)
      const s = sample && now - sample.at < 3200 ? sample.data : null
      if (s) stats[role] = s
      row.classList.toggle('online', !!s)
      const values = [
        s?.fps || '—',
        s?.rtt ?? '—',
        s?.rtt == null ? '—' : s.jitter,
        role === 'screen' ? '—' : (s?.queue ?? '—'),
      ]
      row.querySelectorAll('b').forEach((b, i) => {
        b.textContent = values[i]
      })
    }
    const live = room?.phase === 'PLAYING'
    const peers = live ? room.active_players.map((k) => stats[k]).filter(Boolean) : []
    const stage = stats.screen
    const list = stage ? [...peers, stage] : peers
    const sum = (k) => peers.reduce((n, s) => n + s[k], 0)
    const slow = peers.some((s) => s.interval > 31)
    const high = list.some((s) => s.rtt > 60 || s.jitter > 18 || s.queue >= 2)
    const label = $('quality')
    const missing = live && (!stage || peers.length < room.active_players.length)
    const waiting = !list.length || list.some((s) => s.rtt == null)
    label.textContent = missing
      ? '等待设备'
      : waiting
        ? '等待采样'
        : high
          ? '有波动'
          : slow
            ? '已降频'
            : '网络正常'
    label.dataset.status = missing || waiting ? 'idle' : high ? 'bad' : slow ? 'slow' : 'ok'
    $('upload').textContent = rate(peers.length ? sum('up') : null)
    $('download').textContent = rate(stage?.down)
    $('lag').textContent = live && stage?.lag != null ? stage.lag + ' ms' : '—'
    $('pace').textContent = !live
      ? room?.auto_demo
        ? '大屏演示'
        : '暂无对局'
      : room.mode === '2p'
        ? '双人对局'
        : slow
          ? '自动降频'
          : '低延迟'
    const frames = sum('frames')
    $('saved').textContent = frames
      ? '增量 ' + Math.round((sum('deltas') * 100) / frames) + '%  ·  合并 ' + sum('skipped') + ' 帧'
      : ''
  }
  net.on('connected', (on) => {
    if (!on) {
      samples.clear()
      room = null
      render()
    }
  })
  net.on('room_state', (s) => {
    if (room?.round !== s.round || room.phase !== s.phase) samples.clear()
    room = s
    for (const role of ['p1', 'p2']) if (!s.online[role]) samples.delete(role)
    render()
  })
  net.on('net_stats', (data, packet) => {
    if ((packet.round ?? 0) === room?.round && roles.includes(packet.from))
      samples.set(packet.from, { data, at: performance.now() })
  })
  setInterval(render, 1000)
})()
