// Turns page text into tappable words and decides which word a tap belongs to.
// Pure functions: no React, no DOM.

const WORD = /[\p{L}\p{M}\p{N}]+(?:['’\-\u2010\u2011][\p{L}\p{M}\p{N}]+)*/gu
const LINE_END_HYPHEN = /[-\u2010\u00AD]/
// "Vor- und Nachteile": the hyphen stays, the words are not one word.
const NOT_A_CONTINUATION = /^(und|oder|bis|sowie|bzw)$/i
const MAX_CONTEXT = 500

// Split running text into words and the text between them.
export function splitWords(text) {
  const parts = []
  let last = 0
  for (const m of text.matchAll(WORD)) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index), isWord: false, index: last })
    parts.push({ text: m[0], isWord: true, index: m.index })
    last = m.index + m[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last), isWord: false, index: last })
  return parts
}

// Undo hyphenation in plain text: "Kranken-\nhaus" and soft hyphens become "Krankenhaus".
export function joinBrokenWords(text) {
  return text
    .replace(/\u00AD(?:\r?\n)?/g, '')
    .replace(/(\p{L})[-\u2010]\r?\n(\p{Ll}[\p{L}\p{M}]*)/gu, (all, before, next) =>
      NOT_A_CONTINUATION.test(next) ? all : before + next)
}

// "Dr. Müller", "z. B.", "am 3. Oktober": this full stop does not end a sentence.
const NOT_A_SENTENCE_END = /(?:^|[\s(])(?:Dr|Prof|Hr|Fr|St|Str|Nr|bzw|ca|vgl|\p{L}|\d{1,2})\.\s*$/u

// Returns a function that gives the sentence around a character position.
export function sentenceFinder(pageText, lang = 'de') {
  // A line break is only the end of a line here. Same length, so positions still match.
  const text = pageText.replace(/[\r\n]/g, ' ')
  let ranges
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    ranges = [...new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(text)]
      .map(s => ({ start: s.index, end: s.index + s.segment.length }))
  } else {
    ranges = [...text.matchAll(/[^.!?]+(?:[.!?]+|$)/g)]
      .map(m => ({ start: m.index, end: m.index + m[0].length }))
  }

  ranges = ranges.reduce((merged, r) => {
    const last = merged[merged.length - 1]
    if (last && NOT_A_SENTENCE_END.test(text.slice(last.start, last.end))) last.end = r.end
    else merged.push({ ...r })
    return merged
  }, [])

  return (index) => {
    const r = ranges.find(x => index >= x.start && index < x.end)
    if (!r) return ''
    let { start, end } = r
    if (end - start > MAX_CONTEXT) {
      start = Math.max(start, index - MAX_CONTEXT / 2)
      end = Math.min(end, index + MAX_CONTEXT / 2)
    }
    return text.slice(start, end).replace(/\s+/g, ' ').trim()
  }
}

/**
 * Build word boxes from positioned text pieces.
 * piece = { str, x, baseline, size, edges } where edges[i] is the left offset of
 * character i from x, and edges[str.length] is the full width.
 *
 * PDFs often cut one word into several pieces, and put several words into one,
 * so words are found in the joined text and not piece by piece.
 */
export function buildTokens(pieces, lang = 'de') {
  let text = ''
  const chars = [] // chars[i] belongs to text[i]; null where a separator was added
  let prev = null

  const push = (c, info) => { text += c; chars.push(info) }

  for (const p of pieces) {
    if (!p.str) continue
    if (prev) {
      const sameLine = Math.abs(p.baseline - prev.baseline) < Math.min(p.size, prev.size) * 0.5
      const gap = p.x - prev.right
      const size = Math.max(p.size, prev.size)
      if (!sameLine) push('\n', null)
      else if (gap > size * 0.15 || gap < -size * 0.5) push(' ', null)
    }
    for (let i = 0; i < p.str.length; i++) {
      push(p.str[i], { x0: p.x + p.edges[i], x1: p.x + p.edges[i + 1], baseline: p.baseline, size: p.size })
    }
    prev = { baseline: p.baseline, size: p.size, right: p.x + p.edges[p.str.length] }
  }

  // Invisible characters inside a word must not split it. Keep positions in step.
  let clean = ''
  const cleanChars = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (/[\u200B\uFEFF\u200E\u200F]/.test(c)) continue
    if (c === '\u00AD' && !/^\s*\n/.test(text.slice(i + 1, i + 4))) continue
    clean += c === '\u00A0' ? ' ' : c
    cleanChars.push(chars[i])
  }

  const tokens = []
  for (const m of clean.matchAll(WORD)) {
    const box = cleanChars.slice(m.index, m.index + m[0].length).filter(Boolean)
    if (!box.length) continue
    const x = Math.min(...box.map(c => c.x0))
    const right = Math.max(...box.map(c => c.x1))
    const size = Math.max(...box.map(c => c.size))
    const y = box[0].baseline - size * 0.9
    tokens.push(withCentre({
      word: m[0], group: tokens.length, index: m.index, end: m.index + m[0].length,
      x, y, w: right - x, h: size * 1.15
    }))
  }

  // Join words hyphenated across a line break: "Kranken-" + "haus".
  for (let i = 0; i < tokens.length - 1; i++) {
    const a = tokens[i]
    const b = tokens[i + 1]
    const between = clean.slice(a.end, b.index)
    if (LINE_END_HYPHEN.test(between[0] || '') && /^.\s*\n\s*$/.test(between) &&
        /^\p{Ll}/u.test(b.word) && !NOT_A_CONTINUATION.test(b.word)) {
      const joined = a.word + b.word
      for (const t of tokens) if (t.group === a.group) t.word = joined
      b.word = joined
      b.group = a.group
    }
  }

  const readable = clean.replace(/[-\u2010\u00AD](\s*\n\s*)(?=\p{Ll})/gu, (all, _s, at) =>
    // Same length as before, so positions still match.
    NOT_A_CONTINUATION.test(clean.slice(at + all.length).match(/^\p{L}+/u)?.[0] || '') ? all : '\u200B'.repeat(all.length))
  const sentenceAt = sentenceFinder(readable, lang)
  for (const t of tokens) t.sentence = sentenceAt(t.index).replace(/\u200B/g, '')
  return tokens
}

// Give OCR words (already boxed, in reading order) their sentence.
export function addSentences(tokens, lang = 'de') {
  let text = ''
  const starts = tokens.map(t => {
    const at = text.length
    text += `${t.raw || t.word} `
    return at
  })
  const sentenceAt = sentenceFinder(text, lang)
  return tokens.map((t, i) => ({ ...t, group: i, sentence: sentenceAt(starts[i]) }))
}

function withCentre(t) {
  return { ...t, cx: t.x + t.w / 2, cy: t.y + t.h / 2 }
}

/**
 * The word under the finger. A tap inside a word always gives that word; a tap in
 * a gap gives the word whose edge is nearest; a tap further than maxDist from
 * every word gives null.
 */
export function findTokenAt(tokens, x, y, maxDist = 14) {
  let best = null
  let bestDist = Infinity
  let bestCentre = Infinity
  for (const t of tokens) {
    const dx = Math.max(t.x - x, 0, x - (t.x + t.w))
    const dy = Math.max(t.y - y, 0, y - (t.y + t.h))
    const dist = Math.hypot(dx, dy)
    if (dist > maxDist || dist > bestDist) continue
    const centre = Math.abs(y - (t.y + t.h / 2)) + Math.abs(x - (t.x + t.w / 2)) / 1000
    if (dist < bestDist || centre < bestCentre) {
      best = t
      bestDist = dist
      bestCentre = centre
    }
  }
  return best
}
