import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeInput, plan } from './sort.js'

for (const algorithm of ['quick','bubble']) {
  test(algorithm + ' sorts by replaying the recorded swaps', () => {
    for (const n of [15, 30]) {
      for (const order of ['random','reverse','ordered']) {
        const input = makeInput(n, order)
        const a = [...input]
        const { frames, history } = plan(input, algorithm)
        assert.deepEqual(input, a)
        const indices = [0]
        for (const [index, frame] of frames.entries()) {
          const { i, j, swap } = frame
          if (swap) {
            ;[a[i], a[j]] = [a[j], a[i]]
            indices.push(index)
          }
          assert.deepEqual(frame.values, a)
          assert.equal(frame.swaps, indices.length-1)
        }
        assert.deepEqual(history, indices)
        assert.deepEqual(a, makeInput(n, 'ordered'))
      }
    }
  })
}
test('Processing bubble passes run right to left with early termination', () => {
  assert.equal(plan(makeInput(15, 'reverse'), 'bubble').history.length, 106)
  assert.equal(plan(makeInput(15, 'ordered'), 'bubble').frames.length, 15)
})
test('Processing quicksort uses the upper midpoint only for the initial partition', () => {
  const { frames } = plan([1,2,3,4], 'quick')
  assert.deepEqual(frames.slice(1).map(f => [f.i, f.j]), [[2,3],[2,3],[0,1],[0,1]])
})
