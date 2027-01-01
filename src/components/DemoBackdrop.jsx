import React from 'react'

// Decorative only: faded German words behind the page, a few lit like a tapped word.
// [text, gloss, top %, left %, size rem, tilt deg, lit, phone position or null]
// Placed in the free gutters around the real content, so nothing sits under a headline.
const BITS = [
  ['der Abend', 'the evening', 3, 4, 1.6, -3, true, [2.5, 52]],
  ['Guten Morgen', '', 4, 40, 1.3, 2, false, null],
  ['Wie geht es dir?', '', 2, 72, 1.15, -2, false, null],
  ['lesen', 'to read', 31, 49, 1.7, -3, true, null],
  ['das Buch', 'the book', 55, 48, 1.5, 3, false, null],
  ['die Lampe', 'the lamp', 70, 47, 1.55, -3, true, null],
  ['Guten Abend', '', 86, 30, 1.3, 2, false, null],
  ['Abends liest Oma gern unter ihrer alten Lampe.', '', 95, 3, 1.05, 0, false, null],
  ['Ich lerne Deutsch.', '', 94, 58, 1.1, 2, false, null],
]

export default function DemoBackdrop() {
  return (
    <div className="demo-bg" aria-hidden="true">
      {BITS.map(([text, gloss, top, left, size, tilt, lit, phone]) => (
        <span key={text} className={`demo-bit ${lit ? 'is-lit' : ''} ${phone ? 'on-phone' : ''}`} style={{ top: `${top}%`, left: `${left}%`, fontSize: `${size}rem`, '--tilt': `${tilt}deg`, ...(phone ? { '--mt': `${phone[0]}%`, '--ml': `${phone[1]}%` } : {}) }}>
          <span className="demo-de">{text}</span>
          {gloss && <small>{gloss}</small>}
        </span>
      ))}
    </div>
  )
}
