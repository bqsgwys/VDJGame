// Render the static grid once at the actual board resolution.
export function field(cols, rows) {
  const layer = document.createElement('canvas')
  layer.width = 768
  layer.height = 768 * rows / cols
  const g = layer.getContext('2d')
  g.scale(768 / cols, 768 / cols)
  const bg = g.createLinearGradient(0, 0, cols, rows)
  bg.addColorStop(0, '#113874')
  bg.addColorStop(.54, '#0a2051')
  bg.addColorStop(1, '#153478')
  g.fillStyle = bg
  g.fillRect(0, 0, cols, rows)
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    g.fillStyle = (x + y) % 2 ? '#8ebdff0f' : '#080d381c'
    g.fillRect(x, y, 1, 1)
    g.fillStyle = '#95e6ff40'
    g.fillRect(x - .035, y - .035, .07, .07)
  }
  return ctx => ctx.drawImage(layer, 0, 0, cols, rows)
}

export function sparkles(g, x, y, p, radius) {
  g.save()
  g.translate(x, y)
  g.globalAlpha = 1 - p
  for (let i = 0; i < 12; i++) {
    g.rotate(Math.PI / 6)
    g.fillStyle = i % 2 ? '#fff' : '#ffe94c'
    const d = radius * (.28 + p * (i % 2 ? .55 : .9)), r = .22 * (1 - p)
    g.beginPath()
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI / 4, k = j % 2 ? r * .35 : r
      g.lineTo(d + Math.cos(a) * k, Math.sin(a) * k)
    }
    g.fill()
  }
  g.restore()
}
