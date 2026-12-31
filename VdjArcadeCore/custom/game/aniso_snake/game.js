import { mount } from '../aniso_match/arcade.js'
import { matchPieces } from '../aniso_match/candy.js'
import { field, sparkles } from '../aniso_match/field.js'
import * as engine from './engine.js'

const { cols, rows, golden } = engine
const background = field(cols, rows)
const pieces = await matchPieces(64, { goldStar: true })
const foodColors = [1, 3, 2, 5, 4]
const glows = ['#ffd526ab', '#ff579d91', '#25dfff95', '#bd5dff9c', '#36ffbb99', '#ff87bc93']
const point = i => [i % cols + .5, Math.floor(i / cols) + .5]

function foodLayer(g, s) {
  background(g)
  for (const [i, pos] of s.food.entries()) {
    const [x, y] = point(pos)
    const halo = g.createRadialGradient(x, y, .3, x, y, 1.34)
    const color = golden(s) ? 0 : foodColors[(s.eaten + i) % foodColors.length]
    halo.addColorStop(0, glows[color])
    halo.addColorStop(1, '#10295e00')
    g.fillStyle = halo
    g.fillRect(x - 1.4, y - 1.4, 2.8, 2.8)
    g.drawImage(pieces[color], x - .5, y - .5, 1, 1)
  }
}

const layer = document.createElement('canvas')
let previous
function paint(g, s, old, p) {
  if (!previous || previous.eaten !== s.eaten || previous.food.length !== s.food.length ||
      s.food.some((cell,i) => previous.food[i] !== cell)) {
    if (layer.width !== g.canvas.width || layer.height !== g.canvas.height) {
      layer.width = g.canvas.width
      layer.height = g.canvas.height
    }
    const ctx = layer.getContext('2d')
    ctx.setTransform(g.getTransform())
    foodLayer(ctx, s)
    previous = s
  }
  g.drawImage(layer, 0, 0, cols, rows)
  // Reveal the new head along the grid and trim the old tail by the same
  // amount, keeping every corner in place even on consecutive turns.
  const path = s.snake.map(point)
  if (p < 1) {
    if (old.snake.length === path.length) {
      const tail = point(old.snake.at(-1))
      path.push(tail.map((v, k) => v + (path.at(-1)[k] - v) * p))
    }
    path[0] = path[0].map((v, k) => v + (path[1][k] - v) * (1 - p))
  }
  g.save()
  g.lineJoin = g.lineCap = 'round'
  g.beginPath()
  for (const [x, y] of path) g.lineTo(x, y)
  for (const [color, width] of [['#052042', .99], ['#8cfde9', .86], ['#16c6a6', .72], ['#34ebaa', .5]]) {
    g.strokeStyle = color
    g.lineWidth = width
    g.stroke()
  }
  function dot(x, y, r, color) {
    g.fillStyle = color
    g.beginPath()
    g.arc(x, y, r, 0, Math.PI * 2)
    g.fill()
  }
  for (const [x, y] of path.slice(1)) dot(x, y, .113, '#c9ff94')
  g.translate(...path[0])
  g.rotate(Math.atan2(Math.trunc(s.dir / cols), s.dir % cols))
  dot(0, 0, .57, '#08394c')
  dot(0, 0, .52, '#b0ffcb')
  dot(.01, .02, .46, '#3ff2ad')
  for (const d of [-1, 1]) {
    dot(.22, d * .235, .19, 'white')
    dot(.26, d * .235, .12, '#092657')
    dot(.30, d * .20, .043, 'white')
    dot(-.1, d * .31, .075, '#ff779d')
  }
  g.restore()
  if (p < 1 && old.eaten < s.eaten) sparkles(g, ...point(s.snake[0]), p, 2.35)
}

mount({
  engine, name: '星糖贪吃蛇', code: 'SNAKE', subtitle: '追糖加速版',
  guide: '<b>★ +50</b> 每第五颗糖变成金星',
  help: '滑动转向，吃糖变长<br>避开墙壁和自己的尾巴',
  metric: 'LENGTH', count: s => s.snake.length, portrait: true,
  buttons: [['left','←','向左'], ['up','↑','向上'], ['down','↓','向下'], ['right','→','向右'], ['pause','开始']],
  keys: { ArrowLeft:'left', ArrowUp:'up', ArrowDown:'down', ArrowRight:'right', ' ':'pause' },
  immediate: ['left', 'right', 'up', 'down'],
  prompt: '滑动或按方向键出发', promptY: .67,
  outcome: { wall:'撞墙啦', bite:'咬到自己啦', full:'全盘收集！' },
  valid: s => Array.isArray(s.snake) && s.snake.length >= 2 && s.snake.length <= rows * cols &&
    Array.isArray(s.food) && s.food.length <= 3,
  starts: key => key !== 'left',
  unchanged: (s, old) => s.eaten === old.eaten && s.dir === old.dir &&
    s.snake.length === old.snake.length && s.snake.every((cell, i) => cell === old.snake[i]),
  duration: (s, old) => old.snake[0] === s.snake[0] ? 0 : engine.delay(s) * .8,
  demoMs: 230, paint,
  gesture(drag, dx, dy, done, s, input) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < .5) return
    input(Math.abs(dx) > Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up')
    drag.x += dx
    drag.y += dy
  }
})
