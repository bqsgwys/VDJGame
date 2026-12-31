import { image, surface } from '../aniso_match/drive.js'

// Load the original art once before preparing the sprite canvases.
export async function create(board) {
  const [atlas, city, inbetweens, foeImage, runImage, portrait] = await Promise.all(
    ['atlas', 'harbor', 'inbetweens', 'enemies', 'run', 'portrait'].map((name) =>
      image(name === 'harbor' ? '../aniso_match/assets/harbor.png' : './assets/' + name + '.png'),
    ),
  )
  const sprites = []

  const cv = board,
    g = cv.getContext('2d', { alpha: false }),
    S = Math.sin,
    C = Math.cos,
    pi = Math.PI,
    tau = 2 * pi,
    ink = '#09132c',
    white = '#ffffff',
    aqua = '#42edff',
    gold = '#ffcb30'
  const colors = [aqua, '#c05aff', '#52aaff', '#24ffcb', '#ffbf28', '#ff86da']
  let m = 0,
    t = 0
  const clamp = (v) => Math.min(1, Math.max(0, v)),
    mix = (a, b, u) => a + (b - a) * u,
    smooth = (u) => u * u * (3 - 2 * u),
    duration = () => [2.34, 2.94, 2.68, 2.2, 3.12, 5.05][m]
  const floor = 625
  // Source cell, support midpoint, sole line, fist socket
  const joints = [
    [150, 297, 226, 124],
    [466, 295, 444, 179],
    [750, 296, 897, 123],
    [1060, 295, 1215, 226],
    [160, 610, 102, 355],
    [466, 610, 465, 332],
    [774, 606, 891, 431],
    [1081, 609, 1134, 599],
    [151, 922, 221, 833],
    [466, 914, 534, 725],
    [766, 842, 792, 643],
    [1090, 883, 1176, 868],
    [136, 1233, 206, 1142],
    [478, 1236, 410, 1087],
    [744, 1230, 916, 1090],
    [1096, 1233, 1162, 1108],
  ]
  joints.push(
    ...[
      [157, 303, 187, 180],
      [469, 302, 465, 110],
      [789, 302, 837, 57],
      [1098, 302, 1180, 52],
      [150, 608, 257, 470],
      [459, 607, 578, 522],
      [785, 608, 844, 556],
      [1099, 607, 1120, 499],
      [160, 923, 215, 741],
      [480, 861, 528, 659],
      [782, 909, 902, 752],
      [1087, 892, 1174, 817],
      [135, 1234, 100, 1120],
      [472, 1234, 403, 1086],
      [744, 1234, 901, 1091],
      [1106, 1235, 1144, 1104],
    ],
  )
  function prep() {
    for (let j = 0; j < 32; j++) {
      const tile = document.createElement('canvas')
      tile.width = tile.height = 314
      const a = tile.getContext('2d'),
        sx = Math.round((j % 4) * 313.5),
        sy = Math.round(((j >> 2) % 4) * 313.5)
      a.drawImage(j < 16 ? atlas : inbetweens, -sx, -sy)
      const pixels = a.getImageData(0, 0, 314, 314),
        d = pixels.data
      for (let k = 3; k < d.length; k += 4) d[k] = 255 * clamp((d[k] - 164) / 44)
      a.putImageData(pixels, 0, 0)
      const [u, v, h, k] = joints[j]
      sprites.push({ tile, dx: sx - u, dy: sy - v, h: h - u, k: k - v })
    }
  }
  function rect(x, y, w, h, c) {
    g.fillStyle = c
    g.fillRect(x, y, w, h)
  }
  function stroke(pts, c, w, blur = 0) {
    g.save()
    g.beginPath()
    for (let p of pts) g.lineTo(...p)
    g.strokeStyle = c
    g.lineWidth = w
    if (blur) {
      let a = g.globalAlpha
      g.globalAlpha = a * 0.14
      g.lineWidth = w + blur * 0.86
      g.stroke()
      g.globalAlpha = a * 0.26
      g.lineWidth = w + blur * 0.39
      g.stroke()
      g.globalAlpha = a
      g.lineWidth = w
    }
    g.stroke()
    g.restore()
  }
  function poly(pts, c) {
    g.fillStyle = c
    g.beginPath()
    for (let p of pts) g.lineTo(...p)
    g.closePath()
    g.fill()
  }
  function oval(x, y, r, h, c) {
    g.fillStyle = c
    g.beginPath()
    g.ellipse(x, y, r, h, 0, 0, tau)
    g.fill()
  }
  function text(v, x, y, size, c, align = 'left') {
    g.fillStyle = c
    g.font = 'italic 900 ' + size + 'px "Segoe UI","Microsoft Yahei",sans-serif'
    g.textAlign = align
    g.fillText(v, x, y)
  }
  function flare(x, y, r, c) {
    let a = g.createRadialGradient(x, y, 0, x, y, r)
    a.addColorStop(0, c)
    a.addColorStop(1, c.slice(0, 7) + '00')
    rect(x - r, y - r, r * 2, r * 2, a)
  }
  function neon(x, y, u, v, time = t) {
    if (m !== 5) return colors[m]
    let grad = g.createLinearGradient(x, y, u, v)
    for (let i = 0; i <= 12; i++)
      grad.addColorStop(i / 12, 'hsl(' + ((i * 30 + time * 234) % 360) + ' 100% 65%)')
    return grad
  }
  const seq = [
    [
      [0, 0, 434, 0, -0.5],
      [0.16, 0, 434, 0, -0.58],
      [0.205, 16, 434, 0, -0.81],
      [0.265, 1, 434, 0, -1.42],
      [0.32, 17, 434, 0, -1.79],
      [0.382, 4, 435, 0, -2.23],
      [0.432, 5, 439, 0, -2.02],
      [0.472, 18, 451, 0, -1.55],
      [0.497, 19, 462, 0, -1.13],
      [0.53, 6, 487, 0, -0.69],
      [0.561, 2, 507, 0, 0.08],
      [0.65, 2, 507, 0, 0.15],
      [0.69, 20, 518, 0, 0.2],
      [0.75, 21, 535, 0, 0.31],
      [0.82, 3, 538, 0, 0.35],
      [0.905, 21, 536, 0, 0.42],
      [0.947, 30, 547, 0, 0.33],
      [0.98, 14, 563, 0, 0.16],
      [1.015, 14, 567, 0, -0.42],
      [1.05, 6, 584, 0, -0.93],
      [1.17, 6, 584, 0, -1.08],
      [1.23, 19, 594, 0, -1.54],
      [1.29, 18, 601, 0, -1.99],
      [1.35, 5, 601, 0, -2.33],
      [1.42, 4, 601, 0, -2.58],
      [1.485, 17, 601, 0, -2.06],
      [1.56, 1, 603, 0, -1.24],
      [1.66, 16, 603, 0, -0.73],
      [1.79, 0, 603, 0, -0.43],
      [2.04, 0, 603, 0, -0.5],
    ],
    [
      [0, 0, 425, 0, -0.5],
      [0.19, 0, 425, 0, -0.67],
      [0.265, 16, 425, 0, -0.96],
      [0.36, 1, 425, 0, -1.8],
      [0.445, 17, 426, 0, -2.1],
      [0.55, 4, 429, 0, -2.5],
      [0.74, 5, 438, 0, -2.55],
      [1.04, 5, 438, 0, -2.72],
      [1.17, 5, 440, 0, -2.26],
      [1.24, 18, 450, 0, -1.38],
      [1.28, 19, 475, 0, -0.96],
      [1.313, 6, 505, 0, -0.52],
      [1.358, 6, 518, 0, 0.08],
      [1.392, 20, 535, 0, 0.25],
      [1.434, 21, 546, 0, 0.38],
      [1.5, 3, 547, 0, 0.285],
      [1.542, 22, 572, 0, 0.2],
      [1.598, 7, 589, 0, 0.036],
      [1.865, 7, 589, 0, 0.025],
      [1.96, 22, 589, 0, 0.2],
      [2.06, 8, 595, 0, 0.29],
      [2.17, 12, 595, 0, 0.12],
      [2.26, 23, 596, 0, -0.1],
      [2.37, 16, 601, 0, -0.38],
      [2.475, 0, 601, 0, -0.55],
      [2.7, 0, 601, 0, -0.5],
    ],
    [
      [0, 0, 366, 0, -0.5],
      [0.17, 0, 366, 0, -0.3],
      [0.24, 16, 366, 0, -0.11],
      [0.295, 23, 381, 0, 0.01],
      [0.35, 12, 387, 0, 0.15],
      [0.426, 8, 392, 0, 0.32],
      [0.508, 23, 399, 31, 0.14],
      [0.562, 9, 416, 90, -0.17],
      [0.682, 24, 459, 166, -0.48],
      [0.758, 25, 487, 204, -1.2],
      [0.863, 10, 532, 242, -2.77],
      [0.982, 10, 584, 253, -2.52],
      [1.052, 25, 611, 247, -1.83],
      [1.104, 25, 630, 235, -1.25],
      [1.137, 26, 642, 215, -0.69],
      [1.2, 11, 668, 185, -0.08],
      [1.243, 11, 685, 155, 0.26],
      [1.304, 11, 706, 120, 0.42],
      [1.36, 27, 724, 86, 0.27],
      [1.424, 22, 737, 20, 0.15],
      [1.45, 7, 739, 0, 0.015],
      [1.625, 7, 739, 0, 0.04],
      [1.703, 22, 739, 0, 0.21],
      [1.78, 8, 744, 0, 0.23],
      [1.87, 12, 745, 0, 0.14],
      [1.951, 23, 747, 0, -0.16],
      [2.05, 16, 750, 0, -0.34],
      [2.15, 0, 750, 0, -0.59],
      [2.41, 0, 750, 0, -0.5],
    ],
    [
      [0, 0, 346, 0, -0.5],
      [0.18, 0, 346, 0, -0.33],
      [0.24, 16, 347, 0, -0.39],
      [0.3, 1, 353, 0, -1.63],
      [0.362, 23, 364, 0, -2.67],
      [0.45, 28, 381, 0, -3.21],
      [0.514, 29, 398, 5, -3.3],
      [0.565, 13, 446, 19, -3.34],
      [0.66, 13, 642, 31, -3.23],
      [0.749, 13, 826, 17, -3.18],
      [0.81, 29, 894, 8, -3.32],
      [0.873, 28, 921, 0, -3.45],
      [0.957, 12, 932, 0, -3.51],
      [1.047, 8, 937, 0, -3.32],
      [1.137, 23, 941, 0, -2.83],
      [1.227, 1, 943, 0, -1.92],
      [1.345, 16, 943, 0, -0.87],
      [1.47, 0, 943, 0, -0.44],
      [1.81, 0, 943, 0, -0.5],
    ],
    [
      [0, 0, 310, 0, -0.5],
      [0.17, 0, 310, 0, -0.38],
      [0.225, 16, 310, 0, -0.84],
      [0.304, 1, 315, 0, -2.07],
      [0.387, 1, 315, 0, -3.32],
      [0.497, 23, 323, 0, -3.41],
      [0.654, 12, 337, 0, -3.33],
      [0.935, 12, 337, 0, -3.33],
      [0.983, 28, 348, 0, -3.16],
      [1.03, 13, 371, 6, -3.18],
      [1.066, 29, 455, 8, -2.1],
      [1.094, 30, 547, 6, -0.47],
      [1.12, 14, 627, 5, -0.15],
      [1.19, 14, 808, 0, -0.08],
      [1.41, 14, 808, 0, -0.07],
      [1.529, 30, 819, 0, 0.07],
      [1.61, 21, 835, 0, 0.24],
      [1.719, 20, 856, 0, 0.17],
      [1.807, 23, 879, 0, -0.44],
      [1.884, 16, 879, 0, -1.27],
      [1.987, 1, 879, 0, -2.61],
      [2.096, 31, 876, 0, -3.38],
      [2.18, 15, 876, 0, -3.38],
      [2.42, 15, 876, 0, -3.38],
      [2.505, 31, 876, 0, -3.25],
      [2.617, 16, 876, 0, -1.64],
      [2.72, 0, 876, 0, -0.67],
      [2.932, 0, 876, 0, -0.5],
    ],
    [
      [0, 0, 376, 0, -0.5],
      [0.162, 16, 376, 0, -0.96],
      [0.261, 1, 380, 0, -1.58],
      [0.345, 17, 380, 0, -2.15],
      [0.431, 4, 381, 0, -2.6],
      [0.567, 5, 390, 0, -1.9],
      [0.68, 5, 390, 0, -1.62],
      [0.92, 5, 390, 0, -1.59],
      [0.97, 18, 394, 0, -1.17],
      [1.015, 19, 412, 0, -0.74],
      [1.056, 6, 451, 0, -0.31],
      [1.12, 30, 568, 0, -0.19],
      [1.19, 14, 697, 0, -0.14],
      [1.31, 3, 786, 0, 0.17],
      [1.369, 28, 847, 3, 2.08],
      [1.41, 13, 861, 24, 3.13],
      [1.455, 29, 818, 48, -2.85, -1],
      [1.49, 30, 751, 59, -0.59, -1],
      [1.57, 14, 547, 70, -0.11, -1],
      [1.631, 8, 435, 90, 0.22, -1],
      [1.684, 24, 423, 136, -0.65],
      [1.736, 25, 440, 197, -1.7],
      [1.8, 10, 478, 217, -2.78],
      [1.845, 25, 539, 206, -1.81],
      [1.891, 26, 630, 174, -0.12],
      [1.94, 11, 713, 136, 0.42],
      [2.016, 27, 825, 48, 0.32],
      [2.06, 7, 859, 0, 0.02],
      [2.129, 8, 890, 0, 0.16, -1],
      [2.211, 30, 796, 0, 0.05, -1],
      [2.3, 14, 560, 0, -0.25, -1],
      [2.405, 6, 402, 0, -1.04, -1],
      [2.48, 18, 394, 0, -1.85, -1],
      [2.54, 5, 408, 0, -2.18],
      [2.593, 19, 437, 0, -1.23],
      [2.64, 6, 506, 0, -0.5],
      [2.69, 30, 586, 0, -0.15],
      [2.73, 14, 674, 0, -0.06],
      [2.82, 14, 851, 0, -0.06],
      [3.012, 30, 868, 0, 0.1],
      [3.102, 21, 881, 0, 0.24],
      [3.172, 20, 896, 0, 0.06],
      [3.261, 23, 910, 0, -0.44],
      [3.347, 16, 921, 0, -1.28],
      [3.45, 1, 921, 0, -2.66],
      [3.527, 31, 917, 0, -3.38],
      [3.69, 15, 917, 0, -3.38],
      [4.18, 15, 917, 0, -3.38],
      [4.28, 31, 917, 0, -3.28],
      [4.42, 16, 917, 0, -1.49],
      [4.555, 0, 917, 0, -0.68],
      [4.843, 0, 917, 0, -0.5],
    ],
  ]

  // Monotone Hermite: preserve a planted foot at stops, maintain velocity through a passing pose.
  function track(q, i, u, id) {
    const a = q[i],
      b = q[i + 1]
    if (!b) return a[id]
    const v = clamp((u - a[0]) / (b[0] - a[0])),
      dt = b[0] - a[0]
    function slope(j) {
      if (j <= 0 || j >= q.length - 1) return 0
      let l = q[j - 1],
        k = q[j],
        r = q[j + 1],
        A = (k[id] - l[id]) / (k[0] - l[0]),
        B = (r[id] - k[id]) / (r[0] - k[0])
      return A * B <= 0 ? 0 : (2 * A * B) / (A + B)
    }
    return mix(a[id], b[id], smooth(v)) + dt * v * (1 - v) * ((1 - v) * slope(i) - v * slope(i + 1))
  }
  function pose(u) {
    let q = seq[m],
      i = 0
    while (i < q.length - 1 && u >= q[i + 1][0]) i++
    let a = q[i],
      b = q[i + 1] || a,
      x = track(q, i, u, 2),
      h = track(q, i, u, 3),
      z = track(q, i, u, 4),
      j = a[1]
    if (m === 2 && u >= 0.48 && u <= 1.45) h = 253 * (1 - ((u - 0.965) / 0.485) ** 2)
    if (m === 2 && u < 0.48) h = 0
    if ((a[5] || 1) !== (b[5] || 1)) z = a[4]
    if (j === 0) z += 0.025 * S(7 * u) * S(pi * clamp(u / duration()))
    return { x, y: floor - h, z, j, flip: a[5] || 1, h, since: u - a[0], until: b[0] - u }
  }

  function drawSprite(snap) {
    const { j, z, u = t } = snap,
      s = sprites[j]
    g.save()
    g.drawImage(s.tile, s.dx, s.dy)
    if (j === 15) {
      g.save()
      g.translate(5, -139)
      g.rotate(-0.25)
      stroke(
        [
          [-190, 0],
          [24, 0],
        ],
        ink,
        16,
      )
      stroke(
        [
          [-190, 0],
          [24, 0],
        ],
        '#354264',
        11,
      )
      stroke(
        [
          [-186, 2],
          [-8, 2],
        ],
        neon(-180, 0, -8, 0, u),
        2,
      )
      for (let x of [-185, -99, -25]) rect(x, -7, 6, 15, gold)
      rect(0, -13, 5, 26, gold)
      g.restore()
    }
    if (j !== 15) {
      g.translate(s.h, s.k)
      g.rotate(z)
      const projected =
        1 -
        0.3 *
          smooth(clamp((Math.abs(z) - 1.18) / 0.38)) *
          smooth(clamp((2.8 - Math.abs(z)) / 0.54)) *
          clamp((210 + s.k * -1 - 332) / 132)
      g.scale(projected, 1)
      const c = neon(25, 0, 244, 0, u),
        light = (m === 4 || m === 5) && [1, 12, 23, 31].includes(j) && z < -2.8
      stroke(
        [
          [-36, 0],
          [21, 0],
        ],
        ink,
        14,
      )
      stroke(
        [
          [-36, 0],
          [21, 0],
        ],
        '#53649b',
        7,
      )
      for (let l = -32; l < 18; l += 8)
        stroke(
          [
            [l, -4],
            [l + 3, 4],
          ],
          ink,
          3,
        )
      poly(
        [
          [21, -12],
          [244, -12],
          [219, 10],
          [21, 10],
        ],
        '#020512',
      )
      stroke(
        [
          [21, -12],
          [244, -12],
        ],
        '#899cce',
        2,
      )
      if (!light) {
        g.save()
        g.globalAlpha *= 0.52
        stroke(
          [
            [22, 8],
            [219, 8],
            [243, -12],
          ],
          c,
          10,
          15,
        )
        g.restore()
        stroke(
          [
            [22, 8],
            [219, 8],
            [243, -12],
          ],
          c,
          6,
        )
        stroke(
          [
            [22, 8],
            [219, 8],
            [243, -12],
          ],
          white,
          1.6,
        )
      } else {
        stroke(
          [
            [28, 2],
            [224, 2],
          ],
          '#5687ac',
          2,
        )
      }
      poly(
        [
          [10, -21],
          [28, -12],
          [33, 1],
          [26, 14],
          [11, 20],
          [17, 0],
        ],
        gold,
      )
      stroke(
        [
          [23, -8],
          [23, 8],
        ],
        aqua,
        6,
      )
      stroke(
        [
          [15, 0],
          [31, 0],
        ],
        aqua,
        6,
      )
      g.scale(1 / projected, 1)
      g.rotate(-z)
      g.beginPath()
      g.arc(0, 0, j === 5 || j === 10 ? 15 : 10, 0, tau)
      g.clip()
      g.drawImage(s.tile, s.dx - s.h, s.dy - s.k)
    }
    g.restore()
  }
  function arc(cx, cy, rx, ry, a, b, h, phase) {
    if (phase < 0 || phase > 1) return
    let e = 1 - (1 - clamp(phase * 1.7)) ** 2,
      s = phase ** 1.6 * 0.998
    const point = (k, w) => {
      let q = mix(a, b, k)
      return [cx + C(q) * (rx - w), cy + S(q) * (ry - w)]
    }
    let top = [],
      bot = []
    for (let i = 0; i <= 50; i++) {
      let z = i / 50,
        k = mix(s, e, z)
      top.push(point(k, 0))
      bot.unshift(point(k, h * S(pi * z) ** 0.8 * (1 - phase)))
    }
    let col = neon(cx - rx, cy - ry, cx + rx, cy + ry)
    g.save()
    g.globalCompositeOperation = 'lighter'
    g.globalAlpha = 0.54 * (1 - phase)
    poly(top.concat(bot), col)
    stroke(top, col, 12, 23)
    g.globalAlpha = 1 - phase * 0.95
    stroke(top, col, 7)
    stroke(top, white, 2.5)
    g.restore()
  }
  function slice(x, y, angle, len, v, c) {
    if (v < 0 || v > 1) return
    g.save()
    g.translate(x, y)
    g.rotate(angle)
    let col = c || neon(-len, 0, len, 0),
      a = len * clamp(v * 6),
      b = len * clamp(v * 10)
    g.globalAlpha = 1 - v
    g.globalCompositeOperation = 'lighter'
    stroke(
      [
        [-a, 0],
        [b, 0],
      ],
      col,
      7,
      14,
    )
    poly(
      [
        [-a, 0],
        [0, -14 * (1 - v)],
        [b, 0],
        [0, 14 * (1 - v)],
      ],
      col,
    )
    stroke(
      [
        [-a, 0],
        [b, 0],
      ],
      white,
      2,
    )
    g.restore()
  }
  const shades = ['#43faff', '#c95cff', '#65b9ff', '#51ffdc', '#ffd138', '#ff73b5']
  const enemiesArt = [],
    runner = []
  function cut(img, x, y, w, h) {
    const b = document.createElement('canvas')
    b.width = w
    b.height = h
    let c = b.getContext('2d')
    c.drawImage(img, -x, -y)
    const d = c.getImageData(0, 0, w, h)
    for (let i = 3; i < d.data.length; i += 4) d.data[i] = clamp((d.data[i] - 100) / 104) * 255
    c.putImageData(d, 0, 0)
    return b
  }
  function assets() {
    prep()
    for (let i = 0; i < 12; i++)
      runner.push(cut(runImage, (i % 4) * 384, Math.round(((i >> 2) * 1024) / 3), 384, 340))
    for (let box of [
      [15, 65, 338, 281],
      [473, 0, 268, 346],
      [741, 91, 505, 255],
      [0, 450, 409, 268],
      [423, 416, 388, 341],
      [832, 362, 420, 397],
      [0, 778, 385, 414],
      [403, 771, 362, 420],
      [739, 865, 515, 325],
    ])
      enemiesArt.push(cut(foeImage, ...box))
  }
  const ground = 589,
    limit = (v, l, h) => Math.max(l, Math.min(h, v)),
    abs = Math.abs,
    sign = Math.sign
  const layout = [
    ['00', '010', '0100'],
    ['20', '0110', '2010', '0210'],
    ['1200', '220', '01210', '21020', '3'],
  ]
  // Each link ends at the exact pose that opens the next one.
  // [time, sprite, blade angle, elevation]. The tail plays only if the player stops.
  const comboCuts = [
    {
      name: '斜斩',
      hit: 0.108,
      link: 0.175,
      travel: 54,
      range: 228,
      damage: 24,
      frames: [
        [0, 0, -0.48, 0],
        [0.022, 16, -0.82, 0],
        [0.042, 17, -1.73, 0],
        [0.064, 18, -1.95, 0],
        [0.084, 19, -1.02, 0],
        [0.104, 2, -0.16, 0],
        [0.134, 20, 0.19, 0],
        [0.16, 21, 0.42, 0],
        [0.214, 21, 0.42, 0],
        [0.238, 20, 0.13, 0],
        [0.26, 16, -0.22, 0],
        [0.29, 0, -0.48, 0],
      ],
    },
    {
      name: '反撩',
      hit: 0.091,
      link: 0.167,
      travel: 53,
      range: 240,
      damage: 28,
      frames: [
        [0, 21, 0.42, 0],
        [0.022, 3, 0.51, 0],
        [0.055, 3, 0.32, 0],
        [0.084, 30, 0.02, 0],
        [0.105, 6, -0.56, 0],
        [0.126, 19, -0.98, 0],
        [0.153, 18, -1.52, 0],
        [0.21, 18, -1.52, 0],
        [0.235, 17, -1.22, 0],
        [0.259, 16, -0.72, 0],
        [0.29, 0, -0.48, 0],
      ],
    },
    {
      name: '突刺',
      hit: 0.117,
      link: 0.2,
      travel: 104,
      range: 279,
      damage: 34,
      frames: [
        [0, 18, -1.52, 0],
        [0.021, 17, -1.16, 0],
        [0.046, 1, -0.38, 0],
        [0.071, 23, -0.12, 0],
        [0.092, 30, -0.08, 0],
        [0.109, 14, -0.045, 0],
        [0.163, 14, -0.03, 0],
        [0.18, 30, 0.09, 0],
        [0.196, 21, 0.23, 0],
        [0.24, 21, 0.23, 0],
        [0.27, 23, 0.01, 0],
        [0.295, 16, -0.35, 0],
        [0.32, 0, -0.48, 0],
      ],
    },
    {
      name: '腾空',
      hit: 0.133,
      link: 0.233,
      travel: 82,
      range: 249,
      damage: 31,
      frames: [
        [0, 21, 0.23, 0],
        [0.029, 22, 0.19, 0],
        [0.057, 8, 0.32, 0],
        [0.084, 12, 0.47, 0],
        [0.11, 9, 0.31, 16],
        [0.13, 26, -0.19, 42],
        [0.151, 24, -0.84, 71],
        [0.174, 25, -1.59, 95],
        [0.21, 10, -2.29, 113],
        [0.238, 10, -2.29, 113],
        [0.266, 25, -1.86, 98],
        [0.294, 24, -0.98, 65],
        [0.331, 9, -0.55, 17],
        [0.351, 8, -0.28, 0],
        [0.378, 23, -0.25, 0],
        [0.41, 0, -0.48, 0],
      ],
    },
    {
      name: '终斩',
      hit: 0.166,
      link: 0.525,
      travel: 126,
      range: 300,
      damage: 76,
      frames: [
        [0, 10, -2.29, 113],
        [0.045, 10, -2.65, 120],
        [0.074, 25, -2.2, 110],
        [0.102, 26, -1.15, 87],
        [0.13, 11, -0.32, 49],
        [0.15, 27, 0.22, 22],
        [0.165, 22, 0.27, 0],
        [0.183, 7, 0.02, 0],
        [0.284, 7, 0.02, 0],
        [0.31, 22, 0.09, 0],
        [0.339, 8, -0.21, 0],
        [0.37, 23, -1.04, 0],
        [0.403, 1, -2.47, 0],
        [0.432, 31, -3.37, 0],
        [0.456, 15, -3.37, 0],
        [0.49, 31, -3.28, 0],
        [0.524, 16, -1.18, 0],
        [0.55, 0, -0.48, 0],
      ],
    },
  ]
  for (const c of comboCuts) {
    const end = c.frames.at(-1)[0]
    c.spec = [0, end, c.link, [c.hit], c.travel, end]
  }
  function cutPose(a) {
    const q = a.cut.frames,
      u = a.age
    let i = 0
    while (i + 1 < q.length && u >= q[i + 1][0]) i++
    const p = { j: q[i][1], z: track(q, i, u, 2), h: track(q, i, u, 3) }
    if (a.entry) {
      const w = smooth(clamp(u / 0.092))
      p.z = mix(a.entry.z, p.z, w)
      p.h = mix(a.entry.h, p.h, w)
      if (u < 0.018) p.j = a.entry.j
      else if (a.index === 4 && a.entry.h < 35 && u < 0.074) p.j = u < 0.044 ? 17 : 5
    }
    return p
  }
  const timings = [
    // clip start, end, input lock, hits, travel, length
    null,
    null,
    null, // Ground light attacks use comboCuts.
    [0.35, 2.36, 0.54, [1.36], 92, 0.78],
    [0.76, 1.89, 0.22, [1.222], 63, 0.37],
    [0.31, 1.32, 0.132, [], 263, 0.235],
    [0.58, 2.255, 0.3, [1.11], 385, 0.54],
    [0.44, 4.1, 2.13, [1.17, 1.53, 1.91, 2.28, 2.72, 3.51], 0, 2.2],
    [0.84, 1.44, 0.21, [1.025], 89, 0.344],
    [0.86, 1.95, 0.27, [1.39], 131, 0.47],
  ]
  let H,
    E,
    B,
    V,
    trail,
    stage,
    wave,
    zoneX,
    arena,
    camera,
    clock,
    score,
    hitsNow,
    streak,
    best,
    kills,
    deaths,
    rankTimer,
    exitTime,
    elapsed,
    frozen,
    slow,
    shake,
    burst,
    stamp,
    stageAge,
    warning,
    tip,
    tipTime,
    auto = false
  const keys = new Set(),
    queue = []

  function note(s, life = 0.9) {
    tip = s
    tipTime = life
  }
  // 所有战斗回能统一减半，托管复活保留已有能量。
  function chargeUltimate(points) {
    H.energy = Math.min(100, H.energy + points * 0.5)
  }
  function reset() {
    keys.clear()
    clock = elapsed = score = kills = deaths = best = 0
    startZone(0)
  }
  function startZone(i) {
    stage = i
    wave = 0
    arena = 2020
    zoneX = i * 1850
    H = {
      x: 240,
      y: ground,
      dir: 1,
      hp: 100,
      energy: 30,
      v: 0,
      vx: 0,
      inv: 0,
      stun: 0,
      dash: 0,
      skill: 0,
      combo: 0,
      chain: 0,
      air: 0,
      act: null,
      run: 0,
      guard: 0,
      land: 0,
    }
    E = []
    B = []
    V = []
    trail = []
    queue.length = 0
    camera = 0
    streak = hitsNow = rankTimer = exitTime = frozen = slow = shake = burst = stageAge = warning = tipTime = 0
    stamp = 0
    spawn()
  }
  function spawn() {
    const types = layout[stage][wave]
    if (types === '3') warning = 1.7
    for (let j = 0; j < types.length; j++) {
      let k = +types[j],
        max = [86, 58, 201, 1860][k] + stage * 8,
        x =
          wave === 0
            ? ([792, 1120, 1360, 1520][j] ?? 1580)
            : limit(H.x + (j % 2 ? 1 : -1) * (430 + Math.floor(j / 2) * 300), 90, arena - 90)
      if (abs(x - H.x) < 290)
        x = limit(H.x + sign(H.x < arena / 2 ? 1 : -1) * (430 + j * 155), 86, arena - 86)
      E.push({
        k,
        x,
        y: ground - (k === 1 ? 164 : 0),
        hp: max,
        max,
        dir: x > H.x ? -1 : 1,
        state: 'walk',
        age: 0,
        cd: 0.45 + j * 0.27 + (k === 3 ? 1.5 : 0),
        hurt: 0,
        stun: 0,
        knock: 0,
        vy: 0,
        turn: 0,
        phase: 0,
        seed: j * 7.7 + wave,
      })
    }
  }
  function fx(kind, x, y, c, life = 0.36, a = 0, size = 1) {
    V.push({ kind, x, y, c, life, time: life, a, size })
  }
  function hurtEnemy(e, dmg, f, heavy = false) {
    if (e.hp <= 0) return
    if (e.k === 2 && !heavy && e.state !== 'walk') dmg = Math.ceil(dmg * 0.45)
    e.hp -= dmg
    e.hurt = 0.115
    hitsNow++
    best = Math.max(best, ++streak)
    rankTimer = 2.4
    if (H.act?.id !== 7) chargeUltimate(heavy ? 10 : 5)
    score += dmg * (1 + Math.min(4, Math.floor(streak / 8)))
    const armored = e.k === 3 || (e.k === 2 && e.state !== 'walk')
    if (!armored || (e.k === 2 && heavy)) {
      e.stun = heavy ? 0.32 : 0.13
      e.state = 'walk'
      e.age = 0
      e.cd = 0.16
      e.knock = f * (heavy ? 540 : 218)
      if (heavy && e.k === 0) e.vy = -430
    }
    const c = shades[H.act?.m ?? 0]
    const impact = H.act?.cut ? [0.56, -0.87, -0.05, -1.18, 0.99][H.act.index] : 0.65
    fx('hit', e.x, e.y - 65, c, 0.23, f * impact, heavy ? 1.5 : 1)
    fx(String(dmg), e.x, e.y - 126, c, 0.5)
    if (e.hp <= 0) {
      kills++
      score += e.k === 3 ? 9000 : 400
      fx('break', e.x, e.y - 72, c, 0.61)
      if (e.k === 3) slow = 0.38
      if (kills % 4 === 0 && H.hp < 100) {
        let heal = Math.min(12, 100 - H.hp)
        H.hp += heal
        fx('+' + heal, H.x, H.y - 175, '#3bffc1', 0.59)
      }
    }
  }
  function danger(x, y, damage) {
    if (abs(H.x - x) > 54 || abs(H.y - 74 - y) > 73) return false
    if (H.act?.id === 5 && H.act.age < 0.22 && !H.act.perfect) {
      H.act.perfect = true
      slow = 0.31
      H.guard = 1.05
      chargeUltimate(16)
      H.skill = 0
      fx('ring', H.x, H.y - 75, shades[3], 0.39)
      note('完美闪避  /  反击强化')
    }
    if (H.inv > 0 || H.act?.id === 7) return true
    H.hp = Math.max(0, H.hp - damage)
    H.stun = 0.19
    H.inv = 0.76
    H.vx = -H.dir * 206
    H.act = null
    H.chain = 0
    streak = 0
    shake = 9
    frozen = 0.06
    burst = 0.24
    fx('hit', H.x, H.y - 74, '#ff3666')
    if (!H.hp) {
      deaths++
      H.hp = 100
      H.inv = 2.1
      note('重新接入  /  REBOOT')
      fx('ring', H.x, H.y - 60, aqua, 0.65)
    }
    return true
  }
  function shot(e, angle, speed, grounded = false) {
    let x = e.x,
      y = e.y - (grounded ? 22 : e.k === 1 ? 0 : 100)
    B.push({
      x,
      y,
      dx: C(angle) * speed,
      dy: S(angle) * speed,
      life: 4,
      c: e.k === 3 ? '#ff52f9' : '#ff3657',
      grounded,
    })
  }
  function state(e, n) {
    e.state = n
    e.age = 0
  }
  function ai(e, d) {
    e.age += d
    e.hurt -= d
    e.cd -= d
    e.stun -= d
    e.x = limit(e.x + e.knock * d, 66, arena - 66)
    e.knock *= Math.exp(-9 * d)
    const boss = e.k === 3,
      gun = e.k === 1,
      heavy = e.k === 2
    if (gun) e.y = ground - 147 + S(clock * 3 + e.seed) * 42
    else {
      e.vy += 1950 * d
      e.y = Math.min(ground, e.y + e.vy * d)
      if (e.y === ground) e.vy = 0
    }
    if (e.stun > 0) return
    let dx = H.x - e.x,
      dist = abs(dx)
    if (!boss && !gun && e.y < ground - 6) return
    if (boss && e.hp < e.max * 0.5 && !e.phase) {
      e.phase = 1
      state(e, 'charge')
      e.type = 2
      e.wind = 0.86
      e.dir = sign(dx) || 1
      note('月蚀  /  第二阶段', 1.45)
      fx('ring', e.x, e.y - 95, '#ff45dd', 0.69)
    }
    if (e.state === 'walk') {
      e.dir = sign(dx) || e.dir
      if (dist < (gun ? 700 : boss ? 480 : heavy ? 176 : 148) && e.cd <= 0) {
        state(e, 'charge')
        e.type = boss
          ? (e.phase ? [0, 1, 2, 0, 2, 1] : [0, 1, 0, 2])[e.turn++ % (e.phase ? 6 : 4)]
          : gun
            ? 1
            : heavy
              ? 2
              : 0
        e.aim = Math.atan2(H.y - 73 - e.y + (gun ? 0 : 100), dx)
        e.wind = boss ? (e.phase ? 0.32 : 0.51) + e.type * 0.09 : heavy ? 0.72 : gun ? 0.53 : 0.43
        return
      }
      let speed = gun ? 140 : boss ? 260 : heavy ? 128 : 215
      let move = dist > (gun ? 395 : heavy ? 126 : boss ? 195 : 92) ? 1 : gun && dist < 260 ? -1 : 0
      e.x = limit(e.x + e.dir * speed * move * d, 62, arena - 62)
      e.walk = move
    } else if (e.state === 'charge' && e.age >= e.wind) {
      state(e, 'strike')
      e.struck = false
      e.ox = e.x
      if (e.type === 1) {
        let num = boss ? (e.phase ? 4 : 3) : 1
        for (let j = -num; j <= num; j++) shot(e, e.aim + j * (boss ? 0.18 : 0.125), boss ? 452 : 346)
      } else if (e.type === 2) {
        for (let a of [0, pi]) shot(e, a, boss ? 510 : 345, true)
        shake = 6
        fx('ring', e.x, e.y - 14, heavy ? '#ff9f35' : '#ce74ff', 0.46)
      }
    } else if (e.state === 'strike') {
      if (e.type === 0)
        e.x = limit(e.ox + e.dir * (boss ? 415 : 88) * smooth(clamp(e.age / 0.182)), 56, arena - 56)
      let rel = (H.x - e.x) * e.dir
      if (
        e.type !== 1 &&
        !e.struck &&
        e.age < 0.215 &&
        rel > (e.type === 2 ? -145 : -52) &&
        rel < (boss ? 192 : 143) &&
        H.y > ground - (boss ? 145 : 101)
      )
        e.struck = danger(H.x, H.y - 60, boss ? 19 : heavy ? 16 : 10)
      if (e.age > 0.34) {
        state(e, 'walk')
        e.cd = boss ? (e.phase ? 0.21 : 0.47) : gun ? 1.22 : heavy ? 1.02 : 0.67
      }
    }
  }
  function target() {
    let best = null,
      d = Infinity
    for (const e of E) {
      let r = abs(e.x - H.x)
      if (e.hp > 0 && r < d) {
        best = e
        d = r
      }
    }
    return best
  }
  function begin(id, dir) {
    H.vx = 0
    const q = target()
    if (dir) H.dir = dir
    else if (q && id !== 5) H.dir = sign(q.x - H.x) || H.dir
    const index = id === 0 ? (H.chain > 0 ? H.combo : 0) : -1,
      cut = comboCuts[index]
    const spec = cut ? cut.spec : timings[id]
    const previous = H.act
    let len = spec[4]
    if (id === 6 && q) len = limit(abs(q.x - H.x) + 93, 210, 450)
    if ((id < 5 || id >= 8) && q) len = limit(abs(q.x - H.x) - 101, 0, len)
    const a = (H.act = {
      id,
      cut,
      index,
      originTime: clock,
      m: [0, 0, 0, 1, 2, 3, 4, 5, 1, 1][id],
      age: 0,
      dur: spec[5],
      spec,
      passed: 0,
      dir: H.dir,
      len,
      origin: H.x,
      focus: q?.x ?? H.x,
      next: 0,
    })
    if (cut) {
      // When the next press comes late, start from the actual recovery pose.
      if (index > 0 && (!previous?.cut || previous.age > previous.cut.link + 0.008)) {
        const pose = previous?.cut ? cutPose(previous) : { j: 0, z: -0.48, h: 0 }
        a.entry = pose
      }
      H.combo = (index + 1) % comboCuts.length
      H.chain = H.combo ? cut.link + 0.35 : 0
    } else H.chain = H.combo = 0
    if (id === 9) {
      a.height = ground - H.y
      a.drop = 0.085 + a.height / 1780
      a.dur = a.drop + 0.205
      H.v = 0
    }
    if (id === 5) {
      H.inv = 0.276
      H.dash = 0.42
      H.v = 0
    }
    if (id === 6) {
      H.skill = 3.6
      H.inv = 0.48
    }
    if (id === 7) {
      H.energy = 0
      H.inv = 2.42
      H.air = 0
      H.y = ground
      H.v = 0
      tipTime = 0
    }

    if (id === 4 && H.airHits++ === 0) H.v = Math.min(-75, H.v * 0.32)
  }
  function execute(cmd, dir) {
    const a = H.act
    if (H.stun > 0 || a?.id === 7) return false
    if (cmd === 'dash' && H.dash <= 0 && a?.id !== 5) {
      if (a?.cut && a.index >= 3) {
        const lift = cutPose(a).h
        if (lift > 5) {
          H.y -= lift
          H.air = 1
          H.airHits = 0
        }
      }
      begin(5, dir)
      return true
    }
    if (a && a.age < (a.id === 9 ? a.drop + 0.104 : a.spec[2])) return false
    if (cmd === 'jump' && H.air < 2) {
      H.act = null
      H.combo = H.chain = 0
      H.v = -920
      H.air++
      H.airHits = 0
      H.land = 0
      fx('dust', H.x, H.y, aqua, 0.23)
      return true
    }
    if (cmd === 'light') {
      begin(H.air ? 4 : 0, dir)
      return true
    }
    if (cmd === 'heavy' || cmd === 'rise') {
      begin(H.air ? 9 : cmd === 'rise' ? 8 : 3, dir)
      return true
    }
    if (cmd === 'skill' && H.skill <= 0) {
      begin(6, dir)
      return true
    }
    if (cmd === 'ult' && H.energy >= 100 && E.length) {
      begin(7, 0)
      return true
    }
    return false
  }
  function restoreAction(a) {
    if (a && !a.spec) {
      a.cut = comboCuts[a.index]
      a.spec = a.cut?.spec ?? timings[a.id]
    }
  }
  // The stage can sample the authored pose on a private copy. All hit
  // checks, input queues and transitions remain in the phone's advance().
  function actionPose(hero, width) {
    const a = hero.act
    const [start, end] = a.spec,
      p = clamp(a.age / a.dur)
    let u = mix(start, end, p)
    if (a.id === 3) {
      // Extend the raised guard and planted finish, keeping the downswing quick.
      const wind = 0.09 * clamp((a.age - 0.115) / 0.185)
      const settle = 0.074 * clamp((a.age - 0.475) / 0.15)
      a.swing = clamp((a.age - wind - settle) / 0.616)
      u = mix(start, end, a.swing)
    }
    if (a.id === 9) {
      // A near-ground dive can round to the 85 ms windup on the wire.
      // At that exact instant the hero has landed, even for a zero-length fall.
      const fall = a.age >= a.drop ? 1 : a.age <= 0.085 ? 0 : (a.age - 0.085) / (a.drop - 0.085)
      hero.y = ground - a.height * (1 - fall)
      u = a.age < a.drop ? mix(start, 1.389, a.age / a.drop) : mix(1.39, end, (a.age - a.drop) / 0.205)
      if (fall === 1) {
        hero.air = 0
        hero.v = 0
      }
    }
    a.u = u
    let step = smooth(clamp(p * (a.id === 5 ? 1.18 : 1.6)))
    if (a.id === 3) step = smooth(clamp(a.swing * 1.6))
    if (a.cut) step = smooth(clamp((a.age - a.cut.hit * 0.42) / (a.cut.hit * 0.78)))
    if (a.id === 9) step = smooth(clamp(a.age / a.drop))
    if (a.id === 6) step = smooth(clamp((p - 0.19) * 2.8))
    if (a.id === 7) {
      m = 5
      const dx = pose(u).x - 376
      hero.x = limit(a.focus + (dx - 287) * a.dir * 0.7, 58, width - 58)
    } else hero.x = limit(a.origin + step * a.len * a.dir, 55, width - 55)
    return step
  }
  function advance(a, d) {
    a.age += d
    const step = actionPose(H, arena)
    const hitlist = a.spec[3],
      u = a.u
    const big = a.id === 7,
      wide = a.id === 6
    if ((wide && step > 0 && step < 1) || big) B = B.filter((b) => !big && abs(b.x - H.x) > 170)
    if (a.next < hitlist.length && u >= hitlist[a.next]) {
      const num = a.next++
      let count = 0
      for (let e of E) {
        let dx = (e.x - H.x) * a.dir,
          dy = abs(e.y - (e.k === 1 ? 0 : 74) - (H.y - 85))
        let reachable = big
          ? abs(e.x - H.x) < 1120
          : wide
            ? abs(e.x - (a.origin + H.x) / 2) < a.len * 0.5 + 218
            : dx >= -64 &&
              dx < (a.cut?.range ?? [0, 0, 0, 286, 248, 0, 0, 0, 218, 280][a.id]) + (e.k === 3 ? 48 : 0) &&
              dy < (a.id === 9 ? 500 : a.id === 3 || a.index >= 3 ? 216 : 148)
        if (!reachable) continue
        let heavy = a.index === 4 || [3, 6, 7, 8, 9].includes(a.id)
        let dmg = big ? (num === 5 ? 119 : 33) : (a.cut?.damage ?? [0, 0, 0, 115, 43, 0, 89, 0, 56, 88][a.id])
        if ((a.id === 9 || a.index === 4) && e.k !== 1) {
          e.y = ground
          e.vy = 0
        }
        hurtEnemy(e, Math.round(dmg * (H.guard > 0 ? 1.65 : 1)), a.dir, heavy)
        count++
        if (e.k === 0 || e.k === 2) {
          if (a.index === 3 && e.stun > 0) {
            e.vy = -475
            e.stun = 0.44
            e.knock = 78 * a.dir
          }
          if (a.index === 4) {
            e.knock = 960 * a.dir
            e.stun = 0.46
            e.vy = -230
          }
          if (a.id === 8) {
            e.vy = -930
            e.stun = 0.93
            e.knock = 110 * a.dir
          }
          if (a.id === 4 && e.y < ground - 20) {
            e.vy = -100
            e.stun = 0.44
            e.knock = 55 * a.dir
          }
          if (a.id === 9) {
            e.vy = 0
            e.stun = 0.44
          }
        }
      }
      if (a.id === 8) {
        H.v = -1045
        H.air = 1
        H.airHits = 0
        fx('dust', H.x, ground, shades[1], 0.26)
      }
      if (a.id === 9) {
        fx('ring', H.x + 115 * a.dir, ground, shades[1], 0.34, 0, 1.45)
        fx('dust', H.x + 118 * a.dir, ground, shades[1], 0.41, 0, 1.6)
        shake = 9
      }
      if (count) {
        shake = big && num === 5 ? 15 : a.id === 3 ? 10 : a.cut ? [3, 4, 5, 5, 12][a.index] : 5
        frozen = big
          ? 0.035
          : a.id === 3
            ? 0.066
            : a.cut
              ? [0.023, 0.023, 0.032, 0.035, 0.072][a.index]
              : 0.029
        H.guard = 0
      }
      if (a.index === 4) {
        const x = H.x + 136 * a.dir
        fx('dust', x, ground, aqua, 0.38, 0, 1.7)
        fx('ring', x, ground, aqua, 0.34, 0, 1.26)
      }
      if (big && num === 5) {
        shake = 16
        frozen = 0.085
        fx('ring', a.focus, ground - 92, white, 0.47, 0, 1.7)
      }
      if (a.id === 3) fx('ring', H.x + 151 * a.dir, ground, shades[1], 0.34, 0, 1.3)
    }
    if (a.age >= a.dur) H.act = null
  }
  function pilot() {
    let q = target()
    if (!q) return [1, '']
    const dist = abs(q.x - H.x),
      dir = sign(q.x - H.x)
    let threat =
      E.some(
        (e) => e.state === 'charge' && e.wind - e.age < 0.13 && abs(e.x - H.x) < (e.k === 3 ? 476 : 184),
      ) || B.some((b) => abs(b.x - H.x) < 63 && b.dx * (H.x - b.x) > 0)
    if (threat && H.dash <= 0) return [dir, 'dash']
    if (H.chain > 0 && H.combo >= 2 && dist < 231) return [dir, 'light']
    if (H.energy >= 100 && dist < 485) return [dir, 'ult']
    if (H.skill <= 0 && dist < 590 && dist > 162) return [dir, 'skill']
    if (H.air && H.act?.id === 4 && q.y < ground - 40 && q.k !== 1) return [dir, 'heavy']
    if (dist > 218) return [dir, '']
    if (!H.air && q.k === 2 && q.hp > 130 && dist < 188) return [dir, 'rise']
    if (q.k === 2 && q.state === 'charge') return [dir, 'heavy']
    if (q.k === 1 && !H.air && dist < 174) return [dir, 'jump']
    return [dir, 'light']
  }
  function tick(dt) {
    elapsed += dt
    if (frozen > 0) {
      frozen -= dt
      return
    }
    slow -= dt
    const d = dt * (slow > 0 ? 0.43 : 1)
    clock += d
    stageAge += d
    warning -= d
    tipTime -= d
    shake = Math.max(0, shake - d * 48)
    burst -= d
    for (const k of ['inv', 'guard', 'dash', 'skill', 'chain', 'land', 'stun']) H[k] -= d
    rankTimer -= d
    if (rankTimer < 0) streak = 0
    let dir = Number(keys.has('KeyD')) - Number(keys.has('KeyA'))
    if (auto) {
      let [v, q] = pilot()
      dir = v
      if (q) execute(q, dir)
    } else {
      while (queue.length && queue[0].expires < clock) queue.shift()
      if (queue.length) {
        if (execute(queue[0].cmd, dir)) queue.shift()
      } else if (keys.has('KeyJ')) {
        const enemy = target()
        if (!dir || (enemy && abs(enemy.x - H.x) < 227 && dir * (enemy.x - H.x) > -48)) execute('light', dir)
      }
    }
    if (H.act) advance(H.act, d)
    else if (H.stun > 0) {
      H.x += H.vx * d
    } else {
      if (dir) {
        H.dir = dir
        H.run += d * 15
      }
      H.vx = dir * 485
      H.x += d * H.vx
    }
    H.x = limit(H.x, 55, arena - 55)
    if (H.act?.id !== 7 && H.act?.id !== 5 && H.act?.id !== 9) {
      H.v += d * 2570
      H.y += H.v * d
      if (H.y < 216) {
        H.y = 216
        H.v = Math.max(H.v, 0)
      }
      if (H.y >= ground) {
        if (H.air) {
          H.land = 0.09
          fx('dust', H.x, ground, white, 0.22)
        }
        H.y = ground
        H.v = H.air = 0
      }
    }
    let act = H.act
    if (
      act?.id === 7 ||
      act?.id === 6 ||
      act?.id === 5 ||
      H.guard > 0 ||
      (act?.cut && act.index >= 2 && act.age < act.cut.hit + 0.036)
    ) {
      if (clock - stamp > 0.03) {
        trail.push({ p: stance(), age: 0 })
        stamp = clock
      }
    }
    for (const e of E) if (e.hp > 0 && act?.id !== 7) ai(e, d)
    E = E.filter((e) => e.hp > 0)
    for (let i = 0; i < E.length; i++)
      for (let j = 0; j < i; j++) {
        const a = E[i],
          b = E[j]
        if ((a.k === 1) !== (b.k === 1) || a.state !== 'walk' || b.state !== 'walk') continue
        const dx = b.x - a.x,
          push = (a.k === 2 || b.k === 2 ? 121 : 88) - abs(dx)
        if (push > 0) {
          let r = (sign(dx) || 1) * push * Math.min(0.5, d * 8)
          a.x = limit(a.x - r, 58, arena - 58)
          b.x = limit(b.x + r, 58, arena - 58)
        }
      }
    for (let b of B) {
      b.x += b.dx * d
      b.y += b.dy * d
      b.life -= d
      if (danger(b.x, b.y, 10)) b.life = 0
    }
    B = B.filter((b) => b.life > 0 && b.y < ground + 10 && b.y > -50)
    for (let v of V) v.time -= d
    V = V.filter((v) => v.time > 0)
    for (let v of trail) v.age += d
    trail = trail.filter((v) => v.age < 0.18)
    if (!E.length && act?.id !== 7) {
      B.length = 0
      exitTime += d
      if (exitTime > 0.65 && wave + 1 < layout[stage].length) {
        wave++
        exitTime = 0
        spawn()
      } else if (wave + 1 === layout[stage].length) {
        if (exitTime > 1.05) {
          startZone((stage + 1) % layout.length)
        }
      }
    }
    let center = H.x + H.dir * 108
    if (E.length) center = mix(H.x, target().x, 0.36)
    camera = mix(camera, limit(center - 625, 0, arena - 1280), 1 - Math.exp(-d * 7))
  }
  function stance() {
    const a = H.act,
      s = { x: H.x, y: H.y, flip: H.dir, j: 0, z: -0.48 + 0.045 * S(clock * 4), m: 0, u: 0 }
    if (a) {
      let u = a.u ?? a.spec[0]
      m = a.m
      let p = a.cut ? cutPose(a) : pose(u)
      if (a.cut) s.y -= p.h
      if (a.id === 7) {
        s.y -= p.h * 0.6
        s.flip *= p.flip
      }
      if (a.id === 4 && u >= 1.4 && H.air) p = { j: 27, z: 0.29 }
      return { ...s, m: a.m, j: p.j, z: p.z, u }
    }
    if (H.stun > 0) s.j = 40
    else if (H.air) {
      s.j = H.v < 0 ? 9 : 27
      s.z = H.v < 0 ? -0.78 : 0.29
    } else if (H.land > 0) s.j = 12
    else if (abs(H.vx) > 0) {
      s.j = 32 + (Math.floor(H.run) % 8)
    }
    return s
  }
  function paintHero(s, opacity = 1, scale = 0.606) {
    m = s.m
    t = s.u
    g.save()
    g.translate(s.x, s.y)
    g.scale(s.flip * scale, scale)
    g.globalAlpha *= opacity
    if (s.j >= 32) {
      let k = s.j - 32
      g.drawImage(runner[k], -220, -316)
      if (k < 8) {
        g.save()
        g.translate(-12, -122)
        g.rotate(2.87 + S(H.run * 0.8) * 0.08)
        rect(0, -10, 209, 18, ink)
        rect(12, -8, 193, 4, '#315398')
        rect(0, 4, 209, 3, aqua)
        rect(187, -9, 7, 18, gold)
        g.restore()
      }
    } else drawSprite(s)
    g.restore()
  }
  function enemyDraw(e) {
    g.save()
    g.translate(Math.floor(e.x), Math.floor(e.y))
    g.scale(-e.dir, 1)
    let k = e.k,
      charge = e.state === 'charge',
      attack = e.state === 'strike',
      step = e.state === 'walk' && e.walk ? S(clock * 17 + e.seed) : 0
    let id = [0, 3, 4, 6][k] + (k === 1 ? 0 : charge ? 1 : attack && k !== 2 ? 2 : 0)
    const sp = enemiesArt[id],
      size = [0.55, 0.356, 0.61, 0.635][k],
      w = sp.width * size,
      h = sp.height * size
    let c = k === 3 ? '#ec64ff' : k === 2 ? '#ff9d36' : '#ff4868',
      sx = [0.53, 0.53, 0.69, 0.46, 0.5, 0.56, 0.46, 0.48, 0.64][id]
    if (e.state === 'walk' && e.stun <= 0) g.rotate(0.036 * step)
    if (k !== 1 && e.y < ground - 10) g.rotate(-0.27)
    if (e.hurt > 0) g.rotate(0.08)
    let base = k === 1 ? h * 0.5 : -abs(step) * 6
    g.drawImage(sp, -w * sx, base - h, w, h)
    if (e.hurt > 0.038) {
      g.save()
      g.globalCompositeOperation = 'lighter'
      g.globalAlpha = 0.6
      g.drawImage(sp, -w * sx, base - h, w, h)
      g.restore()
    }
    if (charge) {
      const f = clamp(e.age / e.wind),
        x = k === 1 ? -37 : 0,
        y = k === 1 ? 0 : -h + 12
      flare(x, y, 27 + 23 * f, c + 'cc')
      g.strokeStyle = c
      g.lineWidth = 4
      g.beginPath()
      g.arc(x, y, 25 - 10 * f, 0, tau * f)
      g.stroke()
      text('!', x, y + 7, 21, white, 'center')
      g.save()
      g.globalAlpha = 0.2 + 0.28 * f
      if (e.type === 1) {
        let by = k === 1 ? 0 : -100
        stroke(
          [
            [0, by],
            [C(e.aim) * -e.dir * 960, by + S(e.aim) * 960],
          ],
          c,
          2,
        )
      } else if (e.type === 0) {
        let range = k === 3 ? 589 : 224
        rect(-range, -10, range, 10, c)
        rect(-range, -150, range * f, 3, c)
      } else {
        rect(-350, -10, 700, 10, c)
      }
      g.restore()
    }
    if (attack && e.type === 0) {
      m = k === 3 ? 1 : 0
      g.save()
      g.scale(-1, 1)
      arc(0, -90, k === 3 ? 211 : 152, 108, -2, 0.65, 61, e.age / 0.34)
      g.restore()
    }
    g.restore()
    if (k !== 3 && e.hp < e.max) {
      rect(e.x - 33, e.y + 8, 66, 6, ink)
      rect(e.x - 32, e.y + 9, (64 * e.hp) / e.max, 4, c)
    }
  }
  function sparks(v) {
    const a = 1 - v.time / v.life,
      n = v.kind === 'break' ? 27 : 13
    g.save()
    g.globalAlpha = 1 - a * a
    if (v.kind === 'ring') {
      g.strokeStyle = v.c
      g.lineWidth = 5
      g.beginPath()
      g.ellipse(v.x, v.y, 9 + a * 175 * v.size, 7 + a * (v.y > 540 ? 29 : 169), 0, 0, tau)
      g.stroke()
    } else if (!isNaN(+v.kind)) {
      text(v.kind, v.x + 25 * a, v.y - 47 * a, 23, v.c, 'center')
    } else {
      if (v.kind === 'hit') {
        flare(v.x, v.y, 67 * (1 - a), v.c + 'b5')
        slice(v.x, v.y, v.a, 65 * v.size, 0.24 + 0.76 * a, v.c)
      }
      for (let j = 0; j < n; j++) {
        let q = j * 2.41,
          r = (24 + ((j * 37) % 115)) * a * v.size
        let x = v.x + C(q) * r,
          y = v.y + S(q) * r - 55 * a + 60 * a * a
        if (y > ground + 6) continue
        if (v.kind === 'break') {
          rect(x, y, 6, 7, j % 2 ? ink : v.c)
        } else
          stroke(
            [
              [x, y],
              [x + C(q) * 13, y + S(q) * 12],
            ],
            j % 3 ? v.c : white,
            2,
          )
      }
    }
    g.restore()
  }
  function slash(a) {
    if (!a) return
    const u = a.age / a.dur,
      j = a.id
    m = a.m
    t = a.u || 0
    g.save()
    g.translate(H.x, H.y)
    g.scale(a.dir, 1)
    if (a.cut) {
      const n = a.index,
        v = a.age - a.cut.hit
      if (n === 0) arc(12, -84, 215, 137, -1.96, 0.62, 50, (v + 0.061) / 0.158)
      if (n === 1) arc(13, -67, 231, 158, 0.4, -1.95, 56, (v + 0.045) / 0.155)
      if (n === 2) {
        g.globalAlpha = 0.73
        slice(191, -91, -0.052, 102, (v + 0.036) / 0.14, aqua)
        if (v > -0.03 && v < 0.08) {
          g.globalAlpha = (0.72 * (0.08 - v)) / 0.11
          stroke(
            [
              [61, -99],
              [212, -107],
            ],
            aqua,
            2,
          )
          stroke(
            [
              [121, -75],
              [255, -82],
            ],
            white,
            2,
          )
        }
      }
      if (n === 3) {
        arc(-7, -102, 232, 220, 0.39, -2.53, 70, (v + 0.052) / 0.203)
        arc(4, -89, 206, 202, 0.35, -2.06, 18, (v + 0.036) / 0.183)
      }
      if (n === 4) {
        arc(11, -62, 274, 259, -2.68, 0.24, 97, (v + 0.106) / 0.28)
        arc(11, -62, 232, 241, -2.67, 0.19, 25, (v + 0.078) / 0.262)
        if (v >= 0 && v < 0.205) {
          slice(145, -10, 0, 195, v / 0.205, aqua)
          slice(138, -67, 0.88, 164, v / 0.173, aqua)
          flare(137, -16, 120 * (1 - v / 0.205), '#65f8ffb5')
        }
      }
    }
    if (j === 3) {
      arc(34, -59, 218, 202, -2.68, 0.42, 86, (a.swing - 0.33) * 1.91)
      if (a.swing < 0.41) flare(0, -164, 54 + 36 * clamp(a.swing / 0.33), shades[1] + 'a0')
    }
    if (j === 8) arc(19, -72, 205, 175, 0.68, -2.52, 71, (u - 0.085) * 1.4)
    if (j === 9) {
      arc(17, -66, 215, 184, -2.51, 0.48, 86, (a.age - a.drop + 0.12) * 3.1)
      if (a.age < a.drop) slice(60, -116, 1.27, 176, clamp(a.age / a.drop), shades[1])
    }
    if (j === 4) arc(4, -85, 209, 143, -2.66, 0.94, 73, (u - 0.18) * 1.41)
    if (j === 5) for (let i = 0; i < 9; i++) rect(-190 + i * 11, -40 - i * 7, 88, 1, aqua)
    if (j === 6) slice(((a.origin - H.x) * a.dir) / 2, -78, -0.043, 341, (u - 0.19) * 1.36, gold)
    g.restore()
  }
  const terrain = surface(1360, 766)
  function bake() {
    terrain.getContext('2d').drawImage(city, 0, 0, 1360, 766)
  }
  // Draw the two new panoramas once. Camera movement shifts the near rail separately.
  const layers = []
  function panorama(id) {
    const b = surface(1720, 580)
    const c = b.getContext('2d'),
      port = id === 1
    const box = (x, y, w, h, color) => {
      c.fillStyle = color
      c.fillRect(x, y, w, h)
    }
    const line = (x, y, u, v, w, color) => {
      c.strokeStyle = color
      c.lineWidth = w
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(u, v)
      c.stroke()
    }
    const disk = (x, y, r, color) => {
      c.fillStyle = color
      c.beginPath()
      c.arc(x, y, r, 0, Math.PI * 2)
      c.fill()
    }
    const poly = (color, ...p) => {
      c.fillStyle = color
      c.beginPath()
      for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1])
      c.closePath()
      c.fill()
    }
    const sky = c.createLinearGradient(0, 10, 0, 510)
    const colors = port
      ? ['#1a1d52', '#65376d', '#e06a73', '#ffb469']
      : ['#080f29', '#312354', '#90234d', '#f26164']
    colors.forEach((v, i) => sky.addColorStop([0, 0.43, 0.71, 1][i], v))
    box(0, 0, 1720, 580, sky)
    const sx = port ? 975 : 820,
      sy = port ? 358 : 379
    const halo = c.createRadialGradient(sx, sy, 20, sx, sy, 270)
    halo.addColorStop(0, port ? '#ffdb8add' : '#ff1538')
    halo.addColorStop(1, '#ff777700')
    box(sx - 270, sy - 270, 540, 540, halo)
    disk(sx, sy, port ? 108 : 79, port ? '#fff2bc' : '#ff9a83')
    if (!port) disk(sx - 5, sy - 6, 71, '#410d2b')
    for (let i = 0; i < 260; i++) {
      const x = ((i * 433) % 1830) - 120,
        y = (i * 121) % 412
      box(x, y, 8 + ((i * 97) % 195), 1 + (i % 4), i % 3 ? '#ffccbd28' : '#401a5c22')
      if (y < 260) box(x, y, 2, 2, '#fffad198')
    }
    const ink = '#101329'
    if (port) {
      for (let i = 0; i < 75; i++) {
        const x = i * 24,
          y = 370 + ((i * 47) % 90)
        box(x, y, 31, 490 - y, '#693352')
        box(x + 3, y - 12, 7, 12, '#693352')
        for (let j = 0; j < 7; j++) box(x + 6, y + 6 + j * 9, 12, 2, j % 3 ? '#a65060' : '#ff9b65')
      }
      for (const [x, y, k] of [
        [110, 185, 1],
        [634, 273, -1],
        [1300, 207, 1],
        [1630, 281, -1],
      ]) {
        c.save()
        c.translate(x, y)
        c.scale(k, 1)
        const steel = '#291b39'
        for (let i = -1; i <= 1; i += 2) {
          line(i * 10, 19, i * 87, 490 - y, 17, steel)
          line(0, -74, i * 114, 0, 3, steel)
        }
        line(0, -82, 0, 48, 10, steel)
        line(0, -74, 276, 0, 3, steel)
        box(-122, 0, 423, 7, steel)
        box(-122, 18, 423, 5, steel)
        for (let j = -120; j < 286; j += 20) line(j, 2, j + 16, 20, 4, steel)
        box(-122, 17, 64, 38, steel)
        box(18, 21, 54, 28, steel)
        box(27, 26, 36, 9, '#ffb14f')
        box(0, 91, 38, 5, steel)
        for (const d of [0, 36]) line(174 + d, 19, 174 + d, 122, 2, steel)
        box(145, 121, 97, 33, '#50213a')
        for (let j = 0; j < 10; j++) box(150 + j * 9, 124, 3, 26, '#79394a')
        disk(0, -83, 4, '#ff532b')
        disk(296, 2, 3, '#ffe188')
        c.restore()
      }
      box(0, 470, 1720, 110, '#392343')
      for (let j = 0; j < 720; j++)
        box((j * 521) % 1720, 471 + ((j * 31) % 90), 12 + (j % 39), 2, j % 3 ? '#ff956247' : '#eb60873d')
      for (let i = 0; i < 11; i++)
        for (let j = 0; j < [1, 2, 1, 0, 0, 1, 0, 2, 1, 0, 2][i]; j++) {
          let x = i * 169,
            y = 506 - j * 59
          box(x, y, 167, 57, j ? '#452546' : '#18203c')
          box(x, y, 166, 3, '#f37c66')
          for (let p = 6; p < 164; p += 9) box(x + p, y + 5, 3, 49, '#ffffff0e')
          box(x + 10, y + 10, 44, 14, '#b2786e')
        }
    } else {
      for (let k = 0; k < 3; k++)
        for (let x = 0; x < 1720; x += 3) {
          const y =
            337 +
            Math.max(0, 1 - Math.abs(x - sx) / 265) * 115 +
            64 * k +
            35 * S(x * 0.013 + k) +
            27 * S(x * 0.027) +
            7 * S(x * 0.107) +
            6 * S(x * 0.233)
          box(x, y, 3, 580 - y, ['#6c2046', '#421b41', '#22152e'][k])
        }
      for (const x of [262, 1370]) {
        box(x - 5, 140, 10, 340, ink)
        for (let i = 0; i < 5; i++) {
          let y = 180 + i * 61,
            w = 68 + i * 15
          box(x - w * 0.52, y, 1.04 * w, 70, '#30142b')
          for (let j = -3; j <= 3; j++) box(x + j * 13 - 3, y + 14, 6, 17, '#ff7b51')
          poly(
            ink,
            x - w,
            y - 7,
            x - w * 0.54,
            y - 9,
            x,
            y - 37,
            x + w * 0.54,
            y - 9,
            x + w,
            y - 7,
            x + w * 0.82,
            y + 6,
            x - w * 0.82,
            y + 6,
          )
          line(x - w, y - 8, x - w * 0.82, y + 4, 3, '#ff745c')
        }
      }
      for (const x of [30, 819, 1610]) {
        for (const k of [-1, 1]) {
          line(x + 166 * k, 248, x + 190 * k, 580, 33, '#661328')
          line(x + 155 * k, 248, x + 179 * k, 580, 5, '#ed4740')
          box(x + 181 * k - 29, 488, 58, 80, ink)
          line(x + 231 * k, 301, x + 231 * k, 348, 3, ink)
          const lx = x + 231 * k
          c.shadowColor = '#ff461d'
          c.shadowBlur = 22
          box(lx - 14, 345, 28, 47, '#ff6944')
          c.shadowBlur = 0
          box(lx - 7, 346, 8, 45, '#ffcb86')
          for (let i = 0; i < 6; i++) box(lx - 15, 345 + i * 9, 30, 2, '#611535')
          box(lx - 17, 341, 34, 6, ink)
          box(lx - 17, 391, 34, 6, ink)
        }
        box(x - 250, 289, 500, 15, '#86122b')
        box(x - 250, 289, 500, 3, '#ff5944')
        box(x - 265, 241, 530, 23, '#a81930')
        poly(ink, x - 305, 208, x - 190, 225, x + 190, 225, x + 305, 208, x + 272, 247, x - 272, 247)
        box(x - 26, 240, 52, 65, ink)
        box(x - 18, 249, 36, 47, '#b78a57')
        box(x - 15, 252, 30, 41, '#471636')
      }
    }
    return b
  }
  function field() {
    const offset = zoneX + camera
    if (!stage) g.drawImage(terrain, -39 - 32 * S(offset * 0.001), -17)
    else g.drawImage((layers[stage] ??= panorama(stage)), -Math.round(camera * 0.5), 0)
    const r = offset % 2560
    for (let j = -1; j <= 3; j++) {
      let l = 1280 * j - r
      if (l > 1300 || l < -1300) continue
      g.save()
      g.translate(Math.floor(l) + (j % 2 ? 1280 : 0), 0)
      g.scale(j % 2 ? -1 : 1, 1)
      g.drawImage(terrain, 0, 603, 1360, 163, 0, 558, 1281, 176)
      g.restore()
    }
    if (stage) {
      const light = stage === 1 ? '#ffae60' : '#ff4767'
      rect(0, 558, 1280, 162, stage === 1 ? '#c2502747' : '#bd133135')
      for (let y of [494, 528, 554]) {
        rect(0, y, 1280, 7, '#101329')
        rect(0, y, 1280, 2, light)
      }
      for (let x = -Math.round(camera * 0.81) % 194; x < 1300; x += 194) {
        rect(x, 486, 13, 73, '#0a1329')
        rect(x - 3, 485, 19, 5, light)
      }
      for (let i = 0; i < 56; i++) {
        let x = ((i * 187 + clock * (21 + (i % 31))) % 1320) - 20,
          y = 145 + ((i * 71 + clock * (26 + (i % 12))) % 429)
        rect(x, y, stage === 1 ? 2 : 5, 2 + (i % 3), i % 2 ? light : '#ffdab9')
      }
      return
    }
    for (let j = 0; j < 96; j++) {
      let x = ((j * 187 + 8300 - ((clock * 112) % 1320)) % 1320) - 20,
        y = ((j * 241 + clock * 715) % 760) - 20
      rect(x, y, 1, 11, '#a4ddff51')
    }
  }
  function bar(x, y, w, h, p, c) {
    rect(x, y, w, h, '#070e22e6')
    rect(x + 2, y + 2, (w - 4) * clamp(p), h - 4, c)
  }
  function hud() {
    const boss = E.find((e) => e.k === 3)
    g.save()
    const fade = g.createLinearGradient(0, 0, 0, 126)
    fade.addColorStop(0, '#020718df')
    fade.addColorStop(1, '#03092900')
    rect(0, 0, 1280, 126, fade)
    text('AE–01', 30, 35, 20, white)
    text('HP  ' + H.hp, 338, 35, 19, aqua, 'right')
    bar(27, 44, 316, 17, H.hp / 100, H.hp <= 28 ? '#ff5974' : aqua)
    bar(27, 64, 316, 10, H.energy / 100, H.energy === 100 ? gold : '#ab85ff')

    if (boss) {
      bar(424, 54, 432, 15, boss.hp / boss.max, '#f45786')
      text('月蚀武者   ' + (boss.phase ? 'II' : 'I'), 640, 92, 17, '#ffc4e1', 'center')
    }
    text(String(score).padStart(7, '0'), 1246, 43, 34, white, 'right')
    text(
      (auto ? 'AUTO     ' : '') +
        String(Math.floor(elapsed / 60)).padStart(2, '0') +
        ':' +
        ('0' + Math.floor(elapsed % 60)).slice(-2),
      1243,
      69,
      16,
      aqua,
      'right',
    )
    if (streak > 1) {
      text(streak + '  HIT', 1242, 121, 36, streak > 15 ? gold : aqua, 'right')
    }

    if (H.act?.id !== 7 && stageAge < 2.3 && !auto && tipTime <= 0 && stage < 3)
      text(
        [
          '按住 D 前进，靠近敌人后按住 J 五连斩',
          'S + K 挑飞　→　J 空中追斩　→　K 下劈',
          '看准红光按 L 闪避，接 U 拔刀反击',
        ][stage],
        640,
        110,
        20,
        white,
        'center',
      )
    if (H.act?.id !== 7 && tipTime > 0 && warning <= 0) text(tip, 640, boss ? 130 : 104, 20, gold, 'center')
    if (H.act?.id !== 7 && warning > 0) {
      rect(0, 0, 1280, 720, 'rgba(210,0,49,' + (0.12 + 0.09 * C(warning * 15)) + ')')
      g.globalAlpha = clamp(warning * 2)
      rect(0, 134, 1280, 66, '#510127bc')
      text('⚠   W A R N I N G     /     月 蚀 武 者', 640, 178, 34, '#ff798f', 'center')
    }

    g.restore()
    if (burst > 0) rect(0, 0, 1280, 720, 'rgba(255,33,88,' + burst * 0.63 + ')')
  }
  function draw() {
    const cinematic = H.act?.id === 7

    g.save()
    g.translate(shake * 0.6 * S(clock * 947), shake * 0.55 * C(clock * 629))
    field()

    if (H.act?.id === 7) rect(-15, -15, 1310, 750, '#05042095')
    g.translate(-Math.round(camera), 0)

    for (let e of E) {
      oval(e.x, ground, 50, 6, '#060c22bf')
      enemyDraw(e)
    }
    for (let b of B) {
      stroke(
        [
          [b.x, b.y],
          [b.x - b.dx * 0.048, b.y - b.dy * 0.048],
        ],
        b.c,
        6,
      )
      oval(b.x, b.y, 9, 9, b.c)
      oval(b.x, b.y, 5, 5, white)
    }
    const p = stance()
    oval(H.x, ground + 2, 65, 6, '#030716b0')
    g.save()
    g.translate(0, ground * 1.34)
    g.scale(1, -0.34)
    paintHero(p, 0.21)
    g.restore()
    for (let v of trail) paintHero(v.p, (1 - v.age / 0.18) * 0.27)
    paintHero(p, H.inv > 0 && !H.act && S(clock * 45) < 0 ? 0.55 : 1)
    slash(H.act)
    for (let v of V) sparks(v)
    g.restore()
    const clearing = !E.length && wave === layout[stage].length - 1
    const curtain = Math.max(clearing ? clamp((exitTime - 0.65) / 0.4) : 0, clamp(1 - stageAge / 0.42))
    if (curtain) {
      g.save()
      g.globalAlpha = curtain
      rect(0, 0, 1280, 720, '#070e26')
      g.restore()
    }
    hud()
    if (cinematic) overdrive(H.act)
  }
  const prism = ['#54faff', '#5280ff', '#b45cff', '#ff529f', '#ffc850', '#62ffd9']
  function spectrum(c, x, y, w, h) {
    const grad = c.createLinearGradient(x, y, w, h)
    prism.forEach((col, i) => grad.addColorStop(i / 5, col))
    return grad
  }
  function shape(c, col, ...points) {
    c.fillStyle = col
    c.beginPath()
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
    c.closePath()
    c.fill()
  }
  function beam(c, x, y, angle, len, width, col) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    const fill = col || spectrum(c, -540, 0, 540, 0)
    const alpha = c.globalAlpha
    for (const [size, opacity] of [
      [3, 0.09],
      [1.7, 0.21],
      [1, 0.86],
      [0.28, 1],
    ]) {
      const b = width * size
      c.globalAlpha = alpha * opacity
      shape(
        c,
        size < 1 ? white : fill,
        -len,
        0,
        -len * 0.22,
        -b,
        0,
        -b * 1.3,
        len * 0.25,
        -b,
        len,
        0,
        len * 0.18,
        b,
        0,
        b * 1.3,
        -len * 0.28,
        b,
      )
    }
    c.restore()
  }
  function cutIn(c, age) {
    const show = smooth(clamp(age / 0.09)),
      exit = smooth(clamp((age - 0.34) / 0.14)),
      vis = show * (1 - exit)
    if (vis <= 0) return
    c.save()
    c.globalAlpha = vis
    c.fillStyle = '#010420b5'
    c.fillRect(0, 0, 1280, 720)
    c.translate(0, 332)
    c.transform(1, -0.095, 0, 1, 0, 0)
    const hh = 213 * vis
    c.fillStyle = spectrum(c, 0, 0, 1280, 0)
    c.fillRect(0, -hh - 6, 1280, hh * 2 + 12)
    c.beginPath()
    c.rect(0, -hh, 1280, hh * 2)
    c.clip()
    const band = c.createLinearGradient(0, 0, 1240, 0)
    band.addColorStop(0, '#061a52')
    band.addColorStop(0.27, '#19589a')
    band.addColorStop(0.54, '#4b138f')
    band.addColorStop(0.78, '#100734')
    band.addColorStop(1, '#130e43')
    c.fillStyle = band
    c.fillRect(0, -220, 1280, 440)
    for (let i = 0; i < 74; i++) {
      const px = ((i * 223 + age * (550 + (i % 6) * 510)) % 1700) - 360,
        py = ((i * 121) % 448) - 224
      c.fillStyle = i % 3 ? '#69ddff59' : '#ff93f975'
      c.fillRect(px, py, 41 + ((i * 57) % 336), i % 4 === 1 ? 4 : 1)
    }
    c.save()
    c.transform(1, 0.095, 0, 1, 0, 0)
    // Draw from the original transparent character sheet, retaining its pixel edges.
    let w = 1410 + age * 220,
      face = 403 + age * 156 - 430 * (1 - show) + 430 * exit
    if (portrait.naturalWidth) {
      c.imageSmoothingEnabled = false
      c.drawImage(portrait, face - w * 0.66, -w * 0.26 - 72, w, w)
    }
    c.restore()
    shape(c, '#070527d9', 735, -220, 1320, -220, 1320, 220, 510, 220)
    shape(c, '#42faff', 735, -220, 744, -220, 513, 220, 510, 220)
    c.save()
    c.translate(914 + 440 * (1 - show) - 330 * exit, 17)
    c.transform(1, 0, -0.17, 1, 0, 0)
    c.textAlign = 'center'
    c.font = '900 125px "Microsoft YaHei",sans-serif'
    c.fillStyle = '#a91493'
    c.fillText('虹光裂界', -4, 43)
    c.fillStyle = '#0d7bdc'
    c.fillText('虹光裂界', 4, 35)
    c.fillStyle = white
    c.fillText('虹光裂界', 0, 37)
    c.font = '900 28px "Segoe UI",sans-serif'
    c.fillStyle = aqua
    c.fillText('O V E R D R I V E', 32, -88)
    c.fillStyle = spectrum(c, -237, 0, 249, 0)
    c.fillRect(-232, 69, 476, 7)
    for (let i = 0; i < 6; i++) {
      c.fillStyle = prism[5 - i]
      c.fillRect(220 - i * 17, 85, 11, 13)
    }
    c.restore()
    c.restore()
  }
  const fracture = document.createElement('canvas')
  fracture.width = 1280
  fracture.height = 720
  let lastFracture
  function splitFrame(c, x, y, p, a) {
    // The wedges sample this frame's actual battlefield. No screen readback.
    if (lastFracture !== a.originTime) {
      fracture.getContext('2d').drawImage(cv, 0, 0)
      lastFracture = a.originTime
    }
    const d = 1 - (1 - p) ** 3
    c.save()
    c.globalAlpha = 0.9 * (1 - smooth(p))

    c.fillStyle = '#170739'
    c.fillRect(0, 0, 1280, 720)
    for (let i = 0; i < 12; i++) {
      const a = (i * tau) / 12 + 0.11 + 0.1 * S(i * 8),
        b = ((i + 1) * tau) / 12 + 0.11 + 0.1 * S((i + 1) * 8)
      const r = (a + b) * 0.5,
        dx = C(r) * d * (31 + 19 * (i % 3)),
        dy = S(r) * d * (27 + 13 * (i % 4))
      c.save()
      c.translate(x + dx, y + dy)
      c.rotate((i % 2 ? 1 : -1) * 0.038 * d)
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(C(a) * 1600, S(a) * 1600)
      c.lineTo(C(b) * 1600, S(b) * 1600)
      c.closePath()
      c.clip()
      c.drawImage(fracture, -x, -y)
      c.strokeStyle = prism[i % 6]
      c.lineWidth = 4
      c.stroke()
      c.restore()
    }
    c.restore()
  }
  function overdrive(a) {
    const c = g

    const age = a.age,
      hits = a.spec[3],
      u = a.u,
      finish = hits[5]
    const x = limit(a.focus - Math.round(camera), 48, 1232),
      y = 489
    const tail = clamp((u - finish) / (a.spec[1] - finish))
    const visible = smooth(clamp(age / 0.08)) * (1 - smooth(tail))
    const pull = clamp((u - 2.78) / 0.73)
    c.save()

    const rim = c.createRadialGradient(640, 395, 204, 640, 390, 764)
    rim.addColorStop(0, '#05081900')
    rim.addColorStop(0.77, '#24145d69')
    rim.addColorStop(1, '#5610aff2')
    c.globalAlpha = visible
    c.fillStyle = rim
    c.fillRect(0, 0, 1280, 720)
    if (u >= finish) splitFrame(c, x, y, tail, a)
    c.globalAlpha = visible
    const border = spectrum(c, 0, 0, 1280, 0)
    c.fillStyle = border
    c.fillRect(0, 0, 1280, 4)
    c.fillRect(0, 716, 1280, 4)
    c.globalCompositeOperation = 'lighter'
    // The ring contracts between the fifth impact and the final draw.
    if (u < finish) {
      const radius = 130 + 224 * (1 - pull)
      c.save()
      c.translate(x, y)
      c.rotate(age * 1.8 + pull * 0.9)
      c.globalAlpha = visible * (0.46 + pull * 0.45)
      for (let i = 0; i < 12; i++) {
        c.strokeStyle = prism[i % 6]
        c.lineWidth = i % 2 ? 1.3 : 3
        c.beginPath()
        c.arc(0, 0, radius + (i % 2 ? 17 : 0), (i * pi) / 6, (i * pi) / 6 + 0.405)
        c.stroke()
      }
      for (let i = 0; i < 60; i++) {
        c.rotate(pi / 30)
        c.fillStyle = prism[Math.floor(i / 10)]
        c.fillRect(radius + 6, -1, i % 5 ? 5 : 20, 2)
      }
      c.restore()
    }
    // Comet streaks flow inwards, then burst out from the point of impact.
    for (let i = 0; i < 72; i++) {
      const angle = i * 2.39996,
        dx = C(angle),
        dy = S(angle),
        z = ((i * 37) % 73) / 73
      const radius =
        tail > 0
          ? 75 + tail * (410 + 1060 * z)
          : 125 + ((z + 3 - age * (0.54 + z * 0.57)) % 1) * 1060 * (1 - 0.67 * pull)
      const length = tail > 0 ? 16 + z * 160 : 10 + z * 95 + 55 * pull
      const px = x + dx * radius,
        py = y + dy * radius
      c.globalAlpha = visible * (u < finish ? 0.18 + 0.37 * pull : 0.81)
      shape(
        c,
        prism[i % 6],
        px - dy * 2,
        py + dx * 2,
        px + dx * length,
        py + dy * length,
        px + dy * 2,
        py - dx * 2,
      )
    }
    const angles = [-0.29, 0.66, -1.18, 0.18, -0.68, 1.03]
    for (let i = 0; i < 5; i++) {
      const since = u - hits[i]
      if (since < -0.075 || since > 0.74) continue
      const f = clamp((since + 0.075) / 0.815)
      c.globalAlpha = visible * (1 - f) ** 1.7
      beam(c, x, y, angles[i] * a.dir, 1520 * clamp((since + 0.075) / 0.078), 13 * (1 - f) + 1, prism[i])
    }
    if (u > 2.8 && u < finish) {
      c.globalAlpha = pull * 0.94
      beam(c, x, y, -0.105 * a.dir, 1550, 1 + pull * 4)
    }
    if (u >= finish) {
      c.globalAlpha = visible
      for (let j = 0; j < 6; j++)
        beam(c, x, y, angles[j] * a.dir, 1550, (j === 5 ? 18 : 6) * (1 - tail) + 1, j === 5 ? null : prism[j])
      beam(c, x, y, -0.105 * a.dir, 1630, 22 * (1 - tail))
      let glow = c.createRadialGradient(x, y, 0, x, y, 292 + tail * 470)
      glow.addColorStop(0, '#ffffff')
      glow.addColorStop(0.27, '#a0e5ff93')
      glow.addColorStop(1, '#de27ff00')
      c.fillStyle = glow
      c.fillRect(0, 0, 1280, 720)
    }
    c.restore()
    if (age < 0.48) cutIn(c, age)
  }
  const cmdMap = { KeyJ: 'light', KeyK: 'heavy', KeyL: 'dash', KeyU: 'skill', KeyI: 'ult', Space: 'jump' }
  function press(k) {
    if (auto) return
    keys.add(k)
    if (cmdMap[k]) {
      if (k === 'KeyI' && H.energy < 100) {
        note('大招能量 ' + Math.floor(H.energy) + ' / 100', 0.6)
        return
      }
      if (k === 'KeyU' && H.skill > 0.18) note('拔刀冷却 ' + H.skill.toFixed(1) + ' s', 0.6)
      if (k === 'KeyU' && H.skill > 0.18) return
      const entry = { cmd: k === 'KeyK' && keys.has('KeyS') ? 'rise' : cmdMap[k], expires: clock + 0.19 }
      if (entry.cmd === 'light' && !H.air && (!H.act || H.act.cut)) {
        // Keep rapid taps in order through the current five-hit chain.
        const pending = queue.filter((e) => e.cmd === 'light' && e.expires >= clock).length
        if (pending >= (H.act?.index === 4 ? 1 : 5 - (H.chain > 0 ? H.combo : 0))) return
        entry.expires = clock + 0.27 + pending * 0.25
      }
      if (entry.cmd === 'dash') {
        queue.length = 0
        queue.push(entry)
      } else queue.push(entry)
      if (queue.length > 5) queue.pop()
    }
  }

  assets()
  bake()
  reset()
  let accumulator = 0
  return {
    start(demo) {
      auto = demo
      stageAge = 0.42
    },
    press,
    release(key) {
      keys.delete(key)
    },
    clear() {
      keys.clear()
      queue.length = 0
    },
    tick(dt) {
      accumulator += dt
      if (accumulator < 1 / 120) return false
      while (accumulator >= 1 / 120) {
        tick(1 / 120)
        accumulator -= 1 / 120
      }
    },
    draw,
    metric: () => ['K.O.', kills],
    points: () => score,
    snapshot: () => ({
      H,
      E,
      B,
      V,
      trail,
      stage,
      wave,
      zoneX,
      arena,
      camera,
      clock,
      score,
      hitsNow,
      streak,
      best,
      kills,
      deaths,
      rankTimer,
      exitTime,
      elapsed,
      frozen,
      slow,
      shake,
      burst,
      stamp,
      stageAge,
      warning,
      tip,
      tipTime,
    }),
    project(s, dt) {
      s.elapsed += dt
      dt = Math.max(0, dt - Math.max(0, s.frozen))
      dt -= Math.min(dt, Math.max(0, s.slow)) * 0.57
      s.clock += dt
      s.stageAge += dt
      const hero = s.H
      if (hero.act) {
        const a = (hero.act = { ...hero.act })
        restoreAction(a)
        a.age = Math.min(a.dur, a.age + dt)
        actionPose(hero, s.arena)
      } else if (hero.vx) {
        hero.x = limit(hero.x + hero.vx * dt, 55, s.arena - 55)
        if (hero.stun <= 0) hero.run += dt * 15
      }
      if (hero.air && ![5, 7, 9].includes(hero.act?.id))
        hero.y = limit(hero.y + (hero.v + 1285 * dt) * dt, 216, ground)
    },
    restore(s) {
      restoreAction(s.H.act)
      ;({
        H,
        E,
        B,
        V,
        trail,
        stage,
        wave,
        zoneX,
        arena,
        camera,
        clock,
        score,
        hitsNow,
        streak,
        best,
        kills,
        deaths,
        rankTimer,
        exitTime,
        elapsed,
        frozen,
        slow,
        shake,
        burst,
        stamp,
        stageAge,
        warning,
        tip,
        tipTime,
      } = s)
    },
  }
}
