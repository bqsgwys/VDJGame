// Pixel coordinates of the twelve drawings on cheer.png. Each frame is
// registered around the same point at the base of the bangs.
export function createMascot() {
  const sheet = new Image(),
    canvas = document.getElementById('cheer')
  const g = canvas.getContext('2d'),
    badge = document.getElementById('combo')
  const score = document.getElementById('score')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const frames = [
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
    [947, 837, 1253, 1241, 1099]
  ]
  // Time (ms), pose index, vertical offset, sideways offset, tilt in degrees.
  const actions = {
    ready: [
      [0, 0, 0, 0, 0],
      [66, 2, 6, -4, -1],
      [151, 2, 13, -7, -2],
      [204, 4, 20, -6, -2],
      [250, 4, 21, -5, -1]
    ],
    miss: [
      [0, 4, 19, -6, -2],
      [100, 2, 9, -4, 1],
      [275, 2, 16, 3, 3],
      [413, 1, 12, 1, 1],
      [526, 0, 0, 0, 0]
    ],
    happy: [
      [0, 4, 20, -5, -1],
      [78, 3, -12, 1, 0],
      [159, 3, -26, 3, 2],
      [279, 3, -10, 3, 1],
      [361, 4, 5, 0, 0],
      [461, 4, 0, 0, 0],
      [570, 2, 2, -3, -1],
      [668, 0, 0, 0, 0]
    ],
    pump: [
      [0, 4, 4, 0, 0],
      [55, 5, 15, 9, -1],
      [126, 6, -29, 31, 2],
      [218, 7, -40, 35, 1],
      [310, 6, -26, 31, 2],
      [401, 5, 7, 13, -1],
      [538, 3, 0, 1, 0],
      [678, 4, 5, 0, 0],
      [765, 2, 3, -1, 0],
      [824, 0, 0, 0, 0]
    ],
    wink: [
      [0, 4, 5, 0, 0],
      [65, 8, 13, -1, -2],
      [134, 9, -20, 2, 1],
      [224, 11, -31, 10, 3],
      [394, 11, -9, 14, 4],
      [506, 11, -3, 7, 2],
      [565, 5, 4, 1, 0],
      [662, 3, 0, 0, 0],
      [788, 2, 3, 0, 0],
      [860, 0, 0, 0, 0]
    ],
    victory: [
      [0, 8, 3, 0, 0],
      [64, 8, 26, -2, -2],
      [119, 9, -9, 0, 0],
      [202, 10, -51, 0, 0],
      [289, 10, -41, 0, 0],
      [381, 9, 7, 0, 1],
      [456, 8, 4, 0, 0],
      [541, 9, -18, 0, -1],
      [643, 10, -40, 0, 0],
      [729, 10, -21, 0, 0],
      [806, 9, 5, 0, 1],
      [899, 11, 0, 12, 3],
      [1120, 11, -9, 8, 2],
      [1200, 3, 4, 1, 0],
      [1300, 0, 0, 0, 0]
    ]
  }
  const ease = (k) => k * k * (3 - 2 * k)
  let motion = null,
    action = '',
    bonus = 0,
    start = 0,
    nextBlink = performance.now() + 1250,
    burst = 0,
    level = 0,
    turn = 0
  let canvasH = 0,
    last = -100,
    raf = 0,
    stopped = false
  function size() {
    canvasH = canvas.clientWidth ? Math.round((canvas.clientHeight * 320) / canvas.clientWidth) : 630
    if (canvas.height !== canvasH) canvas.height = canvasH
  }
  function keyframe(now) {
    const t = now - start
    if (motion && t < motion.at(-1)[0]) {
      let i = 0
      while (t >= motion[i + 1][0]) i++
      const a = motion[i],
        b = motion[i + 1],
        f = ease(Math.max(0, (t - a[0]) / (b[0] - a[0])))
      return [a[1], ...a.slice(2).map((v, n) => v + (b[n + 2] - v) * f)]
    }
    motion = null
    if (now > nextBlink + 135) nextBlink = now + 1000 + Math.random() * 1800
    const blink = now >= nextBlink
    return [
      blink ? 1 : 0,
      Math.sin(now * 0.004) * 5 + (blink ? 3 : 0),
      Math.sin(now * 0.0024) * 3,
      Math.sin(now * 0.0028) * 1.1
    ]
  }
  function shine(x, y, r, col) {
    g.fillStyle = col
    g.beginPath()
    for (let j = 0; j < 8; j++) {
      const a = (j * Math.PI) / 4,
        d = r * (j % 2 ? 0.29 : 1)
      g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d * 1.22)
    }
    g.closePath()
    g.fill()
  }
  function camera(t) {
    // ease out before the hands reach the sides, frame the full gesture, move back in
    const interval = (from, until) => ease(Math.min(1, Math.max(0, (t - from) / (until - from))))
    if (action === 'pump')
      return [0.108 * (interval(5, 135) - interval(317, 471)), 31 * (interval(12, 130) - interval(315, 431))]
    if (action === 'victory') return [0.36 * (interval(0, 188) - interval(666, 900)), 0]
    if (action === 'wink')
      return [
        0.059 * (interval(4, 103) - interval(307, 516)),
        6 * interval(93, 220) * (1 - interval(402, 601))
      ]
    return [0, 0]
  }
  function draw(now) {
    const [id, dy, dx, angle] = keyframe(Math.max(start, now))
    const [x, y, right, bottom, center] = frames[id],
      h = canvas.height
    const p = (now - burst) / 710
    g.clearRect(0, 0, 320, h)
    if (level && p >= 0 && p < 1) {
      g.globalAlpha = (1 - p) * 0.62
      g.fillStyle = level >= 3 ? '#ffbd40' : '#b6fdff'
      g.fillRect(0, 0, 320, h)
      g.globalAlpha = 1
    }
    for (let i = 0; i < 6; i++)
      shine(
        28 + i * 53,
        38 + 17 * Math.cos(i + now * 0.003),
        9 + 4 * Math.cos(i * 3 + now * 0.005),
        i % 2 ? '#fff9a6' : '#ffffffc9'
      )
    // Rigid movement between drawings preserves the shape of the line art.
    const [pull, pan] = camera(Math.max(0, now - start)),
      base = (h - 118) / 389,
      k = base * (1 - pull)
    g.save()
    g.translate(160 + dx + pan, 86 + dy + 135 * k + (base - k) * 389)
    g.rotate((angle * Math.PI) / 180)
    g.drawImage(
      sheet,
      x,
      y,
      right - x,
      bottom - y,
      (x - center) * k,
      -135 * k,
      (right - x) * k,
      (bottom - y) * k
    )
    g.restore()
    if (action === 'victory' && pull > 0.09) {
      g.save()
      const fade = Math.min(1, (pull - 0.09) / 0.22)
      g.globalAlpha = fade
      g.translate(160, 70 + pull * 156)
      g.rotate(-0.09)
      g.textAlign = 'center'
      g.lineJoin = 'round'
      g.font = 'italic 1000 84px "Segoe UI",sans-serif'
      g.strokeStyle = '#063679'
      g.fillStyle = '#ffe447'
      g.lineWidth = 17
      g.strokeText('+' + bonus, 0, 0, 269)
      g.fillText('+' + bonus, 0, 0, 269)
      for (let j = -1; j <= 1; j++) shine(j * 63, 42 - Math.abs(j) * 10, j ? 14 : 22, '#ffeb4a')
      g.restore()
    }
    if (level && p >= 0 && p < 1) {
      g.globalAlpha = Math.sin(p * Math.PI) ** 0.6
      for (let i = 0; i < level * 4 + 3; i++) {
        const x0 = i % 2 ? 282 : 38
        const y0 = ((i * 157) % 425) + 116
        shine(
          x0 + Math.sin(i * 1.3 + p * 4) * 23,
          y0 - p * 155,
          (12 + (i % 4) * 4) * (1 - p * 0.45),
          ['#fff399', '#fff', '#ffbb37'][i % 3]
        )
      }
      g.globalAlpha = 1
    }
  }
  function frame(now) {
    if (now - last >= 1000 / 60 - 1) {
      draw(now)
      last = now
    }
    raf = requestAnimationFrame(frame)
  }
  function play(which) {
    const now = performance.now()
    const repeat = which === 'victory' && action === 'victory' && now - start < 1060
    action = which
    motion = actions[which]
    start = now - (repeat ? 410 : 0)
    if (reduced && sheet.naturalWidth) draw(start + 200)
  }
  sheet.onload = () => {
    if (stopped) return
    size()
    draw(performance.now())
    if (!reduced) raf = requestAnimationFrame(frame)
  }
  sheet.src = 'assets/cheer.png'
  const resize = new ResizeObserver(() => {
    size()
    if (reduced && sheet.naturalWidth) draw(performance.now())
  })
  resize.observe(canvas)
  return {
    stop() {
      stopped = true
      cancelAnimationFrame(raf)
      resize.disconnect()
    },
    ready() {
      play('ready')
    },
    miss() {
      play('miss')
    },
    cheer(chain, count) {
      level = Math.min(3, chain)
      bonus = chain * 10 * count
      turn++
      const action =
        chain >= 3 ? 'victory' : chain === 2 ? 'wink' : count >= 5 || turn % 2 === 0 ? 'pump' : 'happy'
      burst = performance.now()
      play(action)
      badge.classList.toggle('hot', chain > 1)
      if (!reduced) {
        score.animate(
          [
            { transform: 'scale(1)' },
            { transform: 'scale(1.075)', color: '#ffdf43' },
            { transform: 'scale(1)' }
          ],
          { duration: 370 }
        )
        badge.animate(
          [{ transform: 'translateY(0)' }, { transform: 'translateY(-7%)' }, { transform: 'translateY(0)' }],
          { duration: 280 }
        )
      }
    }
  }
}
