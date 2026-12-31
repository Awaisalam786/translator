import React, { useState, useEffect } from 'react'
import { Trash2, Check } from 'lucide-react'
import { fetchDictionary, updateDictionaryWord, deleteDictionaryWord } from './services/supabaseService'

const field = {
  backgroundColor: '#12151e', border: '1px solid rgba(255,255,255,0.15)', borderRadius: '8px',
  color: '#f8fafc', padding: '8px 12px', fontSize: '0.88rem'
}
const rowKey = (d) => `${d.source_lang}|${d.target_lang}|${d.word}`

export default function DictionaryEditor() {
  const [search, setSearch] = useState('')
  const [list, setList] = useState({ error: '', rows: [], count: 0 })
  const [edits, setEdits] = useState({})
  const [message, setMessage] = useState('')

  useEffect(() => {
    let current = true
    const timer = setTimeout(async () => {
      const result = await fetchDictionary(search)
      if (current) setList(result)
    }, 250)
    return () => { current = false; clearTimeout(timer) }
  }, [search])

  const handleSave = async (d) => {
    const translation = edits[rowKey(d)].trim()
    if (!translation) return
    const error = await updateDictionaryWord(d, translation)
    setMessage(error || `Saved: ${d.word} = ${translation}`)
    if (error) return
    setList(l => ({ ...l, rows: l.rows.map(r => rowKey(r) === rowKey(d) ? { ...r, translation } : r) }))
    setEdits(({ [rowKey(d)]: _done, ...rest }) => rest)
  }

  const handleDelete = async (d) => {
    if (!window.confirm(`Delete "${d.word}"? It is added again the next time someone taps it.`)) return
    const error = await deleteDictionaryWord(d)
    setMessage(error || `Deleted: ${d.word}`)
    if (!error) setList(l => ({ ...l, count: l.count - 1, rows: l.rows.filter(r => rowKey(r) !== rowKey(d)) }))
  }

  return (
    <>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
        <h3 style={{ margin: 0, fontSize: '1rem', color: '#f8fafc' }}>Saved Dictionary ({list.count})</h3>
        <input aria-label="Search dictionary" placeholder="Search word..." value={search} onChange={e => setSearch(e.target.value)} style={field} />
      </div>

      {(list.error || message) && (
        <div role="status" style={{ marginBottom: '12px', fontSize: '0.85rem', color: list.error ? '#fca5a5' : '#fbbf24' }}>
          {list.error ? `Could not load dictionary: ${list.error}` : message}
        </div>
      )}

      <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
        {!list.error && list.rows.length === 0 && <span style={{ color: '#94a3b8', fontSize: '0.85rem' }}>No words found.</span>}
        {list.rows.map(d => {
          const edited = edits[rowKey(d)]
          const changed = edited !== undefined && edited !== d.translation
          return (
            <div key={rowKey(d)} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '8px 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <strong style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', color: '#f8fafc', fontSize: '0.9rem' }}>{d.word}</strong>
              <span style={{ color: '#94a3b8', fontSize: '0.78rem' }}>{d.source_lang} → {d.target_lang}</span>
              <input
                aria-label={`Translation of ${d.word}`} dir="auto" maxLength={300}
                value={edited ?? d.translation}
                onChange={e => setEdits(prev => ({ ...prev, [rowKey(d)]: e.target.value }))}
                style={{ ...field, flex: 1, minWidth: 0 }}
              />
              <button onClick={() => handleSave(d)} disabled={!changed} title="Save correction"
                style={{ background: 'none', border: 'none', color: '#10b981', cursor: changed ? 'pointer' : 'default', opacity: changed ? 1 : 0.25 }}>
                <Check size={18} />
              </button>
              <button onClick={() => handleDelete(d)} title="Delete word"
                style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer' }}>
                <Trash2 size={16} />
              </button>
            </div>
          )
        })}
      </div>
      {list.count > list.rows.length && <div style={{ marginTop: '10px', color: '#94a3b8', fontSize: '0.78rem' }}>Showing the newest {list.rows.length}. Search to find others.</div>}
    </>
  )
}
