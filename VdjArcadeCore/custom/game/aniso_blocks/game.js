import { mount } from '../aniso_match/arcade.js'
import { matchPieces } from '../aniso_match/candy.js'
import { field, sparkles } from '../aniso_match/field.js'
import * as engine from './engine.js'

const { cols, rows, cells, landing } = engine
const background = field(cols, rows)
const pieces = await matchPieces(96, { goldStar: true })
let preview, previewKey, lastState, floor, activeCells

function setup(box) {
  const holder = document.createElement('div')
  holder.id = 'preview'
  holder.innerHTML = '<small>NEXT</small><canvas id="next" width="216" height="120" aria-label="下一个糖块"></canvas>'
  const stats = document.getElementById('stats')
  if (stats) stats.append(holder)
  else box.after(holder)
  preview = holder.querySelector('canvas').getContext('2d')
}
function paintNext(s) {
  const key = s.next.join('/')
  if (key === previewKey) return
  previewKey = key
  preview.clearRect(0, 0, 216, 120)
  const unit = Math.min(54, 114 / s.next.length)
  for (const [x, y, color] of cells(s.next))
    preview.drawImage(pieces[color - 1], 108 + (x - s.next[0].length / 2) * unit,
      60 + (y - s.next.length / 2) * unit, unit, unit)

}
function paint(g, s, old, p) {
  paintNext(s)
  background(g)
  if (lastState !== s) {
    activeCells = cells(s.piece)
    floor = landing(s, activeCells)
    lastState = s
  }
  g.save()
  for (const [x, y] of activeCells) {
    g.beginPath()
    g.roundRect(s.x + x + .08, floor + y + .08, .84, .84, .16)
    g.fillStyle = '#83f6ff3b'
    g.fill()
    g.strokeStyle = '#a0f6ff'
    g.setLineDash([.16, .06])
    g.lineWidth = .045
    g.stroke()
  }
  g.restore()
  s.grid.forEach((color, i) => {
    if (color) g.drawImage(pieces[color - 1], i % cols, Math.floor(i / cols), 1, 1)
  })
  const fall = p < 1 && s.drops === old.drops ? (1 - p) * (s.y - old.y) : 0
  if (s.end !== 'stack') {
    for (const [x, y, color] of activeCells)
      g.drawImage(pieces[color - 1], x + s.x, y + s.y - fall, 1, 1)
  }
  if (p < 1 && s.lines > old.lines) {
    g.save()
    g.globalAlpha = (1 - p) * .87
    g.fillStyle = '#ffef81'
    for (const x of s.beams) g.fillRect(x + p / 2, 0, 1 - p, rows)
    g.fillStyle = '#ffffff'
    for (const y of s.cleared) g.fillRect(0, y + p / 2, cols, 1 - p)
    g.restore()
    for (const y of s.cleared)
      for (let i = 1; i < cols; i += 2) sparkles(g, i, y + .5, p, 2)
  }
}

mount({
  engine, name: '星糖落块', code: 'BLOCKS', subtitle: '星光消行版',
  guide: '<b>★ 星糖</b> 消行时点亮整列',
  help: '点按旋转，横滑移动<br>下滑直落，满行消除',
  metric: 'LINES', count: s => s.lines, portrait: true,
  buttons: [['left','←','左移'], ['rotate','↻','旋转'], ['right','→','右移'], ['down','↓','下移'],
    ['drop','⤓','直落'], ['pause','开始']],
  keys: { ArrowLeft:'left', ArrowUp:'rotate', ArrowRight:'right', ArrowDown:'down', ' ':'drop', p:'pause' },
  repeat: ['left','right','down'],
  immediate: ['rotate'],
  prompt: '满行消除 · 金星清列', promptY: .46,
  outcome: { stack:'堆到顶啦' },
  valid: s => s.grid?.length === rows * cols && s.piece?.length && s.next?.length,
  starts: () => true,
  duration: (s, old) => s.lines > old.lines ? 420 : s.drops === old.drops && s.y > old.y ? 64 : 0,
  demoMs: 390, setup, paint,
  gesture(drag, dx, dy, done, s, input) {
    if (drag.dropped) return
    if (dy > .86 && Math.abs(dx) < dy) {
      drag.dropped = true
      input('drop')
    } else if (Math.abs(dx) > .46 && Math.abs(dx) > Math.abs(dy)) {
      const n = Math.round(Math.abs(dx) / .8)
      drag.moved = true
      drag.x += Math.sign(dx) * n * .8
      drag.y += dy
      input(dx > 0 ? 'right' : 'left', Math.min(n, cols))
    } else if (done && !drag.moved) input('rotate')
  }
})
