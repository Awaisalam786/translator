import { logMobileDebug } from '../components/DebugOverlay'
import { supabase } from './announcementService'
import { lookUpEnglish } from './wiktionary'
import { lookUpUrdu } from './urdu'
import { findInDictionary, addToDictionary } from './dictionaryStore'

// Translation, Synonyms & Pronunciation Pipeline

const GOOGLE_GTX_URL = 'https://translate.googleapis.com/translate_a/single'
const OPENTHESAURUS_DE_URL = 'https://www.openthesaurus.de/synonyme/search'
const DATAMUSE_URL = 'https://api.datamuse.com/words'

// In-memory + localStorage Caches
const translationCache = new Map()
const synonymCache = new Map()

// Helper to sanitize translation output
function sanitizeText(str) {
  if (!str) return ''
  return str
    .replace(/[\r\n\t\x00-\x1F\x7F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

// ── 1. Translation ─────────────────────────────────────────────────────────────

const trimToWord = (word) => (word || '').replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')

// Our own endpoint (api/translate.js): Google Apps Script, with the sentence as context.
async function translateInContext(word, sourceLang, targetLang, sentence) {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) return null
  const res = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ word, sentence, from: sourceLang, to: targetLang }),
    signal: AbortSignal.timeout(8000)
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return sanitizeText((await res.json()).translation)
}

// Google, straight from the reader's own browser. Translates the word alone.
async function translateWithGoogle(word, sourceLang, targetLang) {
  const url = `${GOOGLE_GTX_URL}?client=gtx&sl=${sourceLang}&tl=${targetLang}&dt=t&q=${encodeURIComponent(word)}`
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return sanitizeText((await res.json())?.[0]?.[0]?.[0])
}

// Returns null when the word could not be translated.
export async function translateWord(word, sourceLang = 'de', targetLang = 'en', sentenceContext = '') {
  const cleanWord = trimToWord(word)
  if (!cleanWord) return '—'
  if (sourceLang === targetLang) return cleanWord

  // Kept for this visit. The sentence matters only for backup answers, but one key serves both.
  // Case is kept: "Bank" and "bank" can differ in German.
  const cacheKey = JSON.stringify([cleanWord, sourceLang, targetLang, sentenceContext])
  if (translationCache.has(cacheKey)) return translationCache.get(cacheKey)

  // 1. The shared word list: any word a student has tapped before
  try {
    const known = await findInDictionary(cleanWord, sourceLang, targetLang)
    if (known) {
      translationCache.set(cacheKey, known)
      return known
    }
  } catch (err) {
    logMobileDebug(`⚠️ [TranslationService] Dictionary failed for "${cleanWord}": ${err.message}`)
  }

  // 2. A new word: ask Google once and add it to the list for everyone
  try {
    const translated = await translateWithGoogle(cleanWord, sourceLang, targetLang)
    if (translated) {
      translationCache.set(cacheKey, translated)
      addToDictionary(cleanWord, translated, sourceLang, targetLang).catch(() => {})
      return translated
    }
  } catch (err) {
    logMobileDebug(`⚠️ [TranslationService] Google failed for "${cleanWord}": ${err.message}`)
  }

  // 3. Google sometimes refuses. Free dictionaries answer for English and Urdu.
  const backup = { en: lookUpEnglish, ur: lookUpUrdu }[targetLang]
  if (backup) {
    try {
      const meaning = await backup(cleanWord, sourceLang)
      if (meaning) {
        translationCache.set(cacheKey, meaning)
        addToDictionary(cleanWord, meaning, sourceLang, targetLang).catch(() => {})
        return meaning
      }
    } catch (err) {
      logMobileDebug(`⚠️ [TranslationService] Dictionary backup failed for "${cleanWord}": ${err.message}`)
    }
  }

  // 4. Optional backup for when Google blocks the browser. Off until it is set up in Vercel.
  try {
    const translated = await translateInContext(cleanWord, sourceLang, targetLang, sentenceContext)
    if (translated) {
      translationCache.set(cacheKey, translated)
      return translated
    }
  } catch (err) {
    logMobileDebug(`⚠️ [TranslationService] Backup failed for "${cleanWord}": ${err.message}`)
  }

  return null
}

// ── 2. Synonyms in Original Book Language ──────────────────────────────────────

export async function fetchSynonyms(word, sourceLang = 'de', sentenceContext = '') {
  if (!word || !word.trim()) return []

  const cleanWord = trimToWord(word)
  if (cleanWord.length < 2) return []

  const cacheKey = `${cleanWord.toLowerCase()}_${sourceLang}`
  if (synonymCache.has(cacheKey)) {
    return synonymCache.get(cacheKey)
  }

  let synonyms = []

  // German Synonyms via OpenThesaurus
  if (sourceLang === 'de') {
    try {
      const url = `${OPENTHESAURUS_DE_URL}?q=${encodeURIComponent(cleanWord)}&format=application/json`
      const res = await fetch(url)
      if (res.ok) {
        const data = await res.json()
        const found = []
        for (const synset of (data.synsets || [])) {
          for (const term of (synset.terms || [])) {
            const t = sanitizeText(term.term)
            if (t && t.toLowerCase() !== cleanWord.toLowerCase() && !found.includes(t)) {
              found.push(t)
              if (found.length >= 3) break
            }
          }
          if (found.length >= 3) break
        }
        synonyms = found
      }
    } catch (e) {
      console.warn('[Synonyms] OpenThesaurus failed:', e)
    }
  }

  // English or general synonyms via Datamuse
  if (synonyms.length === 0) {
    try {
      const url = `${DATAMUSE_URL}?rel_syn=${encodeURIComponent(cleanWord)}`
      const res = await fetch(url)
      if (res.ok) {
        const data = await res.json()
        if (Array.isArray(data)) {
          synonyms = data
            .map(item => sanitizeText(item.word))
            .filter(w => w && w.toLowerCase() !== cleanWord.toLowerCase())
            .slice(0, 3)
        }
      }
    } catch (e) {
      console.warn('[Synonyms] Datamuse failed:', e)
    }
  }

  synonymCache.set(cacheKey, synonyms)
  return synonyms
}

// ── 3. Pronunciation (Web Speech API) ──────────────────────────────────────────

export function speakWord(word, langCode = 'de') {
  if (!('speechSynthesis' in window) || !word) return

  window.speechSynthesis.cancel()

  const utterance = new SpeechSynthesisUtterance(word)
  const fullLocale = getLocaleCode(langCode)
  utterance.lang = fullLocale
  utterance.rate = 0.9

  // Find matching native voice if available
  const voices = window.speechSynthesis.getVoices()
  const matchingVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(langCode.toLowerCase()))
  if (matchingVoice) {
    utterance.voice = matchingVoice
  }

  window.speechSynthesis.speak(utterance)
}

// ── Translation Cache Management (Safe clear without deleting books/vocab) ──

export function getTranslationCacheCount() {
  let count = translationCache.size + synonymCache.size
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith('leselampe_trans_cache_')) {
        count++
      }
    }
  } catch (e) {}
  return count
}

export function clearTranslationCacheOnly() {
  translationCache.clear()
  synonymCache.clear()

  try {
    const keysToRemove = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith('leselampe_trans_cache_')) {
        keysToRemove.push(key)
      }
    }
    keysToRemove.forEach(k => localStorage.removeItem(k))
  } catch (e) {}

  logMobileDebug('[TranslationService] ✅ Translation cache cleared successfully. (Books & Vocabulary intact)')
  return true
}

function getLocaleCode(langCode) {
  const map = {
    de: 'de-DE',
    fr: 'fr-FR',
    es: 'es-ES',
    en: 'en-US',
    it: 'it-IT',
    pt: 'pt-PT',
    ru: 'ru-RU',
    ur: 'ur-PK',
    ar: 'ar-SA',
    hi: 'hi-IN',
    tr: 'tr-TR',
    nl: 'nl-NL',
    zh: 'zh-CN',
    ja: 'ja-JP',
    ko: 'ko-KR'
  }
  return map[langCode] || 'de-DE'
}
