// Adapted from ANISO-MATCH's rules and 1,500-turn simulation.
import assert from 'node:assert/strict'
import {
  N,
  BLAST,
  CROSS,
  PRISM,
  row,
  col,
  adjacent,
  kind,
  resolve,
  newBoard,
  planTurn,
  bestMove
} from '../custom/game/aniso_match/engine.js'

const empty = () => Array.from({ length: N }, (_, i) => (row(i) * 2 + col(i)) % 5)
const special = (type, color = 0) => type * 6 + color
function line(keys, type) {
  const cells = empty()
  for (const k of keys) cells[k] = 5
  const { gifts, removed } = resolve(cells)
  assert.equal(gifts.size, 1)
  assert.equal(kind([...gifts.values()][0]), type)
  assert.equal(removed.size, keys.length - 1)
}
line([6, 7, 8, 9], BLAST)
line([13, 14, 15, 16, 17], PRISM)
line([8, 14, 20, 26], BLAST)
line([7, 8, 9, 14, 20], CROSS)
line([7, 8, 9, 13, 19], CROSS)
for (const [index, type, count] of [
  [0, BLAST, 4],
  [27, BLAST, 9],
  [12, CROSS, 15]
]) {
  const cells = empty()
  cells[index] = special(type, cells[index])
  assert.equal(resolve(cells, [index]).removed.size, count)
}
const bombs = empty()
for (const [i, t] of [
  [14, BLAST],
  [15, CROSS],
  [45, BLAST]
])
  bombs[i] = special(t, bombs[i])
assert.equal(resolve(bombs, [14, 13]).waves.length, 3)
const rainbow = empty()
rainbow[32] = special(PRISM)
assert.equal(resolve(rainbow, [32, 33]).removed.size, 13)
assert.equal(resolve(rainbow, [32]).removed.size, 13)
rainbow[33] = special(PRISM, 2)
assert.equal(resolve(rainbow, [32, 33]).removed.size, N)

const start = newBoard(77)
assert.deepEqual(start, newBoard(77))
assert.deepEqual(
  [14, 26, 46].map((i) => kind(start.cells[i])),
  [BLAST, CROSS, PRISM]
)
assert.deepEqual(planTurn(start, [1, 1], 120), [])
assert.deepEqual(planTurn(start, [5, 6], 120), [])
const plain = { ...start, cells: empty() }
assert.equal(bestMove(plain.cells), undefined)
const reshuffled = planTurn(plain, [0, 1], 120).at(-1)
assert(bestMove(reshuffled.cells))
assert.equal(reshuffled.score, plain.score)
const playable = { ...plain, cells: bombs }
assert.deepEqual(planTurn(playable, [0, 1], 120).at(-1), playable)
const slow = planTurn(start, [14, 14], 80),
  fast = planTurn(start, [14, 14], 200)
assert(slow[0].ms > fast[0].ms)
assert.deepEqual(slow.at(-1), fast.at(-1))
assert.equal(slow[0].score, 90)
assert.equal(planTurn({ ...start, cells: rainbow }, [32, 33], 130)[1].score, 600)

// Test a different refill sequence each turn and repeat it from serialized
// data as a replacement phone would. Overlapping waves must never pay twice.
let state = start,
  maxCombo = 0
for (let n = 0; n < 1500; n++) {
  const pair = bestMove(state.cells, true)
  assert(pair && adjacent(...pair))
  const copy = JSON.parse(JSON.stringify(state))
  const phases = planTurn(state, pair, 140)
  assert.deepEqual(state, copy)
  assert.deepEqual(planTurn(copy, pair, 140), phases)
  let score = state.score,
    combo = 0
  const gone = new Set()
  for (const { fx } of phases) {
    if (fx?.fall) gone.clear()
    if (!fx?.remove) continue
    for (const i of fx.remove) {
      assert(!gone.has(i) && !fx.gifts[i])
      gone.add(i)
    }
    score += fx.remove.length * 10 * ++combo
  }
  state = phases.at(-1)
  assert.equal(state.score, score)
  assert.equal(state.combo, combo)
  maxCombo = Math.max(maxCombo, combo)
  assert(state.cells.length === 60 && state.cells.every((x) => Number.isInteger(x) && x >= 0 && x <= 23))
  assert.equal(resolve(state.cells).removed.size, 0)
}
assert(maxCombo >= 3)
console.log('ANISO-MATCH rules passed · 1500 turns · max combo', maxCombo)
