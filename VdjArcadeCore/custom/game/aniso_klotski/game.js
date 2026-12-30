import { mount } from '../aniso_match/arcade.js'
import * as engine from './engine.js'

const { cols, x, y, size, at } = engine
const colors = [
  ['#fff6b5', '#ffba0d', '#ed7417'], ['#b5f6ff', '#12c6f3', '#1267cd'],
  ['#dfc9ff', '#ad75fa', '#713cc9'], ['#aff9e6', '#12ceb0', '#008985'],
  ['#ffc6d9', '#ff668f', '#d02f70']
]
function tile(g, id, u, v) {
  const [w, h] = size(id)
  const [light, mid, dark] = colors[id === 0 ? 0 : id < 5 ? 1 + (id % 2) : id === 5 ? 3 : 4]
  g.save()
  g.translate(u + w / 2, v + h / 2)
  g.beginPath()
  g.roundRect(-w/2 + .046, -h/2 + .046, w - .092, h - .092, .17)
  const grad = g.createLinearGradient(0, -h/2, 0, h/2)
  grad.addColorStop(0, light)
  grad.addColorStop(.22, mid)
  grad.addColorStop(.77, mid)
  grad.addColorStop(1, dark)
  g.fillStyle = grad
  g.fill()
  g.strokeStyle = light
  g.lineWidth = .021
  g.stroke()
  g.beginPath()
  g.roundRect(-w/2 + .13, -h/2 + .13, w - .26, h - .26, .12)
  g.strokeStyle = '#ffffff4a'
  g.lineWidth = .026
  g.stroke()
  g.fillStyle = '#fff'
  if (id === 0) {
    g.fillStyle = dark
    g.font = 'bold 1.22px "Segoe UI Symbol",sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('★︎', 0, .06)
    g.fillStyle = '#fff'
    g.fillText('★︎', 0, 0)
  } else {
    for (const k of [-.11, 0, .11]) {
      g.beginPath()
      g.arc(w > 1 ? k : 0, h > 1 ? k : 0, w + h === 2 ? .108 : .032, 0, 2 * Math.PI)
      g.fill()
    }
  }
  g.restore()
}

function paint(g, s, old, p) {
  g.fillStyle = '#0b2153'
  g.fillRect(0, 0, 4, 5)
  g.fillStyle = '#123668'
  for (let i = 0; i < 20; i++) {
    g.beginPath()
    g.roundRect(x(i) + .05, y(i) + .05, .9, .9, .15)
    g.fill()
  }
  // The gold gate remains readable even with one opening occupied.
  g.fillStyle = '#ffcb22'
  g.fillRect(1, 4.948, 2, .052)
  for (const u of [1.5, 2.5]) {
    g.strokeStyle = '#ffda49'
    g.lineWidth = .065
    g.lineJoin = g.lineCap = 'round'
    for (const v of [4.31, 4.52]) {
      g.beginPath()
      g.moveTo(u - .18, v)
      g.lineTo(u, v + .14)
      g.lineTo(u + .18, v)
      g.stroke()
    }
  }
  s.blocks.forEach((pos, id) => {
    const from = old?.blocks[id] ?? pos
    const mix = (a, b) => b + (a - b) * (1 - p) ** 3
    tile(g, id, mix(x(from), x(pos)), mix(y(from), y(pos)))
  })
}

mount({
  engine, name: '星糖华容道', code: 'KLOTSKI', subtitle: '横刀立马',
  guide: '<b>★ 出口</b> 将金色主块移到底部中央',
  help: '拖动方块，让金星移到<br>底部正中央的出口',
  metric: 'STEPS', count: s => s.moves,
  buttons: [['undo','↶ 撤销'], ['reset','重新开始']],
  keys: { Backspace:'undo', z:'undo' },
  outcome: { escape:'成功脱出！' },
  valid: s => Array.isArray(s.blocks) && s.blocks.length === 10,
  duration: (s, old) => Math.abs(old.moves - s.moves) === 1 ? 145 : 0,
  demoMs: 850, paint,
  setup(box) {
    box.insertAdjacentHTML('afterbegin', '<div class="goal"><span>★︎</span><strong>底部出口 ↓</strong></div>')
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
