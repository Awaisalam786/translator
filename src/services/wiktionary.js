// English meanings from Wiktionary's public API. Used when Google does not answer.
// Text is CC BY-SA 4.0; the credit is in the library footer.

const API = 'https://en.wiktionary.org/api/rest_v1/page/definition/'

async function fetchEntries(word, lang) {
  const res = await fetch(API + encodeURIComponent(word), { signal: AbortSignal.timeout(6000) })
  if (res.status === 404) return []
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return ((await res.json())[lang] || []).flatMap(e => e.definitions)
}

const parse = (html) => new DOMParser().parseFromString(html, 'text/html').body

// "third-person singular present of fangen" -> "fangen"
function baseWordOf(definition) {
  return parse(definition).querySelector('.form-of-definition-link')?.textContent.trim() || null
}

function plainMeaning(definition) {
  const body = parse(definition)
  body.querySelectorAll('style, dl, ul, ol, .usage-label-sense').forEach(el => el.remove())
  return body.textContent
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,;:.])/g, '$1')
    .replace(/^[\s,;:.]+|[\s,;:.]+$/g, '')
}

function shortMeaning(definitions) {
  const seen = new Set()
  const meanings = []
  for (const { definition } of definitions) {
    if (baseWordOf(definition)) continue
    // Keep only the words not already listed: "lock, padlock" then "lock" adds nothing
    const parts = plainMeaning(definition).split(/\s*[,;]\s*/).filter(p => p && !seen.has(p))
    parts.forEach(p => seen.add(p))
    if (parts.length) meanings.push(parts.slice(0, 3).join(', '))
    if (meanings.length === 3) break
  }
  // Long explanations are cut to the first meaning, which is the most common one
  const all = meanings.join('; ')
  return all.length <= 90 ? all : (meanings[0] || '').slice(0, 200)
}

export async function lookUpEnglish(word, lang) {
  let entries = await fetchEntries(word, lang)
  // Verbs and adjectives are capitalised at the start of a sentence: "Hören Sie"
  if (!entries.length && word !== word.toLowerCase()) entries = await fetchEntries(word.toLowerCase(), lang)

  const meaning = shortMeaning(entries)
  if (meaning) return meaning

  const base = entries.map(e => baseWordOf(e.definition)).find(Boolean)
  return base ? shortMeaning(await fetchEntries(base, lang)) || null : null
}
