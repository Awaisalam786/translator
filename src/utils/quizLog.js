// Every quiz answer is kept on this device only: the last 2000, newest last.
export const QUIZ_LOG_KEY = 'leselampe_quiz_log'
export const QUIZ_LOG_CAP = 2000
export const POINTS_PER_CORRECT = 10
export const MAX_ENTRY_POINTS = 30 // 10 points x the highest combo multiplier (x3)
// Answers that fall off the end of the log are added up here, so totals and levels never go down
export const LOG_ARCHIVE_KEY = 'leselampe_log_archive'

// Points of one log entry. Older entries (and typed answers) have no "pts": 10 for a right answer.
export function pointsOf(e) {
  if (Number.isFinite(e?.pts)) return Math.min(MAX_ENTRY_POINTS, Math.max(0, Math.round(e.pts)))
  return e?.correct ? POINTS_PER_CORRECT : 0
}

export function readArchive() {
  try {
    const a = JSON.parse(localStorage.getItem(LOG_ARCHIVE_KEY) || '{}')
    const n = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)
    return { points: n(a?.points), correct: n(a?.correct) }
  } catch {
    return { points: 0, correct: 0 }
  }
}

export function readQuizLog() {
  try {
    const list = JSON.parse(localStorage.getItem(QUIZ_LOG_KEY) || '[]')
    return Array.isArray(list)
      ? list.filter(e => e && typeof e.word === 'string' && typeof e.correct === 'boolean' && !Number.isNaN(Date.parse(e.at)))
      : []
  } catch {
    return []
  }
}

// extra: { pts, round } from the multiple choice game: points earned (with combo) and the round it belongs to
export function logQuizAnswer(word, correct, mode, extra = {}) {
  try {
    const list = readQuizLog()
    const entry = { word, correct: Boolean(correct), at: new Date().toISOString(), mode }
    if (Number.isFinite(extra.pts)) entry.pts = extra.pts
    if (extra.round) entry.round = String(extra.round)
    list.push(entry)
    const dropped = list.slice(0, Math.max(0, list.length - QUIZ_LOG_CAP))
    if (dropped.length) {
      const a = readArchive()
      localStorage.setItem(LOG_ARCHIVE_KEY, JSON.stringify({
        points: a.points + dropped.reduce((t, e) => t + pointsOf(e), 0),
        correct: a.correct + dropped.filter(e => e.correct).length
      }))
    }
    localStorage.setItem(QUIZ_LOG_KEY, JSON.stringify(list.slice(-QUIZ_LOG_CAP)))
  } catch { /* storage full or blocked: the quiz still works */ }
}

// The last 7 days, counting today, in local time: from midnight six days ago
export const weekStart = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime()

export function weekSummary(log, savedWords, now = new Date()) {
  const start = weekStart(now)
  const week = log.filter(e => Date.parse(e.at) >= start)
  const correct = week.filter(e => e.correct).length
  const wrong = new Map()
  for (const e of week) {
    if (!e.correct) wrong.set(e.word.toLowerCase(), (wrong.get(e.word.toLowerCase()) || 0) + 1)
  }
  // Only words that are still saved can be shown with a meaning and practised
  const hard = savedWords
    .filter(w => wrong.has(w.word.toLowerCase()))
    .map(w => ({ item: w, wrong: wrong.get(w.word.toLowerCase()) }))
    .sort((a, b) => b.wrong - a.wrong)
    .slice(0, 5)
  return {
    answered: week.length,
    correct,
    percent: week.length ? Math.round((correct / week.length) * 100) : 0,
    points: week.reduce((t, e) => t + pointsOf(e), 0),
    hard
  }
}
