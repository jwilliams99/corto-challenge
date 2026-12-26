import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_HERO_TINT, contrastWithWhite, heroTintFromPixels } from './tint.ts'

function pixels(...colours: [number, number, number, number?][]): Uint8ClampedArray {
  return new Uint8ClampedArray(colours.flatMap(([r, g, b, a = 255]) => [r, g, b, a]))
}

test('the default tint is the room violet and is readable with white text', () => {
  assert.equal(DEFAULT_HERO_TINT, '#6a4bd6')
  assert.ok(contrastWithWhite(DEFAULT_HERO_TINT) >= 4.5)
})

test('contrast with white matches the WCAG formula at the extremes', () => {
  assert.equal(Math.round(contrastWithWhite('#000000')), 21)
  assert.equal(contrastWithWhite('#ffffff'), 1)
})

test('a bright album cover becomes a darker tint that keeps white text readable', () => {
  const tint = heroTintFromPixels(pixels([255, 200, 40], [250, 190, 50], [255, 210, 30]))
  assert.ok(tint)
  assert.ok(contrastWithWhite(tint) >= 4.5, `${tint} is too light for white text`)
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16))
  assert.ok(r > b && g > b, `${tint} should stay warm like the cover`)
})

test('the most colourful part of the cover wins over greys', () => {
  const greys = Array.from({ length: 6 }, () => [128, 128, 128] as [number, number, number])
  const tint = heroTintFromPixels(pixels(...greys, [30, 60, 220], [40, 70, 210]))
  assert.ok(tint)
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(tint.slice(i, i + 2), 16))
  assert.ok(b > r && b > g, `${tint} should be blue`)
})

test('covers with no usable colour fall back to nothing', () => {
  assert.equal(heroTintFromPixels(pixels()), null)
  assert.equal(heroTintFromPixels(pixels([0, 0, 0, 0], [10, 10, 10, 0])), null)
  assert.equal(heroTintFromPixels(pixels([128, 128, 128], [130, 130, 130])), null)
})
