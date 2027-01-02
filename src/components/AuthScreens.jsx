import React, { useState } from 'react'
import { AlertCircle, CheckCircle2, Check, Copy, Loader2 } from 'lucide-react'
import Brand from './Brand'
import Meaning, { loadUrduFont } from './Meaning'
import DemoBackdrop from './DemoBackdrop'

// The example on the sign-in page. Written by hand, so it needs no network.
const EXAMPLE = [
  { word: 'Abends', en: 'in the evening', ur: 'شام کو' },
  { word: 'liest', en: 'reads', ur: 'پڑھتی ہے' },
  { word: 'Oma', en: 'grandma', ur: 'دادی' },
  { word: 'gern', en: 'gladly, likes to', ur: 'شوق سے' },
  { word: 'unter', en: 'under', ur: 'کے نیچے' },
  { word: 'ihrer', en: 'her', ur: 'اپنے' },
  { word: 'alten', en: 'old', ur: 'پرانے' },
  { word: 'Lampe', en: 'lamp', ur: 'لیمپ' }
]

function LiveExample() {
  const [picked, setPicked] = useState(1)
  const [lang, setLang] = useState('en')
  const item = EXAMPLE[picked]

  return (
    <div className="example">
      <p className="example-hint" id="example-hint">Try it: tap a German word.</p>
      <p className="example-sentence book-text" lang="de" aria-describedby="example-hint">
        {EXAMPLE.map(({ word }, i) => (
          <React.Fragment key={word}>
            <button type="button" aria-pressed={i === picked} onClick={() => setPicked(i)}>{word}</button>
            {i < EXAMPLE.length - 1 ? ' ' : '.'}
          </React.Fragment>
        ))}
      </p>
      <div className="example-answer">
        <p aria-live="polite"><Meaning text={item[lang]} /></p>
        <div className="example-langs" role="group" aria-label="Meaning in">
          <button type="button" aria-pressed={lang === 'en'} onClick={() => setLang('en')}>English</button>
          <button type="button" aria-pressed={lang === 'ur'} lang="ur" onClick={() => { loadUrduFont(); setLang('ur') }}>اردو</button>
        </div>
      </div>
    </div>
  )
}

// Supabase answers in its own words; these are the ones learners meet most
const plainError = (message) => ({
  'Invalid login credentials': 'The email or password is wrong. Check both and try again.',
  'Email not confirmed': 'Open the link we sent to your email first, then sign in.',
  'User already registered': 'There is already an account with this email. Sign in instead.',
  'Failed to fetch': 'No connection. Check your internet and try again.'
}[message] || message)

function Field({ label, hint, id, ...input }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label} {hint && <span className="hint">{hint}</span>}</label>
      <input id={id} className="input" {...input} />
    </div>
  )
}

function PasswordField({ id, label, hint, ...input }) {
  const [shown, setShown] = useState(false)
  return (
    <div className="field">
      <label htmlFor={id}>{label} {hint && <span className="hint">{hint}</span>}</label>
      <div className="input-row">
        <input id={id} className="input" type={shown ? 'text' : 'password'} required autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" {...input} />
        <button type="button" aria-pressed={shown} aria-label={shown ? 'Hide password' : 'Show password'} onClick={() => setShown(!shown)}>
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  )
}

const COPY = {
  login: { title: 'Sign in', button: 'Sign in', busy: 'Signing in…' },
  signup: { title: 'Create your account', button: 'Create account', busy: 'Creating account…' },
  forgot: { title: 'Reset your password', button: 'Send reset link', busy: 'Sending…' }
}

export function SignInScreen({
  mode, onModeChange, busy, errorMsg, successMsg, email, setEmail, password, setPassword,
  fullName, setFullName, phone, setPhone, onGoogle, googleBusy, onSubmit
}) {
  const copy = COPY[mode]

  return (
    <div className="auth">
      <DemoBackdrop />
      <header className="auth-hero">
        <Brand />
        <div className="auth-intro">
          <h1 className="sr-only">Leselampe: read German PDFs and tap any word</h1>
        </div>
        <LiveExample />
        <ul className="auth-features">
          <li><Check size={20} aria-hidden="true" />Tap a word on any page of your PDF</li>
          <li><Check size={20} aria-hidden="true" />Your own vocabulary notebook</li>
          <li><Check size={20} aria-hidden="true" />Flashcards and a quiz to practise</li>
        </ul>
      </header>

      <main className="auth-form">
        <div className="auth-form-inner">
          <Brand />
          <h2>{copy.title}</h2>
          {mode === 'forgot'
            ? <p className="soft">Type the email of your account. We send you a link.</p>
            : <p className="soft">3 days free, no card needed. After that you pay by the month with JazzCash or EasyPaisa. Nothing is charged automatically.</p>}

          {errorMsg && <div className="notice notice-error" role="alert"><AlertCircle size={20} aria-hidden="true" /><span>{plainError(errorMsg)}</span></div>}
          {successMsg && <div className="notice notice-ok" role="status"><CheckCircle2 size={20} aria-hidden="true" /><span>{successMsg}</span></div>}

          {mode !== 'forgot' && (
            <>
              <button type="button" className="btn-google" onClick={onGoogle} disabled={googleBusy} aria-busy={googleBusy}>
                {googleBusy ? <Loader2 size={20} className="spin" aria-hidden="true" /> : <GoogleMark />}
                <span>{googleBusy ? 'Opening Google…' : mode === 'signup' ? 'Sign up with Google' : 'Continue with Google'}</span>
              </button>
              <p className="auth-or" role="separator"><span>or</span></p>
            </>
          )}

          <form className="form" onSubmit={onSubmit}>
            {mode === 'signup' && (
              <>
                <Field id="auth-name" label="Full name" type="text" required autoComplete="name" autoCapitalize="words" spellCheck={false} enterKeyHint="next" value={fullName} onChange={(e) => setFullName(e.target.value)} />
                <Field id="auth-phone" label="Mobile number" hint="(optional)" type="tel" autoComplete="tel" enterKeyHint="next" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </>
            )}
            <Field id="auth-email" label="Email" type="email" inputMode="email" autoCapitalize="none" spellCheck={false} required autoComplete="email" enterKeyHint={mode === 'forgot' ? 'send' : 'next'} value={email} onChange={(e) => setEmail(e.target.value)} />
            {mode !== 'forgot' && (
              <PasswordField
                id="auth-password" label="Password" hint={mode === 'signup' ? '(at least 6 characters)' : ''}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                value={password} onChange={(e) => setPassword(e.target.value)}
              />
            )}
            <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? copy.busy : copy.button}</button>
          </form>

          <div className="auth-links">
            {mode === 'login' && (
              <>
                <button type="button" className="link-btn" onClick={() => onModeChange('signup')}>New here? Create an account</button>
                <button type="button" className="link-btn" onClick={() => onModeChange('forgot')}>Forgot your password?</button>
              </>
            )}
            {mode === 'signup' && <button type="button" className="link-btn" onClick={() => onModeChange('login')}>I already have an account</button>}
            {mode === 'forgot' && <button type="button" className="link-btn" onClick={() => onModeChange('login')}>Back to sign in</button>}
          </div>
        </div>
      </main>
    </div>
  )
}

function AccountLine({ name, number, owner }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    navigator.clipboard?.writeText(number).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    }).catch(() => {})
  }
  return (
    <li>
      <div>
        <span className="soft">{name}</span>
        <strong>{number}</strong>
        <span className="soft">Account name: {owner}</span>
      </div>
      <button type="button" className="btn btn-small" onClick={copy} aria-label={`Copy the ${name} number`}>
        {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}
        {copied ? 'Copied' : 'Copy'}
      </button>
    </li>
  )
}

export function NewPasswordScreen({ onSave, onCancel }) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(await onSave(password))
    setBusy(false)
  }

  return (
    <main className="pay">
      <div className="pay-head"><Brand /></div>
      <h1>Choose a new password</h1>
      <form className="form" onSubmit={submit}>
        {error && <p className="notice notice-error" role="alert">{error}</p>}
        <PasswordField
          id="new-password" label="New password" hint="(at least 6 characters)" minLength={6}
          autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)}
        />
        <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Saving…' : 'Save new password'}</button>
        <button type="button" className="link-btn" onClick={onCancel}>Keep my old password</button>
      </form>
    </main>
  )
}

export function PaymentScreen({ settings, submitted, submitting, errorMsg, provider, setProvider, phone, setPhone, trxId, setTrxId, onSubmit, onSignOut }) {
  return (
    <main className="pay">
      <div className="pay-head">
        <Brand />
        <button type="button" className="link-btn" onClick={onSignOut}>Sign out</button>
      </div>
      <h1>Your 3 free days are over</h1>
      <p>Your books and saved words stay on the device where you added them. {settings && !submitted && `To keep reading, pay Rs\u00a0${settings.fee.toLocaleString('en')} for 30 days.`}</p>

      {submitted ? (
        <div className="notice notice-ok" role="status">
          <CheckCircle2 size={22} aria-hidden="true" />
          <div>
            <strong>Payment details sent</strong>
            <p>We check each payment by hand. Come back later and open Leselampe again: it unlocks once your payment is approved.</p>
          </div>
        </div>
      ) : settings === undefined ? (
        <p className="soft" role="status">Loading the payment details…</p>
      ) : settings === null ? (
        <p className="notice notice-warn" role="alert">Payment details are not available right now. Please contact us.</p>
      ) : (
        <ol className="pay-steps">
          <li>
            <h2>Send the money</h2>
            <ul className="pay-accounts">
              <AccountLine name="JazzCash" number={settings.jazzcashNumber} owner={settings.jazzcashTitle} />
              <AccountLine name="EasyPaisa" number={settings.easypaisaNumber} owner={settings.easypaisaTitle} />
            </ul>
          </li>
          <li>
            <h2>Tell us about the payment</h2>
            <form className="form" onSubmit={onSubmit}>
              <div className="field">
                <span className="field-label" id="pay-provider">Paid with</span>
                <div className="segments" role="group" aria-labelledby="pay-provider">
                  {['JazzCash', 'EasyPaisa'].map(p => (
                    <button key={p} type="button" aria-pressed={provider === p} onClick={() => setProvider(p)}>{p}</button>
                  ))}
                </div>
              </div>
              <Field id="pay-phone" label="Number you paid from" type="tel" required autoComplete="tel" enterKeyHint="next" placeholder="0300 1234567" value={phone} onChange={(e) => setPhone(e.target.value)} />
              <Field id="pay-trx" label="Transaction ID" hint="(in the message from JazzCash or EasyPaisa)" type="text" required autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="send" value={trxId} onChange={(e) => setTrxId(e.target.value)} />
              {errorMsg && <div className="notice notice-error" role="alert"><AlertCircle size={20} aria-hidden="true" /><span>{errorMsg}</span></div>}
              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>{submitting ? 'Sending…' : 'Send payment details'}</button>
            </form>
          </li>
        </ol>
      )}
    </main>
  )
}

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
    </svg>
  )
}
