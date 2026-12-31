import React, { useState, useEffect } from 'react'
import { CheckCircle2, Trash2 } from 'lucide-react'
import Modal from './Modal'
import { getBooksMetadata, deleteBookComplete, getBookStorageSize, getStorageStatus } from '../services/storageService'
import { getTranslationCacheCount, clearTranslationCacheOnly } from '../services/translationService'

export default function StorageModal({ onClose, onBooksChanged }) {
  const [loading, setLoading] = useState(true)
  const [quotaInfo, setQuotaInfo] = useState({ usedMB: '0.0', quotaMB: '0', pctUsed: 0 })
  const [booksList, setBooksList] = useState([])
  const [cacheCount, setCacheCount] = useState(0)
  const [actionMsg, setActionMsg] = useState('')
  const [deletingId, setDeletingId] = useState(null)

  useEffect(() => {
    loadStorageDetails()
  }, [])

  const loadStorageDetails = async () => {
    setLoading(true)

    // 1. Quota estimate
    const status = await getStorageStatus()
    setQuotaInfo(status)

    // 2. Per-book size breakdown
    const meta = getBooksMetadata()
    const detailed = await Promise.all(
      meta.map(async (b) => {
        const sizeBytes = await getBookStorageSize(b.id)
        const sizeMB = (sizeBytes / (1024 * 1024)).toFixed(2)
        const sizeKB = (sizeBytes / 1024).toFixed(0)
        return {
          ...b,
          sizeBytes,
          displaySize: sizeBytes > 1024 * 1024 ? `${sizeMB} MB` : `${sizeKB} KB`
        }
      })
    )
    setBooksList(detailed)

    // 3. Translation cache count
    setCacheCount(getTranslationCacheCount())
    setLoading(false)
  }

  // Handle clearing translation cache ONLY
  const handleClearCache = () => {
    clearTranslationCacheOnly()
    setCacheCount(0)
    setActionMsg('Remembered translations cleared')
    setTimeout(() => setActionMsg(''), 4000)
  }

  // Handle deleting individual book
  const handleDeleteBook = async (bookId, title) => {
    if (!window.confirm(`Delete "${title}" from this device? Saved words stay in your deck.`)) return
    setDeletingId(bookId)
    await deleteBookComplete(bookId)
    await loadStorageDetails()
    setDeletingId(null)
    if (onBooksChanged) onBooksChanged()
    setActionMsg(`Deleted "${title}"`)
    setTimeout(() => setActionMsg(''), 3000)
  }

  return (
    <Modal title="Storage" onClose={onClose}>
      <div className="storage">
        {actionMsg && <p className="notice notice-ok" role="status"><CheckCircle2 size={20} aria-hidden="true" /><span>{actionMsg}</span></p>}

        <section>
          <p><strong>{quotaInfo.usedMB} MB</strong> used of about {Number(quotaInfo.quotaMB).toLocaleString('en')} MB on this device</p>
          <div className="progress" aria-hidden="true"><i style={{ width: `${Math.max(1, Math.min(100, quotaInfo.pctUsed))}%` }} /></div>
          {quotaInfo.isWarning && <p className="notice notice-warn">{quotaInfo.message}</p>}
        </section>

        <section>
          <h3>Books</h3>
          {loading ? (
            <p className="soft" role="status">Measuring your books…</p>
          ) : booksList.length === 0 ? (
            <p className="soft">No books on this device yet.</p>
          ) : (
            <ul className="rows">
              {booksList.map((b) => (
                <li key={b.id}>
                  <div className="rows-text">
                    <span className="book-text">{b.title}</span>
                    <span className="soft small">{b.displaySize}, {b.totalPages} {b.totalPages === 1 ? 'page' : 'pages'}{b.uploadDate && `, added ${b.uploadDate}`}</span>
                  </div>
                  <button type="button" className="icon-btn is-danger" onClick={() => handleDeleteBook(b.id, b.title)} disabled={deletingId === b.id} aria-label={`Delete ${b.title}`} title="Delete">
                    <Trash2 size={20} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3>Remembered translations</h3>
          <p className="soft">
            {cacheCount > 0
              ? `${cacheCount} ${cacheCount === 1 ? 'answer is' : 'answers are'} kept, so the same word opens faster. Clearing them does not touch your books or saved words.`
              : 'Nothing is kept right now.'}
          </p>
          {cacheCount > 0 && <button type="button" className="btn btn-small" onClick={handleClearCache}>Clear translations</button>}
        </section>
      </div>
    </Modal>
  )
}
