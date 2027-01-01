import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { Trash2, Check } from 'lucide-react'
import { isUrdu, loadUrduFont } from './Urdu'
import { LoadProblem, Paged, Waiting, plainError } from './parts'
import { groupSynonyms } from './utils/wordsCsv'
import { fetchDictionary, fetchSynonyms, updateDictionaryWord, deleteDictionaryWord } from './services/supabaseService'

const rowKey = (d) => `${d.source_lang}|${d.target_lang}|${d.word}`

const LANGS = { de: 'German', en: 'English', ur: 'Urdu' }
const langName = (code) => LANGS[code] || code

// One line that grows with its text, so a long translation is never cut off
const growsAlone = typeof CSS !== 'undefined' && CSS.supports?.('field-sizing', 'content')
function GrowingInput({ value, onChange, onEnter, ...rest }) {
  const ref = useRef(null)
  useLayoutEffect(() => {
    if (growsAlone) return
    const fit = () => {
      const el = ref.current
      if (!el) return
      el.style.height = 'auto'
      el.style.height = `${el.scrollHeight + 2}px`
    }
    fit()
    window.addEventListener('resize', fit)
    document.fonts?.addEventListener?.('loadingdone', fit) // the Urdu font is taller
    return () => {
      window.removeEventListener('resize', fit)
      document.fonts?.removeEventListener?.('loadingdone', fit)
    }
  }, [value])
  return (
    <textarea
      ref={ref} rows={1} value={value} {...rest}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
      onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter() } }}
    />
  )
}

export default function DictionaryEditor({ askToDelete }) {
  const [search, setSearch] = useState('')
  const [list, setList] = useState(null) // null until the first answer
  const [attempt, setAttempt] = useState(0)
  const [searching, setSearching] = useState(false)
  const [edits, setEdits] = useState({})
  const [status, setStatus] = useState(null) // { key, text, failed, saving }: shown in its row

  useEffect(() => {
    let current = true
    setSearching(true)
    const timer = setTimeout(async () => {
      const result = await fetchDictionary(search).catch(e => ({ error: e.message, rows: [], count: 0 }))
      if (!current) return
      setList({ ...result, search: search.trim() })
      setSearching(false)
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [search, attempt])

  const [syn, setSyn] = useState(null) // null while loading: { map, error }
  useEffect(() => {
    let current = true
    fetchSynonyms().then(({ synonyms, synonymError }) => {
      if (current) setSyn({ map: groupSynonyms(synonyms), error: synonymError })
    }).catch(() => current && setSyn({ map: new Map(), error: 'failed' }))
    return () => { current = false }
  }, [attempt])

  const rows = list?.rows || []
  useEffect(() => { if (rows.some(r => isUrdu(r.translation))) loadUrduFont() }, [rows])

  const handleSave = async (d) => {
    const key = rowKey(d)
    const translation = (edits[key] ?? '').trim()
    if (!translation || translation === d.translation || status?.saving) return
    setStatus({ key, text: 'Saving…', saving: true })
    const error = await updateDictionaryWord(d, translation).catch(e => e.message)
    if (error) {
      setStatus({ key, text: `Not saved: ${plainError(error)}`, failed: true })
      return
    }
    setStatus({ key, text: `Saved: ${d.word} = ${translation}` })
    setList(l => ({ ...l, rows: l.rows.map(r => rowKey(r) === key ? { ...r, translation } : r) }))
    setEdits(({ [key]: _done, ...rest }) => rest)
  }

  const handleDelete = (d) => askToDelete({
    title: 'Delete this word?',
    text: `“${d.word}” is added again the next time someone taps it.`,
    done: `Deleted ${d.word}`,
    run: async () => {
      const error = await deleteDictionaryWord(d)
      if (!error) setList(l => ({ ...l, count: l.count - 1, rows: l.rows.filter(r => rowKey(r) !== rowKey(d)) }))
      return error
    }
  })

  return (
    <>
      <div className="panel-head">
        <h2>Dictionary {list && !list.error && <span className="soft">{list.count.toLocaleString('en')}</span>}</h2>
        <input className="input search" type="search" aria-label="Search dictionary" placeholder="Search words" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <p className="soft">Learners see these translations. A correction here reaches everyone.</p>

      {syn?.error && <p className="notice" role="status">Similar words are not available right now. The dictionary and the download still work.</p>}
      {list?.error && <LoadProblem what="The dictionary" onRetry={() => setAttempt(n => n + 1)} busy={searching} />}
      {!list && <Waiting>Loading…</Waiting>}

      {list && !list.error && rows.length === 0 && (
        <p className="soft break">{list.search ? `No word matches “${list.search}”.` : 'No words yet. Each word a learner taps is added here.'}</p>
      )}

      <Paged key={list?.search} items={rows} step={20}>{(shown) => (
      <ul className="dict">
        {shown.map(d => {
          const edited = edits[rowKey(d)]
          const value = edited ?? d.translation
          const changed = edited !== undefined && edited.trim() !== '' && edited.trim() !== d.translation
          const note = status?.key === rowKey(d) ? status : null
          const urdu = isUrdu(value)
          return (
            <li key={rowKey(d)}>
              <span className="dict-word">
                <strong className="book-text" lang={d.source_lang}>{d.word}</strong>
                <span className="soft small">{langName(d.source_lang)} to {langName(d.target_lang)}</span>
                {(syn?.map.get(`${d.source_lang}|${d.word}`) || []).length > 0 && (
                  <span className="dict-syn soft small break" lang={d.source_lang} dir="auto">Similar: {syn.map.get(`${d.source_lang}|${d.word}`).join(' | ')}</span>
                )}
              </span>
              <GrowingInput
                className={`input ${urdu ? 'urdu' : ''}`} lang={urdu ? 'ur' : d.target_lang}
                aria-label={`Translation of ${d.word}`} dir="auto" maxLength={300} enterKeyHint="done"
                value={value}
                onChange={text => setEdits(prev => ({ ...prev, [rowKey(d)]: text }))}
                onEnter={() => handleSave(d)}
              />
              <button type="button" className="icon-btn dict-save" onClick={() => handleSave(d)} disabled={!changed || note?.saving} title="Save correction" aria-label={`Save correction of ${d.word}`}>
                <Check size={20} aria-hidden="true" />
              </button>
              <button type="button" className="icon-btn is-danger" onClick={() => handleDelete(d)} title="Delete word" aria-label={`Delete ${d.word}`}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
              {note && <p role="status" className={`dict-note break ${note.failed ? 'save-error' : note.saving ? 'soft' : 'save-ok'}`}>{note.text}</p>}
            </li>
          )
        })}
      </ul>
      )}</Paged>
      {list && list.count > rows.length && rows.length > 0 && <p className="soft">This list holds the newest {rows.length}. Search to find others.</p>}
    </>
  )
}
