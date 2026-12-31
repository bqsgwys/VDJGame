// Repeatable checks with a fake render clock and slow WebSocket.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { encode, decode, playback, sample } from '../custom/game/aniso_match/stream.js'
import { newBoard, planTurn } from '../custom/game/aniso_match/engine.js'
import * as snake from '../custom/game/aniso_snake/engine.js'
import * as blocks from '../custom/game/aniso_blocks/engine.js'
import * as puzzle from '../custom/game/aniso_klotski/engine.js'

const tide = {
  game: 'aniso_tide',
  score: 150,
  survived_ms: 100,
  t: 0.1,
  wave: 1,
  x: 20,
  y: 100,
  en: [{ kind: 1, x: 232, y: 50, phase: 3, zapped: false }],
  shots: [{ x: 540, y: 83, vy: 30, bird: true, gravity: 850, vx: 477 }],
  balls: [{ x: 320, y: 70, vx: -50, vy: 5, type: 1 }],
  loot: [],
  bits: [{ x: 73, y: 24, l: 0.4, count: 13, c: '#fff', seed: 44 }],
}
const orbit = {
  game: 'aniso_orbit',
  score: 1005,
  bpm: 120,
  beat: 0.1,
  notes: [{ at: 2, lane: 0, len: 0.75, held: 'GOOD' }],
  burst: [{ lane: 1, at: 0 }],
}
const edge = {
  game: 'aniso_edge',
  score: 9,
  H: { x: 4, y: 10, act: null },
  trail: [],
  B: [],
  V: [],
  E: [{ k: 1, x: 677, y: 227, seed: 4, walk: false, ox: 99, struck: true, type: 1, aim: -1.5 }],
}
for (const s of [tide, orbit, edge]) {
  const copy = structuredClone(s)
  assert.deepEqual(decode(JSON.parse(JSON.stringify(encode(s)))), s)
  assert.equal(decode(s), s)
  assert.deepEqual(s, copy)
}
assert.equal(decode({ ...tide, packed: 2 }), null)
const moved = { ...tide, score: 300, t: 0.18, x: 28, survived_ms: 180 }
const half = sample(tide, moved, -0.5)
assert.equal(half.x, 24)
assert.equal(half.score, 300)
assert.equal(moved.x, 28)
assert.equal(sample(tide, { ...moved, wave: 2 }, -0.5).x, 28)
assert.equal(sample({ ...orbit, beat: 40 }, orbit, 0.65).beat, orbit.beat)

// Packing can round two different enemy phases to the same number. A pickup
// can also be replaced between samples without the array changing length.
const crowd = (t, x, lootX, drop) => decode(JSON.parse(JSON.stringify(encode({
  ...tide, t,
  en: [{ id: 1, phase: 1.2001, x, y: 90 }, { id: 2, phase: 1.2003, x: x + 500, y: 190 }],
  loot: [{ id: drop, x: lootX, y: 80, kind: 'star' }],
}))))
const earlier = crowd(1, 100, 120, 3)
const later = crowd(1.05, 95, 720, 4)
assert.equal(later.en[0].phase, later.en[1].phase)
assert.equal(later.en[0].phase, 1.2)
const legacy = encode(later)
delete legacy.ids
assert.deepEqual(sample(earlier, decode(legacy), 0.5).en.map((e) => e.x), [95, 595])
for (const f of [-0.5, 0.5]) {
  const projected = sample(earlier, later, f)
  assert.deepEqual(projected.en.map((e) => e.x), [95 - 5 * f, 595 - 5 * f])
  assert.equal(projected.loot[0].x, 720)
  assert.equal(sample(later, crowd(1.1, 90, 711, 4), f).loot[0].x, 711 - 9 * f)
  const reordered = { ...later, en: later.en.slice().reverse() }
  assert.equal(sample(earlier, reordered, f).en[0].x, 595 - 5 * f)
}

// Edge's seeds are distinct within each wave. Deaths remove arbitrary rows.
const melee = { ...edge, wave: 1, stage: 0, clock: 1, E: [{ seed: 1, x: 200 }, { seed: 8.7, x: 600 }] }
const survivor = { ...melee, clock: 1.05, E: [{ seed: 8.7, x: 590 }] }
assert.equal(sample(melee, survivor, 0.5).E[0].x, 585)
assert.equal(sample(melee, { ...survivor, wave: 2 }, 0.5).E[0].x, 590)

let now = 0,
  serial = 0
const scheduled = new Map()
Object.defineProperty(globalThis, 'performance', { value: { now: () => now }, configurable: true })
globalThis.requestAnimationFrame = (fn) => {
  scheduled.set(++serial, fn)
  return serial
}
globalThis.cancelAnimationFrame = (id) => scheduled.delete(id)
function frame(t) {
  now = t
  const callbacks = [...scheduled.values()]
  scheduled.clear()
  callbacks.forEach((fn) => fn(now))
}
const drawn = []
const view = playback((s) => drawn.push(s))
const arrivals = [0, 74, 136, 238, 277, 358, 415, 489, 547]
let count = 0
for (let t = 0; t < 600; t += 16) {
  while (arrivals[count] <= t) {
    now = arrivals[count]
    view.push({ ...tide, x: 20 + count, t: count * 0.068, survived_ms: count * 68 })
    count++
  }
  frame(t)
}
assert(new Set(drawn.map((s) => s.x)).size > 25, 'sparse network updates must render smooth motion')
frame(810)
assert.equal(drawn.at(-1).x, 28)
assert.equal(scheduled.size, 0, 'stale phone must stop the animation')
view.push(tide)
view.push(moved)
view.push({ ...moved, paused: true })
assert.equal(drawn.at(-1).paused, true)
assert.equal(scheduled.size, 0)
view.stop()

// A direction packet may follow a regular update by just one physics step.
// A short pair must not cap projection of the next full interval.
const frames = []
const move = playback(
  (s) => frames.push(s),
  (s, dt) => {
    s.x += s.vx * dt
    s.t += dt
  },
)
now = 1000
const first = { ...tide, x: 145, vx: 0, vy: 0, t: 1 }
const right = { ...first, x: 147.25, vx: 225, t: 1.01, survived_ms: 110 }
move.push(first)
frame(1010)
move.push(right)
frame(1060)
assert.equal(frames.at(-1).x, 158.5)
assert.equal(right.x, 147.25)
assert.equal(frames.at(-1).score, tide.score)
const still = { ...first, t: 1.06, x: 158.5, survived_ms: 160 }
move.push(still)
move.push({ ...still, score: 300 })
frame(1110)
assert.equal(frames.at(-1).x, still.x)
assert.equal(frames.at(-1).score, 300)
move.push({ ...still, ending: true })
assert.equal(scheduled.size, 0)
const deck = playback((s) => frames.push(s))
deck.push({ ...orbit, survived_ms: 0 })
deck.push({ ...orbit, survived_ms: 88, beat: 0.276 })
const nFrames = frames.length
deck.push({ ...orbit, survived_ms: 30, beat: 0.16 }, true)
assert.equal(frames.length, nFrames, 'delayed input rewound the beat')
assert.equal(scheduled.size, 1, 'delayed input stopped playback')
deck.push({ ...orbit, survived_ms: 100, beat: 0.3, transportPaused: true })
assert.equal(frames.at(-1).beat, 0.3)
assert.equal(scheduled.size, 0)

let socket
const sent = [],
  deferred = new Map()
class Socket {
  static OPEN = 1
  readyState = 1
  bufferedAmount = 16000
  constructor() {
    socket = this
  }
  send(json) {
    sent.push(JSON.parse(json))
  }
}
const window = {}
vm.runInNewContext(readFileSync(new URL('../web/shared/ws_client.js', import.meta.url), 'utf8'), {
  window,
  WebSocket: Socket,
  URL,
  URLSearchParams,
  crypto: globalThis.crypto,
  location: new URL('http://127.0.0.1/play/p1'),
  sessionStorage: { getItem: () => null },
  setTimeout: (fn) => {
    deferred.set(++serial, fn)
    return serial
  },
  clearTimeout: (id) => deferred.delete(id),
  setInterval: () => 1,
  clearInterval: () => {},
})
const net = window.ArcadeSocket
net.connect()
for (let i = 0; i < 300; i++) net.send('snapshot', { score: i }, 1)
assert.equal(sent.length, 0)
assert.equal(deferred.size, 1)
net.send('game_event', { kind: 'attack' }, 1)
assert.deepEqual(
  sent.map((p) => p.type),
  ['snapshot', 'game_event'],
)
assert.equal(sent[0].data.score, 299)
net.send('snapshot', { score: 300 }, 1)
net.send('snapshot', { score: 301, ending: true }, 1)
net.send('game_event', { kind: 'finish' }, 1)
assert.equal(sent.at(-2).data.score, 301)
assert.equal(sent.at(-1).data.kind, 'finish')
net.send('snapshot', { score: 999 }, 1)
socket.onmessage({ data: JSON.stringify({ type: 'room_state', data: { phase: 'PLAYING', round: 2 } }) })
assert.equal(deferred.size, 0)
net.send('snapshot', { score: 5 }, 2)
socket.bufferedAmount = 0
for (const [id, fn] of [...deferred]) {
  deferred.delete(id)
  fn()
}
assert.equal(sent.at(-1).data.score, 5)
assert.equal(sent.length, 5)
// Even a single small packet in the browser queue should hold back older
// boards. Once drained, a fresh board need not wait for the polling timer.
socket.bufferedAmount = 200
for (let i = 0; i < 20; i++) net.send('snapshot', { score: i }, 2)
assert.equal(sent.length, 5)
assert.equal(deferred.size, 1)
socket.bufferedAmount = 0
net.send('snapshot', { score: 20 }, 2)
assert.equal(deferred.size, 0)
assert.equal(sent.length, 6)
assert.equal(sent.at(-1).data.score, 20)
assert.equal(sent.at(-1).snapshot_seq, undefined, 'legacy server requires no ACK')

net.connect()
const receive = (type, data, round = 3) => socket.onmessage({ data: JSON.stringify({ type, data, round }) })
const live = { phase: 'PLAYING', mode: '1p', round: 3 }
receive('room_state', { ...live, snapshot_window: 2 })
socket.bufferedAmount = 0
sent.length = 0
for (let score = 1; score <= 100; score++) net.send('snapshot', { score }, 3)
assert.deepEqual(
  sent.map((p) => p.snapshot_seq),
  [1, 2],
)
assert.equal(deferred.size, 0, 'no polling while waiting for acknowledgements')
receive('room_state', live)
receive('snapshot_ack', 1, 2)
assert.equal(sent.length, 2)
receive('snapshot_ack', 1)
assert.equal(sent.at(-1).data.score, 100)
assert.equal(sent.at(-1).snapshot_seq, 3)
net.send('snapshot', { score: 101 }, 3)
receive('snapshot_ack', 1)
assert.equal(sent.length, 3)
net.send('game_event', { kind: 'finish' }, 3)
assert.equal(sent.at(-2).data.score, 101)
assert.equal(sent.at(-1).data.kind, 'finish')
net.send('snapshot', { score: 102 }, 3)
receive('room_state', { ...live, round: 4 })
receive('snapshot_ack', 3)
assert.equal(sent.length, 5, 'old ACK must not revive pending frames')
net.send('snapshot', { score: 0 }, 4)
assert.equal(sent.at(-1).snapshot_seq, 1)
receive('room_state', { ...live, round: 5, mode: '2p' })
for (let score = 0; score < 5; score++) net.send('snapshot', { score }, 5)
assert.equal(sent.length, 11)
assert.equal(sent.at(-1).snapshot_seq, undefined)

// Binary keys/deltas have identical JSON semantics to old clients. Cover
// Unicode, optional fields, long runs and out-of-order or missing bases.
for (const script of ['snapshot', 'link']) {
  vm.runInNewContext(readFileSync(new URL('../web/shared/' + script + '.js', import.meta.url), 'utf8'), {
    window,
    TextEncoder,
    TextDecoder,
    performance,
    WebSocket: Socket,
  })
}
const encoder = window.ArcadeCodec(),
  decoder = window.ArcadeCodec()
const data = {
  score: 0,
  title: '歌🎼',
  grid: Array.from({ length: 420 }, (_, i) => i % 7),
  label: 'x'.repeat(600),
}
const packet = (seq, board = data, round = 1) => ({ round, snapshot_seq: seq, data: board })
// Replay real board shapes through VA1, dropping every other delta. Compare
// the complete JSON state, including refill RNG, undo stacks and held notes.
const match = newBoard(123)
const pair = [46, 47]
const matchFrames = planTurn(match, pair, 130).map((frame, index) => ({
  ...frame,
  pending: frame.ms ? { before: match, bpm: 130, pair, index } : undefined,
}))
function turns(engine, actions) {
  const frames = [engine.create(123)]
  for (const action of actions) frames.push(engine.act(frames.at(-1), action))
  return frames
}
const games = [
  matchFrames,
  turns(snake, ['tick', 'up', 'left', 'tick', 'tick']),
  turns(blocks, ['drop', 'left', 'rotate', 'down', 'drop']),
  turns(puzzle, [{ id: 8, delta: 1 }, { id: 9, delta: -1 }, 'undo', 'reset']),
  [earlier, later, crowd(1.1, 90, 711, 4)].map(encode),
  [melee, survivor, { ...survivor, wave: 2 }].map(encode),
  [orbit, { ...orbit, beat: 0.35 }, { ...orbit, score: 2015, notes: [] }].map(encode),
  [0, 1, 2].map((score) => ({ score, remaining_ms: 15000 - score * 100 })),
  [0, 1, 2].map((seq) => ({ score: seq * 10, seq })),
]
const sender = window.ArcadeCodec(), receiver = window.ArcadeCodec()
let skipped = 0
for (const [i, boards] of games.entries()) {
  for (const [j, state] of boards.entries()) {
    const board = { ...state, survived_ms: j * 40 }
    const bytes = sender.encode(packet(j + 1, board, i + 1), j * 40, false, false)
    if (bytes[3] & 1 && j % 2 && j + 1 < boards.length) {
      skipped++
      continue
    }
    assert.equal(JSON.stringify(receiver.decode(bytes.slice().buffer).data), JSON.stringify(board))
  }
}
assert(skipped > 0)
const key = encoder.encode(packet(1), 0, false, true).slice().buffer
const delta = encoder.encode(packet(4, { ...data, score: 123 }), 100, true, false).slice().buffer
assert(delta.byteLength < key.byteLength / 3)
assert.equal(decoder.decode(delta), undefined)
assert.equal(JSON.stringify(decoder.decode(key).data), JSON.stringify(data))
assert(decoder.decode(delta).urgent)
assert.equal(decoder.decode(delta).data.score, 123)
assert.equal(decoder.decode(delta.slice(0, -1)), undefined)
for (let i = 5; i < 150; i++) {
  const board = { ...data, score: i, title: '测试' + i, grid: data.grid.slice(i % 25) }
  const bytes = encoder.encode(packet(i, board), i * 20, false, false)
  const decoded = decoder.decode(bytes.slice().buffer)
  assert.equal(JSON.stringify(decoded.data), JSON.stringify(board))
}
assert.equal(encoder.encode(packet(151, data, 2), 3000, false, false)[3] & 1, 0)
assert.equal(encoder.encode(packet(152, { label: 'a'.repeat(66000) }, 2), 3001, false, false), undefined)
const output = [],
  levels = []
const channel = window.ArcadeLink({ send: (b) => output.push(b.slice()) }, 'p1', (ms) => levels.push(ms))
channel.room({ ...live, stream_version: 1 }, 123)
for (let i = 1; i <= 16; i++) {
  channel.send(packet(i, data, 3), false)
  now += i <= 6 ? 75 : 5
  channel.ack(i)
}
assert.deepEqual(levels, [31, 46, 65, 46])
for (let i = 0; i < 10; i++) {
  channel.send(packet(17 + i, data, 3), true)
  channel.ack(17 + i)
}
assert.equal(channel.cadence(), 31)
channel.room({ ...live, round: 4 }, 130)
channel.send(packet(1, data, 4), false)
assert.equal(typeof output.at(-1), 'string')
assert.equal(JSON.parse(output.at(-1)).data.title, data.title)

const reports = []
const monitor = window.ArcadeLink(
  {
    readyState: 1,
    send: (b) => {
      if (typeof b === 'string') reports.push(JSON.parse(b))
    },
  },
  'p1',
  () => {},
)
monitor.room({ ...live, stream_version: 1 }, 123)
monitor.send(packet(1, data, 3), false)
monitor.draw(60)
now += 550
monitor.report(1)
assert.equal(reports[0].data.frames, 1)
assert.equal(reports[0].data.fps, 60)
assert.equal(reports[0].data.rtt, null)
now += 4
monitor.read(JSON.stringify({ type: 'net_echo', data: reports[0].data.probe }))
monitor.send(packet(2, data, 3), false)
monitor.skip()
monitor.room({ ...live, stream_version: 1, round: 4 }, 124)
now += 550
monitor.report(0)
const stats = reports.at(-1).data
assert.equal(stats.fps, 0)
assert.equal(stats.rtt, 4)
assert.equal(stats.frames + stats.deltas + stats.skipped, 0)
assert.equal(reports.at(-1).round, 4)

// Reusing a presentation row must not leak optional fields or drift.
const pools = { shots: { items: [] }, balls: { items: [] }, effects: { items: [] } }
const copied = sample(tide, moved, 0.5, undefined, 0.04, pools)
const projected = copied.shots[0].x
const again = sample(tide, moved, 0.5, undefined, 0.04, pools)
assert.equal(again.shots[0], copied.shots[0])
assert.equal(again.shots[0].x, projected)
const simple = sample(moved, { ...moved, shots: [{ x: 4, y: 1, vy: 0 }] }, 0, undefined, 0, pools)
assert(!('gravity' in simple.shots[0]))
assert.equal(moved.shots[0].gravity, 850)
assert.equal(moved.shots[0].x, 540)

// Filling the ordinary window does not hold the first priority update.
net.connect()
socket.bufferedAmount = 0
sent.length = 0
receive('room_state', { ...live, snapshot_window: 2 })
for (let i = 0; i < 3; i++) net.send('snapshot', { score: i }, 3)
net.send('snapshot', { score: 3 }, 3, true)
assert.deepEqual(
  sent.map((p) => p.data.score),
  [0, 1, 3],
)
net.send('snapshot', { score: 4 }, 3, true)
assert.equal(sent.length, 3)
receive('snapshot_ack', 1)
assert.equal(sent.at(-1).data.score, 4)
net.send('snapshot', { score: 6 }, 3, true, 6)
net.send('snapshot', { score: 5 }, 3, false, 5)
receive('snapshot_ack', 4)
assert.equal(sent.at(-1).data.score, 6)
assert.equal(sent.at(-1).snapshot_seq, 5, 'a stale frame consumed a sequence')
net.send('snapshot', { score: 8, paused: true }, 3, false, 8)
net.send('snapshot', { score: 7 }, 3, true, 7)
receive('snapshot_ack', 6)
assert.equal(sent.at(-1).data.paused, true)
receive('room_state', { ...live, round: 4 })
assert.equal(net.send('snapshot', { score: 9 }, 3, true, 9), false)
net.send('snapshot', { score: 0 }, 4, false, 10)
assert.equal(sent.at(-1).snapshot_seq, 1)
console.log(
  'Stream checks passed: snapshots, jitter, backlog, ordering, binary deltas, priority, adaptation and legacy peers',
)
