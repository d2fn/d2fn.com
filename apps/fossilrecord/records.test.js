import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parse, sorts } from './records.js'

const read = file => readFileSync(new URL(file, import.meta.url), 'utf8')
const records = parse(read('records.tsv'))
const periods = JSON.parse(read('periods.json'))

test('all source rows have a mask aligned with the timeline', () => {
  assert.equal(records.length, 7109)
  assert.equal(periods.length, 86)
  assert.equal(records.filter(r => r.group === 'Trilobita').length, 162)
  for (const record of records) {
    assert.match(record.mask, /^[01]{86}$/)
    const cells = Array(periods.length).fill('0')
    for (const [start,end] of record.runs) cells.fill('1',start,end)
    assert.equal(cells.join(''),record.mask)
  }
})

test('date sorts keep unobserved rows at the end', () => {
  for (const compare of [sorts.first,sorts.last,sorts.span]) {
    const sorted = records.toSorted(compare)
    assert(sorted[0].runs.length)
    assert.equal(sorted.at(-1).runs.length,0)
  }
})
