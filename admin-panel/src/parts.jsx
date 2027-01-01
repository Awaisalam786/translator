import React, { useEffect, useRef, useState } from 'react'
import { Loader2 } from 'lucide-react'
import Modal from './Modal'
import { contrast, readableOn } from './utils/contrast'

export const rupees = (amount) => `Rs\u00a0${Number(amount || 0).toLocaleString('en')}`

// Browsers and Supabase each have their own words for a lost connection
export const plainError = (message) => {
  if (/failed to fetch|networkerror|load failed|failed to send a request/i.test(message)) return 'No connection. Check your internet and try again.'
  if (/invalid login credentials/i.test(message)) return 'The email or password is wrong. Check both and try again.'
  if (/row-level security|permission denied/i.test(message)) return 'This login is not allowed to change it. Is it an admin?'
  if (/non-2xx/i.test(message)) return 'The server refused this. Sign out, sign in and try again.'
  return message
}

// Lets a long address break after @ and dots before it breaks inside a word
export function Email({ children }) {
  return String(children).match(/[^@.]+[@.]*|[@.]+/g).map((part, i) => <React.Fragment key={i}>{i > 0 && <wbr />}{part}</React.Fragment>)
}

// Long lists are drawn in steps, so they open fast on a slow phone
export function Paged({ items, step = 50, children }) {
  const [count, setCount] = useState(step)
  const left = items.length - count
  return (
    <>
      {children(items.slice(0, count))}
      {left > 0 && (
        <button type="button" className="btn show-more" onClick={() => setCount(count + step)}>
          Show {Math.min(step, left)} more <span className="soft">of {left.toLocaleString('en')}</span>
        </button>
      )}
    </>
  )
}

// An error that scrolls itself into view: on a phone it can appear under the bar or the fold
export function ErrorNote({ children, className = 'notice notice-error' }) {
  const ref = useRef(null)
  useEffect(() => { ref.current.scrollIntoView({ block: 'nearest' }) }, [children])
  return <p ref={ref} role="alert" className={`${className} break`}>{children}</p>
}

export function Waiting({ children }) {
  return (
    <p className="wait soft" role="status">
      <Loader2 size={20} className="spin" aria-hidden="true" />
      {children}
    </p>
  )
}

export function LoadProblem({ what, onRetry, busy }) {
  return (
    <div className="notice notice-error load-problem" role="alert">
      <p><strong>{what} did not load.</strong> Check your internet and try again.</p>
      <button type="button" className="btn btn-small" onClick={onRetry} disabled={busy}>{busy ? 'Trying…' : 'Try again'}</button>
    </div>
  )
}

// Asks before something is deleted. confirm = { title, text, action, running, error }
export function ConfirmDialog({ confirm, onConfirm, onClose }) {
  return (
    <Modal title={confirm.title} onClose={onClose}>
      <div className="review">
        <p className="break">{confirm.text}</p>
        {confirm.error && <ErrorNote>{`Not deleted: ${plainError(confirm.error).replace(/^Not deleted\. /, '')}`}</ErrorNote>}
        <div className="review-actions">
          <button type="button" className="btn" onClick={onClose}>Keep</button>
          <button type="button" className="btn btn-delete" disabled={confirm.running} onClick={onConfirm}>{confirm.running ? 'Deleting…' : confirm.action}</button>
        </div>
      </div>
    </Modal>
  )
}

// One measure per chart: lookups and rupees do not share a scale. Bars lie flat, so
// long amounts and large text fit on any phone, and the chart reads as a list.
export function WeekChart({ title, data, field }) {
  const max = Math.max(...data.map(d => d[field]), 1)
  return (
    <section className="panel week">
      <h2>{title}</h2>
      <ol>
        {data.map((d, i) => (
          <li key={i}>
            <span className="soft">{d.day}</span>
            <span className="week-track"><i style={{ width: `${(d[field] / max) * 100}%` }} /></span>
            <span className="week-value">{d[field].toLocaleString('en')}</span>
          </li>
        ))}
      </ol>
    </section>
  )
}

export function Status({ value }) {
  // Presentation only: the stored status may be any case
  const key = String(value || '').trim().toLowerCase()
  const [text, tone] = { pending: ['Waiting', 'warn'], approved: ['Approved', 'ok'] }[key] || [value, 'error']
  return <span className={`status status-${tone}`}>{text}</span>
}

export function SaveMessage({ text, error }) {
  if (error) return <ErrorNote className="save-error">{`Not saved: ${plainError(error).replace(/^Not saved\. /, '')}`}</ErrorNote>
  return <p role="status" className="save-ok">{text}</p>
}

export function PaymentFacts({ payment, email }) {
  return (
    <dl className="facts">
      <div><dt>Transaction ID</dt><dd>{payment.trxId}</dd></div>
      <div><dt>Paid from</dt><dd>{payment.phone}</dd></div>
      <div><dt>Learner</dt><dd><Email>{email || 'Unknown'}</Email></dd></div>
      <div><dt>Date</dt><dd>{payment.date}</dd></div>
      {payment.generatedKey && <div><dt>Key</dt><dd>{payment.generatedKey}</dd></div>}
    </dl>
  )
}

export function ReviewDialog({ review, email, onApprove, onCopy, copied, onClose }) {
  const { payment, running, key, error } = review
  return (
    <Modal title={key ? 'Payment approved' : 'Check this payment'} onClose={onClose}>
      <div className="review">
        {key ? (
          <>
            <p className="notice notice-ok" role="status"><span><Email>{email || 'The learner'}</Email> can read for 30 more days.</span></p>
            <p>The key is <strong className="key-code">{key}</strong>. It is already linked to the account, so you do not have to send it.</p>
            <div className="review-actions">
              <button type="button" className="btn" onClick={() => onCopy(key)}>{copied ? 'Copied' : 'Copy key'}</button>
              <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
            </div>
          </>
        ) : (
          <>
            <p>Look for this payment in {payment.provider}. Approve it only when all of this is right.</p>
            <p className="review-sum">{rupees(payment.amount)} <span className="soft">by {payment.provider}</span></p>
            <PaymentFacts payment={payment} email={email} />
            {error && <ErrorNote>{`Not approved: ${plainError(error)}`}</ErrorNote>}
            <div className="review-actions">
              <button type="button" className="btn" onClick={onClose}>Not now</button>
              <button type="button" className="btn btn-primary" disabled={running} onClick={onApprove}>{running ? 'Approving…' : `Approve ${rupees(payment.amount)}`}</button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

export function TextField({ id, label, hint, onChange, ...input }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label} {hint && <span className="hint">{hint}</span>}</label>
      <input id={id} className="input" type="text" {...input} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

export function SelectField({ id, label, value, onChange, options }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </div>
  )
}

export function ColorField({ id, label, value, onChange }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="color">
        <input type="color" aria-label={`Pick: ${label}`} value={value} onChange={(e) => onChange(e.target.value)} />
        <input id={id} className="input" type="text" autoCapitalize="off" spellCheck={false} value={value} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  )
}

export function BarPreview({ bar }) {
  const background = bar.background_color || '#dd2635'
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
