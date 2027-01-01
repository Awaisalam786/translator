import React, { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, RotateCcw, XCircle } from 'lucide-react'
import Meaning from './Meaning'
import { MIN_WORDS, buildRound, meaningOf, quizPool } from '../utils/mcq'
import { POINTS_PER_CORRECT, logQuizAnswer } from '../utils/quizLog'

// Multiple choice: rounds of up to 10 questions from the saved words, with a result screen at the end
export default function McqQuiz({ savedWords, startWords, onTyping }) {
  const pool = useMemo(() => quizPool(savedWords), [savedWords])
  const [round, setRound] = useState(null) // { questions, index, picked, answers }
  const nextRef = useRef(null)
  const headRef = useRef(null)

  const start = (targets) => setRound({ questions: buildRound(pool, targets), index: 0, picked: null, answers: [] })

  // Opened from "Practise these": start at once with those words
  const started = useRef(false)
  useEffect(() => {
    if (started.current || pool.length < MIN_WORDS) return
    started.current = true
    const wanted = startWords?.length ? pool.filter(p => startWords.some(w => w.toLowerCase() === p.word.toLowerCase())) : []
    start(wanted.length ? wanted : pool)
  }, [pool]) // eslint-disable-line react-hooks/exhaustive-deps

  // Keep the screen in step: after answering, "Next" gets focus; a new question moves focus to its heading
  useEffect(() => { if (round?.picked) nextRef.current?.focus() }, [round?.picked])
  useEffect(() => { headRef.current?.focus() }, [round?.index])

  if (pool.length < MIN_WORDS) {
    return (
      <div className="practice mcq-empty">
        <h3>Save at least {MIN_WORDS} words to start multiple choice</h3>
        <p className="soft">Multiple choice needs {MIN_WORDS} saved words with different meanings. You have {pool.length}. You can still practise by typing.</p>
        <button type="button" className="btn btn-primary btn-block" onClick={onTyping}>Use the typing quiz</button>
      </div>
    )
  }
  if (!round) return null

  const { questions, index, picked, answers } = round
  const finished = index >= questions.length

  if (finished) {
    const correct = answers.filter(a => a.correct).length
    const missed = answers.filter(a => !a.correct).map(a => a.target)
    const percent = Math.round((correct / questions.length) * 100)
    return (
      <div className="practice mcq">
        <h3 tabIndex={-1} ref={headRef} className="mcq-title">Round finished</h3>
        <div className="mcq-result">
          <div className="stat"><strong>{correct} of {questions.length}</strong><span className="soft small">Correct</span></div>
          <div className="stat"><strong>{percent}%</strong><span className="soft small">Success</span></div>
          <div className="stat stat-gold"><strong>{correct * POINTS_PER_CORRECT}</strong><span className="soft small">Points</span></div>
        </div>
        <p className="soft small">{POINTS_PER_CORRECT} points for each correct answer.</p>
        {missed.length > 0 ? (
          <section aria-labelledby="mcq-missed">
            <h4 id="mcq-missed">Words to practise</h4>
            <ul className="rows word-cards">
              {missed.map(item => (
                <li key={item.word}>
                  <div className="rows-text">
                    <span className="deck-word book-text" lang={item.sourceLang || 'de'}>{item.word}</span>
                    <Meaning text={meaningOf(item)} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : <p><strong>Every answer was right.</strong></p>}
        {missed.length > 0 && <button type="button" className="btn btn-primary btn-block" onClick={() => start(missed)}>Practise missed words</button>}
        <button type="button" className={`btn btn-block ${missed.length ? '' : 'btn-primary'}`} onClick={() => start(pool)}><RotateCcw size={18} aria-hidden="true" />New round</button>
      </div>
    )
  }

  const q = questions[index]
  const wordFirst = q.kind === 'word-to-meaning'
  const long = wordFirst ? q.target.word.length > 16 : meaningOf(q.target).length > 48
  const choose = (option) => {
    if (picked) return
    logQuizAnswer(q.target.word, option.correct, 'mcq')
    setRound(r => ({ ...r, picked: option.key, answers: [...r.answers, { target: q.target, correct: option.correct }] }))
  }
  const next = () => setRound(r => ({ ...r, index: r.index + 1, picked: null }))
  const last = index === questions.length - 1
  const right = picked === q.target.word
  const so_far = answers.filter(a => a.correct).length

  return (
    <div className="practice mcq">
      <div>
        <p className="soft" tabIndex={-1} ref={headRef}>Question {index + 1} of {questions.length}</p>
        <div className="progress" role="progressbar" aria-label="Round progress" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={answers.length}><i style={{ width: `${(answers.length / questions.length) * 100}%` }} /></div>
      </div>
      <p className={`quiz-word ${long ? 'is-long' : ''}`} id="mcq-question">
        {wordFirst ? <span className="book-text" lang={q.target.sourceLang || 'de'}>{q.target.word}</span> : <Meaning text={meaningOf(q.target)} />}
      </p>
      <div role="group" aria-labelledby="mcq-prompt" className="mcq-options">
        <p id="mcq-prompt" className="soft mcq-prompt">{wordFirst ? 'What does it mean?' : 'Which word is this?'}</p>
        {q.options.map((o, i) => {
          const state = !picked ? '' : o.correct ? 'is-right' : o.key === picked ? 'is-wrong' : 'is-idle'
          return (
            <button key={o.key} type="button" className={`mcq-option ${state}`} aria-disabled={Boolean(picked)} onClick={() => choose(o)}>
              <span className="mcq-mark" aria-hidden="true">
                {state === 'is-right' ? <CheckCircle2 size={20} /> : state === 'is-wrong' ? <XCircle size={20} /> : i + 1}
              </span>
              <span className="mcq-text">{o.lang ? <span className="book-text" lang={o.lang}>{o.text}</span> : <Meaning text={o.text} />}</span>
              {state === 'is-right' && <span className="visually-hidden">Correct answer</span>}
              {state === 'is-wrong' && <span className="visually-hidden">Your answer, not correct</span>}
            </button>
          )
        })}
      </div>
      {picked && (
        <>
          <p role="status" className={`mcq-feedback ${right ? '' : 'is-wrong'}`}><strong>{right ? `Correct, +${POINTS_PER_CORRECT} points` : 'Not quite. The right answer is marked.'}</strong></p>
          <button type="button" ref={nextRef} className="btn btn-primary btn-block" onClick={next}>{last ? 'See result' : 'Next'}</button>
        </>
      )}
      {!picked && <p className="soft small">{so_far} correct so far</p>}
    </div>
  )
}
