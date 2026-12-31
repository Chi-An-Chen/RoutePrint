import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contrast, normalizeHex, onInk, resolveInk, DEFAULT_CUSTOM } from '../src/ink.ts'
import { inkList } from '../src/trip.ts'

test('hex input and malformed stored colors', () => {
  assert.equal(normalizeHex(' #adE '), '#AADDEE')
  assert.equal(normalizeHex('00c5fe'), '#00C5FE')
  for (const bad of ['', 'ggg', 'aa', 'ffff', '12AB45ff', '#<foo>'])
    assert.equal(normalizeHex(bad), null)
  assert.equal(resolveInk(4, 'xyz', false).line, DEFAULT_CUSTOM)
  assert.equal(resolveInk(4, undefined, true).bg, DEFAULT_CUSTOM)
})
test('fixed inks retain the original pre-customization colors', () => {
  const paper = ['#f8f7ef', '#f6f4eb', '#fff7e9', '#f8f8ed']
  inkList.forEach((ink, i) => {
    const regular = resolveInk(i, '#fff', false)
    assert.deepEqual([regular.bg, regular.line, regular.fg], [paper[i], ink.line, ink.dark])
    const reversed = resolveInk(i, '#fff', true)
    assert.deepEqual([reversed.bg, reversed.line, reversed.fg], [ink.dark, paper[i], paper[i]])
  })
})
test('custom ink preserved for all shorthand hex colors and paired with legible text', () => {
  for (let i = 0; i < 4096; i++) {
    const hex = normalizeHex(i.toString(16).padStart(3, '0'))!
    const ink = resolveInk(4, hex, false)
    assert.equal(ink.line, hex)
    assert.ok(contrast(ink.bg, ink.line) >= 3)
    assert.ok(contrast(ink.bg, ink.fg) >= 4.5)
    assert.ok(contrast(ink.bg, ink.label) >= 4.5)
    assert.ok(contrast(ink.bg, ink.accent) >= 3)
    const reverse = resolveInk(4, hex, true)
    assert.equal(reverse.bg, hex)
    assert.equal(reverse.line, onInk(hex))
    assert.ok(contrast(reverse.bg, reverse.fg) >= 4.5)
  }
  assert.equal(resolveInk(4, '#fff', false).darkPaper, true)
  assert.equal(resolveInk(4, '#000', false).darkPaper, false)
})
