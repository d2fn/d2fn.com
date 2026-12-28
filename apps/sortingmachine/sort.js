// Port of SortingMachine's instruction planners. Record the array after each
// instruction so playback in either direction uses exactly the same program.
export function plan(input, algorithm) {
  const a = [...input]
  const frames = [{ values: [...a], swaps: 0 }]
  const history = [0]
  function record(i, j, swap, bounds) {
    if (swap) {
      ;[a[i], a[j]] = [a[j], a[i]]
      history.push(frames.length)
    }
    frames.push({ i, j, swap, bounds, values: [...a], swaps: history.length - 1 })
  }

  function quick(left, right, pivot = Math.floor((left + right) / 2)) {
    if (left >= right) return
    const bounds = [left, right]
    record(pivot, right, true, bounds)
    let store = left
    for (let i = left; i < right; i++) {
      if (a[i] < a[right]) {
        if (i !== store) record(i, store, true, bounds)
        store++
      } else if (i !== pivot) {
        // The original score uses the initial pivot slot as its reference.
        record(i, pivot, false, bounds)
      }
    }
    record(store, right, true, bounds)
    quick(left, store - 1)
    quick(store + 1, right)
  }

  if (algorithm === 'quick') {
    quick(0, a.length - 1, Math.floor(a.length / 2))
  } else {
    for (let i = 0; i < a.length; i++) {
      let changed = false
      for (let j = a.length - 1; j > i; j--) {
        const swap = a[j] < a[j - 1]
        record(j - 1, j, swap)
        changed ||= swap
      }
      if (!changed) break
    }
  }
  return { frames, history }
}

export function makeInput(size, order) {
  const values = Array.from({ length: size }, (_, i) => i + 1)
  if (order === 'reverse') return values.reverse()
  if (order === 'random') {
    for (let i = size - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[values[i], values[j]] = [values[j], values[i]]
    }
  }
  return values
}
