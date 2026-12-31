export const cols = 8, rows = 14
// A pack mixes short corners and bars with larger pieces. Gold cells
// detonate their column when their row clears, including across gaps.
const shapes = [
  ['13', '51'], ['222'], ['33', '3.'], ['444', '.4.'], ['55.', '.55'],
  ['6666'], ['.31', '33.'], ['2.2', '212'], ['44', '4.', '4.']
]
export const cells = piece => piece.flatMap((line, y) =>
  [...line].flatMap((v, x) => v === '.' ? [] : [[x, y, Number(v)]]))
export const delay = s => Math.max(160, 780 - 55 * Math.floor(s.lines / 4))

function draw(s) {
  if (!s.bag.length) {
    s.bag = shapes.map((_, i) => i)
    for (let i = s.bag.length - 1; i > 0; i--) {
      s.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0
      const j = Math.floor(s.rng / 4294967296 * (i + 1))
      ;[s.bag[i], s.bag[j]] = [s.bag[j], s.bag[i]]
    }
  }
  return shapes[s.bag.pop()]
}

function fits(s, x, y, points = cells(s.piece)) {
  return points.every(([dx, dy]) => {
    const u = x + dx, v = y + dy
    return u >= 0 && u < cols && v >= 0 && v < rows && !s.grid[v * cols + u]
  })
}

function spawn(s) {
  s.piece = s.next
  s.x = Math.floor((cols - s.piece[0].length) / 2)
  s.y = 0
  s.next = draw(s)
  if (!fits(s, s.x, 0)) s.end = 'stack'
  return s
}

export function create(seed) {
  const grid = Array(cols * rows).fill(0)
  // Two open lanes let the player try a chain clear on the first drop.
  grid.splice(-24, 24, 0, 4, 0, 0, 0, 0, 3, 3,
                     2, 4, 5, 0, 0, 2, 2, 3,
                     2, 2, 5, 0, 0, 6, 6, 6)
  return spawn({ grid, next: shapes[0], score: 0, lines: 0, drops: 0, rng: seed, bag: [] })
}

export function landing(s, points = cells(s.piece)) {
  let y = s.y
  while (fits(s, s.x, y + 1, points)) y++
  return y
}

function lock(s, y) {
  const grid = s.grid.slice()
  for (const [dx, dy, color] of cells(s.piece)) grid[(y + dy) * cols + s.x + dx] = color
  const cleared = [], beams = new Set(), keep = []
  for (let r = 0; r < rows; r++) {
    const line = grid.slice(r * cols, (r + 1) * cols)
    if (line.every(Boolean)) {
      cleared.push(r)
      line.forEach((v, x) => { if (v === 1) beams.add(x) })
    } else keep.push(...line)
  }
  const n = cleared.length
  const result = Array(n * cols).fill(0).concat(keep.map((v, i) => beams.has(i % cols) ? 0 : v))
  return spawn({
    ...s, grid: result, bag: s.bag.slice(), lines: s.lines + n, drops: s.drops + 1,
    score: s.score + 5 + 100 * n * n + 30 * beams.size,
    cleared, beams: [...beams]
  })
}

export function act(s, key) {
  if (s.end) return s
  if (key === 'drop') return lock(s, landing(s))
  if (key === 'tick' || key === 'down')
    return fits(s, s.x, s.y + 1) ? { ...s, y: s.y + 1 } : lock(s, s.y)
  if (key === 'rotate') {
    const piece = [...s.piece[0]].map((_, x) => s.piece.map(row => row[x]).reverse().join(''))
    const points = cells(piece)
    const y = Math.min(s.y, rows - piece.length)
    for (const dx of [0, -1, 1, -2, 2, -3])
      if (fits(s, s.x + dx, y, points)) return { ...s, piece, x: s.x + dx, y }
  }
  if (key === 'left' || key === 'right') {
    const x = s.x + (key === 'left' ? -1 : 1)
    if (fits(s, x, s.y)) return { ...s, x }
  }
  return s
}

export function demo(s) {
  if (!s.drops) return s.y < 3 ? act(s, 'tick') : act(s, 'drop')
  if (s.y < 2) return act(s, 'tick')
  let best, cost = Infinity
  for (let i = 0; i < 4; i++, s = act(s, 'rotate')) {
    for (let x = 0; x <= cols - s.piece[0].length; x++) {
      if (!fits(s, x, s.y)) continue
      const next = act({ ...s, x }, 'drop')
      const weight = next.grid.reduce((sum, v, j) => sum + (v ? (rows - Math.floor(j / cols)) ** 2 : 0), 0)
      if (weight < cost) { cost = weight; best = next }
    }
  }
  return best
}
