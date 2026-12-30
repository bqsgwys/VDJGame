import { mount } from '../aniso_match/arcade.js'
import * as engine from './engine.js'

const { cols, rows, x, y, size, at } = engine

// Keep the artwork bound to block IDs, including when a saved position
// has exchanged two pieces of the same shape. Eve precedes Yukina here.
const names = ['michelle', 'nyamu', 'moca', 'arisa', 'eve', 'yukina', 'saya', 'box', 'otae', 'tsukushi']
async function loadArt(name) {
  const image = new Image()
  // The SDK runs in an opaque-origin iframe. Keep the canvas readable.
  image.crossOrigin = 'anonymous'
  image.src = new URL('./assets/' + name + '.webp', import.meta.url).href
  try {
    await image.decode()
    return image
  } catch {
    // A missing image must not leave either SDK endpoint waiting for ready().
    return null
  }
}
const [floor, ...art] = await Promise.all(['board1', ...names].map(loadArt))

function tile(g, id, u, v) {
  const [w, h] = size(id)
  const left = u + .017, top = v + .021, width = w - .034, height = h - .042
  g.save()
  g.beginPath()
  g.roundRect(left, top, width, height, .052)
  g.clip()
  if (art[id]) {
    g.drawImage(art[id], left, top, width, height)
  } else {
    g.fillStyle = id ? '#2361a6' : '#ce367e'
    g.fillRect(left, top, width, height)
    g.fillStyle = 'white'
    g.font = 'bold .17px sans-serif'
    g.textAlign = 'center'
    g.fillText(id ? names[id] : '米歇尔', u + w / 2, v + h / 2, width - .08)
  }
  g.restore()
}

function backdrop(g) {
  // The 4 × 5 playable area of the supplied 960 × 540 elevator is square.
  if (floor) g.drawImage(floor, 243, 31, 476, 476, 0, 0, cols, rows)
  else {
    g.fillStyle = '#d8c6a0'
    g.fillRect(0, 0, cols, rows)
  }
  g.save()
  g.lineWidth = .07
  g.strokeStyle = '#845624'
  g.lineJoin = g.lineCap = 'round'
  for (const u of [1.5, 2.5]) {
    for (const v of [4.32, 4.51]) {
      g.beginPath()
      g.moveTo(u - .15, v)
      g.lineTo(u, v + .14)
      g.lineTo(u + .15, v)
      g.stroke()
    }
  }
  g.restore()
}

// During a slide, reuse the background and the nine stationary portraits.
const layer = document.createElement('canvas')
let previous
function paint(g, s, old, p) {
  const moved = (pos, id) => old && old.blocks[id] !== pos
  if (previous !== s) {
    previous = s
    if (layer.width !== g.canvas.width || layer.height !== g.canvas.height) {
      layer.width = g.canvas.width
      layer.height = g.canvas.height
    }
    const ctx = layer.getContext('2d')
    ctx.setTransform(g.getTransform())
    ctx.clearRect(0, 0, cols, rows)
    backdrop(ctx)
    s.blocks.forEach((pos, id) => {
      if (!moved(pos, id)) tile(ctx, id, x(pos), y(pos))
    })
  }
  g.drawImage(layer, 0, 0, cols, rows)
  s.blocks.forEach((pos, id) => {
    if (!moved(pos, id)) return
    const from = old?.blocks[id] ?? pos
    const mix = (a, b) => b + (a - b) * (1 - p) ** 3
    tile(g, id, mix(x(from), x(pos)), mix(y(from), y(pos)))
  })
}

mount({
  engine, name: '星糖华容道', code: 'KLOTSKI', subtitle: 'BanG Dream! · 横刀立马', cellAspect: 1.25,
  guide: '<b>BanG Dream!</b> 帮米歇尔从底部脱出',
  help: '拖动角色，把米歇尔移到<br>底部中央的出口',
  metric: 'STEPS', count: s => s.moves,
  buttons: [['undo','↶ 撤销'], ['reset','重新开始']],
  keys: { Backspace:'undo', z:'undo' },
  outcome: { escape:'成功脱出！' },
  valid: s => Array.isArray(s.blocks) && s.blocks.length === 10,
  duration: (s, old) => Math.abs(old.moves - s.moves) === 1 ? 145 : 0,
  demoMs: 850, paint,
  setup(box) {
    if (document.body.classList.contains('phone') && art[0]) {
      art[0].alt = '米歇尔'
      box.append(art[0])
      box.insertAdjacentHTML('beforeend', '<strong>米歇尔 ↓</strong>')
    }
  },
  gesture(drag, dx, dy, done, s, input) {
    drag.id ??= at(s.blocks, drag.cell)
    if (drag.id < 0) return
    if (Math.max(Math.abs(dx), Math.abs(dy)) < .45) return
    const horizontal = Math.abs(dx) > Math.abs(dy)
    const sign = Math.sign(horizontal ? dx : dy)
    const delta = sign * (horizontal ? 1 : cols)
    if (!engine.slide(s.blocks, drag.id, delta)) return
    input({ id: drag.id, delta })
    // Keep the pointer near the new cell centre without a second move
    // when a slow swipe ends a little past the centre of that cell.
    drag.x += horizontal ? sign * .82 : dx
    drag.y += horizontal ? dy : sign * .82
  }
})
