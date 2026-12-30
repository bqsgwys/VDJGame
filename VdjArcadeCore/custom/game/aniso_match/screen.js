import { createView } from './board.js'
import { newBoard, planTurn, bestMove } from './engine.js'
import { broadcast } from './stage.js'

function demo(seed, view) {
  let demoTimer, state = newBoard(seed)
  view.display(state)
  function turn() {
    const pair = bestMove(state.cells)
    const frames = planTurn(state, pair, 138)
    function step() {
      state = frames.shift()
      view.display(state, step)
      if (!state.ms) demoTimer = setTimeout(turn, state.combo >= 3 ? 420 : 300)
    }
    step()
  }
  demoTimer = setTimeout(turn, 950)
  return () => clearTimeout(demoTimer)
}

broadcast({
  name: '星糖连消', code: 'MATCH', subtitle: '连锁爆破版',
  guide: '<canvas aria-label="小炸弹"></canvas>周围九格 <canvas aria-label="十字炸弹"></canvas>整行整列 <canvas aria-label="彩虹糖"></canvas>同色全消'
}, createView, demo)
