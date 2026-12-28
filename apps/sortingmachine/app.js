import { makeInput, plan } from './sort.js'
import { barChart } from './bars.js'
import { captions, layout } from './score.js'

const $ = id => document.getElementById(id)
const draw = barChart($('bars'))
const views = [...document.querySelectorAll('.modes button')]
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
let program, score, input, step, last, elapsed, request
let transitioning = false
let mode = 0
let playing = !reduced.matches

function render(progress = 1) {
  const frame = program.frames[step]
  draw(frame, progress)
  $('bars').setAttribute('aria-label', 'Array: ' + frame.values.join(', '))
}

function update(progress) {
  const end = program.frames.length - 1
  $('seek').value = step
  $('count').value = step + ' / ' + end
  $('prev').disabled = !step
  $('next').disabled = step === end
  $('play').textContent = playing ? 'Pause' : step === end ? 'Replay' : 'Play'
  score.show(step)
  render(progress)
}

function changeView(index) {
  mode = index
  views.forEach((button, n) => button.setAttribute('aria-pressed', n === index))
  $('caption').textContent = captions[index]
  $('score').setAttribute('aria-label', views[index].textContent)
  score = layout($('score'), program, mode)
  update(transitioning ? elapsed / 360 : 1)
}

function tick(time) {
  const delta = Math.max(0, time - last)
  last = time
  elapsed += delta * Number($('speed').value)
  const end = program.frames.length - 1
  const before = step
  while (elapsed >= 500 && step < end) {
    step++
    elapsed -= 500
  }
  if (before !== step) transitioning = program.frames[step].swap && !reduced.matches
  const progress = transitioning ? Math.min(1, elapsed / 360) : 1
  if (step === end && progress === 1) {
    playing = false
    update()
    return
  }
  if (before !== step) update(progress)
  else if (transitioning) render(progress)
  if (progress === 1) transitioning = false
  request = requestAnimationFrame(tick)
}

function restartClock() {
  cancelAnimationFrame(request)
  transitioning = false
  elapsed = 0
  last = performance.now()
  if (playing) request = requestAnimationFrame(tick)
}

function reset(fresh) {
  if (fresh) input = makeInput(Number($('size').value), $('order').value)
  program = plan(input, $('algorithm').value)
  $('seek').max = program.frames.length - 1
  step = 0
  restartClock()
  changeView(mode)
}

function seek(position) {
  playing = false
  step = Math.max(0, Math.min(program.frames.length-1, position))
  restartClock()
  update()
}

function toggle() {
  if (!playing && step === program.frames.length - 1) step = 0
  playing = !playing
  restartClock()
  update()
}

$('algorithm').onchange = () => reset(false)
$('order').onchange = $('size').onchange = () => reset(true)
$('shuffle').onclick = () => {
  $('order').value = 'random'
  reset(true)
}
$('play').onclick = toggle
$('prev').onclick = () => seek(step-1)
$('next').onclick = () => seek(step+1)
$('seek').oninput = event => seek(Number(event.target.value))
$('score').onclick = event => {
  const target = score.hit(event.offsetX, event.offsetY)
  if (target !== null) seek(target)
}
views.forEach((button, index) => button.onclick = () => changeView(index))
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.target.matches('input,select')) return
  if (event.key === 'ArrowLeft') seek(step-1)
  else if (event.key === 'ArrowRight') seek(step+1)
  else if (event.key === ' ' && !event.target.matches('button,a')) toggle()
  else return
  event.preventDefault()
})
document.addEventListener('visibilitychange', () => { last = performance.now() })
window.addEventListener('resize', () => changeView(mode))
reset(true)
