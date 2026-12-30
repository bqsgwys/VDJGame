import { createView } from './board.js'
import { newBoard, planTurn, bestMove } from './engine.js'

const sdk = window.VdjArcade
const $ = (s) => document.querySelector(s)
const view = createView()
let slot,
  clockTimer,
  demoTimer,
  ended = false

// Track packets also carry progress. Rebuild a marquee only on a text change.
function label(selector, text) {
  const el = $(selector)
  if (el.dataset.text === text) return
  el.dataset.text = text
  const line = document.createElement('span')
  line.textContent = text
  el.replaceChildren(line)
  if (line.offsetWidth <= el.clientWidth) return
  line.style.paddingRight = '3cqw'
  const width = line.offsetWidth
  el.append(line.cloneNode(true))
  for (const node of el.children) {
    node.animate(
      [
        { transform: 'translateX(0)' },
        { transform: 'translateX(0)', offset: 0.14 },
        { transform: 'translateX(-' + width + 'px)' }
      ],
      { duration: 4500 + (width / el.clientWidth) * 3750, iterations: Infinity }
    )
  }
}
sdk.onTrack((track) => {
  const title = track?.title?.trim()
  $('#track').hidden = !title
  $('#intro').hidden = !!title
  if (!title) return
  label('#title', title)
  label('#artist', track.artist || '')
  const tempo = track.bpm ? Number(track.bpm.toFixed(2)) + ' BPM' : ''
  if ($('#tempo').textContent !== tempo) $('#tempo').textContent = tempo
})
sdk.onShowState((show) => {
  const dj = show.dj_name?.trim()
  $('#dj').hidden = !dj
  if (dj) label('#name', [dj, show.dj_subtitle].filter(Boolean).join('  /  '))
})

function clock() {
  const dt = new Date(Date.now() + 28800000).toISOString(),
    time = dt.slice(11, 19),
    day = dt.slice(5, 10)
  $('time').textContent = time
  const end = day === '12-31' && time >= '23:59:50',
    start = day === '01-01' && time < '00:00:08'
  $('#party').hidden = !(end || start)
  if (end || start)
    $('#party').textContent = end ? 60 - Number(time.slice(-2)) : dt.slice(0, 4) + ' 新年快乐！'
}

// A top-level visit has no room, record or score submission. Never infer
// demo mode from missing snapshots: the player's phone might be reconnecting.
function demo(seed) {
  document.body.classList.add('demo')
  $('#player').textContent = 'AUTO 演示'
  let state = newBoard(seed)
  view.display(state)
  function turn() {
    const pair = bestMove(state.cells)
    const frames = planTurn(state, pair, 138)
    function step() {
      state = frames.shift()
      view.display(state, step)
      if (!state.ms) demoTimer = setTimeout(turn, state.combo >= 3 ? 420 : 300)
    }
    step()
  }
  demoTimer = setTimeout(turn, 950)
}
sdk.onStart(({ activePlayers, seed }) => {
  slot = activePlayers[0]
  clock()
  clockTimer = setInterval(clock, 500)
  if (window === window.parent) demo(seed)
  else $('#player').textContent = slot.toUpperCase() + ' · PLAY'
})
sdk.onPlayerSnapshot((player, s) => {
  if (ended || player !== slot || s.cells?.length !== 60) return
  view.display(s)
})
function stop() {
  ended = true
  clearInterval(clockTimer)
  clearTimeout(demoTimer)
  view.stop()
  $('#player').textContent = slot.toUpperCase() + ' · FINISH'
}
sdk.onEnd(stop)
sdk.onReset(stop)
sdk.ready()
