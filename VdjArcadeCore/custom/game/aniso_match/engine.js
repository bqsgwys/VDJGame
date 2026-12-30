// ANISO-MATCH · 连锁爆破版. Only the phone (or a standalone demo) runs the rules.
export const W = 6,
  N = 60
// Numeric tile = original colour + six times the special type.
export const BLAST = 1,
  CROSS = 2,
  PRISM = 3
export const kind = (v) => Math.floor(v / 6),
  color = (v) => (kind(v) === PRISM ? -1 : v % 6)
const special = (v, type) => (v % 6) + 6 * type
export const col = (i) => i % W,
  row = (i) => Math.floor(i / W)
export const adjacent = (a, b) =>
  a >= 0 && b >= 0 && a < N && b < N && Math.abs(col(a) - col(b)) + Math.abs(row(a) - row(b)) === 1
function swap(cells, i, j) {
  ;[cells[i], cells[j]] = [cells[j], cells[i]]
}

// Merge intersecting runs before deciding rewards. Two independent runs
// get separate rewards, a T, L or plus shape gets just one cross.
function groups(cells) {
  const result = []
  for (let d of [1, W])
    for (let i = 0; i < N; i++) {
      const hue = color(cells[i])
      if (hue < 0 || ((d === 1 ? col(i) : row(i)) > 0 && color(cells[i - d]) === hue)) continue
      const line = []
      for (let k = i; k < N && (d === W || row(k) === row(i)) && color(cells[k]) === hue; k += d) line.push(k)
      if (line.length < 3) continue
      const item = {
        tiles: new Set(line),
        longest: line.length,
        center: line[Math.floor(line.length / 2)],
        joint: -1
      }
      for (let j = result.length - 1; j >= 0; j--) {
        const other = result[j],
          joint = line.find((k) => other.tiles.has(k))
        if (joint === undefined) continue
        item.joint = joint
        item.longest = Math.max(item.longest, other.longest)
        for (const k of other.tiles) item.tiles.add(k)
        result.splice(j, 1)
      }
      result.push(item)
    }
  return result
}
function reward(group) {
  return group.longest >= 5 ? PRISM : group.joint >= 0 ? CROSS : group.longest === 4 ? BLAST : 0
}
function radius(cells, i, type, hue) {
  const targets = []
  for (let j = 0; j < N; j++) {
    const x = Math.abs(col(i) - col(j)),
      y = Math.abs(row(i) - row(j))
    if (
      i === j ||
      (type === BLAST && x <= 1 && y <= 1) ||
      (type === CROSS && (!x || !y)) ||
      (type === PRISM && (hue === -1 || color(cells[j]) === hue))
    )
      targets.push(j)
  }
  return targets
}
function commonColor(cells) {
  const count = [0, 0, 0, 0, 0, 0]
  for (let v of cells) if (color(v) >= 0) count[color(v)]++
  return count.indexOf(Math.max(...count))
}
// Build successive explosion fronts on the unchanged board. Do not pay
// twice for overlapping blasts. Enqueue struck bombs for the next wave.
export function resolve(cells, pair = []) {
  const start = new Set(),
    gifts = new Map(),
    triggered = new Set(),
    removed = new Set(),
    waves = []
  for (const group of groups(cells)) {
    const type = reward(group)
    const pivot = [group.joint, ...pair, group.center, ...group.tiles].find(
      (i) => group.tiles.has(i) && kind(cells[i]) === 0
    )
    if (type && pivot !== undefined) gifts.set(pivot, special(cells[pivot], type))
    for (const i of group.tiles) if (!gifts.has(i)) start.add(i)
  }
  for (const i of pair) if (kind(cells[i])) start.add(i)
  let current = start
  while (current.size) {
    const next = new Set(),
      hits = new Set(),
      bursts = []
    for (const i of current) {
      if (removed.has(i)) continue
      hits.add(i)
      const type = kind(cells[i])
      if (!type || triggered.has(i)) continue
      triggered.add(i)
      const hue =
        type === PRISM
          ? pair.length === 2 && pair.includes(i)
            ? color(cells[pair[0] === i ? pair[1] : pair[0]])
            : commonColor(cells)
          : color(cells[i])
      const targets = radius(cells, i, type, hue)
      bursts.push({ i, type, targets })
      for (const j of targets) {
        if (removed.has(j) || gifts.has(j)) continue
        if (kind(cells[j]) && !current.has(j)) next.add(j)
        else hits.add(j)
      }
    }
    if (hits.size) waves.push({ hits, bursts })
    for (const i of hits) removed.add(i)
    current = next
  }
  return { waves, removed, gifts }
}
export function bestMove(cells, firstOnly = false) {
  let best = -1,
    pair
  for (let i = 0; i < N; i++)
    for (let j of [i + 1, i + W]) {
      if (!adjacent(i, j) || (cells[i] === cells[j] && !kind(cells[i]))) continue
      swap(cells, i, j)
      const result = resolve(cells, [j, i])
      swap(cells, i, j)
      if (!result.removed.size) continue
      if (firstOnly) return [i, j]
      const value = result.removed.size + result.waves.length * 6 + result.gifts.size * 9 + Math.random() * 2
      if (value > best) {
        pair = [i, j]
        best = value
      }
    }
  return pair
}

// The room seed and the refill cursor belong to the player snapshot. Random
// tie-breaking in the demonstration never consumes the refill sequence.
function nextRandom(state) {
  state.rng = (Math.imul(1664525, state.rng) + 1013904223) >>> 0
  return state.rng / 4294967296
}
const randomColor = (state) => Math.floor(nextRandom(state) * 6)

function deal(state) {
  const cells = (state.cells = [])
  state.dry = 0
  for (let i = 0; i < N; i++) {
    let v
    do {
      v = randomColor(state)
    } while (
      (col(i) >= 2 && cells[i - 1] === v && cells[i - 2] === v) ||
      (cells[i - W] === v && cells[i - 2 * W] === v)
    )
    cells.push(v)
  }
  for (const [i, t] of [
    [14, BLAST],
    [26, CROSS],
    [46, PRISM]
  ])
    cells[i] = special(cells[i], t)
}
function refill(state, { removed, gifts }) {
  const { cells } = state
  for (const [i, v] of gifts) cells[i] = v
  const fall = [],
    arrivals = []
  let total = 0
  for (let x = 0; x < W; x++) {
    let dest = N - W + x
    for (let k = dest; k >= 0; k -= W)
      if (!removed.has(k)) {
        cells[dest] = cells[k]
        fall[dest] = (dest - k) / W
        if (kind(cells[k])) total++
        dest -= W
      }
    const count = row(dest) + 1
    for (; dest >= 0; dest -= W) {
      fall[dest] = count
      arrivals.push(dest)
      cells[dest] = randomColor(state)
    }
  }
  state.dry = total === 0 ? state.dry + 1 : 0
  for (const k of arrivals) {
    if (total >= 5) break
    if (state.dry >= 4 || nextRandom(state) < 0.045) {
      const r = nextRandom(state)
      cells[k] = special(cells[k], r < 0.52 ? BLAST : r < 0.84 ? CROSS : PRISM)
      total++
      state.dry = 0
    }
  }
  return fall
}

export function newBoard(seed) {
  const state = { rng: seed >>> 0, score: 0, combo: 1 }
  deal(state)
  return state
}

// A turn is deterministic from a settled board, one gesture and its tempo.
// A replacement phone can reconstruct unfinished waves without scoring twice.
export function planTurn(before, [i, j], bpm) {
  const state = { ...before, cells: before.cells.slice() }
  const { cells } = state
  const direct = i === j && i >= 0 && i < N && kind(cells[i]) > 0
  if (!direct && !adjacent(i, j)) return []
  const beat = 60000 / Math.max(110, Math.min(175, bpm || 138))
  const frames = []
  function frame(beats, fx) {
    frames.push({
      cells: cells.slice(),
      score: state.score,
      combo: state.combo,
      ms: Math.round(beat * beats),
      fx
    })
  }
  if (!direct) {
    frame(0.36, { pair: [i, j] })
    swap(cells, i, j)
  }
  let plan = resolve(cells, direct ? [i] : [j, i])
  if (!plan.removed.size) {
    frame(0.32, { pair: [i, j], miss: true })
    swap(cells, i, j)
  }
  let chain = 0
  while (plan.removed.size) {
    const gone = []
    for (const { hits, bursts } of plan.waves) {
      state.combo = ++chain
      state.score += hits.size * 10 * chain
      frame(bursts.length ? 0.58 : 0.33, {
        remove: [...hits],
        bursts,
        gone: gone.slice(),
        gifts: Object.fromEntries(plan.gifts)
      })
      gone.push(...hits)
    }
    const fall = refill(state, plan)
    frame(Math.max(...fall) > 4 ? 0.6 : 0.44, { fall })
    plan = resolve(cells)
  }
  if (!bestMove(cells, true)) deal(state)
  frames.push(state)
  return frames
}
