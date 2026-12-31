import React, { useState, useEffect } from 'react'
import {
  BarChart2, Check, Copy, CreditCard, Key, Languages, LogOut, Megaphone, MoreHorizontal,
  RefreshCw, Settings, Trash2, Users
} from 'lucide-react'

import Brand from './Brand'
import Modal from './Modal'
import DictionaryEditor from './DictionaryEditor'
import { Urdu } from './Urdu'
import { contrast, readableOn } from './utils/contrast'
import {
  fetchSupabaseSettings, updateSupabaseSettings,
  fetchSupabaseLicenses, generateSupabaseLicense,
  fetchSupabasePayments, approveSupabasePayment,
  fetchSupabaseAnnouncements, publishSupabaseAnnouncement,
  fetchSupabaseAnnouncementBar, updateSupabaseAnnouncementBar,
  fetchSupabaseProfiles, deleteUserAccount,
  fetchWordLookups, isSupabaseAdmin,
  supabaseAdminLogin, supabaseAdminLogout, getSupabaseUser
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

export default function App() {
  const [authenticated, setAuthenticated] = useState(false)
  const [currentUser, setCurrentUser] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')

  const [activeTab, setActiveTab] = useState('analytics')
  const [loading, setLoading] = useState(false)
  const [copiedKey, setCopiedKey] = useState(null)
  const [saveStatus, setSaveStatus] = useState('')
  const [userSearch, setUserSearch] = useState('')

  const [usersList, setUsersList] = useState([])
  const [lookups, setLookups] = useState({ error: '', recent: [], total: 0, daily: {}, top: [] })
  const [licenses, setLicenses] = useState([])
  const [payments, setPayments] = useState([])
  const [announcements, setAnnouncements] = useState([])
  const [settings, setSettings] = useState({
    jazzCashNumber: '0300-1234567',
    jazzCashTitle: 'Awais Alam',
    easyPaisaNumber: '0300-1234567',
    easyPaisaTitle: 'Awais Alam',
    subscriptionFee: 500
  })

  const [review, setReview] = useState(null)
  const [keyError, setKeyError] = useState('')
  const [saveError, setSaveError] = useState('')
  const [annBarError, setAnnBarError] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)

  const [keyType, setKeyType] = useState('1 Month')
  const [annTitle, setAnnTitle] = useState('')
  const [annMessage, setAnnMessage] = useState('')
  const [annVersion, setAnnVersion] = useState('2.1.0')

  const [annBar, setAnnBar] = useState({
    id: 'default_announcement',
    message: '🎉 Welcome to Leselampe! Read German books & tap any word for instant translations.',
    is_active: true,
    background_color: '#d97706',
    text_color: '#ffffff',
    link_url: '',
    is_scrolling: false
  })
  const [annBarSaveMsg, setAnnBarSaveMsg] = useState('')

  useEffect(() => {
    checkSession()
  }, [])

  const checkSession = async () => {
    const user = await getSupabaseUser()
    if (user && await isSupabaseAdmin()) {
      setCurrentUser(user)
      setAuthenticated(true)
      fetchAllData()
    }
  }

  const fetchAllData = async () => {
    setLoading(true)

    const [supSet, supLic, supPay, supAnn, supPro, supBar, words] = await Promise.all([
      fetchSupabaseSettings(),
      fetchSupabaseLicenses(),
      fetchSupabasePayments(),
      fetchSupabaseAnnouncements(),
      fetchSupabaseProfiles(),
      fetchSupabaseAnnouncementBar(),
      fetchWordLookups()
    ])

    if (supSet) setSettings(supSet)
    if (supLic) setLicenses(supLic)
    if (supPay) setPayments(supPay)
    if (supAnn) setAnnouncements(supAnn)
    if (supPro) setUsersList(supPro)
    if (supBar) setAnnBar(supBar)
    setLookups(words)

    setLoading(false)
  }

  const handleSaveAnnouncementBar = async (e) => {
    e.preventDefault()
    setAnnBarSaveMsg('Saving…')
    setAnnBarError('')
    const res = await updateSupabaseAnnouncementBar(annBar)
    if (res.success) {
      setAnnBarSaveMsg('Announcement saved')
      setTimeout(() => setAnnBarSaveMsg(''), 4000)
    } else {
      setAnnBarSaveMsg('')
      setAnnBarError(res.error || 'Check your internet and try again.')
    }
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    setAuthError('')

    const res = await supabaseAdminLogin(email, password)
    if (!res.success) {
      setAuthError(res.error || 'Wrong email or password.')
      return
    }

    // Only accounts with role "admin" in the profiles table may open the panel
    if (!(await isSupabaseAdmin())) {
      await supabaseAdminLogout()
      setAuthError('This account is not an admin.')
      return
    }

    setCurrentUser(res.user)
    setAuthenticated(true)
    setPassword('')
    fetchAllData()
  }

  const handleLogout = async () => {
    await supabaseAdminLogout()
    setAuthenticated(false)
    setCurrentUser(null)
  }

  const handleGenerateKey = async () => {
    setKeyError('')
    const newLic = await generateSupabaseLicense(keyType)
    if (newLic.error) {
      setKeyError(`The key was not created: ${newLic.error}`)
      return
    }
    setLicenses(prev => [newLic, ...prev])
    setCopiedKey(newLic.key)
    setTimeout(() => setCopiedKey(null), 3000)
  }

  // review = { payment, running, key, error }: the payment that is open in the dialog
  const handleApprovePayment = async () => {
    const { payment } = review
    setReview({ payment, running: true })
    const result = await approveSupabasePayment(payment.id)
    setReview({ payment, key: result.key, error: result.success ? '' : result.error || 'The payment was not approved. Try again.' })
    fetchAllData()
  }

  const handleSaveSettings = async (e) => {
    e.preventDefault()
    const error = await updateSupabaseSettings(settings)
    setSaveError(error)
    setSaveStatus(error ? '' : 'Settings saved')
    setTimeout(() => setSaveStatus(''), 3000)
  }

  const handlePublishAnnouncement = async (e) => {
    e.preventDefault()
    if (!annTitle.trim() || !annMessage.trim()) return

    const published = await publishSupabaseAnnouncement(annTitle, annMessage, annVersion)
    setAnnouncements(prev => [published, ...prev])
    setAnnTitle('')
    setAnnMessage('')
  }

  const handleCopyKey = (keyText) => {
    navigator.clipboard.writeText(keyText)
    setCopiedKey(keyText)
    setTimeout(() => setCopiedKey(null), 2500)
  }

  const handleDeleteUser = async (userId, userEmail) => {
    if (window.confirm(`Delete the account ${userEmail}? This cannot be undone.`)) {
      setLoading(true)
      const res = await deleteUserAccount(userId)
      if (res.success) {
        setUsersList(prev => prev.filter(u => u.id !== userId))
      } else {
        alert(res.error || 'The account was not deleted. Try again.')
      }
      setLoading(false)
    }
  }

  const pendingCount = payments.filter(p => p.status === 'Pending').length
  const totalRevenue = payments.filter(p => p.status === 'Approved').reduce((acc, p) => acc + (p.amount || 500), 0)
  const filteredUsers = usersList.filter(u => u.email.toLowerCase().includes(userSearch.toLowerCase()))

  const openSection = (id) => {
    setActiveTab(id)
    setMoreOpen(false)
    window.scrollTo(0, 0)
  }

  if (!authenticated) {
    return (
      <main className="login">
        <form className="form login-form" onSubmit={handleLogin}>
          <Brand suffix="admin" />
          <h1>Sign in</h1>
          <div className="field">
            <label htmlFor="login-email">Email</label>
            <input id="login-email" className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="login-password">Password</label>
            <input id="login-password" className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {authError && <p className="notice notice-error" role="alert">{authError}</p>}
          <button type="submit" className="btn btn-primary btn-block">Sign in</button>
        </form>
      </main>
    )
  }

  const trend = buildTrend(payments, lookups.daily)
  const section = SECTIONS.find(x => x.id === activeTab)
  const barOn = annBar.enabled !== undefined ? annBar.enabled : annBar.is_active
  const emailOf = (id) => usersList.find(u => u.id === id)?.email
  // Waiting payments first, otherwise the order of the database
  const paymentsByNeed = [...payments].sort((a, b) => (b.status === 'Pending') - (a.status === 'Pending'))

  return (
    <div className="admin">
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
          <button type="button" className="nav-more" aria-expanded={moreOpen} data-current={SECTIONS.indexOf(section) >= ON_BAR || undefined} onClick={() => setMoreOpen(!moreOpen)}>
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
            <div className={`waiting ${pendingCount > 0 ? 'has-work' : ''}`}>
              <p>{pendingCount > 0 ? `${pendingCount} ${pendingCount === 1 ? 'payment is' : 'payments are'} waiting for you` : 'No payments are waiting'}</p>
              {pendingCount > 0 && <button type="button" className="btn btn-primary" onClick={() => openSection('payments')}>Check payments</button>}
            </div>

            <dl className="figures">
              <div><dt>Approved payments</dt><dd>Rs {totalRevenue.toLocaleString('en')}</dd></div>
              <div><dt>Users</dt><dd>{usersList.length.toLocaleString('en')}</dd></div>
              <div><dt>Word lookups</dt><dd>{Number(lookups.total || 0).toLocaleString('en')}</dd></div>
              <div><dt>Activation keys</dt><dd>{licenses.length.toLocaleString('en')}</dd></div>
            </dl>

            <div className="charts">
              <WeekChart title="Word lookups, last 7 days" data={trend} field="translations" />
              <WeekChart title="Approved payments in Rs, last 7 days" data={trend} field="revenue" />
            </div>
          </>
        )}

        {activeTab === 'payments' && (
          <ul className="list">
            {payments.length === 0 && <li className="empty">No payments yet. When a learner sends a transaction ID, it appears here.</li>}
            {paymentsByNeed.map((p) => (
              <li key={p.id} className="payment">
                <div className="payment-main">
                  <p className="payment-sum"><strong>Rs {p.amount}</strong> by {p.provider} <Status value={p.status} /></p>
                  <PaymentFacts payment={p} email={emailOf(p.user_id)} />
                </div>
                {p.status === 'Pending' && (
                  <div className="payment-act">
                    <button type="button" className="btn btn-primary" onClick={() => setReview({ payment: p })}>Check and approve</button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

        {activeTab === 'users' && (
          <>
            <input className="input search" type="search" aria-label="Search users by email" placeholder="Search by email" value={userSearch} onChange={(e) => setUserSearch(e.target.value)} />
            <table className="table">
              <thead><tr><th>Email</th><th>Role</th><th>Joined</th><th><span className="visually-hidden">Delete</span></th></tr></thead>
              <tbody>
                {filteredUsers.length === 0 && <tr><td colSpan={4} className="soft">{userSearch ? `No email matches “${userSearch}”.` : 'No users yet.'}</td></tr>}
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="table-main">{u.email}</td>
                    <td data-label="Role">{u.role === 'admin' ? <strong>Admin</strong> : 'Learner'}</td>
                    <td data-label="Joined">{u.created_at}</td>
                    <td className="table-act">
                      <button type="button" className="icon-btn is-danger" onClick={() => handleDeleteUser(u.id, u.email)} aria-label={`Delete ${u.email}`} title="Delete account">
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {activeTab === 'words' && (
          <>
            {lookups.error && <p className="notice notice-error" role="alert">The lookups did not load: {lookups.error}</p>}

            <section className="panel"><DictionaryEditor /></section>

            <section className="panel">
              <h2>Most looked up</h2>
              {lookups.top.length === 0 && <p className="soft">No words yet.</p>}
              <ol className="top-words">
                {lookups.top.map(t => <li key={t.word}><span className="book-text" lang="de">{t.word}</span> <span className="soft">{t.count}</span></li>)}
              </ol>
            </section>

            <section className="panel">
              <h2>Latest lookups</h2>
              <p className="soft">The newest {lookups.recent.length} of {lookups.total}</p>
              <table className="table">
                <thead><tr><th>Word</th><th>Translation</th><th>Languages</th><th>Learner</th><th>Time</th></tr></thead>
                <tbody>
                  {lookups.recent.map(l => (
                    <tr key={l.id}>
                      <td className="table-main book-text" lang={l.source_lang}>{l.word}</td>
                      <td data-label="Translation">{l.translation ? <Urdu text={l.translation} /> : <span className="missing">None found</span>}</td>
                      <td data-label="Languages">{langName(l.source_lang)} to {langName(l.target_lang)}</td>
                      <td data-label="Learner">{emailOf(l.user_id) || 'Unknown'}</td>
                      <td data-label="Time">{new Date(l.created_at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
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
                <button type="button" className="btn btn-primary" onClick={handleGenerateKey}>Create key</button>
              </div>
              {keyError && <p className="notice notice-error" role="alert">{keyError}</p>}
            </section>

            <ul className="list">
              {licenses.length === 0 && <li className="empty">No keys yet.</li>}
              {licenses.map((lic) => (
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
          </>
        )}

        {activeTab === 'settings' && (
          <form className="panel form" onSubmit={handleSaveSettings}>
            {(isExampleNumber(settings.jazzCashNumber) || isExampleNumber(settings.easyPaisaNumber)) && (
              <p className="notice notice-warn">0300-1234567 is only an example. Learners cannot pay until both numbers are your own.</p>
            )}
            <div className="two">
              <TextField id="jc-number" label="JazzCash number" value={settings.jazzCashNumber} onChange={(v) => setSettings({ ...settings, jazzCashNumber: v })} />
              <TextField id="jc-title" label="JazzCash account name" value={settings.jazzCashTitle} onChange={(v) => setSettings({ ...settings, jazzCashTitle: v })} />
              <TextField id="ep-number" label="EasyPaisa number" value={settings.easyPaisaNumber} onChange={(v) => setSettings({ ...settings, easyPaisaNumber: v })} />
              <TextField id="ep-title" label="EasyPaisa account name" value={settings.easyPaisaTitle} onChange={(v) => setSettings({ ...settings, easyPaisaTitle: v })} />
              <TextField id="fee" label="Price per month in Rs" type="number" value={settings.subscriptionFee} onChange={(v) => setSettings({ ...settings, subscriptionFee: Number(v) })} />
            </div>
            <div className="save-row">
              <button type="submit" className="btn btn-primary">Save settings</button>
              <SaveMessage text={saveStatus} error={saveError} />
            </div>
          </form>
        )}

        {activeTab === 'announcements' && (
          <>
            <form className="panel form" onSubmit={handleSaveAnnouncementBar}>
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
                <textarea id="bar-text" className="input" rows={2} value={annBar.announcement_text || annBar.message || ''} onChange={(e) => setAnnBar({ ...annBar, announcement_text: e.target.value, message: e.target.value })} />
              </div>
              <TextField id="bar-link" label="Link" hint="(optional)" type="url" placeholder="https://" value={annBar.link_url || ''} onChange={(v) => setAnnBar({ ...annBar, link_url: v })} />

              <div className="two">
                <ColorField id="bar-bg" label="Background" value={annBar.background_color || '#d97706'} onChange={(v) => setAnnBar({ ...annBar, background_color: v })} />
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
                <button type="submit" className="btn btn-primary">Save announcement</button>
                <SaveMessage text={annBarSaveMsg} error={annBarError} />
              </div>
            </form>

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
              <div className="save-row"><button type="submit" className="btn" disabled={!annTitle.trim() || !annMessage.trim()}>Save notice</button></div>
              <ul className="notices">
                {announcements.map((a) => (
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

      {review && (
        <ReviewDialog
          review={review} email={emailOf(review.payment.user_id)}
          onApprove={handleApprovePayment}
          onCopy={handleCopyKey} copied={copiedKey === review.key}
          onClose={() => setReview(null)}
        />
      )}
    </div>
  )
}

// One measure per chart: lookups and rupees do not share a scale.
// The values are printed, so the chart can also be read as a list.
function WeekChart({ title, data, field }) {
  const max = Math.max(...data.map(d => d[field]), 1)
  return (
    <section className="panel week">
      <h2>{title}</h2>
      <ol>
        {data.map((d, i) => (
          <li key={i}>
            <span className="week-value">{d[field].toLocaleString('en')}</span>
            <span className="week-bar" style={{ height: `${Math.round((d[field] / max) * 140)}px` }} />
            <span className="week-day">{d.day}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Status({ value }) {
  const [text, tone] = { Pending: ['Waiting', 'warn'], Approved: ['Approved', 'ok'] }[value] || [value, 'error']
  return <span className={`status status-${tone}`}>{text}</span>
}

function SaveMessage({ text, error }) {
  if (error) return <p role="alert" className="save-error">Not saved: {error.replace(/^Not saved\. /, '')}</p>
  return <p role="status" className="save-ok">{text}</p>
}

function PaymentFacts({ payment, email }) {
  return (
    <dl className="facts">
      <div><dt>Transaction ID</dt><dd>{payment.trxId}</dd></div>
      <div><dt>Paid from</dt><dd>{payment.phone}</dd></div>
      <div><dt>Learner</dt><dd>{email || 'Unknown'}</dd></div>
      <div><dt>Date</dt><dd>{payment.date}</dd></div>
      {payment.generatedKey && <div><dt>Key</dt><dd>{payment.generatedKey}</dd></div>}
    </dl>
  )
}

function ReviewDialog({ review, email, onApprove, onCopy, copied, onClose }) {
  const { payment, running, key, error } = review
  return (
    <Modal title={key ? 'Payment approved' : 'Check this payment'} onClose={onClose}>
      <div className="review">
        {key ? (
          <>
            <p className="notice notice-ok" role="status">{email || 'The learner'} can read for 30 more days.</p>
            <p>The key is <strong className="key-code">{key}</strong>. It is already linked to the account, so you do not have to send it.</p>
            <div className="review-actions">
              <button type="button" className="btn" onClick={() => onCopy(key)}>{copied ? 'Copied' : 'Copy key'}</button>
              <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
            </div>
          </>
        ) : (
          <>
            <p>Look for this payment in {payment.provider}. Approve it only when all of this is right.</p>
            <p className="review-sum">Rs {payment.amount} <span className="soft">by {payment.provider}</span></p>
            <PaymentFacts payment={payment} email={email} />
            {error && <p className="notice notice-error" role="alert">Not approved: {error}</p>}
            <div className="review-actions">
              <button type="button" className="btn" onClick={onClose}>Not now</button>
              <button type="button" className="btn btn-primary" disabled={running} onClick={onApprove}>{running ? 'Approving…' : `Approve Rs ${payment.amount}`}</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

function TextField({ id, label, hint, onChange, ...input }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label} {hint && <span className="hint">{hint}</span>}</label>
      <input id={id} className="input" type="text" {...input} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

function SelectField({ id, label, value, onChange, options }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </div>
  )
}

function ColorField({ id, label, value, onChange }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="color">
        <input type="color" aria-label={`Pick: ${label}`} value={value} onChange={(e) => onChange(e.target.value)} />
        <input id={id} className="input" type="text" value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  )
}

function BarPreview({ bar }) {
  const background = bar.background_color || '#d97706'
  const text = bar.text_color || '#ffffff'
  const shown = readableOn(background, text)
  return (
    <div className="field">
      <span className="field-label">Preview</span>
      <div className="bar-preview" style={{ background, color: shown, fontSize: bar.font_size || '14px', fontWeight: bar.font_weight || '600' }}>
        {bar.show_icon !== false && bar.icon && <span aria-hidden="true">{bar.icon}</span>}
        <span>{bar.announcement_text || bar.message || 'Your text'}</span>
      </div>
      {shown !== text && (
        <p className="notice notice-warn">
          These two colours are hard to read together ({contrast(background, text).toFixed(1)} to 1, and 4.5 is needed), so the website shows {shown === '#000000' ? 'black' : 'white'} text. Pick a darker or lighter colour to use your own.
        </p>
      )}
    </div>
  )
}
