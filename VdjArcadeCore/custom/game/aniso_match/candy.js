const icons = ['★', '♥', '◆', '✿', '⚡', '●'],
  colors = ['#ffb727', '#fa4861', '#23caff', '#ca77ff', '#26dfa2', '#ff779d']
export const pieces = icons.map((symbol, i) => {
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
