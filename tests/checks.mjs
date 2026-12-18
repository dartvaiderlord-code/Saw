import { test } from 'node:test'
import assert from 'node:assert/strict'

// Repeatable pseudo-random traces, isolated so failed tests will not leak shared state.
export function check(name, run, seed = 0x7eed) {
  test(name, {concurrency: false}, () => {
    const original = Math.random
    try {
      let state = seed >>> 0
      Math.random = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0
        return state / 4294967296
      }
      run(assert)
    } finally { Math.random = original }
  })
}

export function assertInRange(value, min, max, label) {
  assert.ok(Number.isFinite(value) && value >= min && value <= max,
    label + ': expected ' + min + '..' + max + ', got ' + value)
}

export function until(condition, tick, limit, description) {
  for (let i = 0; i < limit; i++) {
    if (condition()) return i
    tick()
  }
  assert.ok(condition(), typeof description === 'function' ? description() : description)
  return limit
}
