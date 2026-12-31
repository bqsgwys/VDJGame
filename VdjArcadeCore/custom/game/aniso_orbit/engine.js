import { image, surface } from '../aniso_match/drive.js'

export async function create(board) {
  const cheerSheet = await image('../aniso_match/assets/cheer.png')
  let g = board.getContext('2d', { alpha: false })
  const target = 480,
    space = 196,
    lanes = [359, 566],
    hues = ['#56fff8', '#ff78ad']
  let live = null,
    songKey,
    bpm = 128,
    beat = 0,
    nextBeat = 2,
    notes = [],
    auto = false,
    score = 0,
    combo = 0,
    best = 0
  let correction = 0,
    lastPulse = -1e5,
    burst = [],
    feedback = '',
    flash = -1,
    paused = false
  const down = [new Set(), new Set()]
  function resetRun() {
    beat = 0
    nextBeat = 2
    notes = []
    burst = []
    combo = score = best = 0
    feedback = ''
    resetStrikes()
    flash = -1
    correction = 0
    lastPulse = -1e5
    clearKeys()
  }
  function tempo(v) {
    return Number.isFinite(+v) && +v > 0 ? Math.max(30, Math.min(360, +v)) : 128
  }
  function retime(rate) {
    const old = bpm
    bpm = tempo(rate)
    const band = (v) => [100, 110, 125, 155].filter((x) => v >= x).length
    if (band(old) !== band(bpm)) {
      const cut = Math.ceil(beat + 1.5)
      notes = notes.filter((n) => n.at < cut)
      nextBeat = Math.min(nextBeat, cut)
    }
  }
  function clearKeys() {
    for (const k of down) k.clear()
  }
  // Distances are in beats, so tempo changes move the whole field continuously.
  const phrases = [
    ['0100101101101001', [2, 9], [4, 8, 13]],
    ['0011010110010110', [1, 10], [3, 5, 13]],
    ['0110100100110101', [0, 8], [2, 9, 13]],
    ['0101101001011010', [4, 11], [1, 3, 9]],
  ]
  function pattern(i, rate) {
    const k = (i - 2) % 16,
      phrase = Math.floor((i - 2) / 16)
    const [sequence, medium, fast] = phrases[phrase % phrases.length]
    const lane = Number(sequence[k]) ^ (Math.floor(phrase / 4) % 2)
    const out = []
    if (rate < 100 && [3, 11].includes(k)) return out

    const hold = k === 6 || k === 14
    out.push({ at: i, lane, len: hold ? 0.75 : 0 })
    if (k === 12 && rate >= 110) out.push({ at: i, lane: 1 - lane, len: 0 })
    if (!hold && ((rate >= 125 && medium.includes(k)) || (rate >= 155 && fast.includes(k))))
      out.push({ at: i + 0.5, lane: 1 - lane, len: 0 })
    return out
  }
  function result(n, grade) {
    n.done = true
    if (n.held && grade !== 'MISS') releases[n.lane] = beat
    feedback = grade
    flash = beat
    if (grade === 'MISS') {
      combo = 0
      return
    }
    combo++
    best = Math.max(best, combo)
    score += (grade === 'PERFECT' ? 1000 : 600) + (n.len ? 300 : 0) + Math.min(combo, 100) * 5
    burst.push({ lane: n.lane, at: beat })
  }
  function press(lane, key) {
    if (paused) return

    down[lane].add(key)
    const n = notes.find((v) => !v.done && !v.held && v.lane === lane)
    if (!n || (Math.abs(n.at - beat) * 60) / bpm > 0.145) {
      feints[lane] = beat
      return
    }
    const grade = (Math.abs(n.at - beat) * 60) / bpm <= 0.065 ? 'PERFECT' : 'GOOD'
    strikes[lane] = beat
    if (n.len) n.held = grade
    else result(n, grade)
  }
  function release(lane, key) {
    down[lane].delete(key)
    if (!auto && !down[lane].size)
      for (const n of notes)
        if (n.lane === lane && n.held && !n.done)
          result(n, n.at + n.len - beat < (0.09 * bpm) / 60 ? n.held : 'MISS')
  }
  function nudge(elapsed, correction) {
    return Math.sign(correction) * Math.min(Math.abs(correction), elapsed * 0.18)
  }
  function advance(dt) {
    if (paused) return false
    const elapsed = (dt * bpm) / 60,
      delta = nudge(elapsed, correction)
    beat += elapsed + delta
    correction -= delta
    if (nextBeat < beat - 8) {
      nextBeat = Math.ceil(beat) + 1
      notes = []
      combo = 0
    }
    while (nextBeat < beat + 5.45) {
      notes.push(...pattern(nextBeat, bpm))
      nextBeat++
    }
    for (const n of notes) {
      if (n.done) continue
      if (auto && !n.held && beat >= n.at) {
        strikes[n.lane] = n.at
        if (n.len) n.held = 'PERFECT'
        else result(n, 'PERFECT')
      }
      if (n.held) {
        if (!auto && !down[n.lane].size) result(n, 'MISS')
        else if (beat >= n.at + n.len) result(n, n.held)
      } else if (!auto && ((beat - n.at) * 60) / bpm > 0.145) result(n, 'MISS')
    }
    notes = notes.filter((n) => !n.done)
    burst = burst.filter((b) => beat - b.at < 0.75)
  }
  const ink = '#17153b',
    paper = '#fff9e6',
    lemon = '#ffed71',
    pi = Math.PI
  function rect(x, y, w, h, c) {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  function form(p, c, s, w = 4) {
    if (c) {
      g.fillStyle = c
      g.fill(p)
    }
    if (s) {
      g.lineWidth = w
      g.strokeStyle = s
      g.stroke(p)
    }
  }
  function path(d, ...args) {
    form(new Path2D(d), ...args)
  }
  function box(x, y, w, h, r, ...args) {
    let p = new Path2D()
    p.roundRect(x, y, w, h, r)
    form(p, ...args)
  }
  function dot(x, y, r, ...args) {
    let p = new Path2D()
    p.arc(x, y, r, 0, 2 * pi)
    form(p, ...args)
  }
  function label(t, x, y, z, c = paper, align = 'left', bold = 900, max = 1440) {
    g.font = bold + ' ' + z + 'px "Arial Black","Microsoft YaHei",sans-serif'
    g.fillStyle = c
    g.textAlign = align
    g.fillText(t, x, y, max)
  }
  const starShape = new Path2D('M0 -12 Q1 -1 10 0 Q1 1 0 12 Q-1 1 -10 0 Q-1 -1 0 -12')
  function star(x, y, r, c) {
    g.save()
    g.translate(x, y)
    g.scale(r / 10, r / 10)
    form(starShape, c)
    g.restore()
  }
  function gradient(y, b, ...colors) {
    const a = g.createLinearGradient(0, y, 0, b)
    colors.forEach((c, i) => a.addColorStop(i / (colors.length - 1), c))
    return a
  }
  const sky = gradient(0, 700, '#191648', '#6034b6', '#fc71b1', '#ffb881', '#6741a2')
  // Pre-render parallax scenery once. Only the layer offsets move per frame.
  function bake(w, h, paint) {
    const main = g,
      layer = surface(w, h)
    g = layer.getContext('2d')
    paint()
    g = main
    return layer
  }
  const planet = bake(600, 460, () => {
    g.translate(-800, -70)
    g.save()
    g.translate(1100, 290)
    g.rotate(-0.26)
    const orbit = new Path2D()
    orbit.ellipse(0, 0, 273, 38, 0, 0, pi * 2)
    form(orbit, null, '#ffd5f7aa', 12)
    dot(0, 0, 151, gradient(-150, 135, '#fff9a4', '#ff995f', '#ff539a'))
    path('M-273 0 A273 38 0 0 0 273 0', null, '#ffe4fc', 13)
    dot(-206, 25, 13, lemon)
    g.restore()
  })
  const skyline = [0, 1].map((layer) =>
    bake(1750, 375, () => {
      g.translate(0, -300)
      for (let i = 0; i < 23; i++) {
        const x = i * 74,
          y = 370 + layer * 125 + ((i * 113) % 199)
        const c = layer ? '#25205a' : '#583497'
        rect(x, y, 83, 760 - y, c)
        rect(x + 16, y - 21, 48, 23, c)
        rect(x + 36, y - 55, 3, 36, c)
        dot(x + 37, y - 55, 4, lemon)
        for (let k = 0; k < 6; k++)
          rect(x + 9, y + 14 + k * 22, k % 2 ? 36 : 57, 6, k % 3 ? '#9684fc66' : '#fc97c677')
        rect(x + 74, y, 4, 752 - y, '#fd90e6')
      }
    }),
  )
  function city() {
    rect(0, 0, 1440, 810, sky)
    for (let i = 0; i < 85; i++)
      star((i * 323 - ((beat * 4) % 1500) + 1500) % 1500, (i * i * 29) % 440, 1 + (i % 5), '#fff4cfbb')
    g.drawImage(planet, 800, 70)
    for (let i = 0; i < 8; i++) {
      const x = ((i * 247 + 2080 - ((beat * 10) % 2080)) % 2080) - 300,
        y = 195 + ((i * 89) % 215)
      box(x, y, 200, 13, 7, '#fbaacb73')
      box(x + 46, y - 14, 84, 18, 9, '#ffb7dc66')
      box(x + 165, y + 23, 100, 4, 2, paper)
    }
    for (let i = 0; i < 2; i++) {
      const x = -120 - ((beat * (i ? 48 : 21)) % 1750)
      g.drawImage(skyline[i], x, 300)
      if (x + 1750 < 1440) g.drawImage(skyline[i], x + 1750, 300)
    }
    rect(0, 675, 1440, 135, ink)
    rect(0, 675, 1440, 6, '#887bfa')
    for (let j = 0; j < 16; j++) {
      const x = j * 104 - ((beat * 208) % 104)
      path('M' + x + ' 690 l-12 20 h60 l12 -20Z', '#544696')
    }
    rect(0, 719, 1440, 91, '#100e30')
  }
  // ANISO-MATCH spectator poses registered at the bangs.
  const cheerFrames = [
    [7, 2, 314, 406, 159],
    [321, 2, 626, 406, 474],
    [639, 2, 939, 406, 786],
    [949, 2, 1253, 406, 1099],
    [7, 421, 314, 824, 159],
    [321, 421, 626, 824, 474],
    [630, 421, 939, 824, 786],
    [945, 421, 1253, 824, 1099],
    [7, 837, 314, 1241, 159],
    [321, 837, 622, 1241, 474],
    [625, 837, 942, 1241, 786],
    [947, 837, 1253, 1241, 1099],
  ]
  function spectator() {
    if (!cheerSheet.naturalWidth) return
    const age = Math.max(0, beat - flash),
      hold = notes.find((n) => n.held)
    const miss = feedback === 'MISS' && age < 0.78
    const active = hold || (feedback && age < 0.68 && !miss)
    const cheer = active && !hold && combo > 0 && combo % 8 === 0
    const lift = hold ? 0.6 : active ? (1 - age / 0.68) ** 2 : 0
    let pose = beat % 6 > 5.77 ? 1 : notes.some((n) => n.at >= beat && n.at - beat < 0.25) ? 4 : 0
    if (miss) pose = age < 0.42 ? 2 : 1
    else if (cheer) pose = combo % 16 === 0 ? 10 : 11
    else if (hold) pose = hold.lane ? 8 : 6
    else if (active) pose = age > 0.49 ? (combo % 2 ? 4 : 5) : [7, 3, 6, 9][combo % 4]
    const [left, top, right, bottom, center] = cheerFrames[pose]
    g.save()
    g.beginPath()
    g.rect(0, 233, 316, 442)
    g.clip()
    g.translate(151 + lift * 4, 424 + Math.sin(beat * pi * 2) * 4 - (cheer ? 17 : 9) * lift)
    g.rotate(0.025 * Math.sin(beat * pi) - 0.033 * lift)
    g.scale(-1.06, 1.06)
    g.drawImage(
      cheerSheet,
      left,
      top,
      right - left,
      bottom - top,
      left - center,
      -135,
      right - left,
      bottom - top,
    )
    g.restore()
    if (cheer) {
      star(42, 299, 15, lemon)
      star(64, 278, 9, paper)
    }
  }

  let feints = [-1e6, -1e6],
    strikes = [-1e6, -1e6],
    releases = [-1e6, -1e6]
  function resetStrikes() {
    for (const times of [feints, strikes, releases]) times.fill(-1e6)
  }
  function ease(v) {
    v = Math.max(0, Math.min(1, v))
    return v * v * (3 - 2 * v)
  }
  function dash(lane) {
    const n = notes.find((n) => n.lane === lane && !n.done)
    const held = !!n?.held,
      age = Math.max(0, beat - Math.max(strikes[lane], releases[lane]))
    const dt = beat - feints[lane]
    const feint = dt < 0.32 ? 0.55 * Math.sin((pi * dt) / 0.32) : 0
    const approach = auto && n ? ease(1 - (n.at - beat) / 0.23) : 0
    const reach = held ? 1 : Math.max(feint, approach, 1 - ease((age - 0.115) / 0.34))
    return { lane, held, age, reach }
  }
  function playerBlock() {
    const mid = (lanes[0] + lanes[1]) / 2,
      home = 367
    const hits = [dash(0), dash(1)].filter((d) => d.reach > 0).sort((a, b) => a.reach - b.reach)
    const missed = feedback === 'MISS' && beat - flash < 0.6
    if (!hits.length) hits.push({ reach: 0, lane: 0, age: Infinity })
    for (const { reach: r, lane, held, age } of hits) {
      const c = hues[lane],
        dir = lane ? 1 : -1
      const x = home + (target - home) * r,
        y = mid + (lanes[lane] - mid) * r + Math.sin(beat * pi * 2) * 4 * (1 - r)
      if (r > 0) {
        const trail = new Path2D()
        trail.moveTo(home, mid)
        trail.quadraticCurveTo(home + (x - home) * 0.18, mid + (y - mid) * 0.77, x, y)
        g.save()
        g.globalAlpha = 0.72 * r
        form(trail, null, ink, 22)
        form(trail, null, c, 14)
        form(trail, null, paper, 4)
        g.restore()
      }
      if (held || age < 0.35) {
        const f = held ? 0.36 + 0.14 * Math.sin(beat * 24) : age / 0.35
        g.save()
        g.globalAlpha = 1 - f
        dot(target, lanes[lane], 39 + 39 * f, null, c, 6)
        g.restore()
      }
      g.save()
      g.translate(x + (missed ? Math.sin(beat * 65) * 4 : 0), y)
      g.rotate(dir * 0.38 * Math.sin(pi * r) + 0.055 * Math.sin(beat * pi) * (1 - r))
      const size = 1 + 0.12 * Math.max(0, 1 - age / 0.16)
      g.scale(size, size)
      box(-34, -32, 68, 68, 13, ink, ink, 5)
      box(-32, -33, 64, 62, 11, missed ? '#ff807c' : '#ffae1a', ink, 4)
      box(-29, -30, 58, 50, 9, missed ? '#ff9a89' : lemon)
      box(-23, -26, 28, 5, 2, '#fffbe1')
      if (r > 0.03) box(-35, -36, 70, 73, 13, null, c, 4)
      for (const side of [-1, 1]) {
        const u = side * 12 + 3
        if (missed) {
          const cross = new Path2D()
          cross.moveTo(u - 5, -12)
          cross.lineTo(u + 5, -2)
          cross.moveTo(u + 5, -12)
          cross.lineTo(u - 5, -2)
          form(cross, null, ink, 4)
        } else {
          box(u - 4, -15, 8, 16, 4, ink)
          if (r > 0.7) {
            const brow = new Path2D()
            brow.moveTo(u - side * 5, -12)
            brow.lineTo(u + side * 6, -18)
            form(brow, null, ink, 4)
          }
        }
        box(u - 5, 5, 10, 4, 2, '#ff765f')
      }
      path(missed ? 'M-4 12 Q2 4 8 12' : 'M-4 6 Q2 15 8 6', null, ink, 3)
      g.restore()
    }
    if (hits.length === 1 && hits[0].reach === 0) {
      box(home - 23, mid - 68, 46, 22, 7, ink)
      label('1P', home, mid - 51, 16, lemon, 'center')
    }
  }

  function parcel(x, y, lane, hold) {
    const c = hues[lane]
    g.save()
    g.translate(x, y)
    g.rotate(0.075 * Math.sin(beat * 5 + x * 0.01))
    path('M24 -16 L75 -36 Q70 -10 53 -9 L62 -6 Q54 11 29 14Z', paper, ink, 5)
    box(-36, -32, 76, 66, 21, c, ink, 6)
    box(-29, -26, 59, 12, 6, '#ffffffa6')
    box(-30, -18, 57, 34, 14, ink)
    for (let j of [-16, 10]) box(j - 3, -10, 8, 17, 4, paper)
    if (hold) star(0, 25, 8, ink)
    else path(lane ? 'M-10 21 L0 29 L10 21Z' : 'M-10 28 L0 20 L10 28Z', ink)
    g.restore()
  }
  const rays = Array.from({ length: 13 }, (_, i) => {
    const r = 50 + ((i * 43) % 110)
    return { dx: Math.sin(i * 2.4) * r, dy: Math.cos(i * 2.4) * r, color: r < 100 ? lemon : paper }
  })
  function draw() {
    g.lineJoin = 'round'
    g.lineCap = 'round'
    const pulse = (1 - (beat % 1)) ** 4
    city()
    for (let i = 0; i < 2; i++) {
      const y = lanes[i],
        c = hues[i]
      box(target - 63, y - 61, 1210, 122, 59, '#17153bd9', ink, 7)
      rect(target + 20, y + 53, 1065, 5, c)
      for (let j = 0; j < 6; j++) {
        const x = target + (j + 1 - (beat % 1)) * space
        rect(x, y - 41, 3, 82, '#c7d7ff40')
        star(x, y, 6, c)
      }
      dot(target, y, 52 + 5 * pulse, '#292354', c, 6)
      dot(target, y, 41, null, paper, 2)
      label(i ? 'J' : 'D', target, y + 13, 38, c, 'center')
    }
    spectator()
    for (const n of notes) {
      const x = target + (n.at - beat) * space,
        y = lanes[n.lane]
      if (n.len) {
        const start = Math.max(x, target),
          end = x + n.len * space
        if (end > start) {
          box(start, y - 15, end - start + 10, 30, 14, hues[n.lane], ink, 5)
          dot(end, y, 13, paper, ink, 4)
        }
      }
      if (n.held) {
        dot(target + 5, y, 13 + 3 * Math.sin(beat * 25), hues[n.lane], paper, 3)
        star(target + 5, y, 12, ink)
      } else parcel(x, y, n.lane, n.len)
    }
    playerBlock()
    for (const b of burst) {
      const f = (beat - b.at) / 0.75
      if (f < 0 || f >= 1) continue
      if (b.r)
        star(target + Math.sin(b.a) * b.r * f, lanes[b.lane] + Math.cos(b.a) * b.r * f, 13 * (1 - f), paper)
      else
        for (const ray of rays) star(target + ray.dx * f, lanes[b.lane] + ray.dy * f, 13 * (1 - f), ray.color)
    }
    if (feedback && beat - flash < 0.88) {
      g.save()
      g.translate(target + 127, 477 - 10 * (beat - flash))
      g.transform(1, 0, -0.16, 1, 0, 0)
      box(-89, -32, 184, 45, 13, ink)
      label(feedback, 4, 1, 28, feedback === 'MISS' ? hues[1] : lemon, 'center')
      g.restore()
    }
    // Flight board
    box(32, 25, 1376, 100, 28, '#100e35ed', '#987af7', 2)
    g.save()
    g.translate(64, 61)
    g.transform(1, 0, -0.14, 1, 0, 0)
    label('星轨速递', 0, 9, 37, paper)
    label('ORBIT  EXPRESS', 2, 39, 17, hues[0])
    g.restore()
    rect(258, 45, 2, 58, '#524998')

    label(live?.title || '自由练习', 289, 70, 29, paper, 'left', 800, 448)
    label(live?.artist || '按 ± 调速   ·   长尾音符按住不放', 290, 101, 18, '#b5c3ff', 'left', 600, 445)
    label(String(bpm), 780, 78, 42, lemon, 'left', 900, 151)
    label(
      live
        ? !live.bpm
          ? 'BPM   /   FALLBACK'
          : performance.now() - lastPulse < 240000 / bpm
            ? 'BPM   /   SYNC'
            : 'BPM   /   VDJ'
        : 'BPM   /   LOCAL',
      782,
      104,
      15,
      paper,
    )
    for (let i = 0; i < 4; i++)
      box(977 + i * 23, 55, 17, 37, 6, i === Math.floor(beat) % 4 ? hues[0] : '#4a417e')
    label('SCORE', 1369, 59, 17, hues[1], 'right')
    label(String(score).padStart(7, '0'), 1369, 101, 39, paper, 'right')
    box(53, 160, 221, 70, 20, ink)
    label(String(combo), 73, 209, 42, lemon, 'left', 900, 101)
    label('COMBO', 252, 207, 19, paper, 'right')
    box(303, 165, 128, 46, 22, auto ? hues[0] : lemon)
    label(auto ? 'AUTO' : 'MANUAL', 367, 196, 21, ink, 'center')
    if (paused) {
      box(500, 418, 435, 80, 30, ink)
      label('等待 VirtualDJ 播放', 717, 469, 30, paper, 'center')
    }
    label('BEST  ' + best, 1395, 660, 18, paper, 'right')
  }

  return {
    start(demo) {
      auto = demo
    },
    track(song) {
      const next = song.title ? song : null
      // Older servers have no sequence. Keep the former title/artist rule
      // for them, and never put the deck's local file path in snapshots.
      const key = song.song_seq ?? (next ? JSON.stringify([next.title, next.artist || '']) : '')
      const changed = key !== songKey
      const wasPaused = paused,
        oldBpm = bpm
      if (changed) resetRun()
      songKey = key
      live = next
      retime(live?.bpm || bpm)
      // A manual title from the console has no deck or transport.
      paused = !!live?.deck && live.playing === false
      if (changed) return 'song'
      if (paused !== wasPaused) return 'transport'
      if (bpm !== oldBpm) return 'tempo'
    },
    sameSong(s) {
      return s.songKey === undefined || s.songKey === songKey
    },
    press(key) {
      if (key === 'KeyT') {
        correction = Math.round(beat) - beat
        lastPulse = performance.now()
      } else if (key === 'KeyD' || key === 'KeyJ') press(Number(key === 'KeyJ'), key)
      else if (!live) retime(bpm + (key === 'Equal' ? 5 : -5))
    },
    release(key) {
      if (key === 'KeyD' || key === 'KeyJ') release(Number(key === 'KeyJ'), key)
    },
    clear: clearKeys,
    tick: advance,
    draw,
    metric: () => ['COMBO', combo],
    points: () => score,
    snapshot: () => ({
      songKey,
      bpm,
      beat,
      transportPaused: paused,
      nextBeat,
      notes,
      score,
      combo,
      best,
      correction,
      burst,
      feedback,
      flash,
      feints,
      strikes,
      releases,
    }),
    project(s, dt) {
      if (paused || s.transportPaused) return
      const elapsed = (dt * s.bpm) / 60
      s.beat += elapsed + nudge(elapsed, s.correction)
    },
    restore(s) {
      ;({
        bpm,
        beat,
        nextBeat,
        notes,
        score,
        combo,
        best,
        correction,
        burst,
        feedback,
        flash,
        feints,
        strikes,
        releases,
      } = s)
      // A takeover can follow a tempo adjustment that the old phone missed.
      // Keep the local practice tempo when no deck is providing a BPM.
      if (!s.ending && live?.bpm && live.bpm !== bpm) retime(live.bpm)
    },
  }
}
