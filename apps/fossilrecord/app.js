import source from './records.tsv?raw'
import periods from './periods.json'
import { habitats, parse, sorts } from './records.js'
import { chart } from './chart.js'

const $ = id => document.getElementById(id)
const data = parse(source)
const bars = chart($('bars'), data.reduce((n,r) => n+r.runs.length+1,0))
const overlay = $('overlay')
const ctx = overlay.getContext('2d')
const top = 34
const clamp = (x, low, high) => Math.min(Math.max(low,x),high)
const color = row => habitats[row.habitat][1]
const number = value => value.toLocaleString('en-US')
const matches = row => period < 0 || row.mask[period] === '1'
let rows = [], habitat = '', period = -1, selected = 0, offset = 0
let width, height, left, right, nav, dx, dy, page
let pinned = false
let motion, oldPositions, started, drag

for (const [key,[label,fill]] of Object.entries(habitats)) {
  const button = document.createElement('button')
  button.textContent = label
  button.value = key
  button.style.setProperty('--color',fill)
  button.onclick = () => {
    habitat = habitat === key ? '' : key
    filter()
  }
  $('legend').append(button)
}

function resize() {
  width = overlay.clientWidth
  height = overlay.clientHeight
  const ratio = Math.min(3,devicePixelRatio)
  overlay.width = width*ratio
  overlay.height = height*ratio
  ctx.setTransform(ratio,0,0,ratio,0,0)
  bars.resize(width,height,ratio)
  left = Math.min(180,Math.floor(width*.22))
  nav = width-25
  right = nav-Math.min(130,width*.1)
  dx = (right-left)/periods.length
  dy = Number($('density').value)
  page = Math.floor((height-top)/dy)
  move(offset)
}

function filter(animate = false) {
  const term = $('search').value.trim().toLowerCase()
  oldPositions = new Map(rows.map((r,i) => [r,i-offset]))
  rows = data.filter(r => (!habitat || habitat === r.habitat) && r.search.includes(term))
  rows.sort(sorts[$('sort').value])
  for (const button of $('legend').children) button.setAttribute('aria-pressed',button.value === habitat)
  pinned = false
  selected = offset = 0
  cancelAnimationFrame(motion)
  if (animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    started = performance.now()
    motion = requestAnimationFrame(tween)
  }
  refresh()
}

function tween(now) {
  const t = clamp((now-started)/470,0,1)
  draw(1-(1-t)**3)
  if (t < 1) motion = requestAnimationFrame(tween)
}

function move(value) {
  cancelAnimationFrame(motion)
  const next = clamp(Math.round(value),0,Math.max(0,rows.length-page))
  if (next !== offset) pinned = false
  selected = clamp(selected+next-offset,next,Math.max(0,Math.min(next+page,rows.length)-1))
  offset = next
  refresh()
}

function refresh() {
  const end = Math.min(offset+page, rows.length)
  $('count').textContent = end ? number(offset+1)+'–'+number(end)+' of '+number(rows.length)+' records' : 'No matching records'
  $('prev').disabled = offset === 0
  $('next').disabled = end === rows.length
  $('period').textContent = period < 0 ? '' : periods[period]+' · '+number(rows.filter(matches).length)+' records ×'
  inspect(selected)
}

function inspect(index) {
  selected = index
  $('unpin').hidden = !pinned
  const row = rows[index]
  const links = $('taxonomy')
  links.replaceChildren()
  $('range').textContent = ''
  if (row) {
    for (const name of row.names) {
      const link = document.createElement('a')
      link.textContent = name
      link.href = 'https://en.wikipedia.org/wiki/'+encodeURIComponent(name.replaceAll(' ','_'))
      if (links.childNodes.length) links.append(' › ')
      links.append(link)
    }
    const range = row.last < 0 ? 'No observations' : row.first === row.last ? periods[row.first] : periods[row.first]+' – '+periods[row.last]
    $('range').textContent = habitats[row.habitat][0]+' · '+range
  } else links.textContent = 'Try another name or clear the habitat filter.'
  draw()
}

function overviewY(i) {
  return top + (height-top)*i/rows.length
}

function draw(t = 1) {
  ctx.clearRect(0,0,width,height)
  bars.begin()
  ctx.font = '13px Georgia, serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#565751'
  ctx.fillText('Family',0,14)
  ctx.textAlign = 'center'
  if (period >= 0) {
    const x = left+(period+.5)*dx
    ctx.fillStyle = '#f6f0d9'
    ctx.fillRect(x-dx/2,top,dx,height-top)
    ctx.fillStyle = '#222'
    ctx.fillText(periods[period],clamp(x,115,width-95),14,180)
  } else {
    for (const [from,to,title] of [[0,9,'Precambrian'],[9,43,'Palaeozoic'],[43,72,'Mesozoic'],[72,86,'Cainozoic']]) {
      ctx.fillStyle = '#666'
      ctx.fillText(width < 700 ? title.slice(0,3)+'.' : title, left+(from+to)*dx/2,14,(to-from)*dx-4)
      ctx.fillStyle = '#eeeeea'
      ctx.fillRect(left+from*dx,26,1,height-26)
    }
  }
  ctx.textAlign = 'left'
  for (let i=0;i<rows.length;i++) {
    if (!matches(rows[i])) continue
    ctx.globalAlpha = i>=offset && i<offset+page ? 1 : .38
    ctx.fillStyle = color(rows[i])
    ctx.fillRect(nav,Math.floor(overviewY(i)),17,Math.max(1,overviewY(i+1)-overviewY(i)))
  }
  ctx.globalAlpha = 1
  if (rows.length > page) {
    ctx.strokeStyle = '#272923'
    ctx.strokeRect(nav-2.5,overviewY(offset)+.5,22,Math.max(2,overviewY(offset+page)-overviewY(offset)-1))
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(0,top,width,height-top)
  ctx.clip()
  const stride = Math.ceil(17/dy)
  const labelY = slot => clamp(top+(slot+.5)*dy,top+8,height-8)
  const selectedY = labelY(selected-offset)
  const thickness = dy === 2 ? 1 : dy === 6 ? 4 : 12
  for (let i=t===1 ? offset : 0; i<(t===1 ? Math.min(offset+page,rows.length) : rows.length); i++) {
    const row = rows[i]
    const old = oldPositions.get(row) ?? i-offset
    const slot = t===1 ? i-offset : old*(1-t)+(i-offset)*t
    if (slot<0 || slot>=page) continue
    const y = top + Math.floor((slot+.5)*dy-thickness/2)
    const active = selected === i
    const fill = active ? '#151515' : color(row)
    if (active || (t===1 && (i-offset)%stride===Math.floor(stride/2) && Math.abs(labelY(slot)-selectedY)>=16)) {
      ctx.fillStyle = active ? '#111' : '#777'
      ctx.font = active ? 'italic 14px Georgia' : '12px Georgia'
      ctx.fillText(row.family,0,labelY(slot),left-8)
    }
    for (const [start,end] of row.runs) {
      const stop = !matches(row) ? start : period<0 ? end : Math.min(end,period+1)
      const x = left+start*dx
      const split = Math.max(start,stop)
      if (split>start) bars.draw(x,y,(split-start)*dx,thickness,fill)
      if (split<end) bars.draw(left+split*dx,y,(end-split)*dx,thickness,active?'#787878':'#dededb')
    }
    if (period>=0 && matches(row)) {
      const x = left+(period+1)*dx
      const middle = y+thickness/2
      const target = overviewY(i+.5)
      ctx.strokeStyle = fill
      ctx.globalAlpha = active ? 1 : .52
      ctx.beginPath()
      ctx.moveTo(x,middle)
      ctx.bezierCurveTo(x+(nav-x)*.35,middle,nav-40,target,nav,target)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
  }
  ctx.restore()
  bars.end()
}

function choose(column) {
  period = column
  refresh()
}

function point(event) {
  const x = event.offsetX, y = event.offsetY
  const row = offset + Math.floor((y-top)/dy)
  if (drag?.mode === 'nav') {
    move((y-top)/(height-top)*rows.length-drag.grab)
  } else if (drag?.mode === 'scroll') {
    move(drag.offset+(drag.y-y)/dy)
  } else if (drag?.mode === 'time') {
    const next = clamp(Math.floor((x-left)/dx),0,periods.length-1)
    if (period !== next) choose(next)
  } else if (!pinned && y >= top && x < right && row < offset+page && row < rows.length && row !== selected) {
    inspect(row)
  }
}

overlay.onpointerdown = event => {
  if (!rows.length || event.button !== 0) return
  $('plot').focus({preventScroll:true})
  overlay.setPointerCapture(event.pointerId)
  const x = event.offsetX, y = event.offsetY
  if (x<right && y>=top && y<top+Math.min(page,rows.length-offset)*dy) {
    pinned = true
    inspect(offset+Math.floor((y-top)/dy))
  }
  if (x>=nav-9) {
    const grab = (y-top)/(height-top)*rows.length-offset
    drag = { mode:'nav', grab: grab>=0 && grab<page ? grab : page/2 }
  } else if (x<left) {
    point(event)
    drag = { mode:'scroll', y, offset }
  } else if (x<right) {
    point(event)
    drag = { mode:'time' }
  } else { pinned = false; choose(-1) }
  point(event)
}
overlay.onpointermove = point
overlay.onlostpointercapture = () => { drag = null }
overlay.onwheel = event => {
  if (!event.deltaY || event.ctrlKey) return
  const delta = event.deltaY * (event.deltaMode===1 ? 16 : event.deltaMode===2 ? height : 1)
  if (delta < 0 ? offset>0 : offset+page<rows.length) {
    event.preventDefault()
    move(offset + Math.sign(delta)*Math.ceil(Math.abs(delta)/dy))
  }
}
$('prev').onclick = () => move(offset-page)
$('next').onclick = () => move(offset+page)
$('unpin').onclick = () => { pinned = false; inspect(selected) }
$('period').onclick = () => { pinned = false; choose(-1) }
$('sort').onchange = () => filter(true)
$('search').oninput = () => filter()
$('density').onchange = resize
$('reset').onclick = () => {
  period = -1
  habitat = $('search').value = ''
  $('sort').value = 'span'
  $('density').value = '2'
  resize()
  filter()
}

const shortcuts = {S:'first',E:'last',D:'span',P:'phylum',C:'group',F:'family',H:'habitat'}
document.addEventListener('keydown', event => {
  if (event.ctrlKey || event.metaKey || event.altKey || event.target.matches('select')) return
  const key = event.key
  if (key === 'Escape') {
    pinned = false
    $('search').blur()
    choose(-1)
  } else if (key === '.') {
    $('search').value = ''
    filter()
  } else if (event.target === $('search')) {
    if (key === 'Enter') $('plot').focus()
    return
  } else if (Object.hasOwn(shortcuts,key)) {
    $('sort').value = shortcuts[key]
    filter(true)
  } else if (/^[a-z]$/.test(key)) {
    $('search').focus()
    $('search').value += key
    filter()
  } else if (key==='[' || key===']') move(offset+(key==='['?-1:1))
  else if (key==='PageDown' || key==='PageUp') move(offset+(key==='PageDown'?page:-page))
  else if (key==='ArrowRight' || key==='ArrowLeft') {
    const next = key==='ArrowRight' ? period+1 : period<0 ? periods.length-1 : period-1
    choose(next>=periods.length ? -1 : next)
  } else if ((key==='ArrowDown' || key==='ArrowUp') && rows.length) {
    const index = clamp(selected+(key==='ArrowDown'?1:-1),0,rows.length-1)
    if (index<offset || index>=offset+page) move(index<offset ? index : index-page+1)
    inspect(index)
  } else return
  event.preventDefault()
})

resize()
filter()
new ResizeObserver(resize).observe($('plot'))
