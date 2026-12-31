import { test } from 'node:test'
import assert from 'node:assert/strict'
import { motionDefaults, readMotion } from '../src/motionSettings.ts'

test('street animation uses the approved defaults with missing or corrupted preferences', () => {
  const expected = { enabled: true, intensity: 68, speed: 1, links: 55 }
  for (const raw of [
    null,
    '',
    '{',
    'null',
    '[]',
    'false',
    '{"intensity":101,"speed":0.9,"links":"0","enabled":"false"}',
  ])
    assert.deepEqual(readMotion(raw), expected)
  assert.deepEqual(readMotion('{"enabled":false,"speed":-1,"links":0}'), {
    ...motionDefaults,
    enabled: false,
    links: 0,
  })
})
test('retains valid controls including zero and limits', () => {
  for (const value of [
    { enabled: false, intensity: 0, speed: 0.25, links: 0 },
    { enabled: true, intensity: 100, speed: 2, links: 100 },
    { enabled: true, intensity: 12, speed: 1.25, links: 36 },
  ])
    assert.deepEqual(readMotion(JSON.stringify(value)), value)
})
