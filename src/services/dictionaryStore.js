import { supabase } from './announcementService'

// The shared word list in Supabase. If it cannot be reached, reading still works:
// the word is then asked from Google.

export async function findInDictionary(word, sourceLang, targetLang) {
  const { data, error } = await supabase.from('dictionary').select('translation')
    .eq('source_lang', sourceLang).eq('target_lang', targetLang).eq('word', word)
    .abortSignal(AbortSignal.timeout(3000)).maybeSingle()
  if (error) throw new Error(error.message)
  return data?.translation || null
}

export async function addToDictionary(word, translation, sourceLang, targetLang) {
  const { error } = await supabase.from('dictionary').upsert(
    { word, translation, source_lang: sourceLang, target_lang: targetLang },
    { onConflict: 'source_lang,target_lang,word', ignoreDuplicates: true }
  )
  if (error) console.warn('[Dictionary] Word not saved:', error.message)
}

// A random-ish sample of the shared list (up to `limit` rows) for wrong answer options in quizzes.
// Any failure (offline, not signed in, timeout) gives an empty list: the quiz then uses saved words only.
export async function sampleDictionary(sourceLang, targetLang, limit = 60) {
  try {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return []
    const base = () => supabase.from('dictionary').select('word, translation', { count: 'exact' })
      .eq('source_lang', sourceLang).eq('target_lang', targetLang)
    const head = await base().range(0, 0).abortSignal(AbortSignal.timeout(3000))
    if (head.error) return []
    const total = head.count || 0
    if (total === 0) return []
    const from = Math.floor(Math.random() * Math.max(1, total - limit + 1))
    const { data, error } = await base().range(from, from + limit - 1).abortSignal(AbortSignal.timeout(3000))
    if (error || !Array.isArray(data)) return []
    return data
      .filter(r => r && typeof r.word === 'string' && typeof r.translation === 'string' && r.word.trim() && r.translation.trim())
      .map(r => ({ word: r.word.trim(), translation: r.translation.trim(), sourceLang, targetLang }))
  } catch {
    return []
  }
}
