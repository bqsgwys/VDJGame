import { W, N, kind, adjacent, newBoard, planTurn } from './engine.js'
import { createView } from './board.js'

const sdk = window.VdjArcade
const board = document.querySelector('#board')
const finish = document.querySelector('#finish')
const view = createView()
let state, pending, start, timer, result, drag
let chosen = -1,
  running = false,
  ending = false,
  busy = false
const elapsed = () => Math.max(0, Math.floor(performance.now() - start))

function publish(priority = false) {
  sdk.sendSnapshot({ ...state, chosen, pending, ending, survived_ms: result?.survived_ms ?? elapsed() },priority)
}
function settle(time = elapsed()) {
  result = { score: state.score, survived_ms: time, reason: 'done' }
  publish()
  sdk.finish(result)
}
function select(i) {
  chosen = i
  publish(true)
  view.display({ ...state, chosen })
}

// Send one self-contained snapshot per phase, not one per animation frame.
// Retain only the inputs and current index for resuming an interrupted turn.
function move(pair, bpm = sdk.getTrack()?.bpm, before = state, index = 0) {
  const frames = planTurn(before, pair, bpm)
  if (!frames.length) return
  chosen = -1
  drag = null
  function next() {
    state = frames[index]
    busy = !!state.ms
    pending = busy ? { before, pair, bpm, index } : undefined
    index++
    if (busy || !ending) publish(index === 1)
    view.display(state, next)
    if (!busy && ending) settle()
  }
  next()
}

function markEnding() {
  ending = true
  finish.disabled = true
  finish.querySelector('span').textContent = '结算中…'
}
finish.onclick = () => {
  if (!running || ending) return
  markEnding()
  chosen = -1
  drag = null
  if (busy) publish()
  else settle()
}

sdk.onStart(({ seed, elapsed_ms, resumeSnapshot: s }) => {
  const ctx = sdk.getContext()
  if (ctx.phase !== 'PLAYING') return
  document.querySelector('#player').textContent = ctx.role.toUpperCase()
  start = performance.now() - elapsed_ms
  running = true
  finish.disabled = false
  if (s?.ending) markEnding()
  // Retry a final submission after a brief network interruption until onEnd.
  timer = setInterval(() => {
    if (result) {
      publish()
      sdk.finish(result)
    }
  }, 1000)
  if (s?.pending) {
    const { pair, bpm, before, index } = s.pending
    move(pair, bpm, before, index)
  } else {
    state = s ? { cells: s.cells, rng: s.rng, dry: s.dry, score: s.score, combo: s.combo } : newBoard(seed)
    if (ending) {
      // The final board reached the server before the finish event.
      view.display(state)
      settle(s.survived_ms)
    } else select(s?.chosen ?? -1)
  }
})
function stop() {
  running = false
  clearInterval(timer)
  view.stop()
  finish.disabled = true
  finish.querySelector('span').textContent = '已结算'
}
sdk.onEnd(stop)
sdk.onReset(stop)

function at(event) {
  const r = board.getBoundingClientRect()
  const x = Math.floor(((event.clientX - r.left) * W) / r.width)
  const y = Math.floor(((event.clientY - r.top) * (N / W)) / r.height)
  return x < 0 || x >= W || y < 0 || y >= N / W ? -1 : y * W + x
}
board.onpointerdown = (e) => {
  if (!running || busy || ending || !e.isPrimary || e.button !== 0) return
  const i = at(e)
  if (i < 0) return
  board.setPointerCapture(e.pointerId)
  if (adjacent(chosen, i) || (i === chosen && kind(state.cells[i]))) {
    move([chosen, i])
  } else {
    drag = { pointer: e.pointerId, cell: i }
    select(chosen === i ? -1 : i)
  }
}
board.onpointerup = (e) => {
  if (drag?.pointer !== e.pointerId || !running || ending) return
  const i = at(e),
    from = drag.cell
  drag = null
  if (adjacent(from, i)) move([from, i])
}
board.onpointercancel = (e) => {
  if (drag?.pointer === e.pointerId) drag = null
}
sdk.ready()
