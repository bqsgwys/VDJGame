export const cols = 12, rows = 18
const offsets = { up: -cols, right: 1, down: cols, left: -1 }
const x = i => i % cols
const y = i => Math.floor(i / cols)
const distance = (a, b) => Math.abs(x(a) - x(b)) + Math.abs(y(a) - y(b))

export function create(seed) {
  return {
    snake: [101, 100, 99, 111, 123, 122, 121],
    dir: 1, queue: [], food: [104, 39, 177], rng: seed, eaten: 0, score: 0
  }
}

export const delay = s => Math.max(110, 300 - Math.floor(s.eaten / 3) * 16)
export const golden = s => s.eaten % 5 === 4

// The slide renderer trims the previous tail while drawing the next head.
// A merged update can span a corner, so only slide a single complete step.
export function singleStep(old, next) {
  const growth = next.snake.length - old.snake.length
  return (growth === 0 || growth === 1) && distance(old.snake[0], next.snake[0]) === 1 &&
    next.snake.every((cell, i) => i === 0 || old.snake[i - 1] === cell)
}

function advance(s) {
  const dir = s.queue[0] ?? s.dir
  const head = s.snake[0] + dir
  const eating = s.food.includes(head)
  // Moving into the departing tail is legal on a non-growth step.
  const body = eating ? s.snake : s.snake.slice(0, -1)
  if (head < 0 || head >= rows * cols || distance(head, s.snake[0]) !== 1)
    return { ...s, end: 'wall' }
  if (body.includes(head)) return { ...s, end: 'bite' }
  const next = { ...s, dir, queue: s.queue.slice(1), snake: [head, ...body] }
  if (!eating) return next
  next.score += golden(s) ? 50 : 10
  next.eaten++
  const occupied = new Set(next.snake)
  next.food = s.food.filter(i => i !== head)
  const free = []
  for (let i = 0; i < rows * cols; i++) if (!occupied.has(i) && !next.food.includes(i)) free.push(i)
  if (occupied.size === rows * cols) return { ...next, end: 'full' }
  if (!free.length) return next
  next.rng = (Math.imul(s.rng, 1664525) + 1013904223) >>> 0
  next.food.push(free[Math.floor(next.rng / 4294967296 * free.length)])
  return next
}

export function act(s, key) {
  if (s.end) return s
  if (key === 'tick') return advance(s)
  const dir = offsets[key], last = s.queue.at(-1) ?? s.dir
  if (!dir || s.queue.length === 2 || Math.abs(last) === Math.abs(dir)) return s
  return { ...s, queue: [...s.queue, dir] }
}

// Offline spectator preview only.
export function demo(s) {
  const nearest = t => Math.min(...s.food.map(i => distance(t.snake[0], i)))
  return Object.keys(offsets)
    .filter(k => offsets[k] !== -s.dir)
    .map(k => advance(act(s, k)))
    .sort((a, b) => Number(!!a.end) - Number(!!b.end) ||
      nearest(a) - nearest(b))[0]
}
