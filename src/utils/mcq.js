// Multiple choice rounds, built from saved words only.
export const ROUND_SIZE = 10
export const MIN_WORDS = 4

const PLACEHOLDERS = ['', '…', '...']
export const meaningOf = (item) => (!item.translation || PLACEHOLDERS.includes(item.translation)) ? item.word : item.translation
const norm = (text) => text.toLowerCase().replace(/\s+/g, ' ').trim()

export function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// Words that have a real meaning, one per distinct meaning, so no two options can read the same
export function quizPool(savedWords) {
  const seenMeanings = new Set()
  const seenWords = new Set()
  const pool = []
  for (const item of savedWords) {
    if (!item?.word || !item.translation || PLACEHOLDERS.includes(item.translation)) continue
    const m = norm(item.translation), w = norm(item.word)
    if (m === w || seenMeanings.has(m) || seenWords.has(w)) continue
    seenMeanings.add(m); seenWords.add(w)
    pool.push(item)
  }
  return pool
}

// targets: the words to ask about (default: the whole pool). Wrong options always come from the pool.
export function buildRound(pool, targets = pool, size = ROUND_SIZE) {
  const chosen = shuffle(targets).slice(0, size)
  const kinds = shuffle(chosen.map((_, i) => (i % 2 ? 'word-to-meaning' : 'meaning-to-word')))
  return chosen.map((target, i) => {
    const kind = kinds[i]
    const toOption = (item, correct) => ({
      key: item.word,
      text: kind === 'word-to-meaning' ? meaningOf(item) : item.word,
      lang: kind === 'word-to-meaning' ? null : (item.sourceLang || 'de'),
      correct
    })
    const wrong = shuffle(pool.filter(p => p.word !== target.word)).slice(0, 3).map(p => toOption(p, false))
    return { target, kind, options: shuffle([toOption(target, true), ...wrong]) }
  })
}
