// Puts page photos into one PDF, so a photographed book gets the same reader as a
// PDF: the real page, zoom, and words that can be tapped where they stand.

const MAX_SIDE = 2400
const PAGE_WIDTH = 595 // points, like A4

async function toJpeg(file) {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => {
      throw new Error(`"${file.name}" cannot be opened. Please use a JPG or PNG picture.`)
    })
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(img.naturalHeight * scale)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff' // PNGs can be transparent
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height) // also applies the phone's rotation
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.88))
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function photosToPdf(files, onPage) {
  const encoder = new TextEncoder()
  const parts = []
  const offsets = []
  let length = 0
  const write = (data) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data
    parts.push(bytes)
    length += bytes.length
  }
  const object = (number, ...content) => {
    offsets[number] = length
    write(`${number} 0 obj\n`)
    content.forEach(write)
    write('\nendobj\n')
  }

  // Objects: 1 catalog, 2 page list, then page, drawing and picture for each photo
  const pageNumber = (i) => 3 + i * 3
  write('%PDF-1.4\n')
  object(1, '<</Type/Catalog/Pages 2 0 R>>')
  object(2, `<</Type/Pages/Count ${files.length}/Kids[${files.map((_, i) => `${pageNumber(i)} 0 R`).join(' ')}]>>`)

  for (let i = 0; i < files.length; i++) {
    onPage?.(i)
    const { bytes, width, height } = await toJpeg(files[i])
    const pageHeight = Math.round((PAGE_WIDTH * height) / width)
    const n = pageNumber(i)
    const drawing = `${PAGE_WIDTH} 0 0 ${pageHeight} 0 0 cm /Photo Do`
    object(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE_WIDTH} ${pageHeight}]/Contents ${n + 1} 0 R/Resources<</XObject<</Photo ${n + 2} 0 R>>>>>>`)
    object(n + 1, `<</Length ${drawing.length}>>\nstream\n${drawing}\nendstream`)
    object(n + 2, `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${bytes.length}>>\nstream\n`, bytes, '\nendstream')
  }

  const xref = length
  write(`xref\n0 ${offsets.length}\n0000000000 65535 f \n`)
  for (let n = 1; n < offsets.length; n++) write(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`)
  write(`trailer\n<</Size ${offsets.length}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(parts, { type: 'application/pdf' }).arrayBuffer()
}
