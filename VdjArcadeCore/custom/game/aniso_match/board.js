import { W, N, col, row, BLAST, CROSS, PRISM } from './engine.js'
import { createMascot } from './mascot.js'
function starPath(g, x, y, r, inner = 0.48, count = 5) {
  g.beginPath()
  for (let i = 0; i < count * 2; i++) {
    const a = (i * Math.PI) / count - Math.PI / 2,
      d = i % 2 ? r * inner : r
    g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
  }
  g.closePath()
}
function spectrum(g, x, y) {
  const grad = g.createConicGradient(0, x, y)
  ;['#ff4796', '#ff8e18', '#fff45e', '#49ef90', '#10edff', '#6866ff', '#db52fc', '#ff4796'].forEach((v, i) =>
    grad.addColorStop(i / 7, v)
  )
  return grad
}
function specialIcon(base, type) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 80
  const g = tile.getContext('2d')
  g.lineJoin = 'round'
  g.lineCap = 'round'
  const disc = (x, y, r, col) => {
    g.fillStyle = col
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  const stroke = (w, c) => {
    g.lineWidth = w
    g.strokeStyle = c
    g.stroke()
  }
  if (type === PRISM) {
    g.fillStyle = '#311563'
    g.beginPath()
    g.roundRect(3, 3, 74, 74, 18)
    g.fill()
    disc(40, 40, 36, spectrum(g, 40, 40))
    stroke(2, 'white')
    disc(40, 40, 23, '#391d68')
    stroke(2, '#fff')
    starPath(g, 40, 40, 23, 0.44, 4)
    g.fillStyle = '#fff'
    g.fill()
    disc(53, 26, 3, 'white')
    return tile
  }
  g.drawImage(base, 0, 0)
  const navy = '#10193b'
  if (type === BLAST) {
    g.beginPath()
    g.moveTo(40, 31)
    g.quadraticCurveTo(45, 8, 59, 18)
    stroke(8, navy)
    stroke(3, '#ffdc5b')
    g.translate(37, 46)
    g.rotate(0.38)
    g.fillStyle = navy
    g.fillRect(-9, -28, 18, 11)
    const shade = g.createRadialGradient(-9, -11, 2, 0, 0, 24)
    shade.addColorStop(0, '#7182aa')
    shade.addColorStop(0.5, '#2b3461')
    shade.addColorStop(1, '#070e26')
    disc(0, 0, 23, shade)
    stroke(3, '#fff')
    g.beginPath()
    g.arc(0, 0, 16, 3.65, 4.35)
    stroke(5, '#fff')
    g.resetTransform()
    starPath(g, 60, 17, 14, 0.56, 7)
    g.fillStyle = '#fff44d'
    g.fill()
    stroke(2, '#ff7923')
    disc(60, 17, 4, '#fff')
  } else {
    g.translate(40, 40)
    g.beginPath()
    g.moveTo(-25, 0)
    g.lineTo(25, 0)
    g.moveTo(0, -25)
    g.lineTo(0, 25)
    stroke(20, navy)
    stroke(11, '#fff')
    stroke(6, '#ffc321')
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 2)
      g.beginPath()
      g.moveTo(-12, -21)
      g.lineTo(0, -35)
      g.lineTo(12, -21)
      g.closePath()
      stroke(5, navy)
      g.fillStyle = 'white'
      g.fill()
    }
    disc(0, 0, 11, navy)
    disc(0, 0, 7, '#fff35a')
  }
  return tile
}
function blastFX(g, bursts, p) {
  if (!bursts?.length || p >= 1) return
  const wave = 1 - (1 - p) ** 3
  const beam = (x, y, u, v, c, w) => {
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(u, v)
    g.lineWidth = w
    g.strokeStyle = c
    g.stroke()
    g.lineWidth = w * 0.35
    g.strokeStyle = 'white'
    g.stroke()
  }
  for (const { i, type, targets } of bursts) {
    const x = 40 + 80 * col(i),
      y = 40 + 80 * row(i)
    g.save()
    g.translate(x, y)
    g.lineCap = 'round'
    g.globalAlpha = Math.min(1, (1 - p) * 1.7)
    if (type === CROSS) {
      beam(-x * wave, 0, (480 - x) * wave, 0, '#ffbb00', 46 * (1 - p) + 5)
      beam(0, -y * wave, 0, (800 - y) * wave, '#ffbb00', 46 * (1 - p) + 5)
    } else if (type === PRISM) {
      const rainbow = spectrum(g, 0, 0)
      for (const k of targets) {
        const dx = 80 * (col(k) - col(i)),
          dy = 80 * (row(k) - row(i))
        beam(0, 0, dx * wave, dy * wave, rainbow, 13 * (1 - p) + 2)
      }
    } else {
      const r = 18 + wave * 122
      const fill = g.createRadialGradient(0, 0, 0, 0, 0, r)
      fill.addColorStop(0, 'white')
      fill.addColorStop(0.49, '#ffef63')
      fill.addColorStop(1, '#ff5b1c22')
      g.fillStyle = fill
      g.beginPath()
      g.arc(0, 0, r, 0, Math.PI * 2)
      g.fill()
      g.lineWidth = 10 * (1 - p)
      g.strokeStyle = '#ffb723'
      g.stroke()
    }
    for (let k = 0; k < 12; k++) {
      const a = (k * Math.PI) / 6 + p * 0.34,
        r = 30 + wave * (k % 2 ? 83 : 116)
      starPath(g, r * Math.cos(a), r * Math.sin(a), 16 * (1 - p) + 2, 0.32, 4)
      g.fillStyle = k % 2 ? '#fff' : '#ffed5a'
      g.fill()
    }
    g.restore()
  }
}

const $ = (s) => document.querySelector(s)
const board = $('#board'),
  ctx = board.getContext('2d')

const icons = ['★', '♥', '◆', '✿', '⚡', '●'],
  colors = ['#ffb727', '#fa4861', '#23caff', '#ca77ff', '#26dfa2', '#ff779d']
const pieces = icons.map((symbol, i) => {
  const image = document.createElement('canvas')
  image.width = image.height = 80
  const g = image.getContext('2d')
  g.beginPath()
  g.roundRect(4, 4, 72, 72, 19)
  const fill = g.createLinearGradient(0, 0, 0, 79)
  fill.addColorStop(0, 'white')
  fill.addColorStop(0.17, colors[i])
  fill.addColorStop(0.7, colors[i])
  fill.addColorStop(1, ['#df6200', '#b01044', '#1259dc', '#7019c4', '#00a392', '#dc257b'][i])
  g.fillStyle = fill
  g.fill()
  g.strokeStyle = '#ffffff99'
  g.lineWidth = 2
  g.stroke()
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = 'bold 50px "Segoe UI Symbol",sans-serif'
  g.fillStyle = '#1126504f'
  g.fillText(symbol + '︎', 40, 46)
  g.fillStyle = 'white'
  g.fillText(symbol + '︎', 40, 42)
  return image
})

for (const type of [BLAST, CROSS, PRISM])
  for (let i = 0; i < 6; i++) pieces.push(specialIcon(pieces[i], type))
document.querySelectorAll('#guide canvas').forEach((canvas, i) => {
  canvas.width = canvas.height = 80
  canvas.getContext('2d').drawImage(pieces[[7, 12, 18][i]], 0, 0)
})
function paint({ cells, chosen, fx }, progress) {
  const { pair, remove, fall, gone, bursts, gifts } = fx || {}
  ctx.clearRect(0, 0, 480, 800)
  for (let i = 0; i < N; i++) {
    if (gone?.includes(i)) continue
    let x = 40 + (i % W) * 80,
      y = 40 + Math.floor(i / W) * 80,
      size = 80
    if (pair && pair.includes(i)) {
      const j = i === pair[0] ? pair[1] : pair[0]
      x += progress * (col(j) - col(i)) * 80
      y += progress * (row(j) - row(i)) * 80
    }
    if (fall) y -= fall[i] * 80 * (1 - progress)
    if (remove?.includes(i)) {
      size = 80 * (1 - progress)
      ctx.fillStyle = '#fff'
      for (let k = 0; k < 7; k++) {
        const a = (k * Math.PI * 2) / 7
        ctx.fillRect(x + Math.cos(a) * progress * 55 - 4, y + Math.sin(a) * progress * 55 - 4, 8, 8)
      }
    }
    const gift = gifts?.[i]
    if (gift) size = 80 + 12 * Math.sin(progress * Math.PI)
    if (size > 0) ctx.drawImage(pieces[gift ?? cells[i]], x - size / 2, y - size / 2, size, size)
    if (i === chosen || pair?.includes(i)) {
      ctx.strokeStyle = 'white'
      ctx.lineWidth = 5
      ctx.beginPath()
      ctx.roundRect(x - 36, y - 36, 72, 72, 18)
      ctx.stroke()
    }
  }
  blastFX(ctx, bursts, progress)
}

export function createView() {
  const mascot = createMascot()
  const score = $('#score'),
    badge = $('#combo')
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  let raf = 0
  function display(state, done) {
    cancelAnimationFrame(raf)
    const { fx, ms, combo } = state
    const value = String(state.score).padStart(6, '0')
    score.textContent = value
    score.style.setProperty('--digits', Math.max(6, value.length))
    badge.textContent = '× ' + combo
    badge.classList.toggle('hot', combo > 1)
    if (fx?.miss) mascot.miss()
    else if (fx?.pair) mascot.ready()
    else if (fx?.remove) mascot.cheer(combo, fx.remove.length)
    if (!ms) {
      paint(state, 1)
      return
    }
    const start = performance.now()
    function draw(now) {
      const p = Math.max(0, Math.min(1, (now - start) / ms))
      paint(state, reduced ? 1 : p * p * (3 - 2 * p))
      if (p < 1) raf = requestAnimationFrame(draw)
      else done?.()
    }
    draw(start)
  }
  return {
    display,
    stop() {
      cancelAnimationFrame(raf)
      mascot.stop()
    }
  }
}
