// Builds the Excel-ready word list. It only ever sees word, translation, synonym and language columns,
// so no learner ID or email can end up in the file.

const DOWNLOAD_HEADINGS = ['Word', 'Translation', 'From', 'To', 'Times looked up', 'In shared list', 'Synonyms', 'Synonym count']

// Excel reads text starting with = + - @ as a formula, so put a quote in front
const safeCell = (value) => {
  let text = value == null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// Groups synonym rows { source_lang, word, synonym, times_seen } by language and word.
// Most often seen first, so the strongest synonyms lead the list.
export function groupSynonyms(synonymRows = []) {
  const map = new Map()
  for (const r of synonymRows || []) {
    if (!r || !r.synonym) continue
    const key = `${r.source_lang}|${r.word}`
    if (!map.has(key)) map.set(key, [])
    map.get(key).push(r)
  }
  for (const [key, list] of map) {
    list.sort((a, b) => (b.times_seen || 0) - (a.times_seen || 0) || String(a.synonym).localeCompare(String(b.synonym)))
    map.set(key, list.map(r => r.synonym))
  }
  return map
}

// dictionaryRows: { source_lang, target_lang, word, translation }
// lookupRows:     { source_lang, target_lang, word, translation } (no learner fields are read)
export function buildWordsCsv(dictionaryRows, lookupRows, synonymRows = []) {
  const byKey = new Map()
  const keyOf = (r) => `${r.source_lang}|${r.target_lang}|${r.word}`

  for (const r of dictionaryRows) {
    byKey.set(keyOf(r), { word: r.word, translation: r.translation || '', from: r.source_lang, to: r.target_lang, times: 0, inList: 'Yes' })
  }
  for (const r of lookupRows) {
    const key = keyOf(r)
    const row = byKey.get(key) || { word: r.word, translation: r.translation || '', from: r.source_lang, to: r.target_lang, times: 0, inList: 'No' }
    row.times += 1
    if (!row.translation && r.translation) row.translation = r.translation
    byKey.set(key, row)
  }

  const synonymsOf = groupSynonyms(synonymRows)
  // words that only have synonyms saved still belong in the list
  const haveWord = new Set([...byKey.values()].map(r => `${r.from}|${r.word}`))
  for (const [key, list] of synonymsOf) {
    if (haveWord.has(key) || !list.length) continue
    const i = key.indexOf('|')
    byKey.set(`${key}|`, { word: key.slice(i + 1), translation: '', from: key.slice(0, i), to: '', times: 0, inList: 'No' })
  }

  const rows = [...byKey.values()].sort((a, b) => b.times - a.times || a.word.localeCompare(b.word))
  const lines = [DOWNLOAD_HEADINGS.map(safeCell).join(',')]
  for (const r of rows) {
    const syn = synonymsOf.get(`${r.from}|${r.word}`) || []
    lines.push([r.word, r.translation, r.from, r.to, r.times, r.inList, syn.join(' | '), syn.length].map(safeCell).join(','))
  }
  // BOM at the start tells Excel the file is UTF-8, so Urdu shows correctly
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}

export function downloadWordsCsv(csvText, now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0')
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `leselampe-words-${date}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
