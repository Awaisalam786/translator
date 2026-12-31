import { lookUpEnglish } from './wiktionary'

// Urdu backup for when Google does not answer: MyMemory's free public API.
// Going through English first gives far better Urdu than asking for the German word.

async function askMyMemory(text, from) {
  const res = await fetch(
    `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${from}|ur`,
    { signal: AbortSignal.timeout(6000) }
  )
  if (!res.ok) return null
  const data = await res.json()
  const answer = data.responseData?.translatedText?.trim()
  // Limit warnings and wrong matches come back in Latin letters
  const isUrdu = /^[\p{Script=Arabic}\p{P}\p{M}\p{N}\s\u200C]+$/u.test(answer || '')
  return Number(data.responseStatus) === 200 && isUrdu ? answer : null
}

export async function lookUpUrdu(word, lang) {
  const english = await lookUpEnglish(word, lang).catch(() => null)
  // The first meaning is the most common one: "lock, padlock; castle" -> "lock"
  const first = english?.split(/[,;]/)[0].trim()
  return (first && await askMyMemory(first, 'en')) || askMyMemory(word, lang)
}
