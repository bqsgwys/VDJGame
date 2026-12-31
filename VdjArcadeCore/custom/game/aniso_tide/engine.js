import { image, surface } from '../aniso_match/drive.js'

// Shared by the worker and the synchronous fallback. No DOM or game state.
function cutIns(ctx, hero, driveIntro) {
  const tau = Math.PI * 2
  const clamp = (v) => Math.min(1, Math.max(0, v)),
    ease = (v) => 1 - (1 - clamp(v)) ** 3
  function box(x, y, w, h, c) {
    ctx.fillStyle = c
    ctx.fillRect(x, y, w, h)
  }
  function glow(x, y, r, color) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, color)
    g.addColorStop(1, color.slice(0, 7) + '00')
    box(x - r, y - r, r * 2, r * 2, g)
  }
  function circle(x, y, r, color, w = 2, a = 0, b = tau) {
    ctx.beginPath()
    ctx.arc(x, y, r, a, b)
    ctx.lineWidth = w
    ctx.strokeStyle = color
    ctx.stroke()
  }
  function label(s, x, y, size, c, font = 'Arial') {
    ctx.font = 'italic 1000 ' + size + 'px ' + font
    ctx.textAlign = 'center'
    ctx.fillStyle = c
    ctx.fillText(s, x, y)
  }
  function star(x, y, r, c) {
    ctx.save()
    ctx.translate(x, y)
    ctx.fillStyle = c
    ctx.beginPath()
    for (let j = 0; j < 8; j++) {
      let a = (j * tau) / 8,
        d = j % 2 ? r * 0.25 : r
      ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d)
    }
    ctx.fill()
    ctx.restore()
  }
  function render(i, t, x, y) {
    ctx.clearRect(0, 0, 1671, 941)
    ctx.save()
    if (i) {
      ctx.beginPath()
      ctx.rect(0, 407, 1671, 534)
      ctx.clip()
    }
    if (i === 0) burst((t * 3.9) / driveIntro)
    if (i === 1) revive(t, x * 2, y * 2 + 407)
    if (i === 2) warning(t)
    ctx.restore()
  }
  function burst(t) {
    const intro = ease(t / 0.53),
      out = ease((t - 3.37) / 0.53),
      sweep = ease((t - 2.72) / 0.87)
    ctx.save()
    ctx.translate(835, 470)
    ctx.rotate(-0.17)
    ctx.beginPath()
    ctx.rect(-1060, -665 * intro + 1330 * out, 2120, 1330 * (intro - out))
    ctx.clip()
    ctx.rotate(0.17)
    ctx.translate(-835, -470)
    const g = ctx.createLinearGradient(20, 0, 1450, 860)
    g.addColorStop(0, '#0464ca')
    g.addColorStop(0.49, '#0a1b63')
    g.addColorStop(1, '#371593')
    box(0, 0, 1671, 941, g)
    glow(525, 400, 830, '#00e9ff')
    glow(1400, 900, 670, '#cf3dffad')
    ctx.save()
    ctx.translate(470, 405)
    ctx.rotate(t * 0.17)
    for (let j = 0; j < 54; j++) {
      ctx.rotate(tau / 54)
      box(145, 0, 1500, 2 + (j % 7), '#e0ffff25')
    }
    for (let j = 0; j < 6; j++) {
      let r = 260 + j * 47 + Math.sin(t * 5 + j) * 7
      circle(0, 0, r, '#d5faff66', 1.6)
      ctx.setLineDash([j % 2 ? 55 : 4, 12])
      circle(
        0,
        0,
        r + 7,
        j === 4 ? '#ffdf49' : '#cfffffab',
        j === 4 ? 11 : 5,
        t * (j % 2 ? -1 : 1),
        t * (j % 2 ? -1 : 1) + 5.7,
      )
      ctx.setLineDash([])
    }
    ctx.restore()
    ctx.save()
    ctx.rotate(-0.13)
    for (let j = 0; j < 110; j++)
      box(
        ((j * 791 + 18000 - t * (400 + j * 31)) % 2400) - 440,
        (j * 547) % 1240,
        50 + j * 3,
        (j % 6) + 1,
        j % 6 ? '#abfaff35' : '#65eaff99',
      )
    box(-200, 520, 2200, 317, '#071448ac')
    box(-200, 511, 2200, 4, '#afffff')
    box(-200, 842, 2200, 9, '#ffdc38')
    ctx.restore()
    const enter = ease((t - 0.16) / 0.58),
      w = 1180 + 60 * t + 180 * sweep,
      x = 490 - (1 - enter) * 1050 - 150 * sweep
    if (hero.width) {
      ctx.save()
      ctx.translate(x, 315)
      ctx.rotate(0.08 - 0.045 * t)
      ctx.shadowColor = '#59eaff'
      ctx.shadowBlur = 22
      ctx.shadowOffsetX = 13
      ctx.drawImage(hero, -w / 2, -w * 0.235, w, (w * 1810) / 1280)
      ctx.restore()
    }
    ctx.save()
    ctx.translate(1200 + 1200 * (1 - ease((t - 0.44) / 0.52)) + 1040 * sweep, 498)
    ctx.rotate(-0.13)
    ctx.transform(1, 0, -0.14, 1, 0, 0)
    ctx.shadowColor = '#020e51'
    ctx.shadowOffsetY = 9
    label('S P E C I A L   / /   D R I V E', 0, -140, 32, '#86fbff')
    label('音浪全开！', 14, 8, 130, '#ffda25', '"Microsoft YaHei", sans-serif')
    label('音浪全开！', 10, 1, 130, '#fff', '"Microsoft YaHei", sans-serif')
    ctx.shadowOffsetY = 0
    box(-285, 44, 560, 5, '#69efff')
    for (let j = 0; j < 55; j++)
      box(
        -285 + j * 10,
        56,
        6,
        7 + 34 * Math.abs(Math.sin(j * 0.48 + t * 6) * Math.cos(t * 4 + j * 0.19)),
        j % 5 ? '#70edff' : '#fff',
      )
    ctx.restore()
    for (let j = 0; j < 82; j++) {
      const a = j * 2.4,
        d = (j * 819 + t * 510) % 1130
      star(
        500 + Math.cos(a) * d,
        350 + Math.sin(a) * d,
        d < 340 ? 2 : 4 + 10 * Math.sin(t * 4 + j) ** 2,
        j % 3 ? '#fff' : '#ffdc43',
      )
    }
    ctx.save()
    ctx.translate(835, 470)
    ctx.rotate(-0.31)
    const f = -1400 + sweep * 2900
    if (t > 2.72) {
      ctx.globalCompositeOperation = 'lighter'
      for (let j = 0; j < 7; j++) box(f - j * 28, -850, 16 + j * 5, 1700, '#4eeaffaa')
      box(f, -850, 72, 1700, 'white')
      glow(f, 0, 440, '#53eaff')
    }
    ctx.restore()
    ctx.restore()
  }
  function revive(t, x, y) {
    const p = t / 1.55,
      r = 130 * ease(t / 0.31) + 12
    ctx.globalAlpha = Math.min(1, t * 7, (1 - p) * 3)
    glow(x, y, 238, '#51fffbbb')
    circle(x, y, r, '#ffffff', 5)
    circle(x, y, r + 9, '#05ffe1', 3)
    for (let j = 0; j < 20; j++) {
      let a = j * 2.4
      star(
        x + Math.cos(a) * (r + 18),
        y + Math.sin(a) * r - 80 * p,
        5 + 7 * Math.sin(t * 6 + j) ** 2,
        j % 2 ? '#fff' : '#82ffda',
      )
    }
    ctx.shadowColor = '#036383'
    ctx.shadowBlur = 8
    label('+ REVIVE', x, 536 - 36 * p, 37, 'white')
  }
  function warning(t) {
    const f = clamp(t * 6) * clamp((2.15 - t) * 2.7)
    ctx.globalAlpha = f
    box(
      0,
      407,
      1671,
      534,
      'rgba(192,0,28,' +
        (0.33 + 0.39 * Math.exp(-((t - 0.26) ** 2) / 0.04) + 0.2 * Math.exp(-((t - 1.13) ** 2) / 0.06)) +
        ')',
    )
    ctx.save()
    ctx.translate(835, 675)
    ctx.scale(1, ease(t / 0.32))
    box(-850, -83, 1700, 166, '#42001bdb')
    for (const y of [-110, 84]) {
      box(-855, y, 1710, 26, '#ff3d42')
      ctx.save()
      ctx.transform(1, 0, -0.65, 1, 0, 0)
      for (let j = -1100; j < 1100; j += 65) box(j + ((t * 160) % 65) * Math.sign(y), y, 32, 26, '#3a071f')
      ctx.restore()
    }
    ctx.shadowBlur = 18
    ctx.shadowColor = '#ff1d1d'
    label('⚠   W A R N I N G   ⚠', 0, 35, 96, 'white')
    ctx.restore()
  }
  return render
}

function effectWorker(makePainter) {
  let render, canvas
  self.onmessage = ({ data }) => {
    if (data.hero) {
      canvas = new OffscreenCanvas(1671, 941)
      render = makePainter(canvas.getContext('2d'), data.hero, data.duration)
      self.postMessage(null)
      return
    }
    render(...data)
    const frame = canvas.transferToImageBitmap()
    self.postMessage(frame, [frame])
  }
}

// Only one render in flight. Never delay controls to finish an old cut-in.
function effects(scene, hero, duration) {
  const ctx = scene.getContext('2d')
  const fallback = cutIns(ctx, hero, duration)
  let worker,
    ready = false,
    busy = false,
    latest,
    current,
    closed = false
  function disable() {
    worker?.terminate()
    worker = null
    ready = false
    if (!closed && latest) fallback(...latest)
  }
  function dispatch() {
    if (!latest || busy || latest === current) return
    current = latest
    busy = true
    worker.postMessage(current)
  }
  async function start() {
    if (!globalThis.Worker || !globalThis.OffscreenCanvas || !globalThis.createImageBitmap) return
    const bitmap = await createImageBitmap(hero)
    if (closed) {
      bitmap.close()
      return
    }
    // The game iframe has an opaque origin. Package only these two local
    // functions, with no network access or application credentials.
    const url = URL.createObjectURL(
      new Blob(['(', effectWorker.toString(), ')(', cutIns.toString(), ')'], { type: 'text/javascript' }),
    )
    try {
      worker = new Worker(url)
    } finally {
      URL.revokeObjectURL(url)
    }
    worker.onerror = (e) => {
      e.preventDefault()
      disable()
    }
    worker.onmessage = ({ data }) => {
      if (!worker) {
        data?.close()
        return
      }
      ready = true
      busy = false
      if (data) {
        if (latest && latest[0] === current[0] && latest[1] >= current[1]) {
          ctx.clearRect(0, 0, scene.width, scene.height)
          ctx.drawImage(data, 0, 0)
        }
        data.close()
      }
      dispatch()
    }
    worker.postMessage({ hero: bitmap, duration }, [bitmap])
  }
  start().catch(disable)
  return {
    draw(i, t, x, y) {
      if (i < 0) {
        latest = null
        return
      }
      if (!latest || latest[0] !== i || t < latest[1]) ctx.clearRect(0, 0, scene.width, scene.height)
      latest = [i, t, x, y]
      if (ready) dispatch()
      else fallback(...latest)
    },
    dispose() {
      closed = true
      disable()
    },
  }
}

export async function create(board, scene) {
  const hero = await image('./assets/pilot.png'),
    tau = Math.PI * 2
  scene.width = 1671
  scene.height = 941
  let rate = 140,
    effect = -1,
    begin = -10
  function cue(i) {
    effect = i
    begin = t
  }
  const driveIntro = 1.55,
    driveBeam = 1.35,
    driveTime = driveIntro + driveBeam
  const fx = effects(scene, hero, driveIntro)
  let g = board.getContext('2d', { alpha: false })
  const ink = '#102550',
    white = '#fff',
    gold = '#ffd536',
    aqua = '#52efff',
    pink = '#ff3974',
    pi = Math.PI,
    S = Math.sin,
    C = Math.cos,
    R = Math.random
  const rect = (x, y, w, h, c) => {
    g.fillStyle = c
    g.fillRect(Math.round(x), Math.round(y), w, h)
  }
  function oval(x, y, w, h, c, b) {
    g.beginPath()
    g.ellipse(x, y, w, h, 0, 0, tau)
    g.fillStyle = c
    g.fill()
    if (b) {
      g.strokeStyle = b
      g.lineWidth = 1.7
      g.stroke()
    }
  }
  function poly(c, ...v) {
    g.beginPath()
    for (let j = 0; j < v.length; j += 2) g.lineTo(v[j], v[j + 1])
    g.closePath()
    g.fillStyle = c
    g.fill()
    g.strokeStyle = ink
    g.lineWidth = 1.4
    g.stroke()
  }
  function txt(t, x, y, z, c = white) {
    g.font = 'italic 900 ' + z + 'px Consolas,monospace'
    g.textAlign = 'center'
    g.fillStyle = c
    g.fillText(t, x, y)
  }
  function gem(x, y, r, c) {
    let pts = []
    for (let j = 0; j < 10; j++) {
      let a = (j * pi) / 5,
        d = j % 2 ? r * 0.51 : r
      pts.push(x + S(a) * d, y - C(a) * d)
    }
    poly(c, ...pts)
    rect(x - 2, y - 3, 2, 3, white)
  }
  const maxHP = 5
  let boost = 0,
    notice = '',
    noticeT = 0
  // 隐藏的受击圆位于角色躯干中心，使用画布逻辑坐标。
  const playerRadius = 2,
    bulletRadius = 3,
    mobRadius = 18,
    bossRadius = 46
  let t = 0,
    score = 0,
    wave = 1,
    left = 20,
    spawn = 0,
    fire = 0,
    hp = maxHP,
    shield = 1,
    power = 0,
    blast = 0,
    auto = false,
    lock = 0,
    keys = {},
    tapShot = false,
    tapBurst = false,
    en = [],
    shots = [],
    balls = [],
    bits = [],
    loot = [],
    x = 145,
    y = 134
  const vx = () => 225 * (+!!keys.KeyD - +!!keys.KeyA)
  const vy = () => 225 * (+!!keys.KeyS - +!!keys.KeyW)
  const clampX = (n) => Math.max(46, Math.min(590, n))
  const clampY = (n) => Math.max(86, Math.min(196, n))
  const sky = g.createLinearGradient(0, 0, 0, 165)
  sky.addColorStop(0, '#007df3')
  sky.addColorStop(0.69, '#69d9ff')
  sky.addColorStop(1, '#ffeecd')
  // Pre-render parallax scenery once. Only the layer offsets move per frame.
  function bake(w, h, paint) {
    const main = g,
      layer = surface(w, h)
    g = layer.getContext('2d')
    paint()
    g = main
    return layer
  }
  const clouds = Array.from({ length: 9 }, (_, j) =>
    bake(192, 100, () => {
      const u = 36,
        v = 76
      for (let layer = 0; layer < 3; layer++) {
        for (let i = 0; i < 11; i++) {
          let r = 10 + (13 + 10 * S(i * 3.5 + j)) * (1 - Math.abs(i - 5) / 6),
            q = u + i * 12
          oval(q, v - r * 0.9 + layer * 6, r + 4, r, [white, '#e4f6ff', '#bce3ff'][layer])
        }
        rect(u - 9, v + layer * 4, 138, 5, [white, '#e4f6ff', '#bce3ff'][layer])
      }
    }),
  )
  const islands = Array.from({ length: 5 }, (_, j) =>
    bake(226, 100, () => {
      const u = 0
      g.translate(0, -70)
      for (let i = 0; i < 43; i++) {
        let h = 6 + Math.floor((S(j + i * 0.25) * 8 + 28 + j * 9) * S((i * pi) / 43))
        rect(u + i * 5, 163 - h, 6, h + 2, '#437cd0')
        rect(u + i * 5, 166 - h, 6, h, '#269d9a')
        if (h > 16 && i % 3) {
          let v = 166 - h + ((i * 11) % (h - 10))
          rect(u + i * 5, v, 9, 7, '#fff4d7')
          rect(u + i * 5, v, 10, 2, i % 3 ? '#4775bb' : '#ff9861')
          rect(u + i * 5 + 3, v + 3, 2, 3, '#4775bb')
        }
      }
      if (j % 2) {
        rect(u + 93, 97, 10, 41, white)
        rect(u + 93, 115, 10, 9, '#fb6253')
        rect(u + 90, 94, 16, 5, ink)
        rect(u + 94, 87, 8, 7, gold)
        rect(u + 91, 84, 14, 4, ink)
      }
    }),
  )
  const guard = bake(124, 42, () => {
    const u = 0
    g.translate(0, -225)
    rect(u, 246, 2, 11, ink)
    rect(u + 22, 249, 32, 7, ink)
    for (let j = 0; j < 4; j++) for (let k = 0; k < 7; k++) rect(u + 22 + j * 8 + k / 2, 249 + k, 4, 1, gold)
    {
      for (let j = 0; j < 10; j++) {
        let v = 259 - ((j * 7) % 18)
        oval(u + 71 + j * 4, v, 5, 7, j % 2 ? '#17816d' : '#79bc42')
        if (j % 3 === 1) {
          oval(u + 71 + j * 4, v - 7, 5, 5, j % 2 ? gold : white)
          oval(u + 71 + j * 4, v - 7, 2, 2, '#af532e')
        }
      }
    }
  })
  function coast() {
    g.fillStyle = sky
    g.fillRect(0, 0, 836, 267)
    for (let j = 0; j < 9; j++) {
      let u = ((j * 341 + 1500 - ((t * 6) % 1200)) % 1200) - 150,
        v = 62 + ((j * 51) % 88)
      g.drawImage(clouds[j], u - 36, v - 76)
    }
    for (let j = 0; j < 5; j++) {
      let u = ((j * 339 + 1500 - ((t * 12) % 1250)) % 1250) - 210
      g.drawImage(islands[j], Math.round(u), 70)
    }
    rect(0, 164, 836, 84, '#039be6')
    rect(0, 164, 836, 3, '#a8ffff')
    rect(0, 196, 836, 48, '#06bfdc')
    for (let i = 0; i < 160; i++)
      rect(
        ((i * 137 + 1672 - ((t * (18 + (i % 7))) % 860)) % 860) - 24,
        167 + ((i * 31) % 72),
        3 + (i % 17),
        1.4,
        S(t * 4 + i) > 0.55 ? white : '#67e6ff',
      )
    for (let i = 0; i < 9; i++) {
      let u = i * 108 - ((t * 82) % 108)
      rect(u, 207, 6, 37, ink)
      rect(u, 207, 3, 38, '#b0daef')
    }
    rect(0, 205, 836, 5, ink)
    rect(0, 205, 836, 2, white)
    rect(0, 223, 836, 2, '#316aab')
    rect(0, 242, 836, 25, '#526591')
    rect(0, 242, 836, 4, '#fff8c7')
    rect(0, 246, 836, 10, '#9ab5ce')
    for (let i = 0; i < 9; i++) {
      let u = i * 124 - ((t * 124) % 124)
      g.drawImage(guard, Math.round(u), 225)
    }
  }
  function girl() {
    g.save()
    g.translate(Math.round(x), Math.round(y))
    if (shield > 0) {
      oval(0, 0, 53, 53, '#50faff33', white)
      oval(0, 0, 55, 55, '#52ffff22', aqua)
    }
    const sky = '#b2dfff',
      light = '#ebf9ff',
      mid = '#739eed',
      navy = '#385fa4',
      skin = '#ffe5d4',
      gray = '#bbc7e3',
      deep = '#303968'
    const run = S(t * 9),
      wind = S(t * 6)
    g.scale(0.41, 0.41)
    g.translate(-171, -148)
    g.lineJoin = 'round'
    g.lineCap = 'round'
    function path(d, c, w = 5, line = '#0c153c') {
      const p = new Path2D(d)
      g.fillStyle = c
      g.fill(p)
      if (w) {
        g.strokeStyle = line
        g.lineWidth = w
        g.stroke(p)
      }
    }
    function line(d, c, w) {
      g.strokeStyle = c
      g.lineWidth = w
      g.stroke(new Path2D(d))
    }
    function dot(u, v, a, b, c) {
      g.beginPath()
      g.ellipse(u, v, a, b, 0, 0, tau)
      g.fillStyle = c
      g.fill()
    }
    g.save()
    g.translate(158, 118)
    g.rotate(0.08 * wind)
    g.translate(-158, -118)
    path('M167 97 Q142 156 77 114 Q37 100 18 137 L32 129 Q21 163 62 160 Q35 132 88 144 Q158 174 167 97', sky)
    path('M36 150 Q39 120 91 137 Q145 154 161 107 Q130 164 62 141 L47 144 L52 157Z', mid, 0)
    line('M27 125 Q45 106 78 120 T130 128', white, 6)
    g.restore()
    g.save()
    g.translate(143, 176)
    g.rotate(0.12 * wind)
    path('M0 -12 L-69 23 L-64 34 L-40 19 L-33 28 L15 2', gold)
    g.restore()
    function shoe(u, v, r) {
      g.save()
      g.translate(u, v)
      g.rotate(r)
      path('M-10 -8 L8 -8 L11 9 Q27 22 7 26 L-10 24 L-14 3Z', gray)
      path('M-7 -6 L6 -6 L4 7 L14 17 L-4 16Z', navy, 2)
      line('M-2 1 L8 0 M1 7 L10 6', aqua, 4)
      line('M-8 20 L12 21', white, 4)
      g.restore()
    }
    g.save()
    g.translate(153, 189)
    g.rotate(run * 0.13)
    g.translate(-153, -189)
    path('M141 182 L164 195 L120 239 L93 262 L80 251 L114 208Z', skin)
    path('M112 220 L127 232 L94 267 L79 252Z', white, 3)
    line('M89 252 L119 232', gray, 5)
    shoe(85, 263, 0.12)
    g.restore()
    g.save()
    g.translate(172, 190)
    g.rotate(-0.1 * run)
    g.translate(-172, -190)
    path('M169 178 Q239 174 232 203 L173 225 L166 208 L188 200 L162 200Z', skin)
    path('M194 205 L199 218 L169 230 L164 211Z', white, 4)
    shoe(168, 227, 0.21)
    g.restore()
    path('M163 116 L207 118 L201 159 L193 173 L139 174 L142 141Z', deep)
    path('M143 166 L192 165 L210 183 Q179 210 121 196Z', '#4c639e')
    line('M153 177 L145 194 M174 177 L170 197 M189 174 L194 189', ink, 4)
    path('M143 158 L193 161 L195 171 L139 171Z', gold, 4)
    rect(166, 160, 12, 10, white)
    line('M181 137 L185 144 L190 139 L193 144 L196 138', gold, 3)
    g.save()
    g.translate(201, 134)
    g.rotate(-0.17 + 0.04 * wind)
    path('M0 -12 L54 -10 L63 21 Q29 37 0 18Z', white)
    path('M7 17 L46 8 L27 21 L53 14 L58 21 L20 25Z', gray, 0)
    path('M52 -9 L69 -8 L70 15 L53 15Z', gray, 4)
    path('M67 -8 L83 -7 L82 10 L75 15 L66 10Z', skin)
    line('M70 5 L80 -1', '#df957b', 3)
    g.restore()
    g.save()
    g.translate(164, 132)
    g.rotate(0.1 * run)
    path('M-53 20 Q-100 8 -91 45 Q-85 76 -51 45Z', white)
    line('M-86 33 Q-86 57 -70 54', gray, 6)
    path('M-5 -10 Q-21 -12 -30 5 L-59 8 Q-74 16 -48 43 L-13 31 Q29 8 -5 -10Z', white)
    path('M-52 33 L-20 17 L-31 30 L0 16 L-13 29 L-47 41Z', gray, 0)
    line('M-56 13 L-43 38 M-4 -4 L8 11', gray, 5)
    g.restore()
    g.save()
    g.translate(0, 2.5 * wind)
    path('M127 59 Q123 14 160 29 Q182 1 198 29 Q226 10 230 49 L231 108 Q183 138 111 111Z', navy)
    line('M135 44 Q137 19 165 31 Q180 10 191 29', white, 7)
    path(
      'M165 38 Q126 47 111 86 L103 111 L118 105 L114 118 Q144 131 168 112 L223 116 Q255 99 240 66 Q207 17 165 38Z',
      mid,
    )
    path('M158 65 Q143 112 190 120 Q229 126 229 78 Q220 37 158 65', skin, 4)
    path(
      'M135 63 Q160 19 202 34 Q240 42 241 91 L232 83 L226 104 L215 72 Q208 91 184 88 L192 72 L169 94 L165 106 L174 111 Q146 129 141 93 L134 112 Q118 88 135 63Z',
      sky,
    )
    path(
      'M138 73 Q149 31 200 36 Q229 42 232 71 L214 51 L209 74 L204 44 Q192 77 177 79 L182 50 L154 82 L162 52Z',
      light,
      0,
    )
    line('M148 85 Q145 107 162 111 M181 42 L174 73 M217 57 L227 80', mid, 4)
    path('M151 44 Q123 48 77 75 Q74 83 104 81 L95 89 L120 87 L112 95 Q139 98 151 44Z', light)
    line('M93 74 L113 71 L109 79 L129 73 L125 86 L138 76', sky, 6)
    for (let u of [183, 217]) {
      if (t % 4.3 < 0.13) {
        line('M' + (u - 6) + ' 95 l12 -1', ink, 4)
        continue
      }
      dot(u, 95, 6.7, 10, ink)
      dot(u, 97, 5.3, 7, '#a25419')
      dot(u, 101, 4.5, 3, gold)
      dot(u + 2, 91, 2.5, 3, white)
      line('M' + (u - 7) + ' 87 l12 -1', ink, 3)
    }
    line('M169 64 L169 88 M157 76 L181 76', '#1161d8', 9)
    line('M169 65 L169 87 M158 76 L180 76', aqua, 4)
    dot(196, 110, 6, 5, '#ed8069')
    dot(175, 104, 6, 2, '#ffb2ad')
    dot(221, 104, 5, 2, '#ffb2ad')
    g.restore()
    g.restore()
  }

  const colors = ['#00eac0', '#ff3974', '#ff8c28', '#ac56ff'],
    names = ['CROWN JELLY', 'STORM RAY', 'SOLAR CORE']
  let serial = 0
  // Shared drawing coordinates. Face, costume and projectile silhouettes are painted at game resolution.
  function plush(id, u, v, size = 1, tilt = 0, flash = false) {
    g.save()
    g.translate(Math.round(u), Math.round(v))
    g.rotate(tilt)
    g.scale(size, size)
    g.lineJoin = 'round'
    g.lineCap = 'round'
    const cream = '#fff2c3',
      orange = '#ff8832',
      skin = '#ffe4cd',
      brown = '#ae6a49',
      peach = '#ffaca4'
    function path(d, c, w = 2.5, line = ink) {
      const p = new Path2D(d)
      if (c) {
        g.fillStyle = c
        g.fill(p)
      }
      if (w) {
        g.lineWidth = w
        g.strokeStyle = line
        g.stroke(p)
      }
    }
    const stroke = (d, c = ink, w = 2) => path(d, null, w, c)
    function egg(x, y, a, b, c, w = 0) {
      g.beginPath()
      g.ellipse(x, y, a, b, 0, 0, tau)
      g.fillStyle = c
      g.fill()
      if (w) {
        g.lineWidth = w
        g.strokeStyle = ink
        g.stroke()
      }
    }
    function pair(f) {
      for (const sign of [-1, 1]) {
        g.save()
        g.scale(sign, 1)
        f(sign)
        g.restore()
      }
    }
    function face(x, y, z, silver = false) {
      g.save()
      g.translate(x, y)
      g.scale(z, z)
      const hair = silver ? '#a5b4d1' : brown
      egg(0, -2, 22, 20, hair, 2.4)
      egg(0, 2, 19, 15, skin, 1.6)
      pair((side) => {
        egg(13, 8, 4, 2, peach)
        if (t % 4.7 < 0.11) stroke('M4 5 L12 4')
        else {
          egg(8, 3, 5, 6.5, ink)
          egg(8, 5, 3.8, 4, silver && side < 0 ? gold : '#42c6ff')
          egg(7, 1, 1.9, 2, white)
          stroke('M4 -1 Q8 -5 14 -2 L12 0')
        }
        if (!silver) {
          path('M0 -16 Q8 -6 17 -3 C22 3 11 15 23 19 Q17 13 22 6 Q29 -16 4 -21 L0 -20', hair, 1.6)
          stroke('M6 -17 Q11 -17 15 -12', '#ffca87', 3)
        }
      })
      if (silver) {
        path(
          'M-21 9 Q-28 -20 -4 -23 Q-2 -30 6 -28 L1 -23 Q24 -22 22 8 L16 2 L13 -11 L9 -5 L5 -13 L2 -3 L-3 -11 L-8 -5 L-9 -12 L-16 -5 L-18 5Z',
          '#d6e3ef',
          2,
        )
        stroke('M-15 -12 Q-9 -18 -3 -17 M3 -18 L8 -16', white, 3)
        path('M-4 10 L5 9 Q1 15 -4 10', peach, 1.4)
      } else stroke('M-3 10 Q0 13 3 10')
      g.restore()
    }
    if (id === 'sun' || id === 'ufo') {
      const disc = id === 'ufo'
      pair(() => {
        for (let i = 0; i <= (disc ? 1 : 0); i++)
          egg(11 + 17 * i, (disc ? 18 : 32) + S(t * 12 + i) * 2, 10, 7, orange, 3)
      })
      if (disc) {
        path(
          'M-48 5 Q-46 0 -27 -4 C-22 -39 22 -39 27 -4 Q46 0 48 5 Q35 24 0 21 Q-35 24 -48 5Z',
          flash ? white : gold,
          3.5,
        )
        path('M-45 7 Q0 19 45 7 Q0 32 -45 7', orange, 0)
        stroke('M-42 4 L-26 1 M22 2 L31 4', cream, 4)
        for (let i = -2; i <= 2; i++) egg(i * 14, 15 - i * i, 3, 2, aqua, 1.4)
        face(0, -10, 0.78)
      } else {
        path(
          'M-25 -10 C-25 -44 25 -44 25 -10 Q36 20 20 30 Q0 40 -20 30 Q-35 20 -25 -10Z',
          flash ? white : gold,
          3.5,
        )
        path('M-24 18 Q7 41 25 6 Q24 36 -5 32 Q-20 31 -24 18', orange, 0)
        stroke('M-20 -17 L-16 -24 L-11 -26 M-21 10 L-20 15', cream, 4)
        face(0, -10, 0.84)
        stroke('M-7 15 L-2 18 L3 14 L8 16', cream, 3)
      }
    } else if (id === 'hen') {
      pair(() => path('M15 37 L13 50 Q15 55 20 50 Q27 54 26 48 L32 48 Q32 42 22 41 L22 37Z', orange))
      path('M21 -19 Q58 -45 48 -19 Q58 -22 49 -6 Q56 3 43 12Z', orange)
      egg(0, 6, 48, 40, flash ? white : orange, 3)
      egg(-6, 2, 41, 37, flash ? white : '#ffbf44')
      egg(-16, 10, 28, 25, cream)
      path('M-22 -40 C-37 -54 -24 -58 -20 -51 C-19 -65 -7 -62 -10 -51 Q3 -58 -4 -42Z', '#ff4453')
      egg(-14, -20, 29, 28, flash ? white : '#ffb132', 3)
      stroke('M-36 -31 Q-31 -41 -22 -43', cream, 4)
      for (let i of [-24, -7]) egg(i, -36, 2.4, 3, ink)
      path('M-21 -33 Q-16 -38 -10 -33 L-16 -29Z', orange, 1.6)
      face(-15, -11, 0.92)
      g.save()
      g.translate(24, 0)
      g.rotate(-0.15 + 0.2 * S(t * 6))
      path('M-10 -3 Q7 -19 22 6 L17 6 Q23 18 12 14 Q14 23 3 18 Q-9 20 -10 -3Z', '#ed7827')
      stroke('M-5 0 Q2 -9 12 0 M0 6 L6 9', gold, 3)
      g.restore()
    } else if (id === 'rana') {
      pair(() => egg(31, 40, 10, 9, '#6c4562', 3))
      path('M-40 21 L-47 36 Q0 57 47 36 L40 21Z', '#6e77a0', 3)
      for (let i = -4; i <= 4; i++) stroke('M' + i * 9 + ' 30 l' + i + ' 9', '#b8d6ec', 2)
      stroke('M-43 34 Q0 48 43 34', '#c5d9fa', 1.5)

      egg(0, 5, 46, 34, flash ? white : '#f9bca5', 3)
      egg(-2, 3, 43, 31, skin)
      pair(() => egg(46, -7 + 3 * S(t * 5), 8, 6, skin, 2.5))
      path(
        'M-46 0 L-51 -13 Q-33 -29 -18 -19 L12 -19 Q35 -27 51 -12 L44 0 L38 -4 Q0 13 -39 -3Z',
        flash ? white : '#e89991',
      )
      face(-4, -34, 1.06, true)
      path('M-31 -22 Q-6 -11 24 -22 L16 -14 L-3 -10 L-22 -14Z', white, 2)
      stroke('M-23 -19 L-4 -14 L17 -19', '#4769a5', 1.7)
      path(
        'M-4 -11 L-14 -15 L-13 -7 L-6 -10 L-10 0 L-4 -1 L-3 -9 L3 -1 L8 -2 L0 -10 L9 -8 L7 -16Z',
        pink,
        1.5,
      )
      stroke('M-37 9 Q-36 15 -31 17', white, 4)
    } else if (id === 'pig') {
      egg(-17, 9, 7, 4, peach, 2.6)
      egg(9, 10, 6, 4, peach, 2.6)
      egg(0, 0, 23, 13, '#ff98ac', 3)
      egg(2, -2, 20, 10.5, '#ffe2e4')
      path('M-6 -8 Q-12 -20 1 -13 L4 -9 L-4 -6Z', '#ff8999', 2)
      stroke('M4 -2 L10 -2 M17 -2 L20 -2', ink, 2.6)
      egg(6, 3, 4, 2, peach)
      egg(17, 5, 7, 4, '#ff7686', 1.7)
      stroke('M15 4 V6 M19 4 V6', ink, 1.6)
      stroke('M-16 -5 L-12 -7', white, 3)
    } else if (id === 'green') {
      pair(() => {
        egg(11, -16, 5, 5, '#69eb44', 2.4)
        egg(11, -16, 2, 2, '#158749')
      })
      egg(0, 1, 21, 18, '#179453', 2.7)
      egg(0, -1, 19, 16, '#75e639')
      egg(1, 9, 10, 6, ink)
      for (let i = -1; i <= 1; i++) egg(1 + i * 5, 10 - Math.abs(i), 2.2, 3, white)
      pair(() => {
        egg(13, 0, 5.6, 6, white, 1.4)
        egg(14, 0, 2, 2, ink)
      })
      egg(0, 1, 9, 8, '#c2f719', 2)
      pair(() => egg(3, 1, 1.8, 3, ink))
      stroke('M-7 -11 L-3 -12', '#eaff84', 2)
    } else if (id === 'bird') {
      path('M4 -13 Q2 -25 10 -19 Q16 -25 16 -18 Q25 -19 17 -11Z', '#ff343d')
      path(
        'M-22 4 L-27 -8 L-21 -6 L-23 -13 L-16 -10 Q10 -23 19 -7 Q29 16 2 17 Q-16 18 -22 4Z',
        '#d3e8f2',
        2.7,
      )
      egg(0, -1, 18, 13, white)
      stroke('M-3 -3 L-10 0 L-4 2 L-6 5 L0 3 M3 12 L9 18 M6 18 L12 16 M16 9 L23 12 M21 9 L22 15')
      path('M17 -4 L29 1 L18 2Z', gold, 2)
      for (let i of [20, 10]) {
        egg(i, -8, 6, 6.5, white, 2.4)
        egg(i + 2, -10, 2.3, 2.3, ink)
      }
    }
    g.restore()
  }

  let filtered = false
  let words = [],
    rings = [],
    greenTime = 0,
    birdTime = 0
  function enemyHP(b, kind) {
    if (b) return filtered ? 200 : 150
    return (kind < 2 ? 1 : 3) + Number(filtered)
  }
  function filter() {
    filtered = !filtered
    for (const e of en) {
      const max = enemyHP(e.b, e.kind)
      // Both sets of HP ratios are exact multiples of 1/12. Avoid rounding up on repeated toggles.
      e.hp = Math.round((e.hp * max * 12) / e.max) / 12
      e.max = max
    }
    words = []
    rings = []
    greenTime = birdTime = fire = 0
    shots = shots.filter((b) => !b.bird && !b.green)
    loot = loot.filter((b) => !special(b))
  }
  const special = (b) => b.kind === 'bird' || b.kind === 'green'
  function skin(e) {
    return e.b ? (wave % 8 ? 'hen' : 'rana') : e.kind % 2 ? 'ufo' : 'sun'
  }
  function shout(e, yes) {
    words.push({ enemy: yes ? e : null, x: e.x, y: e.y, text: yes ? '欧耶' : '欧漏', life: 0.44 })
  }
  function tickFilter(d) {
    words = words.filter((w) => (w.life -= d) > 0)
    rings = rings.filter((r) => (r.life -= d) > 0)
    if (blast) return
    if (birdTime > 0) birdTime = Math.max(0, birdTime - d)
    else greenTime = Math.max(0, greenTime - d)
  }
  function launchBird() {
    const height = y - 2,
      gravity = 850,
      vy = -Math.sqrt(2 * gravity * (height - 56))
    const duration = (-vy + Math.sqrt(vy * vy + 2 * gravity * (249 - height))) / gravity
    shots.push({
      bird: true,
      x: x + 36,
      y: height,
      vy,
      gravity,
      vx: Math.min(555, (805 - x - 36) / duration),
    })
    fire = 0.76
  }
  function fly(b, d) {
    b.x += b.vx * d
    b.y += b.vy * d + (b.gravity * d * d) / 2
    b.vy += b.gravity * d
    if (b.y < 249) return
    b.dead = true
    rings.push({ x: b.x, life: 0.38 })
    pop(b.x, 249, 32, gold)
    for (const e of en)
      if (e.hp > 0 && e.x >= 0 && e.x <= 836) {
        e.hp -= 12
        e.hit = 0.15
        pop(e.x, e.y, 8, gold)
      }
  }
  function paintFilter() {
    g.save()
    for (const r of rings) {
      const f = r.life / 0.38
      rect(0, 30, 836, 237, 'rgba(255,235,130,' + 0.26 * f + ')')
      g.globalAlpha = f
      g.lineWidth = 5
      g.strokeStyle = gold
      g.beginPath()
      g.arc(r.x, 249, 860 * (1 - f), pi, tau)
      g.stroke()
      g.globalAlpha = 1
    }
    for (const w of words) {
      // JSON cannot preserve the live reference to a moving enemy.
      const target = w.enemy?.id == null ? w.enemy : en.find((e) => e.id === w.enemy.id) ?? w.enemy
      const u = Math.max(22, Math.min(814, target?.x ?? w.x))
      const v = Math.max(49, (target ? target.y - 28 : w.y) - 32 * (0.44 - w.life))
      g.globalAlpha = Math.min(1, w.life * 7)
      g.font = '900 17px "Microsoft YaHei",sans-serif'
      g.textAlign = 'center'
      g.lineWidth = 4
      g.strokeStyle = ink
      g.lineJoin = 'round'
      g.strokeText(w.text, u, v)
      g.fillStyle = w.enemy ? gold : '#ffbace'
      g.fillText(w.text, u, v)
    }
    g.restore()
    if (birdTime || greenTime) {
      rect(491, 3, 99, 24, ink)
      plush(birdTime ? 'bird' : 'green', 510, 15, 0.47)
      txt(Math.ceil(birdTime || greenTime) + 's', 554, 20, 14, birdTime ? gold : aqua)
    }
  }

  function foe(e) {
    g.save()
    g.translate(Math.round(e.x), Math.round(e.y))
    const k = e.kind,
      flash = e.hit > 0,
      s = S(t * 7 + e.phase),
      paint = (c) => (flash ? white : c)
    if (filtered) {
      const id = skin(e)
      plush(id, 0, 0, e.b ? 1.03 : id === 'sun' ? 0.61 : 0.67, 0.08 * s, flash)
      if (!e.b && (e.kind >= 2 || e.hp < e.max)) {
        for (let j = 0; j < e.max; j++) {
          const u = 6 * j - 3 * e.max
          rect(u, 25, 6, 4, ink)
          if (j < e.hp) rect(u + 1, 26, 4, 2, gold)
        }
      }
      g.restore()
      return
    }
    if (e.b) g.scale(2.27, 2.27)
    if ((e.b && k === 0) || (!e.b && k === 1)) {
      for (let j = -2; j <= 2; j++) {
        let u = j * 7
        poly('#ba99ff', u - 3, 7, u + 3, 7, u + S(t * 8 + j) * 5 + 2, 21, u + S(t * 8 + j) * 5 - 3, 18)
      }
      oval(0, -2, 21, 17, paint(e.b ? '#ff6385' : '#ab92ff'), ink)
      oval(-6, -13, 8, 3, '#ffedff')
      rect(-21, -6, 36, 17, ink)
      rect(-19, -4, 32, 13, '#30235f')
      for (let j of [-11, 3]) {
        rect(j, -1, 4, 6, gold)
        rect(j + (j < 0 ? -2 : 2), -2, 4, 2, gold)
      }
      if (e.b) poly(gold, -13, -16, -16, -29, -5, -24, 0, -33, 6, -23, 16, -29, 12, -16)
      else gem(17, -15, 7, gold)
    } else if (e.b && k === 1) {
      for (let side of [-1, 1]) {
        g.save()
        g.scale(1, side)
        poly(paint('#2367ea'), -19, 0, 10, -22, 29 + s * 4, -31, 18, -12, 30, -14, 16, 0)
        poly(aqua, -9, -3, 17, -21, 9, -9, 20, -10, 12, -5)
        poly(white, -20, -2, -4, -14, 3, -12, -9, -3)
        g.restore()
      }
      poly(paint('#61f5ff'), -29, 0, -6, -9, 15, -5, 34, 0, 15, 5, -6, 9)
      oval(-6, 0, 11, 7, ink)
      oval(-10, 0, 4, 5, '#00ffd5')
      oval(-11, -1, 1.5, 2, white)
    } else if (e.b) {
      g.save()
      g.rotate(t * 0.85)
      for (let j = 0; j < 10; j++) {
        g.rotate(tau / 10)
        poly(paint('#ff7325'), -6, -17, -2, -30, 6, -23, 6, -16)
        rect(-2, -24, 4, 6, gold)
      }
      g.restore()
      oval(0, 0, 20, 20, paint(gold), ink)
      oval(0, 0, 15, 15, '#c02447', ink)
      oval(0, 0, 12, 12, ink)
      gem(-2, 0, 11 + 2 * s, white)
      oval(-2, 0, 5, 5, '#fe5723')
      for (let j = 0; j < 4; j++) oval(17 * C((j * pi) / 2 - t), 17 * S((j * pi) / 2 - t), 2, 2, white)
    } else if (k === 0) {
      poly('#48efc6', 8, 0, 21, -9 + s * 4, 19, 0, 21, 9 + s * 4)
      poly(aqua, -7, -6, 5, -16, 9, -6)
      oval(-2, 0, 15, 11, paint('#00d6b1'), ink)
      oval(-4, 3, 11, 6, '#ccfffa')
      oval(-9, -1, 5, 6, ink)
      oval(-10, -3, 2, 2, white)
      rect(1, -6, 3, 10, '#008db0')
    } else if (k === 2) {
      for (let j of [-1, 1]) {
        g.save()
        g.scale(j, 1)
        poly('#ff7339', 9, 5, 23, 12, 22, 18, 16, 12, 6, 13)
        g.translate(20, s * 3)
        poly(paint('#ff653b'), -7, -2, -6, -14, 0, -8, 6, -17, 10, -5, 5, 3, -2, 6)
        g.restore()
      }
      oval(0, 2, 17, 13, paint('#ff9b28'), ink)
      rect(-12, 0, 24, 7, ink)
      for (let j of [-8, 4]) {
        rect(j, 1, 4, 4, aqua)
        oval(j, -10, 5, 6, white, ink)
        rect(j - 3, -12, 4, 5, ink)
      }
    } else {
      g.save()
      g.rotate(0.17 * s)
      for (let j = 0; j < 8; j++) {
        g.rotate(pi / 4)
        poly('#dc97ff', -5, -15, 0, -26, 5, -15)
      }
      g.restore()
      oval(0, 0, 18, 18, paint('#9560fa'), ink)
      oval(-4, 1, 13, 11, ink)
      gem(-6, 1, 9, '#ff93fb')
      oval(-7, 0, 3, 3, white)
    }
    if (!e.b && e.max === 3)
      for (let j = 0; j < 3; j++) {
        rect(-9 + j * 7, 24, 6, 4, ink)
        if (j < e.hp) rect(-8 + j * 7, 25, 4, 2, gold)
      }
    g.restore()
  }
  function enemy(b = false, lane = 1, offset = 0) {
    const kind = b ? (wave / 4 - 1) % 3 : [0, 1, 2, 0, 1, 0, 1, 3, 0, 1][serial++ % 10]
    const max = enemyHP(b, kind),
      v = 68 + lane * 62 + R() * 10
    en.push({
      // Regular enemies advance serial. A boss is unique to its wave.
      id: b ? -wave : serial,
      kind,
      x: b ? 890 : 841 + offset,
      y: v,
      v,
      hp: max,
      max,
      b,
      hit: 0,
      cd: b ? 1.6 : 0.76 + R() * 0.78,
      phase: R() * 6,
      round: 0,
    })
  }
  function shoot(e) {
    const k = e.kind,
      u = e.x - (e.b ? 45 : 18),
      aim = Math.atan2(y - e.y, u - x)
    function send(type, angle, speed, dy = 0) {
      const a = Math.max(-1.36, Math.min(1.36, angle))
      balls.push({ type, x: u, y: e.y + dy, vx: -speed * C(a), vy: speed * S(a) })
    }
    if (!e.b) {
      const count = k + 1
      for (let j = 0; j < count; j++) send(k, aim + (j - (count - 1) / 2) * 0.215, [175, 142, 126, 104][k])
      e.cd = 2.85 + k * 0.32 + R() * 0.6
    } else if (k === 0) {
      for (let j = -5; j <= 5; j++) send(1, aim + j * 0.116, 155)
      e.cd = 0.78
    } else if (k === 1) {
      if (e.round % 6 === 0) e.focus = aim
      for (let j = -1; j <= 1; j++) send(0, e.focus, 249, j * 34)
      e.cd = e.round % 6 === 5 ? 1.18 : 0.155
    } else {
      const sweep = 0.54 * S(e.round * 0.43)
      for (let j = -1; j <= 1; j++) send(2, sweep + j * 0.37, 149)
      if (e.round % 8 === 0) for (let j = -2; j <= 2; j++) send(3, aim + j * 0.18, 112)
      e.cd = 0.24
    }
    e.round++
  }
  function bullet(b) {
    const u = b.x,
      v = b.y,
      k = b.type ?? 1
    g.save()
    g.translate(u, v)
    if (k === 1) {
      oval(0, 0, 7, 7, '#ff269b66')
      oval(0, 0, 4.6, 4.6, white, pink)
    }
    if (k === 0) {
      g.rotate(Math.atan2(-b.vy, -b.vx))
      poly(colors[0], -11, 0, 6, -4, 3, 0, 6, 4)
      rect(-5, -1, 6, 2, white)
    }
    if (k === 2) {
      g.rotate(t * 4)
      poly(colors[2], 0, -7, 7, 0, 0, 7, -7, 0)
      rect(-2, -2, 4, 4, white)
    }
    if (k === 3) {
      g.rotate(-t * 3)
      gem(0, 0, 8, colors[3])
      oval(0, 0, 2, 2, white)
    }
    g.restore()
  }

  // One burst travels over the network. Both canvases derive the individual
  // sparks from its age, so particles never need their own physics packets.
  const scatter = Array.from({ length: 128 }, (_, i) => [
    (((i * 73) % 128) * 220) / 128 - 110,
    (((i * i * 17 + 23 * i) % 128) * 250) / 128 - 150,
  ])
  function pop(u, v, count, c) {
    bits.push({ x: u, y: v, l: 0.45, c, count, seed: Math.floor(R() * 128) })
  }
  function sparks(b) {
    if (!b.count) return rect(b.x, b.y, 4, 4, b.c)
    const age = Math.max(0, 0.45 - b.l)
    for (let j = 0; j < Math.min(b.count, 80); j++) {
      const [vx, vy] = scatter[(b.seed + j) & 127]
      rect(b.x + vx * age, b.y + (vy + 120 * age) * age, 4, 4, j % 2 ? b.c : white)
    }
  }
  let cleared = 0,
    damage = 0
  function skill() {
    if (lock > 0 || !en.length) return
    cue(0)
    blast = driveTime
    lock = blast + 0.3
    shield = blast + 0.1
    power = 0
    shots = shots.filter((b) => b.bird)
    cleared = damage = 0
  }
  function beam() {
    if (!blast || blast > driveBeam) return
    const a = ((driveBeam - blast) * 2.4) / driveBeam,
      r = Math.min(1060, a * 890),
      v = Math.min(1, blast * 2)
    g.save()
    g.globalAlpha = v
    rect(0, 30, 836, 237, '#06154799')
    if (a < 1.5) {
      let k = Math.min(1, (1.5 - a) * 2)
      g.globalAlpha = k
      for (let i = 0; i < 4; i++) oval(x, y, r + i * 7, r + i * 7, '#21deff13', i % 2 ? white : aqua)
      for (let i = 0; i < 64; i++) {
        let q = (i * tau) / 64 + t * 0.5
        rect(x + r * C(q), y + r * S(q), 5, 5, i % 2 ? white : gold)
      }
      const w = Math.min(850, r)
      for (let i = 0; i < 28; i++)
        rect(
          x + ((i * 73 + 1100 * a) % Math.max(1, w)),
          y + S(i * 76 + t * 3) * 55,
          10 + (i % 8) * 5,
          2,
          i % 2 ? white : aqua,
        )
      for (let [h, c] of [
        [36, '#239aff88'],
        [20, '#4dfaffbb'],
        [7, white],
      ])
        rect(x + 28, y - h * k, w, 2 * h * k, c)
    }
    g.globalAlpha = v
    rect(252, 202, 334, 35, '#0c1e52ed')
    rect(252, 235, 334, 2, aqua)
    txt('DRIVE   × ' + cleared + '   /   ' + damage + ' DMG', 419, 226, 19, gold)
    g.restore()
  }
  function dropKind(r) {
    return r < 0.05
      ? 'heal'
      : r < 0.1
        ? 'charge'
        : filtered && r < 0.1025
          ? 'bird'
          : filtered && r < 0.1175
            ? 'green'
            : 'star'
  }
  function prize(b) {
    if (special(b)) {
      const c = b.kind === 'bird' ? gold : '#72ff98'
      oval(b.x, b.y, 20 + S(t * 7), 20 + S(t * 7), ink, c)
      plush(b.kind, b.x, b.y, 0.63, 0.15 * S(t * 6))
      gem(b.x + 14, b.y - 13, 6, c)
      return
    }
    if (b.kind === 'star') {
      gem(b.x, b.y, 11, gold)
      return
    }
    const heal = b.kind === 'heal'
    g.save()
    g.translate(b.x, b.y)
    oval(0, 0, 15 + S(t * 7), 15 + S(t * 7), heal ? '#fe437655' : '#02cfff66')
    oval(0, 0, 12, 12, ink, white)
    if (heal) {
      poly('#ff4266', 0, 8, -9, -1, -8, -6, -4, -8, 0, -4, 4, -8, 8, -6, 9, -1)
      rect(-6, -5, 3, 3, white)
    } else poly(aqua, 2, -10, -8, 2, -1, 2, -4, 10, 8, -2, 2, -2, 6, -10)
    g.restore()
  }
  function collect(b) {
    b.dead = true
    score += 100
    if (b.kind === 'green') greenTime = 8
    if (b.kind === 'bird') {
      birdTime = 5
      fire = 0
    }
    if (b.kind === 'heal') {
      notice = hp < maxHP ? '+1 HP' : 'HP MAX'
      hp = Math.min(maxHP, hp + 1)
      noticeT = 1.1
    }
    if (b.kind === 'charge') {
      boost = 10
      notice = 'CHARGE x2'
      noticeT = 1.1
    }
    pop(b.x, b.y, 10, b.kind === 'heal' ? pink : b.kind === 'charge' ? aqua : gold)
  }
  function life() {
    hp = maxHP
    shield = 3
    pop(x, y, 24, aqua)
    if (lock <= 0) {
      cue(1)
      lock = 1.6
    }
  }
  function step(d) {
    if (filtered) tickFilter(d)
    t += d
    lock -= d
    shield -= d
    spawn -= d
    fire -= d
    if (blast > 0) {
      blast = Math.max(0, blast - d)
      if (blast > driveBeam) return
      let radius = (((driveBeam - blast) * 2.4) / driveBeam) * 890
      for (let b of balls)
        if (Math.hypot(b.x - x, b.y - y) <= radius) {
          b.dead = true
          pop(b.x, b.y, 3, aqua)
        }
      for (let e of en)
        if (!e.zapped && Math.hypot(e.x - x, e.y - y) <= radius) {
          e.zapped = true
          e.hit = 0.47
          damage += Math.min(e.hp, 90)
          e.hp -= 90
          if (e.hp <= 0) cleared++
          pop(e.x, e.y, 42, gold)
        }
      if (!blast) for (let e of en) e.zapped = false
    }
    if (!blast && left && spawn <= 0 && en.length < 11) {
      if (wave % 4 === 0) {
        enemy(true)
        left--
      } else {
        let count = Math.min(3, left),
          lane = Math.floor(R() * 3)
        for (let j = 0; j < count; j++) enemy(false, (j + lane) % 3, j * 33)
        left -= count
        spawn = 1.09
      }
    }
    if (!blast && !left && !en.length) {
      wave++
      left = wave % 4 === 0 ? 1 : Math.min(36, wave + 21)
      spawn = 0.3
      if (wave % 4 === 0) {
        cue(2)
        lock = 2.2
      }
    }
    if (!blast && auto) {
      let best = 1e6,
        goal = 130
      for (let k = 86; k <= 196; k += 10) {
        let cost = Math.abs(k - (132 + S(t * 2) * 61)) * 0.4 + Math.abs(k - y) * 0.23
        for (let b of balls) {
          let h = (b.x - x) / -b.vx
          if (h >= 0 && h < 0.65) cost += Math.max(0, 56 - Math.abs(k - b.y - b.vy * h)) * (1 - h) * 4
        }
        for (let e of en) if (Math.abs(e.x - x) < 125) cost += Math.max(0, 72 - Math.abs(k - e.y)) * 3
        if (cost < best) {
          best = cost
          goal = k
        }
      }
      x += (143 + S(t) * 53 - x) * d * 3
      y += Math.max(-208 * d, Math.min(208 * d, goal - y))
    } else if (!blast) {
      x += d * vx()
      y += d * vy()
    }
    x = clampX(x)
    y = clampY(y)
    noticeT -= d
    boost = Math.max(0, boost - d)
    if (!blast) power = Math.min(100, power + d * 1.02 * (boost > 0 ? 2 : 1))
    if (
      power >= 100 &&
      ((auto &&
        (en.filter((e) => e.x < 820).length >= 6 || en.some((e) => e.b && e.hp >= 55 && e.x < 730))) ||
        (!auto && (keys.KeyK || tapBurst)))
    )
      skill()
    if (!blast && fire <= 0 && (auto || keys.KeyJ || tapShot)) {
      if (filtered && birdTime > 0) launchBird()
      else {
        let target
        for (const e of en) if (e.x > x + 36 && (!target || e.x < target.x)) target = e
        shots.push({
          green: filtered && greenTime > 0,
          x: x + 36,
          y: y - 2,
          vy: target ? Math.max(-270, Math.min(270, ((target.y - y) * 510) / (target.x - x))) : 0,
        })
        fire = 15 / (rate || 140)
      }
    }
    function hit() {
      if (shield > 0) return
      shield = 1.1
      pop(x, y, 10, pink)
      if (--hp <= 0) life()
      return true
    }
    for (let e of en) {
      e.x -=
        d *
        (e.b
          ? Math.max(0, Math.min(155, (e.x - 697) * 4))
          : [92, 72, 60, 66][e.kind] + Math.min(32, wave * 2))
      e.y = e.b
        ? [146 + 43 * S(t * 1.7), 144 + 46 * S(t * 2.25), 139 + 28 * C(t * 1.15)][e.kind]
        : e.v + 16 * S(t * 2 + e.phase)
      e.hit -= d
      e.cd -= d
      if (!blast && e.cd <= 0 && e.x > x + 50 && e.x < 832) shoot(e)
      if (
        Math.hypot(e.x - x, e.y - y) < playerRadius + (e.b ? bossRadius : mobRadius) &&
        hit() &&
        filtered &&
        !e.b
      )
        shout(e, true)
    }
    for (let b of shots) {
      if (b.bird) {
        fly(b, d)
        continue
      }
      b.x += d * 540
      b.y += b.vy * d
      for (let e of en)
        if (e.hp > 0 && Math.hypot(e.x - b.x, e.y - b.y) < (e.b ? 57 : 27) + (b.green ? 8 : 0)) {
          b.dead = true
          e.hp -= b.green ? 3 : 1
          e.hit = 0.07
          pop(b.x, b.y, 4, gold)
          break
        }
    }
    for (let b of balls) {
      b.x += b.vx * d
      b.y += b.vy * d
      if (Math.hypot(x - b.x, y - b.y) < playerRadius + bulletRadius) {
        hit()
        b.dead = true
      }
    }
    for (let e of en)
      if (e.hp <= 0) {
        if (filtered && !e.b && R() < 0.1) shout(e, false)
        score += e.b ? 5000 : e.kind >= 2 ? 350 : 150
        pop(e.x, e.y, e.b ? 80 : 18, gold)
        loot.push({ id: e.id, x: e.x, y: e.y, kind: dropKind(R()) })
        if (!blast) power = Math.min(100, power + 0.19 * (boost > 0 ? 2 : 1))
      }
    en = en.filter((e) => e.hp > 0 && e.x > -35)
    const inside = (b) => !b.dead && b.x > 0 && b.x < 850 && b.y > 0 && b.y < 267
    shots = shots.filter(inside)
    balls = balls.filter(inside)
    for (let b of loot) {
      if (b.kind !== 'star' && b.x < x + 160) {
        const speed = Math.min(1, (290 * d) / Math.max(1, Math.hypot(x - b.x, y - b.y)))
        b.x += (x - b.x) * speed
        b.y += (y - b.y) * speed
      } else {
        b.x -= 175 * d
        if (b.x < x + 130) b.y += (y - b.y) * d * 4
      }
      if (Math.hypot(b.x - x, b.y - y) < 40) collect(b)
    }
    loot = loot.filter(inside)
    for (let b of bits) b.l -= d
    bits = bits.filter((b) => b.l > 0)
  }
  function draw() {
    coast()
    for (let e of en) foe(e)
    for (let b of loot) prize(b)
    for (let b of shots) {
      if (filtered) {
        if (b.bird) plush('bird', b.x, b.y, 0.87, Math.atan2(b.vy, b.vx) * 0.65)
        else {
          rect(b.x - 27, b.y - 1, 23, 3, b.green ? '#adff66bb' : '#fff0f9aa')
          plush(
            b.green ? 'green' : 'pig',
            b.x,
            b.y,
            b.green ? 0.88 : 0.55,
            b.green ? 0.2 * S(t * 9) : Math.atan2(b.vy, 540),
          )
        }
        continue
      }
      rect(b.x - 30, b.y - 1, 31, 3, '#9ffeffbe')
      oval(b.x, b.y, 12, 5, white, '#0bd2ff')
      oval(b.x, b.y, 4, 2, '#027aff')
    }
    beam()
    girl()
    for (let b of balls) bullet(b)
    for (let b of bits) sparks(b)
    if (filtered) paintFilter()
    for (let [u, w] of [
      [-8, 279],
      [352, 132],
      [609, 240],
    ]) {
      poly(ink, u, 2, u + w, 2, u + w - 14, 29, u - 14, 29)
      rect(u + 3, 27, w - 20, 2, aqua)
    }
    for (let j = 0; j < maxHP; j++) {
      let u = 17 + j * 24
      poly(
        j < hp ? '#ff5364' : '#52688d',
        u,
        23,
        u - 9,
        14,
        u - 9,
        8,
        u - 4,
        6,
        u,
        10,
        u + 5,
        6,
        u + 9,
        9,
        u + 9,
        14,
      )
      rect(u - 6, 9, 3, 3, white)
    }
    for (let j = 0; j < 12; j++)
      rect(135 + j * 10, 9, 8, 12, j < Math.floor(power * 0.12) ? (boost > 0 ? gold : aqua) : '#455686')
    if (boost > 0) {
      rect(269, 5, 63, 21, ink)
      txt('x2 ' + Math.ceil(boost) + 's', 300, 20, 13, gold)
    }
    if (noticeT > 0) {
      let h = Math.max(55, y - 52 - 10 * (1 - noticeT))
      rect(x - 42, h - 13, 84, 18, ink)
      txt(notice, x, h, 13, notice.includes('HP') ? '#ff94a8' : aqua)
    }
    txt('WAVE ' + String(wave).padStart(2, '0'), 412, 21, 16)
    txt(auto ? '● AUTO' : 'MANUAL', 646, 20, 14, aqua)
    txt('SCORE ' + String(score).padStart(7, '0'), 756, 20, 15, gold)
    let boss = en.find((e) => e.b)
    if (boss) {
      rect(282, 34, 266, 7, ink)
      rect(284, 36, (262 * boss.hp) / boss.max, 3, [pink, aqua, gold][boss.kind])
      rect(358, 41, 114, 15, ink)
      txt(filtered ? (skin(boss) === 'hen' ? '鸡素萝' : '肥乐奈') : names[boss.kind], 415, 53, 12)
    }
  }
  for (let i = 0; i < 6; i++) {
    enemy(false, i % 3)
    en[i].x = 474 + Math.floor(i / 3) * 180 + (i % 3) * 32
  }

  return {
    start(demo) {
      auto = demo
    },
    track(song) {
      rate = Math.min(360, Number(song.bpm) || 140)
    },
    press(key) {
      // Keep a tap until the first simulation step, even if its release
      // arrives in the same refresh. Held controls still use their cooldown.
      if (key === 'KeyJ') tapShot = true
      if (key === 'KeyK') tapBurst = true
      if (key === 'KeyC') filter()
      else keys[key] = true
    },
    release(key) {
      delete keys[key]
    },
    clear() {
      keys = {}
      tapShot = tapBurst = false
    },
    tick(dt) {
      // The first RAF can have the same timestamp as the starting tap.
      // Keep its priority until there is a step to consume it.
      if (dt <= 0) return false
      while (dt > 0) {
        const stepTime = Math.min(dt, 0.016)
        step(stepTime)
        tapShot = tapBurst = false
        dt -= stepTime
      }
    },
    draw() {
      draw()
      const hidden = effect < 0 || t - begin >= [driveIntro, 1.55, 2.15][effect]
      if (scene.hidden !== hidden) scene.hidden = hidden
      fx.draw(hidden ? -1 : effect, t - begin, x, y)
      const button = document.getElementById('KeyC')
      if (button && button.getAttribute('aria-pressed') !== String(filtered))
        button.setAttribute('aria-pressed', String(filtered))
    },
    metric: () => ['WAVE', wave],
    dispose: fx.dispose,
    points: () => score,
    snapshot: () => ({
      t,
      score,
      wave,
      left,
      spawn,
      fire,
      hp,
      shield,
      power,
      blast,
      lock,
      en,
      shots,
      balls,
      bits,
      loot,
      x,
      y,
      vx: blast ? 0 : vx(),
      vy: blast ? 0 : vy(),
      serial,
      boost,
      notice,
      noticeT,
      filtered,
      words,
      rings,
      greenTime,
      birdTime,
      cleared,
      damage,
      effect,
      begin,
    }),
    project(s, dt) {
      s.t += dt
      s.x = clampX(s.x + s.vx * dt)
      s.y = clampY(s.y + s.vy * dt)
      if (s.blast > 0) s.blast = Math.max(0, s.blast - dt)
    },
    restore(s) {
      ;({
        t,
        score,
        wave,
        left,
        spawn,
        fire,
        hp,
        shield,
        power,
        blast,
        lock,
        en,
        shots,
        balls,
        bits,
        loot,
        x,
        y,
        serial,
        boost,
        notice,
        noticeT,
        filtered,
        words,
        rings,
        greenTime,
        birdTime,
        cleared,
        damage,
        effect,
        begin,
      } = s)
    },
  }
}
