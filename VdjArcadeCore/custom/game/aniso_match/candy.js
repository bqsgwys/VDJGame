const icons = ['★', '♥', '◆', '✿', '⚡', '●'],
  colors = ['#ffb727', '#fa4861', '#23caff', '#ca77ff', '#26dfa2', '#ff779d']
export function candyBase(i, size = 80) {
  const image = document.createElement('canvas')
  image.width = image.height = size
  const g = image.getContext('2d')
  g.scale(size / 80, size / 80)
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
  return image
}

// Keep a symbol for each color in case its artwork fails to load.
function symbolTile(i, size) {
  const image = candyBase(i, size)
  const symbol = icons[i]
  const g = image.getContext('2d')
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = 'bold 50px "Segoe UI Symbol",sans-serif'
  g.fillStyle = '#1126504f'
  g.fillText(symbol + '︎', 40, 46)
  g.fillStyle = 'white'
  g.fillText(symbol + '︎', 40, 42)
  return image
}
export const pieces = icons.map((_, i) => symbolTile(i, 80))

async function loadArt(name) {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.src = new URL('./assets/' + name + '.png', import.meta.url).href
  try {
    await image.decode()
    return image
  } catch {
    return null
  }
}

// A yellow tile is a bonus in Snake and Blocks, but ordinary in Match.
// Bake the marker into the tile so the NEXT preview shows it too.
function drawGoldStar(g) {
  g.beginPath()
  for (let i = 0; i < 10; i++) {
    const angle = i * Math.PI / 5
    const r = i % 2 ? 8.5 : 18
    g.lineTo(60 + Math.sin(angle) * r, 60 - Math.cos(angle) * r)
  }
  g.closePath()
  g.lineJoin = 'round'
  g.strokeStyle = 'white'
  g.lineWidth = 7
  g.stroke()
  g.strokeStyle = '#932e08'
  g.lineWidth = 4
  g.stroke()
  g.fillStyle = '#fff32c'
  g.fill()
}

export async function matchPieces(size = 80, { goldStar = false } = {}) {
  const [sheet, kita, octopus] = await Promise.all(['characters', 'kita', 'octopus'].map(loadArt))
  // Color order is shared with the engine and the special candy backgrounds.
  return [
    [sheet, 632, 34, 589, 588],   // yellow plush
    [kita],                       // red
    [octopus],                    // blue
    [sheet, 17, 52, 610, 564],    // purple elf
    [sheet, 639, 655, 590, 553],  // green chicken
    [sheet, 16, 694, 611, 512]    // pink pig
  ].map(([image, x = 0, y = 0, width, height], color) => {
    if (!image) return size === 80 ? pieces[color] : symbolTile(color, size)
    const w = width ?? image.naturalWidth
    const h = height ?? image.naturalHeight
    const tile = candyBase(color, size)
    const g = tile.getContext('2d')
    const k = 64 / Math.max(w, h)
    g.imageSmoothingQuality = 'high'
    g.drawImage(image, x, y, w, h, 40 - w * k / 2, 40 - h * k / 2, w * k, h * k)
    if (goldStar && color === 0) drawGoldStar(g)
    return tile
  })
}
