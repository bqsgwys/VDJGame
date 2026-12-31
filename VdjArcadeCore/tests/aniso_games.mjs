import assert from 'node:assert/strict'
import * as snake from '../custom/game/aniso_snake/engine.js'
import * as blocks from '../custom/game/aniso_blocks/engine.js'
import * as puzzle from '../custom/game/aniso_klotski/engine.js'

// A replacement phone must reach the same next state from just the JSON
// snapshot. Rendering also needs its previous state to remain untouched.
function play(engine, state, key) {
  const saved = JSON.parse(JSON.stringify(state))
  const next = engine.act(state, key)
  assert.deepEqual(state, saved)
  assert.deepEqual(engine.act(saved, key), next)
  assert(Number.isSafeInteger(next.score) && next.score >= 0)
  return next
}
let s = snake.create(14)
assert.equal(snake.act(s, 'left'), s)
const turn = play(snake, s, 'up')
assert.equal(snake.act(turn, 'down'), turn)
const corner = play(snake, turn, 'left')
assert.equal(snake.act(corner, 'down'), corner)
assert.equal(play(snake, play(snake, corner, 'tick'), 'tick').snake[0], s.snake[0] - snake.cols - 1)
const up = snake.act(corner, 'tick')
assert(snake.singleStep(s, up))
assert(!snake.singleStep(s, snake.act(up, 'tick')))
for (let i = 0; i < 3; i++) s = play(snake, s, 'tick')
assert.equal(s.eaten, 1)
assert.equal(s.score, 10)
assert.equal(s.snake.length, 8)
assert.equal(new Set([...s.food, ...s.snake]).size, 11)
const bonus = play(snake, {...s, eaten: 4, food: [105]}, 'tick')
assert(snake.singleStep(s, bonus))
assert.equal(bonus.score, 60)
assert.equal(play(snake, {...s, snake:[11,10]}, 'tick').end, 'wall')
assert.equal(play(snake, {...s, snake:[12,13], dir:-1}, 'tick').end, 'wall')
assert.equal(play(snake, {...s, snake:[0,12,13,1,2]}, 'tick').end, 'bite')
assert.deepEqual(play(snake, {...s, snake:[0,12,13,1]}, 'tick').snake, [1,0,12,13])
const almostFull = Array.from({length:snake.rows}, (_, row) =>
  Array.from({length:snake.cols}, (_, col) => row * snake.cols + (row % 2 ? col : snake.cols - 1 - col))).flat()
assert.equal(play(snake, {...s, snake:almostFull.slice(1), food:[11]}, 'tick').end, 'full')
for (let seed = 0; seed < 25; seed++) {
  let auto = snake.create(seed)
  for (let i = 0; i < 150 && !auto.end; i++) {
    auto = snake.demo(auto)
    assert.equal(new Set([...auto.food, ...auto.snake]).size, auto.food.length + auto.snake.length)
    assert.equal(auto.snake.length, auto.eaten + 7)
  }
}

let b = blocks.create(0)
assert.equal(blocks.landing(b), 12)
const moved = play(blocks, b, 'left')
assert.equal(moved.x, 2)
assert.equal(play(blocks, moved, 'down').y, 1)
const rotated = play(blocks, b, 'rotate')
assert.deepEqual(rotated.piece, ['51', '13'])
assert.deepEqual(['rotate', 'rotate', 'rotate'].reduce((prev,k) => play(blocks, prev, k), rotated), b)
assert.equal(blocks.act({...b, x:0}, 'left').x, 0)
const bar = {...b, x:7, piece:['6','6','6','6']}
assert.equal(play(blocks, bar, 'rotate').x, 4)
const chain = {...b, grid:b.grid.slice()}
chain.grid[3] = 3
chain.grid[4] = 5
const cleared = play(blocks, chain, 'drop')
assert.equal(cleared.score, 465)
assert.equal(cleared.lines, 2)
assert.deepEqual(cleared.beams, [3,4])
assert.equal(cleared.grid.filter(Boolean).length, 3)
assert.deepEqual(play(blocks, {...b, y:12}, 'tick'), play(blocks, b, 'drop'))
let topped = b
for (let i = 0; i < 20 && !topped.end; i++) topped = play(blocks, topped, 'drop')
assert.equal(topped.end, 'stack')
assert.equal(blocks.act(topped, 'drop'), topped)
for (let i = 0; i < 1200; i++) {
  const next = blocks.demo(b)
  assert.equal(next.grid.length, blocks.cols * blocks.rows)
  assert(next.grid.every(v => Number.isInteger(v) && v >= 0 && v <= 6))
  for (let j = 0; j < blocks.rows; j++)
    assert(next.grid.slice(j * blocks.cols, (j + 1) * blocks.cols).includes(0))
  if (!next.end) for (const [x,y] of blocks.cells(next.piece)) {
    assert(x + next.x >= 0 && x + next.x < blocks.cols)
    assert(y + next.y >= 0 && y + next.y < blocks.rows)
    assert.equal(next.grid[(next.y + y) * blocks.cols + next.x + x], 0)
  }
  b = next.end ? blocks.create(i) : next
}

let k = puzzle.create()
assert.equal(puzzle.at(k.blocks, 6), 0)
assert.equal(puzzle.at(k.blocks, 17), -1)
for (const [id, delta] of [[0,4],[0,-4],[8,-1],[9,1],[7,2],[5,1],[1,-1],[8,4]])
  assert.equal(puzzle.act(k,{id,delta}), k)
const shifted = play(puzzle, k, {id:8, delta:1})
assert(puzzle.singleStep(k, shifted))
assert(puzzle.singleStep(shifted, k))
const both = play(puzzle, shifted, {id:9, delta:-1})
const vertical = play(puzzle, k, {id:6, delta:4})
assert(!puzzle.singleStep(both, vertical))
assert.deepEqual(play(puzzle, shifted, 'undo'), k)
assert.deepEqual(play(puzzle, shifted, 'reset'), k)
for (let i = 0; i < 10; i++) {
  const next = puzzle.demo(k)
  assert.notEqual(next, k)
  const board = Array.from({length:20}, (_, cell) => puzzle.at(next.blocks, cell))
  assert.equal(board.filter(id => id < 0).length, 2)
  k = next
}
assert.deepEqual(k, puzzle.create())
const near = {...k, blocks:[9,0,3,8,11,1,5,6,16,19], moves:115, score:200}
const won = play(puzzle, near, {id:0,delta:4})
assert.equal(won.end, 'escape')
assert.equal(won.score, 8840)
assert.equal(puzzle.act(won, 'undo'), won)
for (let i = 0; i < 600; i++) k = play(puzzle, k, {id:8, delta:i%2 ? -1 : 1})
assert.equal(k.history.length, 256)
assert(JSON.stringify(k).length < 4096)
console.log('ANISO snake, blocks and Klotski rules passed')
