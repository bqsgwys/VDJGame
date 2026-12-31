// Compare the actual canvas coordinates, including stationary frames, across
// two sandboxed game frames on one machine. No pixel readback or server hooks.
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')

function probe(el, game) {
  const g = el.getContext('2d')
  window.samples = []
  const record = (x) => samples.push([performance.timeOrigin + performance.now(), x])
  const hook = (name, observe) => {
    const original = g[name]
    g[name] = function (...args) {
      observe(...args)
      return original.apply(this, args)
    }
  }
  if (game === 'tide') {
    let pos
    hook('translate', (x) => {
      pos = x
    })
    hook('scale', (x, y) => {
      if (x === 0.41 && y === 0.41) record(pos)
    })
  } else if (game === 'edge') {
    hook('ellipse', (x, y, r, h) => {
      if (y === 591 && r === 65 && h === 6) record(x)
    })
  } else {
    // First grid line on the top lane. Unwrap its 196-pixel period.
    let prev,
      offset = 0
    hook('fillRect', (x, y, w, h) => {
      if (y !== 318 || w !== 3 || h !== 82 || x > 676) return
      if (x - prev > 98) offset += 196
      prev = x
      record(offset - x)
    })
  }
}

async function exercise(el, game) {
  const wait = (t) => new Promise((resolve) => setTimeout(resolve, t))
  const now = () => performance.timeOrigin + performance.now()
  const moves = []
  // Stay near spawn and finish before Edge's first enemy can stun the hero.
  for (let i = 0; i < (game === 'edge' ? 5 : 8); i++) {
    const key = i % 2 ? 'KeyD' : game === 'orbit' ? 'KeyJ' : 'KeyA'
    const start = now()
    dispatchEvent(new KeyboardEvent('keydown', { code: key }))
    await wait(176 + (i % 3) * 13)
    const end = now()
    dispatchEvent(new KeyboardEvent('keyup', { code: key }))
    moves.push([start, end, i % 2 ? 1 : -1])
    await wait(155 + (i % 4) * 9)
  }
  return moves
}
function summarize(samples, moves, rhythm) {
  assert(samples.length > 30, 'canvas probe did not find enough draws')
  const pct = (list, p) =>
    Math.round(list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * p))] * 10) / 10
  const response = [],
    steps = []
  for (const [start, end, dir] of moves) {
    let reacted = false
    for (let i = 1; i < samples.length; i++) {
      const [t, x] = samples[i],
        dx = x - samples[i - 1][1]
      if (t < start || t >= end) continue
      if (!rhythm && !reacted && dx * dir > 0.5) {
        response.push(t - start)
        reacted = true
      }
      if (rhythm || reacted) steps.push(dx * (rhythm ? 1 : dir))
    }
  }
  assert(steps.length > 20)
  return {
    ...(!rhythm && { responses: response.length, p50: pct(response, 0.5), p95: pct(response, 0.95) }),
    steps: steps.length,
    repeats: steps.filter((v) => Math.abs(v) < 0.01).length,
    backwards: steps.filter((v) => v < -0.01).length,
    stepP50: pct(steps, 0.5),
    stepP95: pct(steps, 0.95),
    max: pct(steps, 1),
  }
}
module.exports = async function motion(open, jitter) {
  const [admin, screen, phone] = await Promise.all([
    open('/admin', 860, 840),
    open('/screen', 1280, 720),
    open('/play/p1', 844, 390),
  ])
  await admin.waitForSelector('#p1.on')
  const a = phone.frameLocator('#game'),
    s = screen.frameLocator('#game')
  if (jitter)
    await phone.evaluate(() => {
      const send = ArcadeSocket.send
      let n = 0,
        delivery = 0
      ArcadeSocket.send = function (type, data, ...args) {
        if (type !== 'snapshot' || data.ready || data.paused || data.ending)
          return send.call(this, type, data, ...args)
        if (++n % 11 === 0) return true
        const now = performance.now()
        delivery = Math.max(delivery + 1, now + [12, 42, 22, 33, 61, 16][n % 6])
        setTimeout(() => send.call(this, type, data, ...args), delivery - now)
        return true
      }
    })
  for (const [game, title] of [
    ['tide', '潮汐战线'],
    ['edge', '夜港突围'],
    ['orbit', '星轨速递'],
  ]) {
    await admin.selectOption('#games', 'aniso_' + game)
    await phone.getByText(title, { exact: true }).waitFor()
    await phone.locator('#solo').click()
    // Controls exist before assets and the initial state arrive. Starting
    // too soon would time the first key as a cold launch without a baseline.
    for (const frame of [a, s]) await frame.getByText('等待开始', { exact: true }).waitFor()
    const boards = [a, s].map((frame) => frame.locator('#board'))
    await Promise.all(boards.map((board) => board.evaluate(probe, game)))
    await a.locator('#pause').click()
    await a.getByText('暂停', { exact: true }).waitFor()
    await delay(240)
    for (const board of boards) assert(await board.evaluate(() => samples.length > 0), 'missing start position')
    const moves = await boards[0].evaluate(exercise, game)
    const [player, stage] = await Promise.all(
      boards.map(async (board) => summarize(await board.evaluate(() => samples), moves, game === 'orbit')),
    )
    console.log(game, JSON.stringify({ jitter, player, stage }))
    await a.locator('#finish').click()
    await screen.waitForSelector('#result')
    await admin.locator('#standby').click()
  }
}
