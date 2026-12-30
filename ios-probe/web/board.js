const kai = '"Kaiti SC", STKaiti, KaiTi, serif'
const wood = document.createElement('canvas')
wood.width = 1840
wood.height = 2040
function surface() {
  const c = wood.getContext('2d')
  c.scale(2, 2)
  const g = c.createRadialGradient(448, 450, 40, 460, 510, 700)
  g.addColorStop(0, '#f9dfb2')
  g.addColorStop(0.85, '#edc287')
  g.addColorStop(1, '#cb8950')
  c.fillStyle = g
  c.fillRect(0, 0, 920, 1020)
  let seed = 938
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 1800; i++) {
    const x = random() * 980 - 30
    c.strokeStyle = i % 3 ? '#8d450909' : '#fff3c41a'
    c.lineWidth = random() * 1.8
    c.beginPath()
    c.moveTo(x, 0)
    c.bezierCurveTo(
      x + random() * 50 - 25,
      330,
      x + random() * 60 - 30,
      620,
      x + random() * 18,
      1020,
    )
    c.stroke()
  }
  c.strokeStyle = '#a16031'
  c.lineWidth = 4
  c.strokeRect(4, 4, 912, 1012)
  c.translate(76, 78)
  c.scale(0.96, 0.96)
  c.strokeStyle = '#90572f'
  c.lineWidth = 4
  c.strokeRect(-8, -8, 816, 916)
  c.strokeStyle = '#935c36'
  c.lineWidth = 2.1
  function bar(x, y, u, v) {
    c.beginPath()
    c.moveTo(x * 100, y * 100)
    c.lineTo(u * 100, v * 100)
    c.stroke()
  }
  for (let j = 0; j <= 9; j++) bar(0, j, 8, j)
  for (let i = 0; i <= 8; i++) {
    bar(i, 0, i, 4)
    bar(i, 5, i, 9)
  }
  for (const x of [0, 8]) bar(x, 4, x, 5)
  for (const y of [0, 7]) {
    bar(3, y, 5, y + 2)
    bar(5, y, 3, y + 2)
  }
  for (const y of [2, 3, 6, 7])
    for (const x of y === 2 || y === 7 ? [1, 7] : [0, 2, 4, 6, 8]) {
      for (const dx of [-1, 1])
        for (const dy of [-1, 1]) {
          if (x + dx < 0 || x + dx > 8) continue
          const a = x * 100 + dx * 6,
            b = y * 100 + dy * 6
          c.beginPath()
          c.moveTo(a + dx * 12, b)
          c.lineTo(a, b)
          c.lineTo(a, b + dy * 12)
          c.stroke()
        }
    }
  c.fillStyle = '#84512f'
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '58px ' + kai
  c.fillText('楚 河', 185, 450)
  c.fillText('漢 界', 615, 450)
}

// 棋子阴影、字形和渐变只画一次，移动时仅平移单个棋子。
const sprites = new Map()
let slide
function pieceSprite(p, highlight) {
  const key = letters[p] + (highlight ? '*' : '')
  if (sprites.has(key)) return sprites.get(key)
  const sprite = document.createElement('canvas')
  sprite.width = sprite.height = 224
  const c = sprite.getContext('2d')
  c.setTransform(1.92, 0, 0, 1.92, 112, 112)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  function circle(x, y, r) {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
  }
  circle(0, 3, 43)
  c.shadowColor = '#48240aaa'
  c.shadowOffsetY = 9
  c.shadowOffsetX = 3
  c.shadowBlur = 13
  c.fillStyle = '#9f5926'
  c.fill()
  c.shadowColor = 'transparent'
  const face = c.createRadialGradient(-7, -10, 10, 0, 0, 44)
  face.addColorStop(0, '#fff0cc')
  face.addColorStop(0.78, '#f9d59b')
  face.addColorStop(0.87, '#edbc77')
  face.addColorStop(0.97, '#ffdf9e')
  face.addColorStop(1, '#b87638')
  circle(0, 0, 43)
  c.fillStyle = face
  c.fill()
  if (highlight) {
    c.lineWidth = 5
    c.strokeStyle = '#1c7055'
    c.stroke()
  }
  circle(0, 0, 35)
  c.lineWidth = 2
  c.strokeStyle = p < 16 ? '#a33a25' : '#503b28'
  c.stroke()
  c.font = 'bold 53px ' + kai
  c.fillStyle = p < 16 ? '#a32b1b' : '#272323'
  c.fillText(names[p], 0, 2)

  sprites.set(key, sprite)
  return sprite
}
function draw(fen, last, next, origin, targets, actual, motion) {
  const flight = $('flight')
  if (slide) {
    slide.onfinish = null
    slide.cancel()
    slide = null
  }
  flight.hidden = true
  const c = $('board').getContext('2d')
  c.setTransform(1, 0, 0, 1, 0, 0)
  c.drawImage(wood, 0, 0)
  c.setTransform(1.92, 0, 0, 1.92, 152, 156)
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.font = '23px ' + kai
  c.fillStyle = '#714421'
  for (let i = 0; i < 9; i++) {
    const top = String(i + 1),
      bottom = '九八七六五四三二一'[i]
    c.fillText(turned ? bottom : top, i * 100, -62)
    c.fillText(turned ? top : bottom, i * 100, 962)
  }
  const board = new Map()
  parseFEN(fen).board.forEach((row, y) =>
    row.forEach((p, x) => {
      if (p) board.set(10 * x + y, letters.indexOf(p))
    }),
  )
  const X = (x) => 100 * (turned ? 8 - x : x),
    Y = (y) => 100 * (turned ? 9 - y : y)

  function circle(x, y, r) {
    c.beginPath()
    c.arc(x, y, r, 0, Math.PI * 2)
  }
  if (last) {
    circle(X(last[0]), Y(last[1]), 11)
    c.strokeStyle = '#31614d'
    c.lineWidth = 4
    c.stroke()
  }
  for (const [k, p] of board) {
    const x = X(Math.floor(k / 10)),
      y = Y(k % 10)
    const sprite = pieceSprite(p, last && k === last[2] * 10 + last[3])
    if (
      motion &&
      k === motion[2] * 10 + motion[3] &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      const layer = flight.getContext('2d')
      layer.clearRect(0, 0, 224, 224)
      layer.drawImage(sprite, 0, 0)
      flight.style.left = (40 + 1.92 * x) / 18.4 + '%'
      flight.style.top = (44 + 1.92 * y) / 20.4 + '%'
      flight.hidden = false
      const dx = ((X(motion[0]) - x) * 192) / 224,
        dy = ((Y(motion[1]) - y) * 192) / 224
      slide = flight.animate(
        [{ transform: 'translate(' + dx + '%,' + dy + '%)' }, { transform: 'translate(0,0)' }],
        { duration: 115, easing: 'ease-out' },
      )
      slide.onfinish = () => {
        c.drawImage(sprite, x - 112 / 1.92, y - 112 / 1.92, 224 / 1.92, 224 / 1.92)
        flight.hidden = true
        slide = null
      }
    } else c.drawImage(sprite, x - 112 / 1.92, y - 112 / 1.92, 224 / 1.92, 224 / 1.92)
  }
  if (origin) {
    const [a, b] = origin
    c.strokeStyle = '#00666b'
    c.lineWidth = 6
    circle(X(a), Y(b), 46)
    c.stroke()
    for (const [x, y, u, v] of targets) {
      if (x !== a || y !== b) continue
      const occupied = board.has(u * 10 + v)
      circle(X(u), Y(v), occupied ? 47 : 14)
      c.fillStyle = '#00666b'
      if (occupied) c.stroke()
      else {
        c.fill()
        c.strokeStyle = '#fff3d6'
        c.lineWidth = 3
        c.stroke()
        c.strokeStyle = '#00666b'
        c.lineWidth = 6
      }
    }
  }
  if (next) {
    const [x, y, a, b] = next
    c.save()
    c.translate(X(x), Y(y))
    c.rotate(Math.atan2(Y(b) - Y(y), X(a) - X(x)))
    const len = Math.hypot(x - a, y - b) * 100
    c.fillStyle = actual ? '#155aa1ed' : '#187139ed'
    c.beginPath()
    c.moveTo(22, -5)
    c.lineTo(len - 37, -7)
    c.lineTo(len - 37, -17)
    c.lineTo(len - 12, 0)
    c.lineTo(len - 37, 17)
    c.lineTo(len - 37, 7)
    c.lineTo(22, 5)
    c.fill()
    c.restore()
  }
}
