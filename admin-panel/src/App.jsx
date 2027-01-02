import React, { useState, useEffect, useRef } from 'react'
import {
  BarChart2, Check, Copy, CreditCard, Key, Languages, LogOut, Megaphone, MoreHorizontal,
  RefreshCw, Settings, Trash2, Users, WifiOff
} from 'lucide-react'

import Brand from './Brand'
import DictionaryEditor from './DictionaryEditor'
import { Urdu } from './Urdu'
import { useSections } from './useSections'
import { buildWordsCsv, downloadWordsCsv } from './utils/wordsCsv'
import {
  BarPreview, ColorField, ConfirmDialog, Email, ErrorNote, LoadProblem, Paged, PaymentFacts, ReviewDialog,
  SaveMessage, SelectField, Status, TextField, Waiting, WeekChart, plainError, rupees
} from './parts'
import {
  fetchSupabaseSettings, updateSupabaseSettings,
  fetchSupabaseLicenses, generateSupabaseLicense,
  fetchSupabasePayments, approveSupabasePayment,
  fetchSupabaseAnnouncements, publishSupabaseAnnouncement,
  fetchSupabaseAnnouncementBar, updateSupabaseAnnouncementBar,
  fetchSupabaseProfiles, deleteUserAccount,
  fetchWordLookups, isSupabaseAdmin, fetchWordsForExport,
  supabaseAdminLogin, supabaseAdminLogout, getSupabaseUserState
} from './services/supabaseService'

// The first four are always in the phone's bottom bar, the rest are under "More"
const SECTIONS = [
  { id: 'analytics', label: 'Analytics', icon: BarChart2 },
  { id: 'payments', label: 'Payments', icon: CreditCard },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'words', label: 'Words', icon: Languages },
  { id: 'licenses', label: 'Activation keys', icon: Key },
  { id: 'settings', label: 'Price and accounts', icon: Settings },
  { id: 'announcements', label: 'Announcements', icon: Megaphone }
]
const ON_BAR = 4

// The example number from the setup. The website hides the payment form while it is there.
const isExampleNumber = (number) => String(number || '').replace(/\D/g, '') === '03001234567'

const LANGS = { de: 'German', en: 'English', ur: 'Urdu' }
const langName = (code) => LANGS[code] || code

// Last 7 days (Pakistan time) of approved payments and word lookups
const dayKey = (date) => new Date(date).toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' })

function buildTrend(payments, daily) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = new Date(Date.now() - (6 - i) * 86400000)
    const key = dayKey(date)
    return {
      day: date.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'Asia/Karachi' }),
      revenue: payments
        .filter(p => p.status === 'Approved' && p.createdAt && dayKey(p.createdAt) === key)
        .reduce((sum, p) => sum + Number(p.amount || 0), 0),
      translations: daily[key] || 0
    }
  })
}

const SECTION_IDS = SECTIONS.map(s => s.id)

// null means "not loaded yet", which must never look like "there is nothing"
const NOTHING_LOADED = { settings: null, licenses: null, payments: null, announcements: null, users: null, bar: null, lookups: null }

// Supabase keeps the session in the browser. If it is still there, only the connection failed.
const hasSavedSession = () => {
  try {
    return Object.keys(localStorage).some(key => /^sb-.*-auth-token$/.test(key))
  } catch {
    return false
  }
}

const PUBLIC_VERSION = '2.1.0'

export default function App() {
  const [auth, setAuth] = useState('checking') // 'checking' | 'out' | 'offline' | 'in'
  const [currentUser, setCurrentUser] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')
  const [signingIn, setSigningIn] = useState(false)

  // overlay = the More menu, the payment review or a question. Only one is open at a time.
  const { section: activeTab, openSection, overlay, openOverlay, updateOverlay, closeOverlay } = useSections(SECTION_IDS)

  const [data, setData] = useState(NOTHING_LOADED)
  const [failed, setFailed] = useState([]) // names in data that did not load the last time
  const [loading, setLoading] = useState(false)
  const loadRef = useRef(0)

  // What is typed but not saved. A refresh does not touch it.
  const [settingsDraft, setSettings] = useState(null)
  const [barDraft, setAnnBar] = useState(null)
  const settings = settingsDraft || data.settings
  const annBar = barDraft || data.bar

  const [busy, setBusy] = useState('') // the form that is being saved
  const [copiedKey, setCopiedKey] = useState(null)
  const [userSearch, setUserSearch] = useState('')
  const [saveStatus, setSaveStatus] = useState('')
  const [saveError, setSaveError] = useState('')
  const [keyError, setKeyError] = useState('')
  const [annBarError, setAnnBarError] = useState('')
  const [annBarSaveMsg, setAnnBarSaveMsg] = useState('')
  const [noticeError, setNoticeError] = useState('')
  const [toast, setToast] = useState('')
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const [exportNote, setExportNote] = useState('')

  const [keyType, setKeyType] = useState('1 Month')
  const [annTitle, setAnnTitle] = useState('')
  const [annMessage, setAnnMessage] = useState('')

  useEffect(() => {
    checkSession()
  }, [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  // A message about one section must not cover the next one
  useEffect(() => { setToast('') }, [activeTab])

  const checkSession = async () => {
    setAuth('checking')
    const { user, offline, expired } = await getSupabaseUserState()
    if (expired) setAuthError('Your sign-in ended. Please sign in again.')
    try {
      if (user && await isSupabaseAdmin()) {
        setCurrentUser(user)
        setAuth('in')
        fetchAllData()
        return
      }
    } catch {
      setAuth('offline')
      return
    }
    setAuth(!user && offline && hasSavedSession() ? 'offline' : 'out')
  }

  const fetchAllData = async () => {
    const load = ++loadRef.current
    setLoading(true)

    const [settings, licenses, payments, announcements, users, bar, words] = await Promise.all([
      fetchSupabaseSettings(),
      fetchSupabaseLicenses(),
      fetchSupabasePayments(),
      fetchSupabaseAnnouncements(),
      fetchSupabaseProfiles(),
      fetchSupabaseAnnouncementBar(),
      fetchWordLookups()
    ])
    if (load !== loadRef.current) return // a newer refresh or a sign-out came in between

    const fresh = { settings, licenses, payments, announcements, users, bar, lookups: words.error ? null : words }
    const names = Object.keys(fresh)
    // What failed keeps its last known content on screen
    setData(old => Object.fromEntries(names.map(name => [name, fresh[name] ?? old[name]])))
    setFailed(names.filter(name => fresh[name] === null))
    setLoading(false)
  }

  // Downloads the word list only: no learner ID or email is read or written
  const handleExportWords = async () => {
    setExporting(true)
    setExportError('')
    setExportNote('')
    const { error, dictionary, lookups: lookupRows, synonyms, synonymError } = await fetchWordsForExport()
    setExporting(false)
    setExportNote(synonymError ? 'The file was made, but the synonyms could not be read, so those two columns are empty.' : '')
    if (error) return setExportError(`Could not make the file: ${error}. Try again.`)
    if (dictionary.length + lookupRows.length === 0) return setExportError('There are no words to download yet.')
    downloadWordsCsv(buildWordsCsv(dictionary, lookupRows, synonyms))
  }

  const handleSaveAnnouncementBar = async (e) => {
    e.preventDefault()
    setAnnBarSaveMsg('')
    setAnnBarError('')
    setBusy('bar')
    const res = await updateSupabaseAnnouncementBar(annBar).catch(err => ({ error: err.message }))
    setBusy('')
    if (res.success) {
      setData(old => ({ ...old, bar: annBar }))
      setAnnBar(null)
      setAnnBarSaveMsg('Announcement saved')
      setTimeout(() => setAnnBarSaveMsg(''), 4000)
    } else {
      setAnnBarError(res.error || 'Check your internet and try again.')
    }
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    setAuthError('')
    setSigningIn(true)
    try {
      const res = await supabaseAdminLogin(email, password)
      if (!res.success) {
        setAuthError(plainError(res.error || 'Wrong email or password.'))
        return
      }

      // Only accounts with role "admin" in the profiles table may open the panel
      if (!(await isSupabaseAdmin())) {
        await supabaseAdminLogout()
        setAuthError('This account is not an admin.')
        return
      }

      setCurrentUser(res.user)
      setAuth('in')
      setPassword('')
      fetchAllData()
    } catch (err) {
      setAuthError(plainError(err.message))
    } finally {
      setSigningIn(false)
    }
  }

  const handleLogout = async () => {
    closeOverlay()
    await supabaseAdminLogout()
    loadRef.current++
    setLoading(false)
    setAuth('out')
    setCurrentUser(null)
    setData(NOTHING_LOADED)
    setFailed([])
    setSettings(null)
    setAnnBar(null)
  }

  const handleGenerateKey = async () => {
    setKeyError('')
    setBusy('key')
    const newLic = await generateSupabaseLicense(keyType)
    setBusy('')
    if (newLic.error) {
      setKeyError(`The key was not created: ${plainError(newLic.error)}`)
      return
    }
    setData(old => ({ ...old, licenses: [newLic, ...(old.licenses || [])] }))
    setToast(`Key created: ${newLic.key}`)
  }

  const handleApprovePayment = async () => {
    const { id, payment } = overlay
    updateOverlay(id, { running: true, error: '' })
    const result = await approveSupabasePayment(payment.id).catch(err => ({ error: err.message }))
    updateOverlay(id, {
      running: false,
      key: result.key,
      error: result.success ? '' : result.error || 'The payment was not approved. Try again.'
    })
    fetchAllData()
  }

  // Runs what the question was about. run() gives '' or what went wrong.
  const handleConfirm = async () => {
    const { id, run, done } = overlay
    updateOverlay(id, { running: true, error: '' })
    const error = await run().catch(err => err.message)
    if (error) {
      updateOverlay(id, { running: false, error })
    } else {
      closeOverlay(id)
      setToast(done)
    }
  }

  const askToDelete = (question) => openOverlay({ type: 'confirm', action: 'Delete', ...question })

  const handleDeleteUser = (userId, userEmail) => askToDelete({
    title: 'Delete this account?',
    text: `${userEmail} can no longer sign in. This cannot be undone.`,
    done: `Deleted ${userEmail}`,
    run: async () => {
      const res = await deleteUserAccount(userId)
      if (!res.success) return res.error || 'Try again.'
      setData(old => ({ ...old, users: old.users.filter(u => u.id !== userId) }))
      return ''
    }
  })

  const handleSaveSettings = async (e) => {
    e.preventDefault()
    setSaveError('')
    setSaveStatus('')
    setBusy('settings')
    const error = await updateSupabaseSettings(settings).catch(err => err.message)
    setBusy('')
    setSaveError(error)
    if (error) return
    setData(old => ({ ...old, settings }))
    setSettings(null)
    setSaveStatus('Settings saved')
    setTimeout(() => setSaveStatus(''), 4000)
  }

  const handlePublishAnnouncement = async (e) => {
    e.preventDefault()
    if (!annTitle.trim() || !annMessage.trim()) return

    setNoticeError('')
    setBusy('notice')
    const published = await publishSupabaseAnnouncement(annTitle, annMessage, PUBLIC_VERSION)
    setBusy('')
    if (published.error) {
      setNoticeError(published.error)
      return
    }
    setData(old => ({ ...old, announcements: [published, ...(old.announcements || [])] }))
    setAnnTitle('')
    setAnnMessage('')
  }

  const handleCopyKey = async (keyText) => {
    try {
      await navigator.clipboard.writeText(keyText)
    } catch {
      setToast('Copying is blocked here. Press and hold the key to copy it.')
      return
    }
    setCopiedKey(keyText)
    setTimeout(() => setCopiedKey(null), 2500)
  }

  if (auth === 'checking') {
    return <main className="login login-note"><Brand suffix="admin" /><Waiting>Checking your sign-in…</Waiting></main>
  }

  if (auth === 'offline') {
    return (
      <main className="login login-note">
        <div className="note-card">
          <Brand suffix="admin" />
          <span className="note-icon" aria-hidden="true"><WifiOff size={28} /></span>
          <h1>No connection</h1>
          <p>You are still signed in, but the server did not answer. Check your internet or mobile data, then try again.</p>
          <div className="note-actions">
            <button type="button" className="btn btn-primary" onClick={checkSession}>Try again</button>
            <button type="button" className="btn" onClick={async () => { await supabaseAdminLogout(); setAuth('out') }}>Sign in again</button>
          </div>
        </div>
      </main>
    )
  }

  if (auth === 'out') {
    return (
      <main className="login">
        <form className="form login-form" onSubmit={handleLogin}>
          <Brand suffix="admin" />
          <h1>Sign in</h1>
          <div className="field">
            <label htmlFor="login-email">Email</label>
            <input id="login-email" className="input" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input id="login-password" className="input" type="password" required autoComplete="current-password" enterKeyHint="go" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {authError && <ErrorNote>{authError}</ErrorNote>}
          <button type="submit" className="btn btn-primary btn-block" disabled={signingIn}>{signingIn ? 'Signing in…' : 'Sign in'}</button>
        </form>
      </main>
    )
  }

  const { payments, users, licenses, announcements, lookups } = data
  const pendingCount = (payments || []).filter(p => p.status === 'Pending').length
  const totalRevenue = (payments || []).filter(p => p.status === 'Approved').reduce((acc, p) => acc + (p.amount || 500), 0)
  const filteredUsers = (users || []).filter(u => u.email.toLowerCase().includes(userSearch.trim().toLowerCase()))
  const trend = buildTrend(payments || [], lookups?.daily || {})
  const moreOpen = overlay?.type === 'more'
  const section = SECTIONS.find(x => x.id === activeTab)
  const barOn = annBar && (annBar.enabled !== undefined ? annBar.enabled : annBar.is_active)
  const emails = new Map((users || []).map(u => [u.id, u.email]))
  const emailOf = (id) => emails.get(id)
  // Waiting payments first, otherwise the order of the database
  const paymentsByNeed = [...(payments || [])].sort((a, b) => (b.status === 'Pending') - (a.status === 'Pending'))

  const figure = (list, value) => (list ? value : '–')

  // A failed or running load of one kind of data
  const loadState = (name, what) => (
    <>
      {failed.includes(name) && <LoadProblem what={what} onRetry={fetchAllData} busy={loading} />}
      {!data[name] && !failed.includes(name) && <Waiting>Loading…</Waiting>}
    </>
  )

  return (
    <div className="admin">
      {moreOpen && <div className="nav-scrim" onClick={() => closeOverlay()} />}
      <aside className="side">
        <Brand suffix="admin" className="side-brand" />
        <nav className={`nav ${moreOpen ? 'is-open' : ''}`} aria-label="Sections">
          {SECTIONS.map(({ id, label, icon: Icon }, i) => (
            <button
              key={id} type="button"
              className={i < ON_BAR ? '' : 'nav-more-item'}
              aria-current={activeTab === id ? 'page' : undefined}
              onClick={() => openSection(id)}
            >
              <Icon size={20} aria-hidden="true" />
              <span>{label}</span>
              {id === 'payments' && pendingCount > 0 && <span className="badge" aria-label={`${pendingCount} waiting`}>{pendingCount}</span>}
            </button>
          ))}
          <button type="button" className="nav-more" aria-expanded={moreOpen} data-current={SECTIONS.indexOf(section) >= ON_BAR || undefined} onClick={() => (moreOpen ? closeOverlay() : openOverlay({ type: 'more' }))}>
            <MoreHorizontal size={20} aria-hidden="true" />
            <span>More</span>
          </button>
          <button type="button" className="nav-more-item nav-logout" onClick={handleLogout}>
            <LogOut size={20} aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </nav>
        <p className="side-user soft small">{currentUser?.email}</p>
      </aside>

      <main className="content">
        <header className="content-head">
          <h1>{section.label}</h1>
          <button type="button" className="btn btn-small" onClick={fetchAllData} disabled={loading}>
            <RefreshCw size={18} className={loading ? 'spin' : ''} aria-hidden="true" />
            {loading ? 'Loading…' : 'Refresh'}
          </button>
        </header>

        {activeTab === 'analytics' && (
          <>
            {failed.some(name => ['payments', 'users', 'lookups', 'licenses'].includes(name)) && <LoadProblem what="Some of these numbers" onRetry={fetchAllData} busy={loading} />}
            {payments && <div className={`waiting ${pendingCount > 0 ? 'has-work' : ''}`}>
              <p>{pendingCount > 0 ? `${pendingCount} ${pendingCount === 1 ? 'payment is' : 'payments are'} waiting for you` : 'No payments are waiting'}</p>
              {pendingCount > 0 && <button type="button" className="btn btn-primary" onClick={() => openSection('payments')}>Check payments</button>}
            </div>}

            <dl className="figures">
              <div><dt>Approved payments</dt><dd>{figure(payments, rupees(totalRevenue))}</dd></div>
              <div><dt>Users</dt><dd>{figure(users, users?.length.toLocaleString('en'))}</dd></div>
              <div><dt>Word lookups</dt><dd>{figure(lookups, Number(lookups?.total || 0).toLocaleString('en'))}</dd></div>
              <div><dt>Activation keys</dt><dd>{figure(licenses, licenses?.length.toLocaleString('en'))}</dd></div>
            </dl>

            <div className="charts">
              {lookups && <WeekChart title="Word lookups, last 7 days" data={trend} field="translations" />}
              {payments && <WeekChart title="Approved payments in Rs, last 7 days" data={trend} field="revenue" />}
            </div>
          </>
        )}

        {activeTab === 'payments' && (
          <>
          {loadState('payments', 'Payments')}
          <Paged items={paymentsByNeed} step={20}>{(shown) => (
          <ul className="list">
            {payments?.length === 0 && <li className="empty">No payments yet. When a learner sends a transaction ID, it appears here.</li>}
            {shown.map((p) => (
              <li key={p.id} className="payment">
                <div className="payment-main">
                  <p className="payment-sum"><strong>{rupees(p.amount)}</strong> by {p.provider} <Status value={p.status} /></p>
                  <PaymentFacts payment={p} email={emailOf(p.user_id)} />
                </div>
                {p.status === 'Pending' && (
                  <div className="payment-act">
                    <button type="button" className="btn btn-primary" onClick={() => openOverlay({ type: 'review', payment: p })}>Check and approve</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          )}</Paged>
          </>
        )}

        {activeTab === 'users' && (
          <>
            {loadState('users', 'Users')}
            <input className="input search" type="search" aria-label="Search users by email" placeholder="Search by email" value={userSearch} onChange={(e) => setUserSearch(e.target.value)} />
            {users && <Paged key={userSearch} items={filteredUsers} step={30}>{(shown) => (
            <table className="table">
              <thead><tr><th>Email</th><th>Role</th><th>Joined</th><th><span className="visually-hidden">Delete</span></th></tr></thead>
              <tbody>
                {filteredUsers.length === 0 && <tr><td colSpan={4} className="soft">{userSearch ? `No email matches “${userSearch}”.` : 'No users yet.'}</td></tr>}
                {shown.map((u) => (
                  <tr key={u.id}>
                    <td className="table-main"><Email>{u.email}</Email></td>
                    <td data-label="Role">{u.role === 'admin' ? <strong>Admin</strong> : 'Learner'}</td>
                    <td data-label="Joined">{u.created_at}</td>
                    <td className="table-act">
                      {u.id === currentUser?.id ? <span className="soft">You</span> : (
                        <button type="button" className="icon-btn is-danger" onClick={() => handleDeleteUser(u.id, u.email)} aria-label={`Delete ${u.email}`} title="Delete account">
                          <Trash2 size={18} aria-hidden="true" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            )}</Paged>}
          </>
        )}

        {activeTab === 'words' && (
          <>
            <section className="panel">
              <h2>Download words</h2>
              <p className="soft">An Excel file (CSV) with every word, its translation, the languages and how many times learners looked it up, and the similar words (synonyms) saved for each word. It has no learner names or emails.</p>
              {exportError && <p className="notice notice-error" role="alert">{exportError}</p>}
              {exportNote && <p className="notice" role="status">{exportNote}</p>}
              <button type="button" className="btn btn-primary" onClick={handleExportWords} disabled={exporting}>
                {exporting ? 'Making the file…' : 'Download Excel (CSV)'}
              </button>
            </section>
            <section className="panel"><DictionaryEditor askToDelete={askToDelete} /></section>
            {loadState('lookups', 'The lookups')}

            {lookups && <section className="panel">
              <h2>Most looked up</h2>
              {lookups.top.length === 0 && <p className="soft">No words yet.</p>}
              <ol className="top-words">
                {lookups.top.map(t => <li key={t.word}><span className="book-text" lang="de">{t.word}</span> <span className="soft">{t.count}</span></li>)}
              </ol>
            </section>}

            {lookups && <section className="panel">
              <h2>Latest lookups</h2>
              <p className="soft">{lookups.recent.length === 0 ? 'When a learner taps a word, it appears here.' : `The newest ${lookups.recent.length} of ${Number(lookups.total).toLocaleString('en')}`}</p>
              {lookups.recent.length > 0 && <Paged items={lookups.recent} step={30}>{(shown) => (
              <table className="table">
                <thead><tr><th>Word</th><th>Translation</th><th>Languages</th><th>Learner</th><th>Time</th></tr></thead>
                <tbody>
                  {shown.map(l => (
                    <tr key={l.id}>
                      <td className="table-main book-text" lang={l.source_lang}>{l.word}</td>
                      <td data-label="Translation">{l.translation ? <Urdu text={l.translation} /> : <span className="missing">None found</span>}</td>
                      <td data-label="Languages">{langName(l.source_lang)} to {langName(l.target_lang)}</td>
                      <td data-label="Learner"><span><Email>{emailOf(l.user_id) || 'Unknown'}</Email></span></td>
                      <td data-label="Time">{new Date(l.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              )}</Paged>}
            </section>}
          </>
        )}

        {activeTab === 'licenses' && (
          <>
            <section className="panel">
              <h2>New key</h2>
              <div className="key-form">
                <div className="field">
                  <label htmlFor="key-type">Reading time</label>
                  <select id="key-type" className="input" value={keyType} onChange={(e) => setKeyType(e.target.value)}>
                    <option value="1 Month">1 month</option>
                    <option value="6 Months">6 months</option>
                    <option value="Lifetime">Lifetime</option>
                  </select>
                </div>
                <button type="button" className="btn btn-primary" onClick={handleGenerateKey} disabled={busy === 'key'}>{busy === 'key' ? 'Creating…' : 'Create key'}</button>
              </div>
              {keyError && <ErrorNote>{keyError}</ErrorNote>}
            </section>

            {loadState('licenses', 'The keys')}
            <Paged items={licenses || []} step={30}>{(shown) => (
            <ul className="list">
              {licenses?.length === 0 && <li className="empty">No keys yet. Create one above, or approve a payment.</li>}
              {shown.map((lic) => (
                <li key={lic.key} className="key">
                  <div>
                    <strong className="key-code">{lic.key}</strong>
                    <span className="soft">{lic.type}{lic.user_id && `, ${emailOf(lic.user_id) || 'given to a learner'}`}</span>
                  </div>
                  <button type="button" className="btn btn-small" onClick={() => handleCopyKey(lic.key)} aria-label={`Copy ${lic.key}`}>
                    {copiedKey === lic.key ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
                    {copiedKey === lic.key ? 'Copied' : 'Copy'}
                  </button>
                </li>
              ))}
            </ul>
            )}</Paged>
          </>
        )}

        {activeTab === 'settings' && loadState('settings', 'The settings')}
        {activeTab === 'settings' && settings && (
          <form className="panel form" onSubmit={handleSaveSettings}>
            {(isExampleNumber(settings.jazzCashNumber) || isExampleNumber(settings.easyPaisaNumber)) && (
              <p className="notice notice-warn">0300-1234567 is only an example. Learners cannot pay until both numbers are your own.</p>
            )}
            <div className="two">
              <TextField id="jc-number" type="tel" autoComplete="off" required label="JazzCash number" value={settings.jazzCashNumber} onChange={(v) => setSettings({ ...settings, jazzCashNumber: v })} />
              <TextField id="jc-title" autoComplete="off" required label="JazzCash account name" value={settings.jazzCashTitle} onChange={(v) => setSettings({ ...settings, jazzCashTitle: v })} />
              <TextField id="ep-number" type="tel" autoComplete="off" required label="EasyPaisa number" value={settings.easyPaisaNumber} onChange={(v) => setSettings({ ...settings, easyPaisaNumber: v })} />
              <TextField id="ep-title" autoComplete="off" required label="EasyPaisa account name" value={settings.easyPaisaTitle} onChange={(v) => setSettings({ ...settings, easyPaisaTitle: v })} />
              <TextField id="fee" label="Price per month in Rs" type="number" inputMode="numeric" min="1" required value={settings.subscriptionFee} onChange={(v) => setSettings({ ...settings, subscriptionFee: v })} />
            </div>
            <label className="check">
              <input type="checkbox" role="switch" checked={settings.trialEnabled === true} onChange={(e) => setSettings({ ...settings, trialEnabled: e.target.checked })} />
              {settings.trialEnabled === true ? 'Free trial is on: new learners get 3 days, then they pay' : 'Free trial is off: the app is open for everyone'}
            </label>
            <div className="save-row">
              <button type="submit" className="btn btn-primary" disabled={busy === 'settings'}>{busy === 'settings' ? 'Saving…' : 'Save settings'}</button>
              <SaveMessage text={saveStatus} error={saveError} />
            </div>
          </form>
        )}

        {activeTab === 'announcements' && (
          <>
            {loadState('bar', 'The announcement')}
            {annBar && <form className="panel form" onSubmit={handleSaveAnnouncementBar}>
              <div className="panel-head">
                <h2>Line at the top of the website</h2>
                <label className="check">
                  <input type="checkbox" checked={barOn} onChange={(e) => setAnnBar({ ...annBar, enabled: e.target.checked, is_active: e.target.checked })} />
                  {barOn ? 'On' : 'Off'}
                </label>
              </div>

              <BarPreview bar={annBar} />

              <div className="field">
                <label htmlFor="bar-text">Text</label>
                <textarea id="bar-text" className="input" rows={3} value={annBar.announcement_text || annBar.message || ''} onChange={(e) => setAnnBar({ ...annBar, announcement_text: e.target.value, message: e.target.value })} />
              </div>
              <TextField id="bar-link" label="Link" hint="(optional)" type="url" placeholder="https://" value={annBar.link_url || ''} onChange={(v) => setAnnBar({ ...annBar, link_url: v })} />

              <div className="two">
                <ColorField id="bar-bg" label="Background" value={annBar.background_color || '#dd2635'} onChange={(v) => setAnnBar({ ...annBar, background_color: v })} />
                <ColorField id="bar-ink" label="Text colour" value={annBar.text_color || '#ffffff'} onChange={(v) => setAnnBar({ ...annBar, text_color: v })} />
              </div>

              <div className="three">
                <SelectField id="bar-speed" label="Speed" value={annBar.speed || 'normal'} onChange={(v) => setAnnBar({ ...annBar, speed: v })} options={[['very_slow', 'Very slow'], ['slow', 'Slow'], ['normal', 'Normal'], ['fast', 'Fast'], ['very_fast', 'Very fast']]} />
                <SelectField id="bar-size" label="Text size" value={annBar.font_size || '14px'} onChange={(v) => setAnnBar({ ...annBar, font_size: v })} options={[['12px', 'Small'], ['14px', 'Normal'], ['16px', 'Medium'], ['18px', 'Large']]} />
                <SelectField id="bar-weight" label="Text weight" value={annBar.font_weight || '600'} onChange={(v) => setAnnBar({ ...annBar, font_weight: v })} options={[['400', 'Normal'], ['600', 'Semi-bold'], ['700', 'Bold']]} />
              </div>

              <div className="field">
                <span className="field-label" id="bar-icon">Icon</span>
                <div className="icons" role="group" aria-labelledby="bar-icon">
                  {[['📢', 'Megaphone'], ['🔔', 'Bell'], ['⭐', 'Star'], ['🔥', 'Fire'], ['🎉', 'Party']].map(([emoji, name]) => (
                    <button key={emoji} type="button" aria-label={name} aria-pressed={annBar.icon === emoji && annBar.show_icon !== false} onClick={() => setAnnBar({ ...annBar, icon: emoji, show_icon: true })}>{emoji}</button>
                  ))}
                </div>
              </div>

              <div className="checks">
                <label className="check">
                  <input type="checkbox" checked={annBar.show_icon !== undefined ? annBar.show_icon : true} onChange={(e) => setAnnBar({ ...annBar, show_icon: e.target.checked })} />
                  Show the icon
                </label>
                <label className="check">
                  <input type="checkbox" checked={annBar.pause_on_hover !== undefined ? annBar.pause_on_hover : true} onChange={(e) => setAnnBar({ ...annBar, pause_on_hover: e.target.checked })} />
                  Stop moving under the mouse
                </label>
              </div>

              <div className="save-row">
                <button type="submit" className="btn btn-primary" disabled={busy === 'bar'}>{busy === 'bar' ? 'Saving…' : 'Save announcement'}</button>
                <SaveMessage text={annBarSaveMsg} error={annBarError} />
              </div>
            </form>}

            <form className="panel form" onSubmit={handlePublishAnnouncement}>
              <div>
                <h2>Notices</h2>
                <p className="soft">Notices are kept in the list below. The website does not show them yet: use the line above to reach learners.</p>
              </div>
              <TextField id="ann-title" label="Title" value={annTitle} onChange={setAnnTitle} />
              <div className="field">
                <label htmlFor="ann-message">Message</label>
                <textarea id="ann-message" className="input" rows={3} value={annMessage} onChange={(e) => setAnnMessage(e.target.value)} />
              </div>
              <div className="save-row">
                <button type="submit" className="btn" disabled={!annTitle.trim() || !annMessage.trim() || busy === 'notice'}>{busy === 'notice' ? 'Saving…' : 'Save notice'}</button>
                {noticeError && <SaveMessage error={noticeError} />}
              </div>
              {failed.includes('announcements') && <LoadProblem what="The notices" onRetry={fetchAllData} busy={loading} />}
              <ul className="notices">
                {(announcements || []).map((a) => (
                  <li key={a.id}>
                    <strong>{a.title}</strong>
                    <p>{a.message}</p>
                    <p className="soft small">{a.date}, version {a.version}</p>
                  </li>
                ))}
              </ul>
            </form>
          </>
        )}
      </main>

      {overlay?.type === 'review' && (
        <ReviewDialog
          review={overlay} email={emailOf(overlay.payment.user_id)}
          onApprove={handleApprovePayment}
          onCopy={handleCopyKey} copied={Boolean(overlay.key) && copiedKey === overlay.key}
          onClose={() => closeOverlay()}
        />
      )}
      {overlay?.type === 'confirm' && <ConfirmDialog confirm={overlay} onConfirm={handleConfirm} onClose={() => closeOverlay()} />}

      {toast && <p className="toast" role="status">{toast}</p>}
    </div>
  )
}
