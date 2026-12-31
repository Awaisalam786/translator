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
