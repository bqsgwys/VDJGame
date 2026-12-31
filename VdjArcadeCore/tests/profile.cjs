// Optional loopback profile using the same isolated setup as browser.cjs.
// Frequencies are per second. Gaps and host-to-host delivery are in ms.
// Payload counts exclude WebSocket framing and the shared JSON envelope.
const assert = require('node:assert/strict')
const { setTimeout: delay } = require('node:timers/promises')
const net = require('node:net')
const { Transform } = require('node:stream')
const { once } = require('node:events')

// Count TCP payload bytes after WS negotiation and compression. One isolated
// loopback relay per endpoint, with no access to any real game session.
async function relay(port) {
  const meter = { up: 0, down: 0 }
  const host = '127.0.0.1'
  const server = net
    .createServer((client) => {
      const backend = net.connect(port, host)
      client.setNoDelay()
      backend.setNoDelay()
      client.on('error', () => backend.destroy())
      backend.on('error', () => client.destroy())
      const uplink = new Transform({
        transform(chunk, encoding, done) {
          // Optional serialization delay, only during game sampling.
          if (meter.kbps) setTimeout(done, (chunk.length * 8) / meter.kbps, null, chunk)
          else done(null, chunk)
        },
      })
      uplink.on('data', (chunk) => {
        meter.up += chunk.length
      })
      backend.on('data', (chunk) => {
        meter.down += chunk.length
      })
      client.pipe(uplink).pipe(backend).pipe(client)
    })
    .listen(0, host)
  await once(server, 'listening')
  server.unref()
  meter.addr = 'http://' + host + ':' + server.address().port
  meter.close = () => server.close()
  return meter
}

module.exports = async function profile(open, port, kbps) {
  const [phoneWire, stageWire] = await Promise.all([relay(port), relay(port)])
  try {
    await measure(open, phoneWire, stageWire, kbps)
  } finally {
    phoneWire.close()
    stageWire.close()
  }
}

async function measure(open, phoneWire, stageWire, kbps) {
  const [admin, screen, p1, p2] = await Promise.all([
    open('/admin', 860, 840),
    open('/screen', 1280, 720, stageWire.addr),
    open('/play/p1', 844, 390, phoneWire.addr),
    open('/play/p2', 390, 844),
  ])
  await admin.waitForSelector('#p1.on')
  await admin.waitForSelector('#p2.on')
  const a = p1.frameLocator('#game'),
    s = screen.frameLocator('#game')
  for (const page of [screen, p2]) {
    await page.evaluate(() => {
      window.stream = []
      ArcadeSocket.on('snapshot', (state) => {
        stream.push([
          performance.timeOrigin + performance.now(),
          new TextEncoder().encode(JSON.stringify(state)).length,
          state.survived_ms,
        ])
      })
    })
  }
  await p1.evaluate(() => {
    window.sent = []
    const original = ArcadeSocket.send
    ArcadeSocket.send = function (t, d, ...rest) {
      if (t === 'snapshot') sent.push([performance.timeOrigin + performance.now(), d.survived_ms])
      return original.call(this, t, d, ...rest)
    }
  })
  const stats = async (frame) =>
    frame.locator('#board').evaluate((el) => {
      const c = el.getContext('2d'),
        text = c.fillText
      // Every SP game paints HUD text after drawing its world.
      let dirty = false
      window.drawTimes = []
      window.ticks = 0
      c.fillText = function (...args) {
        dirty = true
        return text.apply(this, args)
      }
      const sample = (t) => {
        ticks++
        if (dirty) drawTimes.push(t)
        dirty = false
        requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
  const collect = (frame) =>
    frame.locator('#board').evaluate(() => ({ frames: window.drawTimes, ticks: window.ticks }))
  const pct = (nums, p) =>
    Math.round(nums.sort((a, b) => a - b)[Math.min(nums.length - 1, Math.floor(nums.length * p))] * 10) / 10
  for (const [id, title] of [
    ['tide', '潮汐战线'],
    ['edge', '夜港突围'],
    ['orbit', '星轨速递'],
  ]) {
    await admin.selectOption('#games', 'aniso_' + id)
    await p1.getByText(title, { exact: true }).waitFor()
    await p1.locator('#solo').click()
    for (const frame of [a, s]) await frame.getByText('等待开始', { exact: true }).waitFor()
    await a.locator('#pause').click()
    await a.getByText('暂停', { exact: true }).waitFor()
    await a.locator('#KeyJ').focus()
    if (id === 'edge') await p1.keyboard.down('KeyD')
    await p1.keyboard.down('KeyJ')
    await delay(800)
    if (id === 'edge') await p1.keyboard.up('KeyD')
    await Promise.all([
      screen.evaluate(() => {
        stream = []
      }),
      p2.evaluate(() => {
        stream = []
      }),
      p1.evaluate(() => {
        sent = []
      }),
    ])
    // Count board paints per refresh, not RAF callbacks or raw message arrivals.
    const start = performance.now()
    const up = phoneWire.up,
      down = stageWire.down
    phoneWire.kbps = kbps
    await Promise.all([stats(a), stats(s)])
    await delay(5000)
    const [phone, stage, ship, recv, idle] = await Promise.all([
      collect(a),
      collect(s),
      p1.evaluate(() => sent),
      screen.evaluate(() => stream),
      p2.evaluate(() => stream),
    ])
    const duration = (performance.now() - start) / 1000
    phoneWire.kbps = 0
    const per = (n) => Math.round((n / duration) * 10) / 10
    const summary = ({ frames, ticks }) => ({
      draws: per(frames.length),
      raf: per(ticks),
      p95gap: pct(
        frames.slice(1).map((t, i) => t - frames[i]),
        0.95,
      ),
    })
    const map = new Map(ship.map(([t, k]) => [k, t]))
    assert(recv.length > 0 && phone.frames.length > 0 && stage.frames.length > 0)
    console.log(
      id,
      JSON.stringify({
        phone: summary(phone),
        screen: summary(stage),
        packets: per(recv.length),
        ...(kbps && { uplinkKbps: kbps, behindMs: Math.max(0, ship.at(-1)[1] - recv.at(-1)[2]) }),
        phoneUp: per(phoneWire.up - up),
        screenDown: per(stageWire.down - down),
        bytes: per(recv.reduce((n, a) => n + a[1], 0)),
        p95bytes: pct(
          recv.map((a) => a[1]),
          0.95,
        ),
        idle: per(idle.reduce((n, a) => n + a[1], 0)),
        wsP95: pct(
          recv.filter((a) => map.has(a[2])).map((a) => a[0] - map.get(a[2])),
          0.95,
        ),
      }),
    )
    await p1.keyboard.up('KeyJ')
    await a.locator('#finish').click()
    await screen.waitForSelector('#result')
    await admin.locator('#standby').click()
  }
}
