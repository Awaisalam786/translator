import React, { useEffect } from 'react'

export const isUrdu = (text) => /\p{Script=Arabic}/u.test(text || '')

let font = null
export function loadUrduFont() {
  font ||= import('@fontsource/noto-nastaliq-urdu/arabic-400.css').catch(() => { font = null })
}

// Urdu gets its own typeface and direction; other text stays as it is
export function Urdu({ text }) {
  const urdu = isUrdu(text)
  useEffect(() => { if (urdu) loadUrduFont() }, [urdu])
  return urdu ? <span lang="ur" dir="rtl" className="urdu">{text}</span> : text
}
