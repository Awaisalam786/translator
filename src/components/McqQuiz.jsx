import React, { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Heart, RotateCcw, Star, XCircle, Zap } from 'lucide-react'
import Meaning from './Meaning'
import {
  MCQ_DIRECTION_KEY, MCQ_MODE_KEY, MIN_WORDS, OPTIONS, ROUND_SIZE,
  buildRound, cycleTargets, distinctPairs, languageName, languagePair, meaningOf, quizPool, readChoice, shuffle, writeChoice
} from '../utils/mcq'
import { POINTS_PER_CORRECT, logQuizAnswer, readQuizLog } from '../utils/quizLog'
import {
  BADGES, CHALLENGE_LIVES, CHALLENGE_SIZE, answerPoints, comboMultiplier, currentBadges, levelInfo, readChallengeBest,
  readTotals, writeBadges, writeChallengeBest
} from '../utils/game'
import { BadgesRow, Burst, GamePanel, LevelBar } from './GameBits'
import { BOX_DAYS, MAX_BOX, STRONG_FROM, dueCount, pickSmart, readBoxes, recordAnswer } from '../utils/wordBoxes'
import { sampleDictionary } from '../services/dictionaryStore'

const DIRECTIONS = ['to-meaning', 'to-word', 'mixed']
const MODES = ['smart', 'all', 'challenge']

// Multiple choice: rounds of up to 10 questions from the learner's own saved words.
// Wrong options can also come from the shared word list, so a small word list still gets four options.
export default function McqQuiz({ savedWords, startWords, onTyping }) {
  const pool = useMemo(() => quizPool(savedWords), [savedWords])
  const pair = useMemo(() => languagePair(pool), [pool])
  const [direction, setDirection] = useState(() => readChoice(MCQ_DIRECTION_KEY, DIRECTIONS, 'mixed'))
  const [mode, setMode] = useState(() => readChoice(MCQ_MODE_KEY, MODES, 'smart'))
  const [phase, setPhase] = useState('setup') // 'setup', 'loading', 'short', 'round'
  const [round, setRound] = useState(null) // { questions, index, picked, answers }
  const nextRef = useRef(null)
  const headRef = useRef(null)
  const runId = useRef(0)

  const chooseDirection = (d) => { setDirection(d); writeChoice(MCQ_DIRECTION_KEY, d) }
  const chooseMode = (m) => { setMode(m); writeChoice(MCQ_MODE_KEY, m) }

  // targets: words to ask about; without them the chosen practice mode picks up to 10 (a challenge up to 20)
  const start = async (targets) => {
    const id = ++runId.current
    const challenge = !targets?.length && mode === 'challenge'
    setPhase('loading')
    const chosen = targets?.length
      ? shuffle(targets).slice(0, ROUND_SIZE)
      : challenge ? cycleTargets(pool, CHALLENGE_SIZE)
      : mode === 'smart' ? pickSmart(pool, readQuizLog(), readBoxes(), Date.now(), ROUND_SIZE) /* asked in priority order */ : shuffle(pool).slice(0, ROUND_SIZE)
    // One sample of the shared list per round; any failure just means fewer choices to pick from
    const lists = await Promise.all(distinctPairs(pool).map(p => sampleDictionary(p.source, p.target, 60)))
    if (id !== runId.current) return
    const built = buildRound(pool, chosen, { shared: lists.flat(), direction, size: challenge ? CHALLENGE_SIZE : ROUND_SIZE })
    if (built.short) { setRound(null); setPhase('short'); return }
    // What the learner had before this round, to tell what the round changed (level, badges, best)
    const log = readQuizLog(), boxes = readBoxes()
    setRound({
      questions: built.questions, index: 0, picked: null, answers: [],
      id: `${Date.now()}-${id}`, challenge, lives: CHALLENGE_LIVES, run: 0, bestRun: 0, points: 0,
      before: { points: readTotals(log).points, badges: currentBadges(log, boxes, pool), best: readChallengeBest() }
    })
    setPhase('round')
  }

  // Opened from "Practise these": start at once with those words
  const started = useRef(false)
  useEffect(() => {
    if (started.current || !startWords?.length || pool.length < MIN_WORDS) return
    started.current = true
    const wanted = pool.filter(p => startWords.some(w => w.toLowerCase() === p.word.toLowerCase()))
    if (wanted.length) start(wanted)
  }, [pool]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { runId.current++ }, [])

  // Keep the screen in step: after answering, "Next" gets focus; a new question moves focus to its heading
  useEffect(() => { if (round?.picked) nextRef.current?.focus() }, [round?.picked])
  useEffect(() => { if (phase === 'round') headRef.current?.focus() }, [round?.index, phase])

  const finished = Boolean(round) && round.index >= round.questions.length
  // Once a round is over, keep the earned badges and the challenge best on this device
  useEffect(() => {
    if (!finished) return
    writeBadges(currentBadges(readQuizLog(), readBoxes(), pool))
    if (round.challenge) {
      const right = round.answers.filter(a => a.correct).length
      if (right > readChallengeBest()) writeChallengeBest(right)
    }
  }, [finished]) // eslint-disable-line react-hooks/exhaustive-deps

  const src = languageName(pair.source), tgt = languageName(pair.target)
  const labels = { 'to-meaning': `${src} to ${tgt}`, 'to-word': `${tgt} to ${src}`, mixed: 'Mixed' }

  const settings = (
    <div className="mcq-settings">
      <div className="field">
        <span className="mcq-setting-label" id="mcq-dir-label">Ask me</span>
        <div className="segments" role="group" aria-labelledby="mcq-dir-label">
          {DIRECTIONS.map(d => <button key={d} type="button" aria-pressed={direction === d} onClick={() => chooseDirection(d)}>{labels[d]}</button>)}
        </div>
      </div>
      <div className="field">
        <span className="mcq-setting-label" id="mcq-mode-label">Words</span>
        <div className="segments" role="group" aria-labelledby="mcq-mode-label">
          <button type="button" aria-pressed={mode === 'smart'} onClick={() => chooseMode('smart')}>Smart practice</button>
          <button type="button" aria-pressed={mode === 'all'} onClick={() => chooseMode('all')}>All my words</button>
          <button type="button" aria-pressed={mode === 'challenge'} onClick={() => chooseMode('challenge')}>Challenge</button>
        </div>
        <p className="soft small">{mode === 'smart'
          ? 'Up to 10 words: the ones you got wrong first, then new words, then the ones you have not seen for the longest time.'
          : mode === 'all' ? 'Up to 10 of your saved words, picked at random.'
          : `${CHALLENGE_LIVES} lives. A wrong answer costs one life. It ends when your lives run out, or after ${CHALLENGE_SIZE} questions.${readChallengeBest() ? ` Your best: ${readChallengeBest()} correct.` : ''}`}</p>
      </div>
    </div>
  )

  if (pool.length < MIN_WORDS) {
    return (
      <div className="practice mcq-empty">
        <h3>Save a word to start multiple choice</h3>
        <p className="soft">Multiple choice asks about your own saved words, and they need a meaning. You can still practise by typing.</p>
        <button type="button" className="btn btn-primary btn-block" onClick={onTyping}>Use the typing quiz</button>
      </div>
    )
  }

  if (phase === 'short') {
    return (
      <div className="practice mcq-empty">
        <h3>Not enough words for four options</h3>
        <p className="soft">Each question needs {OPTIONS} different answers. You have {pool.length} saved {pool.length === 1 ? 'word' : 'words'} and the shared word list could not be reached. Save more words, or try again when you are online. You can still practise by typing.</p>
        <button type="button" className="btn btn-primary btn-block" onClick={() => start()}>Try again</button>
        <button type="button" className="btn btn-block" onClick={onTyping}>Use the typing quiz</button>
        {settings}
      </div>
    )
  }

  if (phase === 'loading') return <div className="practice mcq"><p className="soft" role="status">Getting your questions…</p></div>

  if (phase === 'setup' || !round) {
    return (
      <div className="practice mcq">
        <GamePanel savedWords={pool} only="level" />
        {settings}
        <button type="button" className="btn btn-primary btn-block" onClick={() => start()}>{mode === 'challenge' ? 'Start challenge' : 'Start round'}</button>
        <GamePanel savedWords={pool} only="rest" />
      </div>
    )
  }

  const { questions, index, picked, answers } = round

  if (finished) {
    const correct = answers.filter(a => a.correct).length
    const missed = answers.filter(a => !a.correct).map(a => a.target)
    const up = answers.filter(a => a.to > a.from)
    const weak = answers.filter(a => !a.correct)
    const percent = answers.length ? Math.round((correct / answers.length) * 100) : 0
    const { challenge } = round
    const log = readQuizLog()
    const roundPoints = round.points
    const lvBefore = levelInfo(round.before.points), lvAfter = levelInfo(readTotals(log).points)
    const levelUp = lvAfter.level > lvBefore.level
    const badgesNow = currentBadges(log, readBoxes(), pool)
    const fresh = badgesNow.filter(id => !round.before.badges.includes(id))
    const perfect = !challenge || round.lives > 0 ? correct === questions.length && questions.length >= 5 : false
    const newBest = challenge && correct > round.before.best && correct > 0
    const best = Math.max(round.before.best, challenge ? correct : 0)
    const due = dueCount(pool, readQuizLog(), readBoxes())
    const next = weak.length
      ? `Next: practise the ${weak.length} weak ${weak.length === 1 ? 'word' : 'words'} again. Smart practice asks them first.`
      : due > 0
        ? `Next: ${due} ${due === 1 ? 'word is' : 'words are'} due. Start another round.`
        : `Nothing is due right now. Words in box 2 come back after ${BOX_DAYS[2]} day, box 3 after ${BOX_DAYS[3]} days, box 4 after ${BOX_DAYS[4]} days.`
    return (
      <div className="practice mcq">
        <h3 tabIndex={-1} ref={headRef} className="mcq-title">{challenge ? (round.lives > 0 ? 'Challenge complete' : 'Challenge over') : 'Round finished'}</h3>
        {(perfect || levelUp || fresh.length > 0 || newBest) && (
          <div className="result-banner" role="status">
            <Burst />
            {perfect && <p><strong>Perfect round!</strong> Every answer was right.</p>}
            {levelUp && <p><strong>Level up!</strong> You are now level {lvAfter.level}.</p>}
            {fresh.map(id => <p key={id}><strong>New badge:</strong> {BADGES.find(x => x.id === id).name}</p>)}
            {newBest && <p><strong>New best!</strong> {correct} correct in a challenge.</p>}
          </div>
        )}
        {challenge && (
          <p className="mcq-next">You reached question {answers.length} of {questions.length}, with {correct} correct and {round.lives} {round.lives === 1 ? 'life' : 'lives'} left. Your best is {best} correct.</p>
        )}
        <div className="mcq-result">
          <div className="stat"><strong>{correct} of {answers.length}</strong><span className="soft small">Correct</span></div>
          <div className="stat"><strong>{percent}%</strong><span className="soft small">Success</span></div>
          <div className="stat stat-gold"><strong>{roundPoints}</strong><span className="soft small">Points</span></div>
        </div>
        {round.bestRun >= 2 && <p className="soft small">Longest run: {round.bestRun} right in a row.</p>}
        <LevelBar points={lvAfter.total} />
        <p className="soft small">{POINTS_PER_CORRECT} points for each correct answer, more with a combo. Every word sits in a box from 1 (weak) to {MAX_BOX}; a right answer moves it up one box, a wrong answer sends it back to box 1.</p>
        {up.length > 0 && (
          <section aria-labelledby="mcq-up">
            <h4 id="mcq-up">Moved up</h4>
            <ul className="rows word-cards">
              {up.map(a => (
                <li key={a.target.word}>
                  <div className="rows-text">
                    <span className="deck-word book-text" lang={a.target.sourceLang || 'de'}>{a.target.word}</span>
                    <Meaning text={meaningOf(a.target)} />
                  </div>
                  <span className="hard-count">Box {a.from} to {a.to}{a.to >= STRONG_FROM ? ', strong' : ''}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {weak.length > 0 ? (
          <section aria-labelledby="mcq-missed">
            <h4 id="mcq-missed">Still weak</h4>
            <ul className="rows word-cards">
              {weak.map(a => (
                <li key={a.target.word}>
                  <div className="rows-text">
                    <span className="deck-word book-text" lang={a.target.sourceLang || 'de'}>{a.target.word}</span>
                    <Meaning text={meaningOf(a.target)} />
                  </div>
                  <span className="hard-count">Box 1</span>
                </li>
              ))}
            </ul>
          </section>
        ) : <p><strong>Every answer was right.</strong></p>}
        <BadgesRow earned={badgesNow} fresh={fresh} />
        <p className="mcq-next">{next}</p>
        {missed.length > 0 && <button type="button" className="btn btn-primary btn-block" onClick={() => start(missed)}>Practise missed words</button>}
        {settings}
        <button type="button" className={`btn btn-block ${missed.length ? '' : 'btn-primary'}`} onClick={() => start()}><RotateCcw size={18} aria-hidden="true" />{challenge ? 'Try the challenge again' : 'New round'}</button>
      </div>
    )
  }

  const q = questions[index]
  const wordFirst = q.kind === 'word-to-meaning'
  const long = wordFirst ? q.target.word.length > 16 : meaningOf(q.target).length > 48
  const choose = (option) => {
    if (picked) return
    const pts = answerPoints(option.correct, round.run)
    logQuizAnswer(q.target.word, option.correct, round.challenge ? 'challenge' : 'mcq', { pts, round: round.id })
    const { from, to } = recordAnswer(q.target.word, option.correct)
    setRound(r => {
      const run = option.correct ? r.run + 1 : 0
      return {
        ...r, picked: option.key, run, bestRun: Math.max(r.bestRun, run), points: r.points + pts,
        lives: r.challenge && !option.correct ? r.lives - 1 : r.lives,
        answers: [...r.answers, { target: q.target, correct: option.correct, from, to, pts, mult: comboMultiplier(r.run) }]
      }
    })
  }
  const outOfLives = round.challenge && round.lives <= 0
  const last = index === questions.length - 1 || outOfLives
  const next = () => setRound(r => ({ ...r, index: last ? r.questions.length : r.index + 1, picked: null }))
  const right = Boolean(picked) && q.options.find(o => o.key === picked)?.correct
  const so_far = answers.filter(a => a.correct).length
  const lastAnswer = answers[answers.length - 1]
  const mult = comboMultiplier(round.run)

  return (
    <div className="practice mcq">
      <div>
        <p className="soft" tabIndex={-1} ref={headRef}>{round.challenge ? 'Challenge question' : 'Question'} {index + 1} of {questions.length}</p>
        <div className="progress" role="progressbar" aria-label="Round progress" aria-valuemin={0} aria-valuemax={questions.length} aria-valuenow={answers.length}><i style={{ width: `${(answers.length / questions.length) * 100}%` }} /></div>
      </div>
      <div className="mcq-hud">
        <span className="hud-points" aria-label={`${round.points} points this round`}><Star size={18} aria-hidden="true" /><strong>{round.points}</strong> points</span>
        {round.run > 0 && (
          <span className={`hud-combo ${mult > 1 ? 'is-on' : ''}`}>
            <Zap size={16} aria-hidden="true" />{mult > 1 ? `Combo x${mult}` : `${round.run} in a row`}
          </span>
        )}
        {round.challenge && (
          <span className="hud-lives" role="img" aria-label={`${round.lives} of ${CHALLENGE_LIVES} lives left`}>
            {Array.from({ length: CHALLENGE_LIVES }, (_, i) => <Heart key={i} size={20} aria-hidden="true" className={i < round.lives ? 'is-full' : 'is-lost'} />)}
          </span>
        )}
      </div>
      <p className={`quiz-word ${long ? 'is-long' : ''}`} id="mcq-question">
        {wordFirst ? <span className="book-text" lang={q.target.sourceLang || 'de'}>{q.target.word}</span> : <Meaning text={meaningOf(q.target)} />}
      </p>
      <div role="group" aria-labelledby="mcq-prompt" className="mcq-options">
        <p id="mcq-prompt" className="soft mcq-prompt">{wordFirst ? 'What does it mean?' : 'Which word is this?'}</p>
        {q.options.map((o, i) => {
          const state = !picked ? '' : o.correct ? 'is-right' : o.key === picked ? 'is-wrong' : 'is-idle'
          return (
            <button key={o.key} type="button" className={`mcq-option ${state} ${state === 'is-right' ? 'pop' : state === 'is-wrong' ? 'nudge' : ''}`} aria-disabled={Boolean(picked)} onClick={() => choose(o)}>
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
          <p role="status" className={`mcq-feedback ${right ? '' : 'is-wrong'}`}><strong>{right ? `Correct, +${lastAnswer?.pts ?? POINTS_PER_CORRECT} points${lastAnswer?.mult > 1 ? `, combo x${lastAnswer.mult}` : ''}` : round.challenge ? `Not quite. You lost a life${outOfLives ? ', and that was the last one' : ''}. The right answer is marked.` : 'Not quite. The right answer is marked.'}</strong></p>
          <button type="button" ref={nextRef} className="btn btn-primary btn-block" onClick={next}>{last ? 'See result' : 'Next'}</button>
        </>
      )}
      {!picked && <p className="soft small">{so_far} correct so far</p>}
    </div>
  )
}
