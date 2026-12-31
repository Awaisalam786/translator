import React from 'react'
import { BookOpen, CheckCircle2, Languages, Library } from 'lucide-react'
import Cover from './BookCover'
import { isFinished, openedBooks, pageOf, percentOf } from '../utils/bookProgress'

export function bookCounts(books) {
  const finished = books.filter(isFinished).length
  return { total: books.length, finished, inProgress: openedBooks(books).length - finished }
}

export function StatTile({ icon: Icon, value, label, gold }) {
  return (
    <div className={`stat ${gold ? 'stat-gold' : ''}`}>
      <span className="stat-icon"><Icon size={20} aria-hidden="true" /></span>
      <strong>{value}</strong>
      <span className="soft small">{label}</span>
    </div>
  )
}

// Words still in the notebook, counted by the day they were saved
function lastSevenDays(savedWords) {
  const key = (date) => new Date(date).toDateString()
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - i))
    return {
      label: date.toLocaleDateString('en', { weekday: 'short' }),
      count: savedWords.filter(w => w.dateAdded && key(w.dateAdded) === key(date)).length
    }
  })
}

export default function StatsView({ books, savedWords }) {
  const counts = bookCounts(books)
  const days = lastSevenDays(savedWords)
  const max = Math.max(1, ...days.map(d => d.count))

  return (
    <>
      <div className="page-title">
        <h1>Statistics</h1>
        <p className="soft">Your words and books on this device.</p>
      </div>

      <div className="stats">
        <StatTile icon={Languages} gold value={savedWords.length} label="Words saved" />
        <StatTile icon={Library} value={counts.total} label="Books" />
        <StatTile icon={BookOpen} gold value={counts.inProgress} label="In progress" />
        <StatTile icon={CheckCircle2} value={counts.finished} label="Finished" />
      </div>

      <section className="card" aria-labelledby="week-title">
        <h2 id="week-title">Words saved, last 7 days</h2>
        <ul className="week-chart">
          {days.map(({ label, count }, i) => (
            <li key={label} className={i === 6 ? 'is-today' : ''}>
              <span className="week-count">{count}</span>
              <span className="week-track" aria-hidden="true"><i style={{ height: `${(count / max) * 100}%` }} /></span>
              <span className="week-day">{label}</span>
            </li>
          ))}
        </ul>
      </section>

      {books.length > 0 && (
        <section className="card" aria-labelledby="progress-title">
          <h2 id="progress-title">Reading progress</h2>
          <ul className="book-rows">
            {books.map((book) => (
              <li key={book.id}>
                <Cover book={book} />
                <div>
                  <strong className="book-text">{book.title}</strong>
                  <div className="progress" aria-hidden="true"><i style={{ width: `${percentOf(book)}%` }} /></div>
                  <span className="soft small">Page {pageOf(book)} of {book.totalPages}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
