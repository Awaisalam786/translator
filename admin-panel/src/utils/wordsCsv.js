// Builds the Excel-ready word list. It only ever sees word, translation and language columns,
// so no learner ID or email can end up in the file.

const DOWNLOAD_HEADINGS = ['Word', 'Translation', 'From', 'To', 'Times looked up', 'In shared list']

// Excel reads text starting with = + - @ as a formula, so put a quote in front
const safeCell = (value) => {
  let text = value == null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

// dictionaryRows: { source_lang, target_lang, word, translation }
// lookupRows:     { source_lang, target_lang, word, translation } (no learner fields are read)
export function buildWordsCsv(dictionaryRows, lookupRows) {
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

  const rows = [...byKey.values()].sort((a, b) => b.times - a.times || a.word.localeCompare(b.word))
  const lines = [DOWNLOAD_HEADINGS.map(safeCell).join(',')]
  for (const r of rows) {
    lines.push([r.word, r.translation, r.from, r.to, r.times, r.inList].map(safeCell).join(','))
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
