// Every quiz answer is kept on this device only: the last 2000, newest last.
export const QUIZ_LOG_KEY = 'leselampe_quiz_log'
export const QUIZ_LOG_CAP = 2000
export const POINTS_PER_CORRECT = 10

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

export function logQuizAnswer(word, correct, mode) {
  try {
    const list = readQuizLog()
    list.push({ word, correct: Boolean(correct), at: new Date().toISOString(), mode })
    localStorage.setItem(QUIZ_LOG_KEY, JSON.stringify(list.slice(-QUIZ_LOG_CAP)))
  } catch { /* storage full or blocked: the quiz still works */ }
}

// The last 7 days, counting today, in local time: from midnight six days ago
export function weekSummary(log, savedWords, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime()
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
    points: correct * POINTS_PER_CORRECT,
    hard
  }
}
