// Makes a page picture easier to read for OCR. The reader still sees the original.

const BLOCK = 24 // px; larger than a letter, smaller than a shadow
const UNEVEN = 0.7 // darkest paper below 70% of the brightest means shadow or bad light

// Paper brightness per block, smoothed. Text is dark, so a high percentile is the paper.
function paperMap(gray, w, h) {
  const bw = Math.ceil(w / BLOCK)
  const bh = Math.ceil(h / BLOCK)
  const raw = new Float32Array(bw * bh)
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const v = []
      for (let y = j * BLOCK; y < Math.min(h, (j + 1) * BLOCK); y += 3) {
        for (let x = i * BLOCK; x < Math.min(w, (i + 1) * BLOCK); x += 3) v.push(gray[y * w + x])
      }
      v.sort((a, b) => a - b)
      raw[j * bw + i] = v[Math.floor(v.length * 0.85)] || 1
    }
  }
  const map = new Float32Array(bw * bh)
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      let sum = 0
      let n = 0
      for (let y = Math.max(0, j - 2); y <= Math.min(bh - 1, j + 2); y++) {
        for (let x = Math.max(0, i - 2); x <= Math.min(bw - 1, i + 2); x++) { sum += raw[y * bw + x]; n++ }
      }
      map[j * bw + i] = sum / n
    }
  }
  return { map, bw, bh }
}

// Removes shadows from an unevenly lit page. Evenly lit pages are left alone:
// on a blurred page this step makes letters harder to read.
export function evenOutLight(canvas) {
  const { width: w, height: h } = canvas
  const ctx = canvas.getContext('2d')
  const image = ctx.getImageData(0, 0, w, h)
  const px = image.data
  const gray = new Float32Array(w * h)
  for (let i = 0; i < gray.length; i++) gray[i] = 0.299 * px[4 * i] + 0.587 * px[4 * i + 1] + 0.114 * px[4 * i + 2]

  const { map, bw, bh } = paperMap(gray, w, h)
  const sorted = Float32Array.from(map).sort()
  if (sorted[Math.floor(sorted.length * 0.1)] / sorted[Math.floor(sorted.length * 0.9)] > UNEVEN) return canvas

  const out = new Float32Array(w * h)
  const histogram = new Uint32Array(256)
  for (let y = 0; y < h; y++) {
    const fy = Math.min(bh - 1, Math.max(0, y / BLOCK - 0.5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(bh - 1, y0 + 1)
    for (let x = 0; x < w; x++) {
      const fx = Math.min(bw - 1, Math.max(0, x / BLOCK - 0.5))
      const x0 = Math.floor(fx)
      const x1 = Math.min(bw - 1, x0 + 1)
      const top = map[y0 * bw + x0] * (1 - fx + x0) + map[y0 * bw + x1] * (fx - x0)
      const bottom = map[y1 * bw + x0] * (1 - fx + x0) + map[y1 * bw + x1] * (fx - x0)
      const paper = top * (1 - fy + y0) + bottom * (fy - y0)
      const v = Math.min(255, (gray[y * w + x] / Math.max(paper, 1)) * 255)
      out[y * w + x] = v
      histogram[v | 0]++
    }
  }

  // Stretch contrast so the darkest 1% becomes black
  let ink = 0
  for (let seen = 0; ink < 200 && seen <= w * h * 0.01; ink++) seen += histogram[ink]
  for (let i = 0; i < out.length; i++) {
    px[4 * i] = px[4 * i + 1] = px[4 * i + 2] = ((out[i] - ink) / (245 - ink)) * 255
  }
  ctx.putImageData(image, 0, 0)
  return canvas
}
