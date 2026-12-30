// Shared transport for the three SP games. Only the active phone simulates
// a live round. A screen can run its own simulation only during an explicit demo.
const sdk = window.VdjArcade
const $ = (id) => document.getElementById(id)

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
    '<nav></nav><div class="actions"><button id="pause">开始</button><button id="finish">结束结算</button></div>'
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
    timer
  let last = 0,
    sent = 0,
    start = 0,
    finalTime = 0
  const playing = () => active && !ready && !paused && !ending
  const digits = (n) => String(n).padStart(6, '0')
  function draw() {
    engine.draw()
    $('score').textContent = digits(engine.points())
    const [label, value] = engine.metric()
    $('metric').textContent = label
    $('count').textContent = value
    $('status').hidden = !(paused || ready)
    $('status').textContent = paused ? '已暂停' : '等待开始'
    if (phone) $('pause').textContent = ready ? '开始' : paused ? '继续' : '暂停'
  }
  function publish() {
    sent = performance.now()
    const survived_ms = ending ? finalTime : Math.floor(sent - start)
    const state = { game, ready, paused, ending, survived_ms, ...engine.snapshot() }
    // Round motion coordinates on the wire only; never quantize live physics.
    sdk.sendSnapshot(
      JSON.parse(
        JSON.stringify(state, (_, v) =>
          typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v,
        ),
      ),
    )
  }
  function frame(now) {
    if (!playing()) return
    engine.tick(Math.max(0, Math.min(0.08, (now - last) / 1000)))
    last = now
    draw()
    if (phone && now - sent >= 55) publish()
    raf = requestAnimationFrame(frame)
  }
  function run() {
    paused = ready = false
    last = performance.now()
    draw()
    if (phone) publish()
    cancelAnimationFrame(raf)
    raf = requestAnimationFrame(frame)
  }
  function toggle() {
    if (!active || ending) return
    if (!playing()) return run()
    cancelAnimationFrame(raf)
    paused = true
    releaseAll()
    draw()
    publish()
  }
  function finish() {
    if (!active || ending) return
    finalTime = Math.floor(performance.now() - start)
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
    if (ready) run()
    if (![...held.values()].includes(key)) engine.press(key)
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
    $('finish').onclick = finish
  }

  function track(song) {
    engine.track?.(song)
    if (phone) {
      if (orbit) for (const k of ['Minus', 'Equal']) $(k).disabled = !!song.title
    } else {
      $('title').textContent = song.title || title
      $('artist').textContent = song.artist || code
      $('tempo').textContent = song.bpm > 0 ? Number(song.bpm.toFixed(2)) + ' BPM' : ''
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
    active = true
    engine.start(demo)
    track(data.track)
    if (phone) {
      if (ctx.phase !== 'PLAYING') return
      start = performance.now() - data.elapsed_ms
      const saved = data.resumeSnapshot
      ready = true
      if (saved?.game === game) {
        engine.restore(saved)
        ready = saved.ready
        paused = !ready
        if (saved.ending) return finish()
      }
      draw()
      publish()
      timer = setInterval(() => {
        if (active && !ending && performance.now() - sent > 800) publish()
      }, 1000)
    } else {
      const clock = () =>
        (document.querySelector('time').textContent = new Date().toLocaleTimeString('en-GB', {
          timeZone: 'Asia/Shanghai',
        }))
      clock()
      timer = setInterval(clock, 1000)
      if (demo) run()
    }
  })
  sdk.onPlayerSnapshot((player, s) => {
    if (phone || !active || demo || player !== slot || s?.game !== game) return
    ready = s.ready
    paused = s.paused
    engine.restore(s)
    draw()
  })
  function stop() {
    active = false
    cancelAnimationFrame(raf)
    clearInterval(timer)
    releaseAll()
  }
  sdk.onEnd(stop)
  sdk.onReset(stop)
  sdk.ready()
}
