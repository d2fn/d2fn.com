const red = '#e5351c', ink = '#232423', blue = '#2155c0'
const tau = Math.PI * 2
export const captions = [
  'Read left to right, then down. Each line is an array position. Red marks comparisons, black curves show swaps, and blue marks partition boundaries.',
  'The initial array and every swap that follows. Bar height shows value.',
  'Each circle shows the input or the result of a swap. Radius gives position, angle gives value. A sorted array forms a spiral.',
  'Each column is one step. Blue positions are out of place, gray positions match the final array. Darker shades mean larger values.',
]

// Cache the entire print. Only the translucent playhead changes during playback.
export function layout(canvas, { frames, history }, mode) {
  const paper = document.createElement('canvas')
  const ctx = paper.getContext('2d')
  const width = canvas.clientWidth
  const n = frames[0].values.length
  const grid = mode === 1 || mode === 2
  const count = grid ? history.length : frames.length - 1
  const idealWidth = [15, 105, 96, 3][mode]
  const capacity = Math.max(1, Math.floor(width / idealWidth))
  const rows = Math.ceil(count / capacity)
  const cols = grid ? capacity : Math.ceil(count / rows)
  const dx = width / cols
  const dy = mode === 3 ? 8 : 4.5
  const lineHeight = grid ? Math.min(mode === 1 ? 65 : 115, dx * (mode === 1 ? .52 : 1)) : n*dy+22
  const height = Math.ceil(rows * lineHeight)
  const ratio = Math.min(2, Math.max(1.5, devicePixelRatio), 8000/height)
  canvas.style.height = height+'px'
  canvas.width = paper.width = Math.round(width * ratio)
  canvas.height = paper.height = Math.round(height * ratio)
  ctx.scale(ratio, ratio)

  for (let index = 0; index < count; index++) {
    const { values, i, j, swap, bounds } = frames[grid ? history[index] : index+1]
    ctx.save()
    ctx.translate(index%cols*dx, Math.floor(index/cols)*lineHeight)
    if (mode === 2) ctx.translate(dx/2, lineHeight/2)
    values.forEach((v, k) => {
      const y = 9 + dy*k
      if (mode === 0) {
        const active = k === i || k === j
        if (swap && k === i && i !== j) return
        ctx.lineWidth = active ? 1.8 : 1
        ctx.strokeStyle = active ? (swap ? ink : red) : bounds?.includes(k) ? blue : '#deded6'
        ctx.beginPath()
        ctx.moveTo(0, y)
        if (swap && k === j) ctx.bezierCurveTo(dx/2,y,dx/2,9+dy*i,dx,9+dy*i)
        else ctx.lineTo(dx-.7,y)
        ctx.stroke()
      } else if (mode === 1) {
        const h = (lineHeight-12)*v/n
        ctx.fillStyle = '#595b54'
        ctx.fillRect(4+k*(dx-8)/n,lineHeight-6-h,(dx-8)/n*.86,h)
      } else if (mode === 2) {
        ctx.strokeStyle = ink
        ctx.beginPath()
        ctx.arc(0,0,(k+1)*.45*lineHeight/n,tau*v/n,tau*v/n+tau/8)
        ctx.stroke()
      } else {
        ctx.fillStyle = v === k+1 ? '#88877d' : blue
        ctx.globalAlpha = .1+.85*v/n
        ctx.fillRect(0,y,dx+.2,dy)
      }
    })
    ctx.restore()
  }

  const screen = canvas.getContext('2d')
  screen.scale(ratio,ratio)
  return {
    show(step) {
      screen.clearRect(0,0,width,height)
      const index = grid ? frames[step].swaps : step-1
      if (index >= 0) {
        screen.fillStyle = '#ffeb91'
        screen.fillRect(index%cols*dx, Math.floor(index/cols)*lineHeight, dx, lineHeight)
      }
      screen.drawImage(paper,0,0,width,height)
    },
    hit(x,y) {
      const index = Math.floor(y/lineHeight)*cols + Math.floor(x/dx)
      return index < count ? (grid ? history[index] : index+1) : null
    }
  }
}
