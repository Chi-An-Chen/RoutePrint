// Paper grain is a seeded luminance field. It remains unchanged between renders.
let grain: HTMLCanvasElement | undefined
export function texture(c: CanvasRenderingContext2D, strength = 0.044, width = 1080, height = 1350) {
  if (!grain) {
    grain = document.createElement('canvas')
    grain.width = grain.height = 512
    const ctx = grain.getContext('2d')!,
      pixels = ctx.createImageData(512, 512)
    let state = 37
    for (let i = 0; i < pixels.data.length; i += 4) {
      state = (Math.imul(state, 1664525) + 1013904223) | 0
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = state >>> 24
      pixels.data[i + 3] = 255
    }
    ctx.putImageData(pixels, 0, 0)
  }
  c.save()
  c.globalAlpha = strength
  c.fillStyle = c.createPattern(grain, 'repeat')!
  c.fillRect(0, 0, width, height)
  c.restore()
}
