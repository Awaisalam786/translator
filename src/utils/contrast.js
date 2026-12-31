const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5]
    .map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a, b) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (light + 0.05) / (dark + 0.05)
}

// The chosen text colour if it can be read on this background, otherwise black or white
export function readableOn(background, text) {
  const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || '')
  if (!isHex(background) || !isHex(text) || contrast(background, text) >= 4.5) return text
  return contrast(background, '#000000') > contrast(background, '#ffffff') ? '#000000' : '#ffffff'
}
