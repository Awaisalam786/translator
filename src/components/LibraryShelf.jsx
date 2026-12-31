import React, { useState, useEffect, useContext, useRef } from 'react'
import { createClient } from '@supabase/supabase-js'
import { AlertCircle, Bookmark, Camera, ChevronDown, FileText, HardDrive, LogOut, Palette, Trash2, User, X } from 'lucide-react'
import { getBooksMetadata, deleteBookComplete, getStorageStatus } from '../services/storageService'
import ProfileModal from './ProfileModal'
import StorageModal from './StorageModal'
import Brand from './Brand'
import { AccessContext } from './StudentAuthGate'
import { useBackToClose } from '../utils/backToClose'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://ppyaxlytlrjtqdpbtjnk.supabase.co'
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_xfT7EODlWKoMGeJTt7GMHA_qNvN3el-'
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

// A short text written for Leselampe, for people without a file at hand
const SAMPLE_TITLE = 'Der Zug nach Hamburg'
const SAMPLE_TEXT = `Am Montag steht Sara früh auf. Es ist noch dunkel, und in der Küche brennt nur eine kleine Lampe. Sie trinkt schnell einen Tee, nimmt ihren Rucksack und geht zum Bahnhof.

Der Zug nach Hamburg hat heute zwanzig Minuten Verspätung. Sara setzt sich auf eine Bank und holt ihr Buch heraus. Neben ihr sitzt ein alter Mann mit einem großen Koffer.

„Ist das Buch spannend?“, fragt er. „Ja“, sagt Sara, „aber ich verstehe nicht jedes Wort. Ich lerne erst seit einem Jahr Deutsch.“ Der Mann lächelt. „Das macht nichts. Lesen Sie einfach weiter. Die Wörter kommen mit der Zeit.“

Dann fährt der Zug endlich ein. Der Mann steigt in den ersten Wagen, Sara in den letzten. Sie findet einen Platz am Fenster, schlägt ihr Buch auf und liest weiter.`

// What the upload is doing, in the learner's words. Other messages pass through.
const STEP_TEXT = {
  'Reading file...': 'Reading the file…',
  'Reading text file...': 'Reading the file…',
  'Parsing PDF document...': 'Looking at the pages…',
  'Detecting language...': 'Checking the language…',
  'Saving PDF locally to device storage...': 'Saving it on this device…',
  'Saving text locally to device storage...': 'Saving it on this device…'
}

const loadUploader = () => import('../readingTools')

export default function LibraryShelf({ onSelectBook, onOpenDeck, onOpenAdminPanel, onOpenTheme, onSignOut, userProfile, onSaveProfile, onSaveName, savedWordsCount = 0 }) {
  const [books, setBooks] = useState([])
  const [storageInfo, setStorageInfo] = useState(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [progressMsg, setProgressMsg] = useState('')
  const [progressPct, setProgressPct] = useState(0)
  const [errorMsg, setErrorMsg] = useState('')
  const [isDragOver, setIsDragOver] = useState(false)
  const [showProfileModal, setShowProfileModal] = useState(false)
  const [showStorageModal, setShowStorageModal] = useState(false)
  const [localProfile, setLocalProfile] = useState(userProfile)
  const { trialDaysLeft, isPremium } = useContext(AccessContext)
  useBackToClose(showProfileModal, () => setShowProfileModal(false))
  useBackToClose(showStorageModal, () => setShowStorageModal(false))

  // Sync userProfile prop updates to localProfile
  useEffect(() => {
    if (userProfile) {
      setLocalProfile(userProfile)
    }
  }, [userProfile])

  // Load books, storage estimate, and live profile on mount
  useEffect(() => {
    loadLibraryData()
    fetchLiveHeaderProfile()
    // Fetch the reader in the background, so the first book opens quickly
    const timer = setTimeout(() => loadUploader().catch(() => {}), 1500)
    return () => clearTimeout(timer)
  }, [])

  const fetchLiveHeaderProfile = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const { data: prof } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .single()

        if (prof) {
          console.log('[LibraryShelf] Live profile loaded for header greeting:', prof)
          setLocalProfile(prof)
        }
      }
    } catch (e) {
      console.warn('[LibraryShelf] Error loading profile for header:', e)
    }
  }

  const effectiveProfile = localProfile || userProfile

  const loadLibraryData = async () => {
    const list = getBooksMetadata()
    setBooks(list)
    const status = await getStorageStatus()
    setStorageInfo(status)
  }

  // Handle Book File Upload (.txt, .pdf, or photos)
  const handleFileUpload = async (files, isPhotosMode = false) => {
    if (!files || files.length === 0) return

    setIsProcessing(true)
    setErrorMsg('')
    setProgressPct(5)
    setProgressMsg('Reading file...')

    try {
      const { processBookUpload } = await loadUploader().catch(() => {
        throw new Error('No connection. Check your internet and try again.')
      })
      const metadata = await processBookUpload({
        files,
        isPhotosMode,
        onProgress: ({ status, progress }) => {
          setProgressMsg(status)
          setProgressPct(progress)
        }
      })

      // Update books list in storage & state immediately
      const currentBooks = getBooksMetadata()
      const exists = currentBooks.some(b => b.id === metadata.id)
      const updated = exists ? currentBooks : [metadata, ...currentBooks]
      localStorage.setItem('leselampe_books', JSON.stringify(updated))

      setBooks(updated)
      const status = await getStorageStatus()
      setStorageInfo(status)

      setIsProcessing(false)
      setProgressMsg('')
      setProgressPct(0)
    } catch (err) {
      console.error('[Upload] Error:', err)
      setErrorMsg(err.message || 'This file could not be added. Try again.')
      setIsProcessing(false)
      setProgressMsg('')
      setProgressPct(0)
    }
  }

  // Delete Book
  const handleDeleteBook = async (bookId, title) => {
    if (window.confirm(`Delete "${title}" from this device? Saved words stay in your deck.`)) {
      await deleteBookComplete(bookId)
      await loadLibraryData()
    }
  }

  // Drag and Drop Handlers
  const handleDragOver = (e) => {
    e.preventDefault()
    setIsDragOver(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    setIsDragOver(false)
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragOver(false)
    if (!isProcessing && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileUpload(Array.from(e.dataTransfer.files))
    }
  }

  const handleSignOut = async () => {
    if (!window.confirm('Sign out? Your books stay on this device.')) return
    try {
      await supabase.auth.signOut()
    } catch (e) {
      console.error('[SignOut] Error during sign out:', e)
    } finally {
      if (onSignOut) await onSignOut()
      else window.location.reload()
    }
  }

  const handleSaveProfile = async (data) => {
    const saveHandler = onSaveProfile || onSaveName
    let result = false
    if (saveHandler) {
      result = await saveHandler(data)
    } else {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          const { error } = await supabase.from('profiles').update(data).eq('id', user.id)
          result = !error
        }
      } catch (e) {
        console.error('[LibraryShelf] Direct profile update error:', e)
      }
    }
    if (result) {
      setLocalProfile(prev => ({ ...prev, ...data }))
      fetchLiveHeaderProfile()
    }
    return result
  }

  // The book opened last. Books from before this was recorded count once they are past page 1.
  const current = books
    .filter(b => b.lastOpened || b.lastPage > 1)
    .sort((a, b) => (b.lastOpened || 0) - (a.lastOpened || 0))[0]
  const others = books.filter(b => b !== current)

  return (
    <div className="library" onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      <header className="library-head">
        <Brand as="h1" />
        <div className="library-actions">
          <button type="button" className="btn btn-small" onClick={onOpenDeck}>
            <Bookmark size={18} aria-hidden="true" />
            <span>Words</span>
            <span className="count">{savedWordsCount}</span>
          </button>
          <AccountMenu
            profile={effectiveProfile}
            onProfile={() => setShowProfileModal(true)}
            onTheme={onOpenTheme}
            onStorage={() => setShowStorageModal(true)}
            onSignOut={handleSignOut}
          />
        </div>
      </header>

      <main className={`library-main ${current ? 'has-current' : ''}`}>
        {trialDaysLeft > 0 && !isPremium && (
          <p className="trial-line">
            Free trial: <strong>{trialDaysLeft} {trialDaysLeft === 1 ? 'day' : 'days'} left</strong>
          </p>
        )}

        {current && (
          <section className="current" aria-labelledby="continue-title">
            <h2 id="continue-title">Continue reading</h2>
            <div className="continue">
              <Cover book={current} />
              <div className="continue-text">
                <h3 className="book-text"><button type="button" className="stretch" onClick={() => onSelectBook(current)}><span>{current.title}</span></button></h3>
                <p className="soft">Page {current.lastPage || 1} of {current.totalPages}</p>
                <div className="progress" aria-hidden="true"><i style={{ width: `${((current.lastPage || 1) / current.totalPages) * 100}%` }} /></div>
                <div className="continue-actions">
                  <button type="button" className="btn btn-primary" onClick={() => onSelectBook(current)}>Open page {current.lastPage || 1}</button>
                  <DeleteButton book={current} onDelete={handleDeleteBook} />
                </div>
              </div>
            </div>
          </section>
        )}

        <section className={`add ${books.length === 0 ? 'add-first' : ''} ${isDragOver ? 'is-over' : ''}`} aria-labelledby="add-title">
          <h2 id="add-title">{books.length === 0 ? 'Add your first book' : 'Add a book'}</h2>

          {errorMsg && (
            <div className="notice notice-error" role="alert">
              <AlertCircle size={20} aria-hidden="true" />
              <div>
                <strong>The book was not added</strong>
                <p>{errorMsg}</p>
              </div>
              <button type="button" className="icon-btn" onClick={() => setErrorMsg('')} aria-label="Close message"><X size={20} aria-hidden="true" /></button>
            </div>
          )}

          {isProcessing ? (
            <div className="adding" role="status">
              <strong>Adding your book</strong>
              <span className="soft">{STEP_TEXT[progressMsg] || progressMsg}</span>
              <div className="progress"><i style={{ width: `${Math.max(5, Math.min(100, progressPct))}%` }} /></div>
              <span className="soft small">Keep this page open.</span>
            </div>
          ) : (
            <>
              <p className="soft">
                {books.length === 0
                  ? 'Open a page, tap a word you do not know, and see it in English or Urdu.'
                  : 'PDF or TXT file, or photos of the pages.'}
              </p>
              <div className="add-choices">
                <UploadChoice icon={FileText} label="Choose a PDF" accept=".txt,.pdf" primary={books.length === 0} onFiles={(files) => handleFileUpload(files, false)} />
                <UploadChoice icon={Camera} label="Photos of pages" accept="image/*" multiple onFiles={(files) => handleFileUpload(files, true)} />
              </div>
              {books.length === 0 && (
                <>
                  <p className="soft small">PDF, TXT, JPG or PNG. Your books stay on this device.</p>
                  <div className="add-sample">
                    <p>No file at hand?</p>
                    <button type="button" className="link-btn" onClick={() => handleFileUpload([new File([SAMPLE_TEXT], `${SAMPLE_TITLE}.txt`, { type: 'text/plain' })])}>
                      Try a short German story
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>

        {others.length > 0 && (
          <section aria-labelledby="shelf-title">
            <h2 id="shelf-title">{current ? 'Other books' : 'Your books'}</h2>
            <ul className="shelf">
              {others.map((book) => (
                <li key={book.id} className="shelf-book">
                  <Cover book={book} />
                  <h3 className="book-text"><button type="button" className="stretch" onClick={() => onSelectBook(book)}><span>{book.title}</span></button></h3>
                  <div className="shelf-meta">
                    <span className="soft small">
                      {book.lastPage > 1 ? `Page ${book.lastPage} of ${book.totalPages}` : `${book.totalPages} ${book.totalPages === 1 ? 'page' : 'pages'}`}
                    </span>
                    <DeleteButton book={book} onDelete={handleDeleteBook} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      <footer className="library-foot">
        {storageInfo?.isWarning && <p className="notice notice-warn">{storageInfo.message}</p>}
        <p>Some translations come from <a href="https://en.wiktionary.org" target="_blank" rel="noreferrer">Wiktionary</a>, CC BY-SA 4.0.</p>
      </footer>

      {showProfileModal && (
        <ProfileModal userProfile={effectiveProfile} onSaveProfile={handleSaveProfile} onClose={() => setShowProfileModal(false)} />
      )}
      {showStorageModal && (
        <StorageModal onClose={() => setShowStorageModal(false)} onBooksChanged={loadLibraryData} />
      )}
    </div>
  )
}

function UploadChoice({ icon: Icon, label, accept, multiple, primary, onFiles }) {
  return (
    <label className={`btn upload-choice ${primary ? 'btn-primary' : ''}`}>
      <Icon size={20} aria-hidden="true" />
      {label}
      <input
        type="file"
        className="visually-hidden"
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          if (!e.target.files?.length) return
          const files = Array.from(e.target.files)
          e.target.value = ''
          onFiles(files)
        }}
      />
    </label>
  )
}

function DeleteButton({ book, onDelete }) {
  return (
    <button type="button" className="icon-btn delete-book" onClick={() => onDelete(book.id, book.title)} aria-label={`Delete ${book.title}`} title="Delete">
      <Trash2 size={18} aria-hidden="true" />
    </button>
  )
}

// The first page, or a plain cloth cover when there is no picture
function Cover({ book }) {
  if (book.thumbnail) return <img className="cover" src={book.thumbnail} alt="" loading="lazy" />
  const tone = [...book.title].reduce((sum, c) => sum + c.codePointAt(0), 0) % 4
  return <div className={`cover cover-cloth cover-${tone} book-text`} aria-hidden="true" data-initial={[...book.title.trim()][0] || '?'} />
}

function AccountMenu({ profile, onProfile, onTheme, onStorage, onSignOut }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)
  useBackToClose(open, () => setOpen(false))

  useEffect(() => {
    if (!open) return
    const outside = (e) => { if (!ref.current.contains(e.target)) setOpen(false) }
    const escape = (e) => { if (e.key === 'Escape') { setOpen(false); ref.current.querySelector('button').focus() } }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const choose = (action) => () => { setOpen(false); action() }

  return (
    <div className="menu" ref={ref}>
      <button type="button" className="btn btn-small" aria-expanded={open} onClick={() => setOpen(!open)}>
        <User size={18} aria-hidden="true" />
        <span>Account</span>
        <ChevronDown size={16} aria-hidden="true" className="menu-arrow" />
      </button>
      {open && (
        <div className="menu-list">
          {(profile?.full_name || profile?.email) && (
            <p className="menu-who">
              {profile.full_name && <strong>{profile.full_name}</strong>}
              <span className="soft small">{profile.email}</span>
            </p>
          )}
          <button type="button" onClick={choose(onProfile)}><User size={18} aria-hidden="true" />Profile</button>
          <button type="button" onClick={choose(onTheme)}><Palette size={18} aria-hidden="true" />Theme</button>
          <button type="button" onClick={choose(onStorage)}><HardDrive size={18} aria-hidden="true" />Storage</button>
          <button type="button" onClick={choose(onSignOut)}><LogOut size={18} aria-hidden="true" />Sign out</button>
        </div>
      )}
    </div>
  )
}
