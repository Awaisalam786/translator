import React, { useState, useEffect } from 'react'
import { Trash2, Check } from 'lucide-react'
import { isUrdu, loadUrduFont } from './Urdu'
import { fetchDictionary, updateDictionaryWord, deleteDictionaryWord } from './services/supabaseService'

const rowKey = (d) => `${d.source_lang}|${d.target_lang}|${d.word}`

export default function DictionaryEditor() {
  const [search, setSearch] = useState('')
  const [list, setList] = useState({ error: '', rows: [], count: 0 })
  const [edits, setEdits] = useState({})
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let current = true
    const timer = setTimeout(async () => {
      const result = await fetchDictionary(search)
      if (current) setList(result)
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [search])

  useEffect(() => { if (list.rows.some(r => isUrdu(r.translation))) loadUrduFont() }, [list.rows])

  const handleSave = async (d) => {
    const translation = edits[rowKey(d)].trim()
    if (!translation) return
    const error = await updateDictionaryWord(d, translation)
    setMessage(error || `Saved: ${d.word} = ${translation}`)
    setFailed(Boolean(error))
    if (error) return
    setList(l => ({ ...l, rows: l.rows.map(r => rowKey(r) === rowKey(d) ? { ...r, translation } : r) }))
    setEdits(({ [rowKey(d)]: _done, ...rest }) => rest)
  }

  const handleDelete = async (d) => {
    if (!window.confirm(`Delete "${d.word}"? It is added again the next time someone taps it.`)) return
    const error = await deleteDictionaryWord(d)
    setMessage(error || `Deleted: ${d.word}`)
    setFailed(Boolean(error))
    if (!error) setList(l => ({ ...l, count: l.count - 1, rows: l.rows.filter(r => rowKey(r) !== rowKey(d)) }))
  }

  return (
    <>
      <div className="panel-head">
        <h2>Dictionary <span className="soft">{list.count}</span></h2>
        <input className="input search" type="search" aria-label="Search dictionary" placeholder="Search for a word" value={search} onChange={e => setSearch(e.target.value)} />
      </div>
      <p className="soft">Learners see these translations. A correction here reaches everyone.</p>

      {(list.error || message) && (
        <p role="status" className={`notice ${list.error || failed ? 'notice-error' : 'notice-ok'}`}>
          {list.error ? `The dictionary did not load: ${list.error}` : message}
        </p>
      )}

      <ul className="dict">
        {!list.error && list.rows.length === 0 && <li className="soft">No words found.</li>}
        {list.rows.map(d => {
          const edited = edits[rowKey(d)]
          const value = edited ?? d.translation
          const changed = edited !== undefined && edited !== d.translation
          const urdu = isUrdu(value)
          return (
            <li key={rowKey(d)}>
              <span className="dict-word">
                <strong className="book-text" lang={d.source_lang}>{d.word}</strong>
                <span className="soft small">{d.source_lang} to {d.target_lang}</span>
              </span>
              <input
                className={`input ${urdu ? 'urdu' : ''}`} lang={urdu ? 'ur' : d.target_lang}
                aria-label={`Translation of ${d.word}`} dir="auto" maxLength={300}
                value={value}
                onChange={e => setEdits(prev => ({ ...prev, [rowKey(d)]: e.target.value }))}
              />
              <button type="button" className="icon-btn dict-save" onClick={() => handleSave(d)} disabled={!changed} title="Save correction" aria-label={`Save correction of ${d.word}`}>
                <Check size={20} aria-hidden="true" />
              </button>
              <button type="button" className="icon-btn is-danger" onClick={() => handleDelete(d)} title="Delete word" aria-label={`Delete ${d.word}`}>
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </li>
          )
        })}
      </ul>
      {list.count > list.rows.length && <p className="soft">Showing the newest {list.rows.length}. Search to find others.</p>}
    </>
  )
}
