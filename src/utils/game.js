// Game layer for practice: points, combo, levels, daily streak, badges, weekly goal and challenge best.
// Everything is worked out from what is stored on this device (the quiz log and the word boxes).
import { POINTS_PER_CORRECT, pointsOf, readArchive, weekStart } from './quizLog.js'
import { STRONG_FROM } from './wordBoxes.js'

// ── Points and combo ──────────────────────────────────────────────────────
export const COMBO_AT = { 2: 3, 3: 6 } // x2 after 3 right in a row, x3 after 6
// run = right answers in a row before this one, inside the round
export function comboMultiplier(run) {
  return run >= COMBO_AT[3] ? 3 : run >= COMBO_AT[2] ? 2 : 1
}
export const answerPoints = (correct, run) => (correct ? POINTS_PER_CORRECT * comboMultiplier(run) : 0)

// ── Levels ────────────────────────────────────────────────────────────────
// Level n starts at 50 * n * (n - 1) points: level 2 at 100, level 3 at 300, level 4 at 600.
// Each level needs 100 more points than the one before.
export const levelStart = (n) => 50 * n * (n - 1)
export function levelInfo(points) {
  const total = Math.max(0, Math.floor(points) || 0)
  let level = 1
  while (levelStart(level + 1) <= total) level++
  const from = levelStart(level), to = levelStart(level + 1)
  return { level, total, from, to, into: total - from, need: to - from, left: to - total, percent: Math.round(((total - from) / (to - from)) * 100) }
}

export function totalsOf(log, archive = { points: 0, correct: 0 }) {
  return {
    points: archive.points + log.reduce((t, e) => t + pointsOf(e), 0),
    correct: archive.correct + log.filter(e => e.correct).length
  }
}
export const readTotals = (log) => totalsOf(log, readArchive())

// ── Daily streak (local days) ─────────────────────────────────────────────
const DAY = 86400000
// A number per local calendar day. Built from the local year, month and day, so a day is always 1 apart
// from the next, also when the clocks change and a day has 23 or 25 hours.
export const dayNumber = (date) => Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY)

export function activeDays(log) {
  const days = new Set()
  for (const e of log) {
    const d = new Date(e.at)
    if (!Number.isNaN(d.getTime())) days.add(dayNumber(d))
  }
  return [...days].sort((a, b) => a - b)
}

// Days in a row with at least one answer. A streak stays alive through today until the day is over:
// if nothing was answered today yet, it still counts up to yesterday.
export function currentStreak(log, now = new Date()) {
  const days = new Set(activeDays(log))
  const today = dayNumber(now)
  const practisedToday = days.has(today)
  let d = practisedToday ? today : today - 1
  let count = 0
  while (days.has(d)) { count++; d-- }
  return { days: count, practisedToday }
}

export function longestStreak(log) {
  let best = 0, run = 0, prev = null
  for (const d of activeDays(log)) {
    run = prev !== null && d === prev + 1 ? run + 1 : 1
    best = Math.max(best, run)
    prev = d
  }
  return best
}

// ── Rounds ────────────────────────────────────────────────────────────────
// Perfect round: 10 of 10 right in one multiple choice round (or 20 of 20 in a challenge).
export function perfectRounds(log) {
  const rounds = new Map()
  for (const e of log) {
    if (!e.round) continue
    const r = rounds.get(e.round) || { n: 0, right: 0, mode: e.mode }
    r.n++; if (e.correct) r.right++
    rounds.set(e.round, r)
  }
  return [...rounds.values()].filter(r => r.right === r.n && r.n >= (r.mode === 'challenge' ? 20 : 10)).length
}

// ── Badges ────────────────────────────────────────────────────────────────
export const BADGES = [
  { id: 'first', name: 'First quiz', rule: 'Answer your first question', icon: 'sparkles' },
  { id: 'perfect', name: 'Perfect round', rule: 'Get 10 of 10 right in one round', icon: 'target' },
  { id: 'streak5', name: '5-day streak', rule: 'Practise 5 days in a row', icon: 'calendar' },
  { id: 'streak7', name: '7-day streak', rule: 'Practise 7 days in a row', icon: 'calendar' },
  { id: 'strong25', name: '25 strong words', rule: `Get 25 words into box ${STRONG_FROM} or 4`, icon: 'shield' },
  { id: 'correct100', name: '100 correct answers', rule: 'Answer 100 questions correctly', icon: 'award' }
]

// Strong words (box 3 or 4). With saved words given, only words that are still saved count.
export function strongCount(boxes, savedWords) {
  if (savedWords) return savedWords.filter(w => (boxes[String(w.word).toLowerCase().trim()] || 1) >= STRONG_FROM).length
  return Object.values(boxes).filter(b => b >= STRONG_FROM).length
}

// Ids of the badges the log and boxes earn right now
export function earnedBadges(log, boxes, { archive = { points: 0, correct: 0 }, savedWords } = {}) {
  const best = longestStreak(log)
  const done = {
    first: log.length > 0 || archive.correct > 0 || archive.points > 0,
    perfect: perfectRounds(log) >= 1,
    streak5: best >= 5,
    streak7: best >= 7,
    strong25: strongCount(boxes, savedWords) >= 25,
    correct100: totalsOf(log, archive).correct >= 100
  }
  return BADGES.filter(b => done[b.id]).map(b => b.id)
}

// Badges stay earned once earned: the ids are also kept on this device
export const BADGES_KEY = 'leselampe_badges'
export function readBadges() {
  try {
    const list = JSON.parse(localStorage.getItem(BADGES_KEY) || '[]')
    return Array.isArray(list) ? list.filter(id => BADGES.some(b => b.id === id)) : []
  } catch { return [] }
}
export function writeBadges(ids) {
  try { localStorage.setItem(BADGES_KEY, JSON.stringify(ids)) } catch { /* not remembered */ }
}
export const mergeBadges = (computed, stored) => BADGES.filter(b => computed.includes(b.id) || stored.includes(b.id)).map(b => b.id)
export function currentBadges(log, boxes, savedWords) {
  return mergeBadges(earnedBadges(log, boxes, { archive: readArchive(), savedWords }), readBadges())
}

// ── Weekly goal ───────────────────────────────────────────────────────────
export const GOALS = [25, 50, 100]
export const GOAL_KEY = 'leselampe_weekly_goal'
export function readGoal() {
  try { const v = Number(localStorage.getItem(GOAL_KEY)); return GOALS.includes(v) ? v : null } catch { return null }
}
export function writeGoal(v) {
  try { localStorage.setItem(GOAL_KEY, String(v)) } catch { /* not remembered */ }
}
// Real answers in the last 7 days (the same week as the "This week" box)
export const weekAnswers = (log, now = new Date()) => log.filter(e => Date.parse(e.at) >= weekStart(now)).length
export const goalProgress = (answered, goal) => ({ answered, goal, percent: goal ? Math.min(100, Math.round((answered / goal) * 100)) : 0, done: Boolean(goal) && answered >= goal })

// ── Challenge ─────────────────────────────────────────────────────────────
export const CHALLENGE_LIVES = 3
export const CHALLENGE_SIZE = 20
export const CHALLENGE_BEST_KEY = 'leselampe_challenge_best'
export function readChallengeBest() {
  try { const v = Number(localStorage.getItem(CHALLENGE_BEST_KEY)); return Number.isInteger(v) && v > 0 ? v : 0 } catch { return 0 }
}
export function writeChallengeBest(v) {
  try { localStorage.setItem(CHALLENGE_BEST_KEY, String(v)) } catch { /* not remembered */ }
}
