import React, { useEffect } from 'react'

const hasUrdu = (text) => /\p{Script=Arabic}/u.test(text || '')

let urduFont = null
// 155 KB, so it is fetched only once someone uses Urdu
export function loadUrduFont() {
  urduFont ||= import('@fontsource/noto-nastaliq-urdu/arabic-400.css').catch(() => { urduFont = null })
}

// A translation: Urdu gets its own typeface and direction, anything else stays as it is.
export default function Meaning({ text, className = '' }) {
  const urdu = hasUrdu(text)
  useEffect(() => { if (urdu) loadUrduFont() }, [urdu])
  return urdu
    ? <span lang="ur" dir="rtl" className={`urdu ${className}`}>{text}</span>
    : <span className={className}>{text}</span>
}
