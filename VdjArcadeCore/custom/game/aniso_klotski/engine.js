export const cols = 4, rows = 5, exit = 13
export const size = id => id === 0 ? [2, 2] : id <= 4 ? [1, 2] : id === 5 ? [2, 1] : [1, 1]
export const x = i => i % cols
export const y = i => Math.floor(i / cols)

// A reset followed by a move can arrive as one update. A difference of
// one in the move counter alone does not guarantee a single tile slid.
export function singleStep(old, next) {
  if (Math.abs(old.moves - next.moves) !== 1) return false
  let moved = false
  for (let id = 0; id < next.blocks.length; id++) {
    const from = old.blocks[id], to = next.blocks[id]
    if (from === to) continue
    if (moved || Math.abs(x(to) - x(from)) + Math.abs(y(to) - y(from)) !== 1) return false
    moved = true
  }
  return moved
}

// 横刀立马. Store the upper left corner of each block, never a partial drag.
export function create() {
  return { blocks: [1, 0, 3, 8, 11, 9, 13, 14, 16, 19], moves: 0, history: [], score: 0 }
}

export function at(blocks, cell) {
  return blocks.findIndex((p, id) => {
    const [w, h] = size(id)
    return x(cell) >= x(p) && x(cell) < x(p) + w && y(cell) >= y(p) && y(cell) < y(p) + h
  })
}

export function slide(blocks, id, delta) {
  const p = blocks[id], [w, h] = size(id)
  const u = x(p) + (Math.abs(delta) === 1 ? delta : 0)
  const v = y(p) + (Math.abs(delta) === cols ? Math.sign(delta) : 0)
  if (u < 0 || v < 0 || u + w > cols || v + h > rows) return false
  return blocks.every((q, other) => {
    const [a, b] = size(other)
    return id === other || u + w <= x(q) || x(q) + a <= u || v + h <= y(q) || y(q) + b <= v
  })
}

export function act(s, action) {
  if (s.end) return s
  if (action === 'reset') return create()
  if (action === 'undo') {
    if (!s.history.length) return s
    const [id, from] = s.history.at(-1)
    const blocks = s.blocks.slice()
    blocks[id] = from
    return { ...s, blocks, moves: s.moves - 1, history: s.history.slice(0, -1), score: y(blocks[0]) * 100 }
  }
  const { id, delta } = action
  if (!Number.isInteger(id) || id < 0 || id >= s.blocks.length || ![-cols, -1, 1, cols].includes(delta) || !slide(s.blocks, id, delta)) return s
  const blocks = s.blocks.slice(), moves = s.moves + 1
  const history = [...s.history.slice(-255), [id, blocks[id]]]
  blocks[id] += delta
  if (blocks[0] === exit)
    return { blocks, moves, history, score: Math.max(1000, 10000 - moves * 10), end: 'escape' }
  return { blocks, moves, history, score: y(blocks[0]) * 100 }
}

export function demo(s) {
  const opening = [[8, 1], [9, -1], [3, 4], [4, 4], [5, -1], [7, -4], [7, 1], [6, 1], [6, -4]]
  if (s.moves === opening.length) return create()
  const [id, delta] = opening[s.moves]
  return act(s, { id, delta })
}
