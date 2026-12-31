// Repeatable checks with a fake render clock and slow WebSocket.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { encode, decode, playback, sample } from '../custom/game/aniso_match/stream.js'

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
console.log(
  'Stream checks passed: standalone snapshots, jitter, pause, backlog, event ordering, round change',
)
