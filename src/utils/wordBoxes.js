// A simple Leitner box for every saved word, kept on this device only.
// Box 1 = weak or new, box 4 = strong. A right answer moves a word up one box, a wrong answer sends it back to box 1.
export const WORD_BOXES_KEY = 'leselampe_word_boxes'
export const MAX_BOX = 4
export const STRONG_FROM = 3
const DAY = 24 * 60 * 60 * 1000
// Days before a word in this box is due again. Box 1 is due at the next round.
export const BOX_DAYS = { 1: 0, 2: 1, 3: 3, 4: 7 }

const keyOf = (word) => String(word).toLowerCase().trim()

export function readBoxes() {
  try {
    const raw = JSON.parse(localStorage.getItem(WORD_BOXES_KEY) || '{}')
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const clean = {}
    for (const [k, v] of Object.entries(raw)) if (Number.isInteger(v) && v >= 1 && v <= MAX_BOX) clean[k] = v
    return clean
  } catch {
    return {}
  }
}

export function writeBoxes(boxes) {
  try { localStorage.setItem(WORD_BOXES_KEY, JSON.stringify(boxes)) } catch { /* storage full or blocked: practice still works */ }
}

export const boxOf = (boxes, word) => boxes[keyOf(word)] || 1
export const nextBox = (box, correct) => (correct ? Math.min(MAX_BOX, box + 1) : 1)

// Returns { boxes, from, to } without touching storage
export function applyAnswer(boxes, word, correct) {
  const from = boxOf(boxes, word)
  const to = nextBox(from, correct)
  return { boxes: { ...boxes, [keyOf(word)]: to }, from, to }
}

export function recordAnswer(word, correct) {
  const { boxes, from, to } = applyAnswer(readBoxes(), word, correct)
  writeBoxes(boxes)
  return { from, to }
}

// When each word was last answered (ms) and whether that answer was right, from the quiz log
export function lastAnswers(log) {
  const last = new Map()
  for (const e of log) {
    const k = keyOf(e.word), at = Date.parse(e.at)
    const prev = last.get(k)
    if (!prev || at >= prev.at) last.set(k, { at, correct: e.correct })
  }
  return last
}

// Box 1 is always due. Other boxes are due once enough days have passed since the last answer.
// A word in a higher box with no answer in the log is treated as due (nothing shows when it was seen).
export function isDue(box, lastAt, now = Date.now()) {
  if (box <= 1) return true
  if (lastAt == null) return true
  return now - lastAt >= BOX_DAYS[box] * DAY
}

// Smart practice: 1) answered wrong last time, most recent first, 2) never quizzed,
// 3) the rest: due words first, then the ones not seen for the longest time.
export function pickSmart(pool, log, boxes, now = Date.now(), size = 10, rng = Math.random) {
  const last = lastAnswers(log)
  const wrong = [], fresh = [], rest = []
  for (const item of pool) {
    const k = keyOf(item.word), l = last.get(k)
    if (l && !l.correct) wrong.push({ item, at: l.at })
    else if (!l && boxes[k] == null) fresh.push({ item, r: rng() })
    else {
      const at = l ? l.at : 0
      rest.push({ item, at, due: isDue(boxOf(boxes, item.word), l ? l.at : null, now) })
    }
  }
  wrong.sort((a, b) => b.at - a.at)
  fresh.sort((a, b) => a.r - b.r)
  rest.sort((a, b) => (a.due === b.due ? a.at - b.at : a.due ? -1 : 1))
  return [...wrong, ...fresh, ...rest].slice(0, size).map(x => x.item)
}

export function dueCount(pool, log, boxes, now = Date.now()) {
  const last = lastAnswers(log)
  return pool.filter(item => isDue(boxOf(boxes, item.word), last.get(keyOf(item.word))?.at ?? null, now)).length
}

// Strong words (box 3 or 4) among the words that are still saved
export function strongSummary(boxes, savedWords) {
  const strong = savedWords.filter(w => (boxes[keyOf(w.word)] || 1) >= STRONG_FROM).length
  return { strong, total: savedWords.length }
}
