import React from 'react'

// The first page, or a plain cloth cover when there is no picture
export default function Cover({ book }) {
  if (book.thumbnail) return <img className="cover" src={book.thumbnail} alt="" loading="lazy" />
  const tone = [...book.title].reduce((sum, c) => sum + c.codePointAt(0), 0) % 4
  return <div className={`cover cover-cloth cover-${tone} book-text`} aria-hidden="true" data-initial={[...book.title.trim()][0] || '?'} />
}
