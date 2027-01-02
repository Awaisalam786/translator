import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL_KEY = 'leselampe_supabase_url'
const SUPABASE_KEY_KEY = 'leselampe_supabase_anon_key'

// Prioritize environment variables VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
const envUrl = import.meta.env.VITE_SUPABASE_URL
const envKey = import.meta.env.VITE_SUPABASE_ANON_KEY

let currentUrl = envUrl || localStorage.getItem(SUPABASE_URL_KEY) || 'https://ppyaxlytlrjtqdpbtjnk.supabase.co'
let currentKey = envKey || localStorage.getItem(SUPABASE_KEY_KEY) || 'sb_publishable_xfT7EODlWKoMGeJTt7GMHA_qNvN3el-'

let supabase = createClient(currentUrl, currentKey)

export function getSupabaseCredentials() {
  return {
    url: envUrl || localStorage.getItem(SUPABASE_URL_KEY) || '',
    key: envKey || localStorage.getItem(SUPABASE_KEY_KEY) || ''
  }
}

export function configureSupabase(url, key) {
  if (url && key) {
    localStorage.setItem(SUPABASE_URL_KEY, url.trim())
    localStorage.setItem(SUPABASE_KEY_KEY, key.trim())
    supabase = createClient(url.trim(), key.trim())
    return true
  }
  return false
}

// ── Supabase Auth Admin Authentication ─────────────────────────────────────────
export async function supabaseAdminLogin(email, password) {
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) return { success: false, error: error.message }
    return { success: true, user: data.user, session: data.session }
  } catch (e) {
    return { success: false, error: e.message }
  }
}

export async function supabaseAdminLogout() {
  // Offline, signOut can hang on retries: remove the saved login by hand first so the sign-in form sticks
  try {
    Object.keys(localStorage).filter(key => /^sb-.*-auth-token/.test(key)).forEach(key => localStorage.removeItem(key))
  } catch {}
  try {
    await Promise.race([supabase.auth.signOut({ scope: 'local' }), new Promise(resolve => setTimeout(resolve, 1500))])
  } catch (e) {}
}

export async function getSupabaseUser() {
  try {
    const { data: { user } } = await supabase.auth.getUser()
    return user
  } catch {
    return null
  }
}

// Tells a dead connection apart from a dead session. A lost connection keeps the
// saved login; a rejected or expired login is cleared so the sign-in form can open.
export async function getSupabaseUserState() {
  try {
    // Supabase retries a dead connection for a long time: give up waiting after a few seconds
    const waited = new Promise(resolve => setTimeout(() => resolve({ data: null, error: { name: 'AuthRetryableFetchError', message: 'timeout' } }), 6000))
    const { data, error } = await Promise.race([supabase.auth.getUser(), waited])
    if (data?.user) return { user: data.user, offline: false, expired: false }
    if (error) {
      const message = String(error.message || '')
      const network = error.name === 'AuthRetryableFetchError' || error.status === 0 || error.status >= 500 || /fetch|network|timeout/i.test(message)
      if (network) return { user: null, offline: true, expired: false }
      try { await supabase.auth.signOut({ scope: 'local' }) } catch {}
      return { user: null, offline: false, expired: true }
    }
    return { user: null, offline: false, expired: false }
  } catch {
    return { user: null, offline: true, expired: false }
  }
}

// ── Delete User via Secure Supabase Edge Function ──────────────────────────────
export async function deleteUserAccount(userId) {
  try {
    const { data, error } = await supabase.functions.invoke('delete-user', {
      body: { userId }
    })

    if (error) return { success: false, error: error.message }
    if (data?.error) return { success: false, error: data.error }
    return { success: true }
  } catch (e) {
    // Direct profile deletion fallback
    try {
      const { error: profError } = await supabase.from('profiles').delete().eq('id', userId)
      if (!profError) return { success: true }
    } catch {}
    return { success: false, error: e.message }
  }
}

// The fetch functions below return null when the table could not be read. An empty list means it is empty.
// ── Fetch Registered User Profiles Live from Supabase ────────────────────────
export async function fetchSupabaseProfiles() {
  try {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: false })

    if (data && !error) {
      return data.map(p => ({
        id: p.id,
        email: p.email || 'No email registered',
        role: p.role || 'student',
        created_at: p.created_at ? new Date(p.created_at).toLocaleDateString() : 'N/A',
        trial_started_at: p.trial_started_at,
        status: 'Active'
      }))
    }
  } catch (e) {
    console.warn('[Supabase] fetchProfiles error:', e)
  }
  return null
}

// ── Words Students Looked Up ──────────────────────────────────────────────────
export async function fetchWordLookups() {
  const [recent, stats] = await Promise.all([
    supabase.from('word_lookups').select('*').order('created_at', { ascending: false }).limit(200),
    supabase.rpc('word_lookup_stats')
  ])
  const error = recent.error || stats.error
  if (error) {
    console.warn('[Supabase] fetchWordLookups error:', error)
    return { error: error.message, recent: [], total: 0, daily: {}, top: [] }
  }
  return { error: '', recent: recent.data, ...stats.data }
}

// ── Shared Dictionary ─────────────────────────────────────────────────────────
const dictionaryRow = (query, d) => query
  .eq('source_lang', d.source_lang).eq('target_lang', d.target_lang).eq('word', d.word)

export async function fetchDictionary(search = '') {
  let query = supabase.from('dictionary')
    .select('source_lang, target_lang, word, translation, created_at', { count: 'exact' })
    .order('created_at', { ascending: false }).limit(100)
  if (search.trim()) query = query.ilike('word', `%${search.trim().replace(/[\\%_]/g, '\\$&')}%`)
  const { data, count, error } = await query
  return { error: error?.message || '', rows: data || [], count: count || 0 }
}

// Row security skips rows silently for non-admins, so check that a row really changed
export async function updateDictionaryWord(d, translation) {
  const { data, error } = await dictionaryRow(supabase.from('dictionary').update({ translation }), d).select('word')
  return error?.message || (data.length ? '' : 'Not changed. Is this login an admin?')
}

export async function deleteDictionaryWord(d) {
  const { data, error } = await dictionaryRow(supabase.from('dictionary').delete(), d).select('word')
  return error?.message || (data.length ? '' : 'Not deleted. Is this login an admin?')
}

// Row security hides all data from anyone who is not an admin in the profiles table
export async function isSupabaseAdmin() {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) throw new Error(error.message) // a lost connection is not the same as "not an admin"
  return data === true
}

// ── Fetch Settings from Supabase ──────────────────────────────────────────────
export async function fetchSupabaseSettings() {
  try {
    const { data, error } = await supabase.from('settings').select('*').order('id').limit(1).single()
    if (data && !error) {
      return {
        jazzCashNumber: data.jazz_cash_number || '0300-1234567',
        jazzCashTitle: data.jazz_cash_title || 'Awais Alam',
        easyPaisaNumber: data.easy_paisa_number || '0300-1234567',
        easyPaisaTitle: data.easy_paisa_title || 'Awais Alam',
        subscriptionFee: data.subscription_fee || 500,
        trialEnabled: data.trial_enabled === true
      }
    }
  } catch (e) {
    console.warn('[Supabase] fetchSettings error:', e)
  }
  return null
}

// ── Update Settings in Supabase ──────────────────────────────────────────────
// Returns '' when saved, otherwise what went wrong
export async function updateSupabaseSettings(settings) {
  const { data: row, error: readError } = await supabase.from('settings').select('id').order('id').limit(1).maybeSingle()
  if (readError || !row) return readError?.message || 'The settings row is missing.'

  const fields = {
    jazz_cash_number: settings.jazzCashNumber,
    jazz_cash_title: settings.jazzCashTitle,
    easy_paisa_number: settings.easyPaisaNumber,
    easy_paisa_title: settings.easyPaisaTitle,
    subscription_fee: Number(settings.subscriptionFee)
  }
  let { data, error } = await supabase.from('settings').update({ ...fields, trial_enabled: settings.trialEnabled === true }).eq('id', row.id).select('id')
  // The trial_enabled column comes from migration 016. Until it is run, the other settings still save.
  if (error && /trial_enabled/.test(error.message)) {
    ;({ data, error } = await supabase.from('settings').update(fields).eq('id', row.id).select('id'))
    if (!error && data.length && settings.trialEnabled) return 'Saved, but the trial switch needs migration 016 in Supabase first.'
  }
  return error?.message || (data.length ? '' : 'Not saved. Is this login an admin?')
}

// ── Fetch & Generate Licenses in Supabase ────────────────────────────────────
export async function fetchSupabaseLicenses() {
  try {
    const { data, error } = await supabase.from('licenses').select('*').order('created_at', { ascending: false })
    if (data && !error) {
      return data.map(d => ({
        key: d.key,
        type: d.type,
        createdAt: d.created_at ? new Date(d.created_at).toLocaleDateString() : 'N/A',
        status: d.status,
        user_id: d.user_id
      }))
    }
  } catch (e) {
    console.warn('[Supabase] fetchLicenses error:', e)
  }
  return null
}

export async function generateSupabaseLicense(type = '1 Month', userId = null) {
  const part1 = Math.random().toString(36).substring(2, 6).toUpperCase()
  const part2 = Math.random().toString(36).substring(2, 6).toUpperCase()
  const key = `LESE-${part1}-${part2}`

  const expiresAt = new Date()
  if (type === '6 Months') expiresAt.setMonth(expiresAt.getMonth() + 6)
  else if (type === 'Lifetime') expiresAt.setFullYear(expiresAt.getFullYear() + 50)
  else expiresAt.setMonth(expiresAt.getMonth() + 1)

  const payload = {
    key,
    user_id: userId,
    type,
    created_at: new Date().toISOString(),
    expires_at: expiresAt.toISOString(),
    status: 'Active'
  }

  try {
    const { data, error } = await supabase.from('licenses').insert([payload]).select().single()
    if (data && !error) {
      return {
        key: data.key,
        user_id: data.user_id,
        type: data.type,
        createdAt: data.created_at ? new Date(data.created_at).toLocaleDateString() : 'N/A',
        status: data.status
      }
    }
    return { error: error?.message || 'The key was not saved.' }
  } catch (e) {
    return { error: e.message }
  }
}

// ── Fetch & Manage Payments in Supabase ──────────────────────────────────────
export async function fetchSupabasePayments() {
  try {
    const { data, error } = await supabase.from('payments').select('*').order('created_at', { ascending: false })
    if (data && !error) {
      return data.map(p => ({
        id: p.id,
        user_id: p.user_id,
        phone: p.phone,
        trxId: p.trx_id,
        provider: p.provider,
        amount: p.amount,
        status: p.status,
        date: p.date,
        generatedKey: p.generated_key,
        createdAt: p.created_at
      }))
    }
  } catch (e) {
    console.warn('[Supabase] fetchPayments error:', e)
  }
  return null
}

export async function approveSupabasePayment(paymentId) {
  const { data, error } = await supabase.rpc('approve_payment', { p_payment_id: paymentId })
  return error ? { success: false, error: error.message } : { success: true, key: data }
}

// ── Fetch & Publish Announcements in Supabase ───────────────────────────────
export async function fetchSupabaseAnnouncements() {
  try {
    const { data, error } = await supabase.from('announcements').select('*').order('created_at', { ascending: false })
    if (data && !error) {
      return data.map(a => ({
        id: a.id,
        title: a.title,
        message: a.message,
        date: a.date,
        version: a.version
      }))
    }
  } catch (e) {
    console.warn('[Supabase] fetchAnnouncements error:', e)
  }
  return null
}

export async function publishSupabaseAnnouncement(title, message, version = '2.1.0') {
  const payload = {
    id: `ann_${Date.now()}`,
    title,
    message,
    version,
    date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    created_at: new Date().toISOString()
  }

  try {
    const { data, error } = await supabase.from('announcements').insert([payload]).select().single()
    if (data && !error) return data
    return { error: error?.message || 'The notice was not saved.' }
  } catch (e) {
    return { error: e.message }
  }
}

// ── Production Announcement Ticker CRUD ─────────────────────────────────────
export async function fetchSupabaseAnnouncementBar() {
  try {
    const { data, error } = await supabase
      .from('site_announcements')
      .select('*')
      .limit(1)
      .maybeSingle()

    if (error) return null // the default below is only for an empty table
    if (data) {
      return {
        id: data.id || 'default_announcement',
        announcement_text: data.announcement_text || data.message || '',
        message: data.announcement_text || data.message || '',
        enabled: data.enabled !== undefined ? Boolean(data.enabled) : Boolean(data.is_active),
        is_active: data.enabled !== undefined ? Boolean(data.enabled) : Boolean(data.is_active),
        speed: data.speed || 'normal',
        background_color: data.background_color || '#dd2635',
        text_color: data.text_color || '#ffffff',
        font_size: data.font_size || '14px',
        font_weight: data.font_weight || '600',
        pause_on_hover: data.pause_on_hover !== undefined ? Boolean(data.pause_on_hover) : true,
        loop: data.loop !== undefined ? Boolean(data.loop) : true,
        show_icon: data.show_icon !== undefined ? Boolean(data.show_icon) : true,
        icon: data.icon || '📢',
        link_url: data.link_url || '',
        updated_at: data.updated_at
      }
    }
  } catch (e) {
    console.warn('[Supabase] fetchAnnouncementBar error:', e)
    return null
  }

  return {
    id: 'default_announcement',
    announcement_text: '🎉 Welcome to Leselampe! Read German books & tap any word for instant translations.',
    message: '🎉 Welcome to Leselampe! Read German books & tap any word for instant translations.',
    enabled: true,
    is_active: true,
    speed: 'normal',
    background_color: '#dd2635',
    text_color: '#ffffff',
    font_size: '14px',
    font_weight: '600',
    pause_on_hover: true,
    loop: true,
    show_icon: true,
    icon: '📢',
    link_url: ''
  }
}

export async function updateSupabaseAnnouncementBar(annData) {
  const textMsg = annData.announcement_text || annData.message || ''
  const isEnabled = annData.enabled !== undefined ? Boolean(annData.enabled) : Boolean(annData.is_active)

  const payload = {
    id: annData.id || 'default_announcement',
    announcement_text: textMsg,
    message: textMsg,
    enabled: isEnabled,
    is_active: isEnabled,
    speed: annData.speed || 'normal',
    background_color: annData.background_color || '#dd2635',
    text_color: annData.text_color || '#ffffff',
    font_size: annData.font_size || '14px',
    font_weight: annData.font_weight || '600',
    pause_on_hover: annData.pause_on_hover !== undefined ? Boolean(annData.pause_on_hover) : true,
    loop: annData.loop !== undefined ? Boolean(annData.loop) : true,
    show_icon: annData.show_icon !== undefined ? Boolean(annData.show_icon) : true,
    icon: annData.icon || '📢',
    link_url: annData.link_url || '',
    updated_at: new Date().toISOString()
  }

  // Broadcast to localStorage for instant local sync across tabs
  try {
    localStorage.setItem('leselampe_announcement_live_config', JSON.stringify(payload))
  } catch (e) {}

  const { data, error } = await supabase
    .from('site_announcements')
    .upsert([payload], { onConflict: 'id' })
    .select()
    .single()
  return error ? { success: false, error: error.message } : { success: true, data }
}

// ── Word export (Excel) ───────────────────────────────────────────────────────
// Reads only word and language columns, never user_id, so learners are not exported.
// Pages through the table, because one request returns at most 1,000 rows.
async function readAllRows(table, columns, order) {
  const rows = []
  for (let from = 0; ; from += 1000) {
    let query = supabase.from(table).select(columns)
    for (const column of order) query = query.order(column)
    const { data, error } = await query.range(from, from + 999)
    if (error) return { error: error.message, rows: [] }
    rows.push(...data)
    if (data.length < 1000) return { error: '', rows }
  }
}

// Synonyms have no learner column at all. A failed read (table missing, no access) is
// returned as synonymError so the word list can still be used without synonyms.
export async function fetchSynonyms() {
  try {
    const { error, rows } = await readAllRows('word_synonyms', 'source_lang, word, synonym, times_seen', ['source_lang', 'word', 'synonym'])
    return { synonymError: error, synonyms: rows }
  } catch (e) {
    return { synonymError: e?.message || 'unknown error', synonyms: [] }
  }
}

export async function fetchWordsForExport() {
  const [dictionary, lookups, syn] = await Promise.all([
    readAllRows('dictionary', 'source_lang, target_lang, word, translation', ['source_lang', 'target_lang', 'word']),
    readAllRows('word_lookups', 'source_lang, target_lang, word, translation', ['id']),
    fetchSynonyms()
  ])
  const error = dictionary.error || lookups.error
  return { error, dictionary: dictionary.rows, lookups: lookups.rows, synonyms: syn.synonyms, synonymError: syn.synonymError }
}
