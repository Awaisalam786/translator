import React from 'react'
import { BookOpen, CheckCircle2, Languages, Library, ListChecks, Percent, Star } from 'lucide-react'
import Meaning from './Meaning'
import { meaningOf } from '../utils/mcq'
import { readQuizLog, weekSummary } from '../utils/quizLog'
import { MAX_BOX, STRONG_FROM, readBoxes, strongSummary } from '../utils/wordBoxes'
import { GamePanel } from './GameBits'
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

export default function StatsView({ books, savedWords, onPractise }) {
  const counts = bookCounts(books)
  const days = lastSevenDays(savedWords)
  const max = Math.max(1, ...days.map(d => d.count))
  const quiz = weekSummary(readQuizLog(), savedWords)
  const { strong, total } = strongSummary(readBoxes(), savedWords)

  return (
    <>
      <div className="page-title">
        <h1>Statistics</h1>
        <p className="soft">Your words and books on this device.</p>
      </div>

      <div className="stats">
        <StatTile icon={Languages} value={savedWords.length} label="Words saved" />
        <StatTile icon={Library} value={counts.total} label="Books" />
        <StatTile icon={BookOpen} value={counts.inProgress} label="In progress" />
        <StatTile icon={CheckCircle2} gold value={counts.finished} label="Finished" />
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

      <section className="card" aria-labelledby="quiz-week-title">
        <h2 id="quiz-week-title">This week</h2>
        <GamePanel savedWords={savedWords} />
        {total > 0 && <p className="week-strong"><strong>{strong} of {total}</strong> saved {total === 1 ? 'word is' : 'words are'} strong (box {STRONG_FROM} or {MAX_BOX}).</p>}
        {quiz.answered === 0 ? (
          <div className="week-empty">
            <p className="soft">Take a quiz to see your week.</p>
            <button type="button" className="btn btn-primary" onClick={() => onPractise?.([])}>Go to the quiz</button>
          </div>
        ) : (
          <>
            <p className="soft small">The last 7 days on this device. Each correct answer earns 10 points, more with a combo.</p>
            <div className="stats stats-home">
              <StatTile icon={ListChecks} value={quiz.answered} label="Quizzes answered" />
              <StatTile icon={Percent} value={`${quiz.percent}%`} label="Success rate" />
              <StatTile icon={Star} gold value={quiz.points} label="Points" />
            </div>
            <h3 id="hard-title" className="week-sub">Hard words this week</h3>
            {quiz.hard.length === 0 ? (
              <p className="soft">No wrong answers this week, or those words are no longer saved.</p>
            ) : (
              <>
                <ul className="rows word-cards" aria-labelledby="hard-title">
                  {quiz.hard.map(({ item, wrong }) => (
                    <li key={item.word}>
                      <div className="rows-text">
                        <span className="deck-word book-text" lang={item.sourceLang || 'de'}>{item.word}</span>
                        <Meaning text={meaningOf(item)} />
                      </div>
                      <span className="hard-count">{wrong} wrong</span>
                    </li>
                  ))}
                </ul>
                <button type="button" className="btn btn-primary btn-block" onClick={() => onPractise?.(quiz.hard.map(h => h.item.word))}>Practise these</button>
              </>
            )}
          </>
        )}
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
