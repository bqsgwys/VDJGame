const sdk = window.VdjArcade
const $ = (s) => document.querySelector(s)

// All interpolated strings are static game definitions. Remote track and DJ
// fields are inserted only as text below.
export function broadcast({name, code, subtitle, guide}, createView, demo) {
  $('main').innerHTML = `<aside>
      <header>
        <div id="logo" aria-label="ANISO-DRIVE SP"></div>
        <div id="clock"><span>北京时间</span><time></time></div>
      </header>
      <div id="track" data-slot="track" data-custom="true" hidden>
        <div class="row"><b>▶ NOW PLAYING</b><em id="tempo"></em></div>
        <div id="title" class="roll"></div><div id="artist" class="roll"></div>
      </div>
      <div id="intro"><b>★ ANISO-${code}</b><h1>${name}</h1><em>${subtitle}</em></div>
      <div id="dj" data-slot="dj" data-custom="true" hidden>
        <b>DJ</b><div id="name" class="roll"></div><span>✦</span>
      </div>
      <div id="guide">${guide}</div>
      <section>
        <canvas id="board" width="480" height="800" aria-label="${name}棋盘"></canvas>
        <div id="side">
          <div id="player"></div>
          <div id="mascot">
            <canvas id="cheer" width="320" height="630" aria-hidden="true"></canvas>
            <div id="combo">× 1</div>
          </div>
          <small>SCORE</small><strong id="score">000000</strong>
        </div>
      </section>
    </aside>
    <article data-slot="vj" data-fit="outer">
      <div data-slot="notice" data-variant="pill" data-align="center"></div>
      <div id="party" hidden></div>
    </article>`
  const view = createView()
  let slot, clockTimer, cancelDemo, ended = false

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

  // Embedded demos require an explicit standby command. A silent phone
  // may be reconnecting and must never cause a live board to autoplay.
  sdk.onStart(({ activePlayers, seed, autoDemo }) => {
    slot = activePlayers[0]
    clock()
    clockTimer = setInterval(clock, 500)
    const standalone = window === window.parent
    if (standalone || (autoDemo && sdk.getContext().phase === 'STANDBY')) {
      // The on-air demo keeps the transparent VJ slot and live metadata.
      if (standalone) document.body.classList.add('demo')
      $('#player').textContent = 'AUTO 演示'
      cancelDemo = demo(seed, view)
    } else $('#player').textContent = slot.toUpperCase() + ' · PLAY'
  })
  sdk.onPlayerSnapshot((player, state) => {
    if (!ended && !cancelDemo && player === slot) view.display(state)
  })
  function stop() {
    ended = true
    clearInterval(clockTimer)
    cancelDemo?.()
    view.stop()
    if (slot) $('#player').textContent = slot.toUpperCase() + ' · FINISH'
  }
  sdk.onEnd(stop)
  sdk.onReset(stop)
  sdk.ready()
}
