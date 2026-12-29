const works = [...document.querySelectorAll('.works a')]
const dialog = document.querySelector('dialog')
let art = document.querySelector('#art')
const video = dialog.querySelector('video')
let current

// Let the grid and the enlarged viewer share one playing film at a time.
const films = document.querySelectorAll('.works video')
function pauseFilms(except) {
  films.forEach(film => {
    if (film !== except) film.pause()
  })
}

films.forEach(film => film.addEventListener('play', () => pauseFilms(film)))

function clearFilm() {
  if (video.hidden) return
  video.pause()
  video.removeAttribute('src')
  video.load()
  video.hidden = true
  art.hidden = false
}

function show(index) {
  current = (index + works.length) % works.length
  const link = works[current]
  clearFilm()
  const film = link.closest('figure')?.querySelector('video')
  const name = film ? film.getAttribute('aria-label') : link.querySelector('figcaption').textContent
  const year = link.dataset.year || link.closest('section').querySelector('time').textContent
  document.querySelector('#title').textContent = name + ' · ' + year
  document.querySelector('#position').textContent = (current + 1) + ' / ' + works.length
  if (film) {
    art.hidden = true
    video.hidden = false
    video.poster = film.poster
    video.src = film.src
    video.currentTime = film.currentTime
    video.play().catch(() => {}) // Controls remain available if autoplay is blocked.
    return
  }

  // Start each selection with its own thumbnail. A late load can only
  // replace that thumbnail, never a newer selection.
  const thumbnail = link.querySelector('img')
  const preview = new Image()
  preview.id = 'art'
  preview.alt = thumbnail.alt
  preview.src = thumbnail.src
  art.replaceWith(preview)
  art = preview

  const full = new Image()
  full.id = 'art'
  full.alt = thumbnail.alt
  full.src = link.href
  full.decode().then(() => {
    if (art !== preview) return
    preview.replaceWith(full)
    art = full
  }).catch(() => {}) // Keep the preview if the full image is unavailable.
}

function syncViewer() {
  const index = history.state?.artwork
  if (Number.isInteger(index) && works[index]) {
    pauseFilms()
    show(index)
    if (!dialog.open) dialog.showModal()
  } else if (dialog.open) {
    clearFilm()
    dialog.close()
    // A series fragment can pull the page back to its heading after popstate.
    const y = history.state?.galleryY
    if (Number.isFinite(y)) requestAnimationFrame(() => window.scrollTo(0, y))
  }
}

// Keep one history entry for the entire viewing session.
function browse(delta) {
  show(current + delta)
  history.replaceState({ artwork: current }, '')
}

window.addEventListener('popstate', syncViewer)
syncViewer()

document.querySelectorAll('.works a, .billboard a').forEach(link => {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const index = works.findIndex(work => work.href === link.href)
    if (index === -1) return
    event.preventDefault()
    history.replaceState({ ...history.state, galleryY: window.scrollY }, '')
    history.pushState({ artwork: index }, '')
    syncViewer()
  })
})
dialog.addEventListener('keydown', event => {
  if (event.target === video) return
  if (event.key === 'ArrowLeft') browse(-1)
  if (event.key === 'ArrowRight') browse(1)
})
dialog.addEventListener('cancel', event => {
  event.preventDefault()
  history.back()
})
document.querySelector('#prev').onclick = () => browse(-1)
document.querySelector('#next').onclick = () => browse(1)
document.querySelector('#close').onclick = () => history.back()
