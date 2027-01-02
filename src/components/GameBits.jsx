import React, { useMemo, useState } from 'react'
import { Award, CalendarCheck, Lock, Shield, Sparkles, Target } from 'lucide-react'
import { BADGES, GOALS, currentBadges, currentStreak, goalProgress, levelInfo, readGoal, readTotals, weekAnswers, writeGoal } from '../utils/game'
import { readQuizLog } from '../utils/quizLog'
import { readBoxes } from '../utils/wordBoxes'

const ICONS = { sparkles: Sparkles, target: Target, calendar: CalendarCheck, shield: Shield, award: Award }

// Small CSS-only burst for a perfect round, a level up or a new badge. Hidden when motion is reduced.
export function Burst() {
  return (
    <span className="burst" aria-hidden="true">
      {Array.from({ length: 14 }, (_, i) => {
        const angle = (i / 14) * Math.PI * 2
        return <i key={i} style={{ '--dx': `${Math.round(Math.cos(angle) * 70)}px`, '--dy': `${Math.round(Math.sin(angle) * 46)}px`, '--r': `${(i * 67) % 360}deg` }} />
      })}
    </span>
  )
}

export function LevelBar({ points }) {
  const lv = levelInfo(points)
  return (
    <div className="level">
      <div className="level-head">
        <strong className="level-name">Level {lv.level}</strong>
        <span className="soft small">{lv.total} points</span>
      </div>
      <div className="progress" role="progressbar" aria-label={`Progress to level ${lv.level + 1}`} aria-valuemin={0} aria-valuemax={lv.need} aria-valuenow={lv.into}><i style={{ width: `${lv.percent}%` }} /></div>
      <p className="soft small level-left">{lv.left} {lv.left === 1 ? 'point' : 'points'} to level {lv.level + 1}</p>
      <details className="level-rules">
        <summary>How levels work</summary>
        <p className="soft small">You earn 10 points for each correct answer. A combo gives more: x2 after 3 right in a row, x3 after 6. Level 2 needs 100 points in total, level 3 needs 300, level 4 needs 600, level 5 needs 1000. Each level needs 100 more points than the one before.</p>
      </details>
    </div>
  )
}

export function StreakBox({ streak }) {
  const { days, practisedToday } = streak
  return (
    <div className="streak">
      <span className="streak-icon"><CalendarCheck size={22} aria-hidden="true" /></span>
      <div>
        <strong className="streak-days">{days} {days === 1 ? 'day' : 'days'}</strong>
        <p className="soft small">
          {practisedToday ? 'Done for today. See you tomorrow.' : days > 0 ? 'Practise today to keep it' : 'Answer a question today to start a streak'}
        </p>
      </div>
    </div>
  )
}

export function GoalRing({ answered, goal, onGoal }) {
  const g = goalProgress(answered, goal)
  const R = 34, C = 2 * Math.PI * R
  const arc = goal && g.percent > 0 ? <circle r={R} cx="44" cy="44" strokeDasharray={`${(g.percent / 100) * C} ${C}`} transform="rotate(-90 44 44)" /> : null
  return (
    <div className="goal">
      {goal ? (
        <div className="goal-ring" role="img" aria-label={`${answered} of ${goal} questions this week`}>
          <svg viewBox="0 0 88 88" width="88" height="88" aria-hidden="true">
            <circle className="goal-track" r={R} cx="44" cy="44" />
            {arc && <g className="goal-outline" fill="none">{arc}</g>}
            {arc && <g className="goal-arc" fill="none">{arc}</g>}
          </svg>
          <span className="goal-num"><strong>{Math.min(answered, 999)}</strong><span className="soft small">of {goal}</span></span>
        </div>
      ) : null}
      <div className="goal-text">
        <strong>Weekly goal</strong>
        <p className="soft small">
          {!goal ? 'Pick how many questions you want to answer each week.' : g.done ? 'Goal reached this week. Well done.' : `${goal - answered} more ${goal - answered === 1 ? 'question' : 'questions'} this week. The week counts the last 7 days.`}
        </p>
        <div className="segments goal-pick" role="group" aria-label="Weekly goal, questions per week">
          {GOALS.map(v => <button key={v} type="button" aria-pressed={goal === v} onClick={() => onGoal(v)}>{v}</button>)}
        </div>
      </div>
    </div>
  )
}

export function BadgesRow({ earned, fresh = [] }) {
  return (
    <div>
      <h3 className="week-sub" id="badges-title">Badges</h3>
      <ul className="badges" aria-labelledby="badges-title">
        {BADGES.map(b => {
          const Icon = ICONS[b.icon], got = earned.includes(b.id)
          return (
            <li key={b.id} className={`badge ${got ? 'is-earned' : 'is-locked'} ${fresh.includes(b.id) ? 'is-new' : ''}`}>
              <span className="badge-icon">{got ? <Icon size={20} aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />}</span>
              <span className="badge-text">
                <strong>{b.name}</strong>
                <span className="small">{b.rule}</span>
                <span className="visually-hidden">{got ? 'Earned' : 'Locked'}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Level, streak, weekly goal and badges for the Quiz home and the Statistics screen. All worked out from this device.
export function GamePanel({ savedWords, only }) {
  const [goal, setGoal] = useState(readGoal)
  const data = useMemo(() => {
    const log = readQuizLog(), boxes = readBoxes()
    return { totals: readTotals(log), streak: currentStreak(log), answered: weekAnswers(log), badges: currentBadges(log, boxes, savedWords) }
  }, [savedWords])
  const pick = (v) => { setGoal(v); writeGoal(v) }
  return (
    <div className="game-panel">
      {only !== 'rest' && <LevelBar points={data.totals.points} />}
      {only !== 'level' && (
        <>
          <div className="game-row">
            <StreakBox streak={data.streak} />
            <GoalRing answered={data.answered} goal={goal} onGoal={pick} />
          </div>
          <BadgesRow earned={data.badges} />
        </>
      )}
    </div>
  )
}
