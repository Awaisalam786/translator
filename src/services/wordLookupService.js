import { supabase } from './announcementService'

// Saves each looked-up word so the admin panel can show it.
// Only the word is saved: not the sentence and not the book.
export async function logWordLookup({ word, translation, sourceLang, targetLang }) {
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return
    const { error } = await supabase.from('word_lookups').insert({
      user_id: session.user.id,
      word: word.slice(0, 100),
      translation: translation ? translation.slice(0, 300) : null,
      source_lang: sourceLang,
      target_lang: targetLang
    })
    if (error) console.warn('[WordLookup] Not saved:', error.message)
  } catch (e) {
    console.warn('[WordLookup] Not saved:', e)
  }
}
