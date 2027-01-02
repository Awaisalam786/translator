// Multiple choice rounds, built from saved words only.
export const ROUND_SIZE = 10
export const MIN_WORDS = 1      // saved words needed to start
export const OPTIONS = 4        // answers shown for each question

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

const ARTICLE = /^(der|die|das|ein|eine)\s+/i
const bareWord = (w) => norm(w).replace(ARTICLE, '')
// "to run, race; (sport)" -> ['run', 'race']
const parts = (text) => norm(String(text).replace(/\([^)]*\)/g, '')).split(/[,;/،؛]/).map(p => p.trim().replace(/^(to|the|a|an)\s+/, '')).filter(Boolean)
const pairOf = (item) => `${item.sourceLang || 'de'}>${item.targetLang || 'en'}`

// True when a candidate could be confused with the target: same word, or a shared meaning
export function clashes(target, cand) {
  if (bareWord(cand.word) === bareWord(target.word)) return true
  const a = parts(meaningOf(target))
  return parts(meaningOf(cand)).some(p => a.includes(p))
}

// Higher = looks more like the correct answer (same capital letter, article, word count, length, verb or not)
export function similarity(kind, target, cand) {
  let s = 0
  const cap = (w) => /^[A-ZÄÖÜ]/.test(w.replace(ARTICLE, ''))
  if (cap(target.word) === cap(cand.word)) s += 2
  const art = (w) => (w.match(ARTICLE) || [''])[0].toLowerCase().trim()
  if (art(target.word) && art(target.word) === art(cand.word)) s += 1
  const a = kind === 'word-to-meaning' ? meaningOf(target) : target.word
  const b = kind === 'word-to-meaning' ? meaningOf(cand) : cand.word
  if (a.trim().split(/\s+/).length === b.trim().split(/\s+/).length) s += 1
  if (/^to\s/i.test(a) === /^to\s/i.test(b)) s += 1
  s += 1 - Math.min(1, Math.abs(a.length - b.length) / Math.max(a.length, b.length, 1))
  return s
}

// The wrong options for one question. Saved words of the learner come first, then the shared dictionary rows.
// Never the correct answer and never two equal options (case-insensitive, trimmed).
export function pickDistractors(target, kind, saved, shared = [], count = OPTIONS - 1, rng = Math.random) {
  const textOf = (item) => kind === 'word-to-meaning' ? meaningOf(item) : item.word
  const taken = new Set([norm(textOf(target))])
  const out = []
  for (const tier of [saved, shared]) {
    const ranked = tier
      .filter(c => c && c.word && c.translation && !PLACEHOLDERS.includes(c.translation) && pairOf(c) === pairOf(target))
      .map(c => ({ c, score: similarity(kind, target, c) + rng() * 0.8 }))
      .sort((x, y) => y.score - x.score)
    for (const { c } of ranked) {
      if (out.length >= count) break
      const key = norm(textOf(c))
      if (!key || taken.has(key) || clashes(target, c)) continue
      taken.add(key)
      out.push(c)
    }
    if (out.length >= count) break
  }
  return out
}

export const KINDS = { 'to-meaning': ['word-to-meaning'], 'to-word': ['meaning-to-word'], mixed: ['word-to-meaning', 'meaning-to-word'] }

// targets: saved words to ask about. Questions always come from them; extra rows only give wrong options.
// direction: 'to-meaning' (book word -> meaning), 'to-word' (meaning -> book word) or 'mixed'.
// short: true when some question could not get four options.
export function buildRound(pool, targets = pool, { shared = [], direction = 'mixed', size = ROUND_SIZE, rng = Math.random } = {}) {
  const chosen = targets.slice(0, size)
  const kinds = KINDS[direction] || KINDS.mixed
  const order = kinds.length === 1 ? chosen.map(() => kinds[0]) : shuffle(chosen.map((_, i) => kinds[i % 2]))
  let short = false
  const questions = chosen.map((target, i) => {
    const kind = order[i]
    const wrong = pickDistractors(target, kind, pool.filter(p => p !== target), shared, OPTIONS - 1, rng)
    if (wrong.length < OPTIONS - 1) short = true
    const toOption = (item, correct) => {
      const text = kind === 'word-to-meaning' ? meaningOf(item) : item.word
      return { key: norm(text), text, lang: kind === 'word-to-meaning' ? null : (item.sourceLang || 'de'), correct }
    }
    return { target, kind, options: shuffle([toOption(target, true), ...wrong.map(w => toOption(w, false))]) }
  })
  return { questions, short }
}

const NAMES = { de: 'German', en: 'English', ur: 'Urdu' }
export function languageName(code) {
  if (NAMES[code]) return NAMES[code]
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code } catch { return code }
}

// The language pair of the saved words (the most common one): { source: 'de', target: 'ur' }
export function languagePair(items) {
  const count = new Map()
  for (const it of items) { const k = pairOf(it); count.set(k, (count.get(k) || 0) + 1) }
  const [best] = [...count.entries()].sort((a, b) => b[1] - a[1])
  const [source, target] = (best ? best[0] : 'de>en').split('>')
  return { source, target }
}

export function distinctPairs(items) {
  return [...new Set(items.map(pairOf))].map(k => { const [source, target] = k.split('>'); return { source, target } })
}

// The learner's last choices stay on this device
export const MCQ_DIRECTION_KEY = 'leselampe_mcq_direction'
export const MCQ_MODE_KEY = 'leselampe_mcq_mode'
export function readChoice(key, allowed, fallback) {
  try { const v = localStorage.getItem(key); return allowed.includes(v) ? v : fallback } catch { return fallback }
}
export function writeChoice(key, value) {
  try { localStorage.setItem(key, value) } catch { /* blocked: the choice just is not remembered */ }
}

// Challenge rounds can be longer than the word list: go through the words in a new random order as often
// as needed, and never ask the same word twice in a row.
export function cycleTargets(pool, size) {
  const out = []
  while (out.length < size && pool.length) {
    let block = shuffle(pool)
    if (pool.length > 1 && out.length && block[0] === out[out.length - 1]) block = [...block.slice(1), block[0]]
    out.push(...block)
  }
  return out.slice(0, size)
}
