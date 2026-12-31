// SP snapshots are independently decodable, even if the network drops all
// previous frames. Keep the room's score and timing fields in plain JSON.
const columns = {
  aniso_tide: {
    en: 'x y kind v hp max b hit cd phase round focus zapped',
    shots: 'x y vy green bird gravity vx',
    balls: 'x y vx vy type',
    loot: 'x y kind',
    bits: 'x y l c count seed',
  },
  aniso_edge: {
    E: 'x y k hp max dir state age cd hurt stun knock vy turn phase seed walk type aim wind struck ox',
    B: 'x y dx dy life c grounded',
    V: 'x y kind c life time a size',
  },
  aniso_orbit: {
    notes: 'at lane len held done',
    burst: 'lane at a r',
  },
}
for (const schema of Object.values(columns)) for (const key in schema) schema[key] = schema[key].split(' ')

const round = (n) => (typeof n === 'number' ? Math.round(n * 1000) / 1000 : n)
function rounded(source) {
  const copy = {}
  for (const key in source) copy[key] = round(source[key])
  return copy
}

export function encode(state) {
  const s = rounded(state)
  const schema = columns[s.game]
  s.packed = 1
  if (s.game === 'aniso_tide') {
    // An extra column would make older packed:1 decoders reject the row.
    // Keep enemy and pickup IDs in one optional array in row order.
    s.ids = state.en.map((e) => e.id)
    for (const item of state.loot) s.ids.push(item.id)
  }
  for (const key in schema) {
    const names = schema[key]
    s[key] = state[key].map((item) => {
      const row = []
      for (let j = 0; j < names.length; j++) {
        const v = item[names[j]]
        if (v !== undefined) row[j] = round(v)
      }
      return row
    })
  }
  if (s.H) {
    s.H = rounded(s.H)
    if (s.H.act) {
      // Authored animation tables are identical on both sides.
      s.H.act = rounded(s.H.act)
      delete s.H.act.cut
      delete s.H.act.spec
    }
    s.trail = s.trail.map((v) => ({ age: round(v.age), p: rounded(v.p) }))
  }
  return s
}

export function decode(state) {
  if (!state.packed) return state // A round started on the previous game pack.
  const schema = columns[state.game]
  if (!schema || state.packed !== 1) return null
  const s = { ...state }
  for (const key in schema) {
    if (!Array.isArray(s[key])) return null
    const names = schema[key]
    const rows = []
    for (const row of s[key]) {
      if (!Array.isArray(row) || row.length > names.length) return null
      const item = {}
      for (let j = 0; j < row.length; j++) if (row[j] != null) item[names[j]] = row[j]
      rows.push(item)
    }
    s[key] = rows
  }
  if (s.game === 'aniso_tide' && Array.isArray(s.ids)) {
    let i = 0
    for (const rows of [s.en, s.loot]) {
      for (const item of rows) {
        const id = s.ids[i++]
        if (Number.isSafeInteger(id)) item.id = id
      }
    }
    delete s.ids
  }
  delete s.packed
  return s
}

// Interpolate only the artwork. Scores, hits, spawns, player input and the
// state used to resume a round always come from the phone's latest packet.
function blend(prev, next, keys, f) {
  if (!prev) return next
  const out = { ...next }
  for (const key of keys) {
    if (Number.isFinite(next[key]) && Number.isFinite(prev[key])) out[key] += (next[key] - prev[key]) * f
  }
  return out
}
const xy = ['x', 'y']
function actors(old, rows, id, f) {
  return rows.map((item) => {
    // Older Tide frames have no stable IDs. Show their confirmed positions
    // instead of guessing from a rounded phase or a reused array index.
    if (item[id] == null) return item
    return blend(old.find((v) => v[id] === item[id]), item, xy, f)
  })
}
// Reuse presentation objects only. The phone and retained snapshots never
// own the writable rows. Refill optional fields once per incoming packet.
function borrow(rows, pool) {
  if (!pool) return rows.map((b) => ({ ...b }))
  if (pool.source !== rows) {
    pool.source = rows
    for (let i = 0; i < rows.length; i++) {
      const obj = (pool.items[i] ??= {})
      for (const key in obj) if (!Object.hasOwn(rows[i], key)) delete obj[key]
      Object.assign(obj, rows[i])
    }
    pool.visible = pool.items.slice(0, rows.length)
  }
  return pool.visible
}
function flight(rows, dt, dx, dy, pool) {
  const out = borrow(rows, pool)
  for (let i = 0; i < rows.length; i++) {
    const b = rows[i]
    out[i].x = b.x + (b[dx] ?? 540) * dt
    out[i].y = b.y + b[dy] * dt + (b.gravity || 0) * dt * dt * 0.5
  }
  return out
}

// A short interval after input is not a reliable velocity estimate. Where
// available use the engine's presentation-only projection on a fresh copy.
export function sample(a, b, f, project, seconds, pools) {
  if (b.game === 'aniso_orbit') {
    if (a.beat > b.beat || b.beat - a.beat > 1.8) return b
    if (project && b.transportPaused !== undefined) {
      const s = { ...b }
      project(s, seconds)
      return s
    }
    return blend(a, b, ['beat'], f)
  }
  if (a.wave !== b.wave || a.stage !== b.stage) return b
  if (b.game === 'aniso_tide') {
    const velocity = project && Number.isFinite(b.vx) && Number.isFinite(b.vy)
    const s = blend(a, b, velocity ? ['power'] : ['t', 'x', 'y', 'power'], f)
    if (velocity) project(s, seconds)
    const dt = s.t - b.t
    s.en = actors(a.en, b.en, 'id', f)
    s.loot = actors(a.loot, b.loot, 'id', f)
    if (!b.blast) {
      s.shots = flight(b.shots, dt, 'vx', 'vy', pools?.shots)
      s.balls = flight(b.balls, dt, 'vx', 'vy', pools?.balls)
      s.bits = borrow(b.bits, pools?.effects)
      for (let i = 0; i < s.bits.length; i++) s.bits[i].l = b.bits[i].l - dt
    }
    return s
  }
  const s = blend(a, b, project ? ['camera'] : ['clock', 'elapsed', 'camera', 'stageAge'], f)
  if (project) {
    s.H = { ...b.H }
    project(s, seconds)
  } else {
    s.H = blend(a.H, b.H, ['x', 'y', 'run'], f)
    if (a.H.act && b.H.act && a.H.act.originTime === b.H.act.originTime)
      s.H.act = blend(a.H.act, b.H.act, ['age', 'u', 'swing'], Math.min(0, f))
  }
  s.E = actors(a.E, b.E, 'seed', f)
  const dt = s.clock - b.clock
  s.B = flight(b.B, dt, 'dx', 'dy', pools?.shots)
  s.V = borrow(b.V, pools?.effects)
  for (let i = 0; i < s.V.length; i++) s.V[i].time = Math.max(0, Math.min(b.V[i].life, b.V[i].time - dt))
  return s
}

// Use the game's elapsed time where possible: Edge advances in discrete
// 1/120 s steps even when the sender's display refreshes at 144 Hz.
function timestamp(s) {
  const seconds = s.game === 'aniso_edge' ? s.elapsed : s.game === 'aniso_tide' ? s.t : undefined
  return Number.isFinite(seconds) ? seconds * 1000 : s.survived_ms
}
export function playback(paint, project) {
  let prev, latest, received, offset, raf
  const pools = { shots: { items: [] }, balls: { items: [] }, effects: { items: [] } }
  let jitter = 0,
    lastPaint = -Infinity
  // One lost packet should not freeze playback. Orbit's beat advances at a
  // known tempo and can bridge a longer gap than a moving character.
  const limit = (s) => (s.game === 'aniso_orbit' ? 245 : 185)
  function stop() {
    cancelAnimationFrame(raf)
    prev = latest = offset = raf = undefined
    jitter = 0
    lastPaint = -Infinity
  }
  function frame(now) {
    raf = undefined
    // If the phone goes away, restore its last confirmed board and stop.
    if (now - received >= limit(latest)) {
      paint(latest)
      stop()
      return
    }
    if (now > lastPaint) render(now)
    raf = requestAnimationFrame(frame)
  }
  function render(now) {
    const gap = timestamp(latest) - timestamp(prev)
    const age = Math.max(0, now - offset - timestamp(latest))
    const rhythm = latest.game === 'aniso_orbit'
    const ahead = Math.min(age, rhythm ? 215 : 105)
    // A stable LAN needs no interpolation delay. Absorb jitter only for
    // remote actors and camera motion, never the hero or beat clock.
    const reserve = Math.min(gap * 0.65, 18, Math.max(0, jitter - 3))
    const f = rhythm ? ahead / gap : Math.min((ahead - reserve) / gap, 1.5, 75 / gap)
    paint(sample(prev, latest, f, project, ahead / 1000, pools))
    lastPaint = now
  }
  function push(s, urgent = false) {
    const now = performance.now()
    const gap = latest && timestamp(s) - timestamp(latest)
    const idle = s.ready || s.paused || s.ending || s.transportPaused
    // A late board from a previous host must not rewind the running clock.
    // A fresh start, pause, takeover or result still resets prediction.
    if (!idle && latest && s.survived_ms < latest.survived_ms) return
    if (idle || !latest || gap < 0 || gap > limit(s)) {
      stop()
      paint(s)
      if (idle) return
    }
    if (latest && gap > 0) jitter += 0.2 * (Math.min(80, Math.abs(now - received - gap)) - jitter)
    received = now
    // The two devices need not share a wall clock. Track the fastest recent
    // arrival and allow slow drift, ignoring transient Wi-Fi queueing.
    offset = Math.min((offset ?? Infinity) + 0.25, now - timestamp(s))
    if (gap !== 0) prev = latest
    else if (!prev) paint(s)
    latest = s
    if (prev && urgent) render(now)
    if (prev && raf === undefined) raf = requestAnimationFrame(frame)
  }
  return { push, stop }
}
