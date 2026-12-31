// Shared transport for the three SP games. Only the active phone simulates
// a live round. A screen can run its own simulation only during an explicit demo.
import { encode, decode, playback } from './stream.js'

const sdk = window.VdjArcade
const $ = (id) => document.getElementById(id)
function text(id, value) {
  const el = $(id)
  if (el.textContent !== String(value)) el.textContent = value
}

export function surface(width, height) {
  if (globalThis.OffscreenCanvas) {
    try {
      const layer = new OffscreenCanvas(width, height)
      if (layer.getContext('2d')) return layer
    } catch {}
  }
  const layer = document.createElement('canvas')
  layer.width = width
  layer.height = height
  return layer
}

export async function image(path) {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  img.src = new URL(path, location.href)
  await img.decode()
  return img
}

export async function mount({ title, code, width, height, keys, help, create }) {
  const phone = document.body.classList.contains('play')
  const game = location.pathname.split('/').at(-2)
  const orbit = game === 'aniso_orbit'
  const canvas =
    '<div id="field"><canvas id="board" width="' +
    width +
    '" height="' +
    height +
    '" aria-label="' +
    title +
    '"></canvas><canvas id="fx" hidden></canvas><b id="status" hidden></b></div>'
  const heading = '<header><b id="player"></b><h1>' + title + '</h1><em>' + code + '</em></header>'
  const stats =
    '<footer><div><small>SCORE</small><strong id="score">000000</strong></div><div><small id="metric"></small><strong id="count"></strong></div></footer>'
  const controls =
    '<nav></nav><div class="actions"><button id="pause" disabled>开始</button><button id="finish" disabled>结束结算</button></div>'
  document.querySelector('main').innerHTML = phone
    ? heading + stats + canvas + '<p>' + help + '</p>' + controls
    : '<section><div class="brand"><div id="logo" aria-label="ANISO-DRIVE SP"></div><time></time></div>' +
      '<div id="track" data-slot="track" data-custom="true"><div><b>▶ NOW PLAYING</b><i id="tempo"></i></div><strong id="title"></strong><span id="artist"></span></div>' +
      heading +
      canvas +
      stats +
      '<div id="dj" data-slot="dj" data-custom="true"></div></section>' +
      '<article data-slot="vj" data-fit="outer"><div data-slot="notice" data-variant="pill" data-align="center"></div></article>'

  const engine = await create($('board'), $('fx'))
  let slot,
    active = false,
    demo = false,
    ready = false,
    paused = false,
    ending = false,
    raf,
    dirty = false
  let last = 0,
    nextSend = 0,
    start = 0,
    finalTime = 0
  const playing = () => active && !ready && !paused && !ending
  const digits = (n) => String(n).padStart(6, '0')
  function draw() {
    engine.draw()
    sdk.presented?.()
    text('score', digits(engine.points()))
    const [label, value] = engine.metric()
    text('metric', label)
    text('count', value)
    const hidden = !(paused || ready)
    if ($('status').hidden !== hidden) $('status').hidden = hidden
    if (!hidden) text('status', paused ? '已暂停' : '等待开始')
    if (phone) text('pause', ready ? '开始' : paused ? '继续' : '暂停')
  }
  const screen = playback((s) => {
    engine.restore(s)
    draw()
  }, engine.project)
  let timer
  function publish(now = performance.now()) {
    // Send a follow-up sooner if the network coalesces the input frame.
    const interval = sdk.sendInterval?.()
    const priority = dirty
    const normal = interval ? (orbit ? interval * 1.45 : interval) : orbit ? 88 : 61
    nextSend = now + (priority ? Math.min(normal, 28) : normal)
    dirty = false
    const survived_ms = ending ? finalTime : Math.max(0, Math.floor(now - start))
    const state = { game, ready, paused, ending, survived_ms, ...engine.snapshot() }
    sdk.sendSnapshot(encode(state), priority)
  }
  function frame(now) {
    if (!playing()) return
    // The first RAF timestamp can predate the event which started this run.
    now = Math.max(now, last)
    const advanced = engine.tick(Math.min(0.08, (now - last) / 1000))
    last = now
    // At refresh rates above the physics rate an input may still be queued.
    // Keep it dirty until its first simulated step, including on key release.
    if (advanced !== false || (orbit && dirty)) {
      if (phone && (now >= nextSend || dirty)) publish(now)
      draw()
    }
    raf = requestAnimationFrame(frame)
  }
  function run(fromKey = false) {
    paused = ready = false
    last = performance.now()
    if (!fromKey) {
      if (phone) publish(last)
      draw()
    }
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(frame)
  }
  function toggle() {
    if (!active || ending) return
    if (!playing()) return run()
    cancelAnimationFrame(raf)
    paused = true
    releaseAll()
    publish()
    draw()
  }
  function finish(time = Math.max(0, Math.floor(performance.now() - start))) {
    if (!active || ending) return
    finalTime = time
    ending = true
    cancelAnimationFrame(raf)
    releaseAll()
    publish()
    sdk.finish({ score: engine.points(), survived_ms: finalTime, reason: 'done' })
  }
  const held = new Map()
  const valid = new Set(keys.map(([key]) => key))
  function press(key, pointer) {
    if (!active || ending || paused || !valid.has(key) || held.has(pointer)) return
    if (ready) run(true)
    if (![...held.values()].includes(key)) engine.press(key)
    dirty = true
    held.set(pointer, key)
    $(key).classList.add('held')
    if (!orbit || ['KeyD', 'KeyJ'].includes(key)) return
    draw()
  }
  function release(pointer) {
    const key = held.get(pointer)
    if (!key) return
    held.delete(pointer)
    if (![...held.values()].includes(key)) {
      engine.release(key)
      dirty = true
      $(key).classList.remove('held')
    }
  }
  function releaseAll() {
    for (const pointer of held.keys()) release(pointer)
    engine.clear()
  }
  function bind(button, key) {
    button.onpointerdown = (e) => {
      if (e.button !== 0) return
      e.preventDefault()
      button.setPointerCapture(e.pointerId)
      press(typeof key === 'function' ? key(e) : key, e.pointerId)
    }
    button.onlostpointercapture = (e) => release(e.pointerId)
  }
  if (phone) {
    for (const [key, label] of keys) {
      const btn = document.createElement('button')
      btn.id = key
      btn.textContent = label
      btn.title = key.replace('Key', '')
      document.querySelector('nav').append(btn)
      bind(btn, key)
    }
    if (orbit)
      bind($('board'), (e) => {
        const r = $('board').getBoundingClientRect()
        return e.clientY < r.top + r.height * 0.57 ? 'KeyD' : 'KeyJ'
      })
    const keyOf = (e) =>
      valid.has('Space') && ['KeyW', 'ArrowUp'].includes(e.code)
        ? 'Space'
        : {
            ArrowUp: 'KeyW',
            ArrowDown: 'KeyS',
            ArrowLeft: 'KeyA',
            ArrowRight: 'KeyD',
            ShiftLeft: 'KeyL',
            ShiftRight: 'KeyL',
          }[e.code] || e.code
    addEventListener('keydown', (e) => {
      if (e.repeat || e.altKey || e.metaKey || e.ctrlKey) return
      if (e.code === 'KeyP') toggle()
      else if (valid.has(keyOf(e))) {
        e.preventDefault()
        press(keyOf(e), e.code)
      }
    })
    addEventListener('keyup', (e) => release(e.code))
    addEventListener('blur', releaseAll)
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && playing()) toggle()
    })
    $('pause').onclick = toggle
    $('finish').onclick = () => finish()
  }

  function track(song) {
    const change = !ending && engine.track?.(song)
    if (active && change) {
      if (change === 'song') releaseAll()
      if (phone) {
        dirty = true
        // Ready and locally paused games have no animation frame to do this.
        if (!playing()) {
          publish()
          draw()
        }
      } else {
        if (change !== 'tempo') screen.stop()
        draw()
      }
    }
    if (phone) {
      if (orbit) for (const k of ['Minus', 'Equal']) $(k).disabled = !!song.title
    } else {
      text('title', song.title || title)
      text('artist', song.artist || code)
      text('tempo', song.bpm > 0 ? Number(song.bpm.toFixed(2)) + ' BPM' : '')
    }
  }
  sdk.onTrack(track)
  sdk.onShowState((s) => {
    if (!phone) $('dj').textContent = [s.dj_name, s.dj_subtitle].filter(Boolean).join('   /   ')
  })
  sdk.onStart((data) => {
    const ctx = sdk.getContext()
    slot = data.activePlayers[0]
    demo = !phone && (window === parent || (data.autoDemo === true && ctx.phase === 'STANDBY'))
    $('player').textContent = demo ? 'AUTO 演示' : slot.toUpperCase() + (phone ? '' : ' · PLAY')
    engine.start(demo)
    track(data.track)
    active = true
    if (phone) {
      if (ctx.phase !== 'PLAYING') return
      start = performance.now() - data.elapsed_ms
      const saved = data.resumeSnapshot?.game === game && decode(data.resumeSnapshot)
      ready = true
      if (saved?.game === game) {
        // A final board already reached the server. Retry its exact result,
        // even if the DJ switched songs before the finish event arrived.
        if (saved.ending) {
          ending = true
          return sdk.finish({ score: saved.score, survived_ms: saved.survived_ms, reason: 'done' })
        }
        if (engine.sameSong?.(saved) !== false) engine.restore(saved)
        ready = saved.ready
        paused = !ready
      }
      $('pause').disabled = $('finish').disabled = false
      draw()
      publish()
    } else {
      const clock = () =>
        (document.querySelector('time').textContent = new Date().toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Shanghai',
        }))
      clock()
      timer = setInterval(clock, 1000)
      if (demo) run()
      else if (orbit) draw() // A late join may only have a previous song's board.
    }
  })
  sdk.onPlayerSnapshot((player, s, urgent) => {
    if (phone || !active || demo || player !== slot || s?.game !== game) return
    if (!s.ending && engine.sameSong?.(s) === false) return
    const state = decode(s)
    if (!state) return
    ready = s.ready
    paused = s.paused
    ending = s.ending
    screen.push(state, urgent)
  })
  function stop() {
    active = false
    engine.dispose?.()
    screen.stop()
    cancelAnimationFrame(raf)
    clearInterval(timer)
    releaseAll()
  }
  sdk.onEnd(stop)
  sdk.onReset(stop)
  sdk.ready()
}
