// Shared by the three solo games. Only a live phone may advance a round.
// Stage previews use an isolated local state, never the room's finish channel.
import { broadcast } from './stage.js'

const sdk = window.VdjArcade
const $ = id => document.getElementById(id)
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
const host = new URL('./assets/host.png', import.meta.url).href

function buildPhone(game) {
  document.querySelector('main').innerHTML = `
    <header>
      <div class="title"><b id="player"></b><h1>${game.name}</h1></div>
      <div id="stats">
        <div><small>SCORE</small><strong id="score">000000</strong></div>
        <div><small>${game.metric}</small><strong id="combo"></strong></div>
      </div>
      <div id="mascot"></div>
    </header>
    <canvas id="board" aria-label="${game.name}棋盘"></canvas>
    <nav></nav>
    <footer>
      <p>${game.help}</p>
      <button id="finish" disabled><i aria-hidden="true">⚑︎</i><span>结束结算</span></button>
    </footer>`
  for (const [key, label, title] of game.buttons) {
    const btn = document.createElement('button')
    btn.id = key
    btn.textContent = label
    if (title) btn.setAttribute('aria-label', title)
    btn.disabled = true
    document.querySelector('nav').append(btn)
  }
}

function createView(game) {
  const { cols, rows } = game.engine
  const board = $('board'), g = board.getContext('2d')
  board.width = 768
  board.height = Math.round(board.width * rows / cols / (game.cellAspect ?? 1))
  g.scale(board.width / cols, board.height / rows)
  const box = $('mascot'), badge = $('combo'), score = $('score')
  $('cheer')?.remove()
  if (game.portrait) {
    const image = new Image()
    image.alt = ''
    image.src = host
    box.prepend(image)
  }
  badge.dataset.metric = game.metric
  game.setup?.(box)
  let previous, raf
  function display(s) {
    if (!s || !game.valid(s)) return
    const old = previous
    // Queued turns are important for takeover but do not move the snake.
    // Let the current animation finish even if more directions arrive.
    if (old && !old.ready && !old.paused && !s.ready && !s.paused && !s.ending &&
        game.unchanged?.(s, old)) return
    previous = s
    const value = String(s.score).padStart(6, '0')
    if (value !== score.textContent) {
      score.textContent = value
      score.style.setProperty('--digits', Math.max(6, value.length))
    }
    const metric = String(game.count(s))
    if (badge.textContent !== metric) badge.textContent = metric
    if (!reduced && old && old.score < s.score) {
      score.animate([{transform:'scale(1)'}, {transform:'scale(1.09)'}, {transform:'scale(1)'}], 340)
      box.querySelector('img')?.animate([
        {transform:'translateY(0)'}, {transform:'translateY(-4%) rotate(-3deg)'}, {transform:'translateY(0)'}
      ], {duration: 440, easing:'ease-out'})
    }
    const message = game.outcome[s.end] || (s.paused ? '已暂停' : s.ready ? game.prompt : '')
    const animate = !reduced && old && !s.paused && !s.ending
    const duration = animate ? game.duration(s, old) : 0
    const start = performance.now()
    cancelAnimationFrame(raf)
    function paint(now) {
      const p = duration ? Math.min(1, Math.max(0, (now - start) / duration)) : 1
      g.clearRect(0, 0, cols, rows)
      game.paint(g, s, old, p)
      sdk.presented?.()
      if (message) {
        const size = cols / 21
        g.save()
        g.font = '900 ' + size + 'px "Microsoft YaHei",sans-serif'
        g.textAlign = 'center'
        g.textBaseline = 'middle'
        const w = g.measureText(message).width + size * 1.8
        const y = rows * (s.ready ? game.promptY : 0.48)
        g.beginPath()
        g.roundRect((cols - w) / 2, y - size, w, 2 * size, size)
        g.fillStyle = '#071b47f5'
        g.fill()
        g.strokeStyle = '#75e8ff'
        g.lineWidth = size * 0.07
        g.stroke()
        g.fillStyle = '#fff'
        g.fillText(message, cols / 2, y + 0.04 * size)
        g.restore()
      }
      if (p < 1) raf = requestAnimationFrame(paint)
    }
    paint(start)
  }
  return { display, stop() { cancelAnimationFrame(raf) } }
}

function preview(game, seed, view) {
  const { create, demo } = game.engine
  let state = create(seed), timer
  function step() {
    view.display(state)
    timer = setTimeout(() => {
      state = state.end ? create(++seed) : demo(state)
      step()
    }, state.end ? 1400 : game.demoMs)
  }
  step()
  return () => clearTimeout(timer)
}

function play(game) {
  const { create, act, delay, cols, rows } = game.engine
  buildPhone(game)
  const view = createView(game), board = $('board'), finish = $('finish')
  const buttons = document.querySelectorAll('button')
  let state, ready, paused, running, started, result, timer, heartbeat, repeat, drag, submit
  const canPlay = () => running && !result
  const elapsed = () => result?.survived_ms ?? Math.max(0, Math.floor(performance.now() - started))
  function snapshot() {
    return { ...state, ready, paused, ending: !!result, survived_ms: elapsed() }
  }
  function stopInput() {
    clearTimeout(timer)
    clearTimeout(repeat)
    drag = null
  }
  function draw(priority = false) {
    const frame = snapshot()
    sdk.sendSnapshot(frame,priority)
    view.display(frame)
    buttons.forEach(b => {
      const disabled = !canPlay() || (paused && !['finish', 'pause'].includes(b.id)) ||
        (b.id === 'undo' && !state.history.length)
      if (b.disabled !== disabled) b.disabled = disabled
    })
    if ($('pause')) {
      const label = paused ? '继续' : ready ? '开始' : '暂停'
      if ($('pause').textContent !== label) $('pause').textContent = label
      $('pause').classList.toggle('primary', paused || ready)
    }
  }
  function finishRound(reason, time = elapsed()) {
    stopInput()
    paused = ready = false
    result = { score: state.score, survived_ms: time, reason }
    finish.querySelector('span').textContent = '结算中…'
    draw()
    // Leave the winning move visible before the host presents the result.
    submit = setTimeout(() => {
      submit = null
      sdk.finish(result)
    }, reason === 'done' ? 0 : 650)
  }
  function schedule() {
    clearTimeout(timer)
    if (delay && canPlay() && !ready && !paused) timer = setTimeout(() => input('tick'), delay(state))
  }
  function input(action, steps = 1) {
    if (!canPlay()) return
    if (action === 'finish') return finishRound('done')
    if (action === 'pause' && delay) {
      stopInput()
      paused = !ready && !paused
      ready = false
      draw()
      schedule()
      return
    }
    if (paused) return
    // One pointer event can cross several columns. Apply each collision
    // check, then paint and transmit only the resulting board.
    let next = state
    for (let i = 0; i < steps; i++) {
      const moved = act(next, action)
      if (next === moved) break
      next = moved
      if (next.end) break
    }
    const starting = ready && game.starts(action)
    if (state === next && !starting) return
    if (starting) ready = false
    const resetClock = starting || action === 'tick' || next.drops !== state.drops
    state = next
    if (state.end) return finishRound(state.end)
    draw(action !== 'tick')
    if (resetClock) schedule()
  }
  finish.onclick = () => input('finish')
  for (const [key] of game.buttons) {
    const btn = $(key)
    const repeats = game.repeat?.includes(key)
    if (!repeats && !game.immediate?.includes(key)) {
      btn.onclick = () => input(key)
      continue
    }
    btn.onpointerdown = e => {
      if (e.button !== 0 || !e.isPrimary) return
      btn.setPointerCapture(e.pointerId)
      input(key)
      if (!repeats) return
      clearTimeout(repeat)
      function held() {
        if (!canPlay() || paused) return
        input(key)
        repeat = setTimeout(held, 86)
      }
      repeat = setTimeout(held, 260)
    }
    btn.onlostpointercapture = () => clearTimeout(repeat)
    btn.onclick = e => { if (!e.detail) input(key) }
  }
  addEventListener('keydown', e => {
    const key = game.keys[e.key]
    if (!key || e.altKey || e.metaKey || e.ctrlKey) return
    e.preventDefault()
    if (!e.repeat || game.repeat?.includes(key)) input(key)
  })
  function point(e) {
    const r = board.getBoundingClientRect()
    return { x: (e.clientX - r.left) * cols / r.width, y: (e.clientY - r.top) * rows / r.height }
  }
  board.onpointerdown = e => {
    if (!canPlay() || paused || !e.isPrimary || e.button !== 0) return
    board.setPointerCapture(e.pointerId)
    const {x, y} = point(e)
    drag = { x, y, pointer: e.pointerId, cell: Math.floor(x) + Math.floor(y) * cols }
  }
  function gesture(e) {
    if (drag?.pointer !== e.pointerId) return
    const {x, y} = point(e)
    const done = e.type === 'pointerup'
    game.gesture(drag, x - drag.x, y - drag.y, done, state, input)
    if (done) drag = null
  }
  board.onpointermove = board.onpointerup = gesture
  board.onlostpointercapture = () => { drag = null }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && delay && canPlay() && !ready && !paused) input('pause')
  })

  sdk.onStart(({seed, elapsed_ms, resumeSnapshot: saved}) => {
    const ctx = sdk.getContext()
    if (ctx.phase !== 'PLAYING') return
    $('player').textContent = ctx.role.toUpperCase()
    started = performance.now() - elapsed_ms
    running = true
    state = saved && game.valid(saved) ? saved : create(seed)
    ready = !!delay && (state !== saved || saved.ready)
    // Never advance a live board while a replacement phone is still loading.
    paused = !!delay && state === saved && !ready
    if (state === saved && saved.ending) finishRound(saved.end || 'done', saved.survived_ms)
    else draw()
    // The host owns socket heartbeats and late-join snapshot replay.
    heartbeat = setInterval(() => {
      if (result && !submit) sdk.finish(result)
    }, 1000)
  })
  function stop() {
    running = false
    stopInput()
    clearInterval(heartbeat)
    clearTimeout(submit)
    view.stop()
    document.getAnimations().forEach(anim => anim.pause())
    document.querySelectorAll('button').forEach(b => { b.disabled = true })
  }
  sdk.onReset(stop)
  sdk.onEnd(stop)
  sdk.ready()
}

export function mount(game) {
  document.body.classList.add(game.code.toLowerCase())
  if (document.body.classList.contains('phone')) play(game)
  else broadcast(game, () => createView(game), (seed, view) => preview(game, seed, view))
}
