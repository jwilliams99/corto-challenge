// Picks the now-playing card colour from album art pixels. The room's purple
// base never changes; only the card takes on the cover's colour, darkened
// until white text on it meets WCAG AA (4.5:1).

export const DEFAULT_HERO_TINT = '#6a4bd6'
const MIN_CONTRAST = 4.6

type Rgb = [number, number, number]

function toHex([r, g, b]: Rgb): string {
  return '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb
}

function rgbToHsl([r, g, b]: Rgb): [number, number, number] {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255]
  const max = Math.max(rn, gn, bn)
  const min = Math.min(rn, gn, bn)
  const l = (max + min) / 2
  if (max === min) return [0, 0, l]
  const d = max - min
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min)
  const h =
    max === rn
      ? (gn - bn) / d + (gn < bn ? 6 : 0)
      : max === gn
        ? (bn - rn) / d + 2
        : (rn - gn) / d + 4
  return [h / 6, s, l]
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  if (s === 0) return [l * 255, l * 255, l * 255]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const channel = (t: number) => {
    const u = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    if (u < 1 / 6) return p + (q - p) * 6 * u
    if (u < 1 / 2) return q
    if (u < 2 / 3) return p + (q - p) * (2 / 3 - u) * 6
    return p
  }
  return [channel(h + 1 / 3) * 255, channel(h) * 255, channel(h - 1 / 3) * 255]
}

function luminance([r, g, b]: Rgb): number {
  const lin = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
}

export function contrastWithWhite(hex: string): number {
  return 1.05 / (luminance(fromHex(hex)) + 0.05)
}

/** RGBA pixel data (as from a canvas) to a card colour, or null when the cover has no usable colour. */
export function heroTintFromPixels(data: Uint8ClampedArray): string | null {
  let weight = 0
  const sum: Rgb = [0, 0, 0]
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 128) continue
    const rgb: Rgb = [data[i], data[i + 1], data[i + 2]]
    const [, s, l] = rgbToHsl(rgb)
    if (s < 0.25 || l < 0.08 || l > 0.95) continue
    weight += s
    sum[0] += rgb[0] * s
    sum[1] += rgb[1] * s
    sum[2] += rgb[2] * s
  }
  if (weight === 0) return null
  const [h, s, l] = rgbToHsl([sum[0] / weight, sum[1] / weight, sum[2] / weight])
  const saturation = Math.min(Math.max(s, 0.35), 0.75)
  let lightness = Math.min(l, 0.42)
  let hex = toHex(hslToRgb(h, saturation, lightness))
  while (contrastWithWhite(hex) < MIN_CONTRAST && lightness > 0.05) {
    lightness -= 0.02
    hex = toHex(hslToRgb(h, saturation, lightness))
  }
  return hex
}

/** Samples a cover in the browser. Resolves null if the image cannot be read (e.g. no CORS). */
export function sampleHeroTint(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 24
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        if (!ctx) return resolve(null)
        ctx.drawImage(img, 0, 0, 24, 24)
        resolve(heroTintFromPixels(ctx.getImageData(0, 0, 24, 24).data))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => resolve(null)
    img.src = url
  })
}
