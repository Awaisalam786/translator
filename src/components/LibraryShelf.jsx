import React, { useState, useEffect, useContext, useRef } from 'react'
import { createClient } from '@supabase/supabase-js'
import { AlertCircle, BookOpen, Camera, CheckCircle2, ChevronRight, Clock, FileText, HardDrive, Languages, Layers, LogOut, Moon, Play, Plus, Sun, Sunrise, Trash2, Upload, User, X } from 'lucide-react'
import { getBooksMetadata, deleteBookComplete, getStorageStatus } from '../services/storageService'
import ProfileModal from './ProfileModal'
import StorageModal from './StorageModal'
import Cover from './BookCover'
import StatsView, { StatTile, bookCounts } from './StatsView'
import { openedBooks, openedWhen, pageOf, percentOf } from '../utils/bookProgress'
import { AccessContext } from './StudentAuthGate'
import { useBackToClose } from '../utils/backToClose'
import DemoBackdrop from './DemoBackdrop'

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

// Home, Library, Statistics and Settings. It stays mounted while another page is shown,
// so an upload that is running keeps its progress on screen.
export default function LibraryShelf({ page = 'home', onGo, onSelectBook, onSignOut, userProfile, onSaveProfile, onSaveName, savedWords = [], onPractise }) {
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

  // The book opened last
  const recent = openedBooks(books)
  const current = recent[0]
  const others = books.filter(b => b !== current)
  const counts = bookCounts(books)
  const home = page === 'home'
  const library = page === 'library'
  const onBooksPage = home || library
  const firstName = effectiveProfile?.full_name?.trim().split(/\s+/)[0]
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend'

  const continueCard = current && (
    <section className="current" aria-labelledby="continue-title">
      <h2 id="continue-title">Continue reading</h2>
      <div className="continue">
        <Cover book={current} />
        <div className="continue-text">
          <h3 className="book-text"><button type="button" className="stretch" onClick={() => onSelectBook(current)}><span>{current.title}</span></button></h3>
          <p className="page-pill">Page {pageOf(current)} of {current.totalPages}</p>
          <div className="progress" aria-hidden="true"><i style={{ width: `${percentOf(current)}%` }} /></div>
          <div className="continue-actions">
            <button type="button" className="btn btn-primary" onClick={() => onSelectBook(current)}><Play size={18} aria-hidden="true" />Open page {pageOf(current)}</button>
            <DeleteButton book={current} onDelete={handleDeleteBook} />
          </div>
        </div>
      </div>
    </section>
  )

  // On Home it appears only when there is something to say: no books yet, adding, or an error
  const addSection = (library || (home && (books.length === 0 || isProcessing || errorMsg))) && (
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
  )

  const bookList = (list, withDelete) => list.map((book) => (
    <li key={book.id} className="shelf-book">
      <Cover book={book} />
      <h3 className="book-text"><button type="button" className="stretch" onClick={() => onSelectBook(book)}><span>{book.title}</span></button></h3>
      <div className="progress" aria-hidden="true"><i style={{ width: `${percentOf(book)}%` }} /></div>
      <div className="shelf-meta">
        <span className="soft small">Page {pageOf(book)} of {book.totalPages}</span>
        {withDelete && <DeleteButton book={book} onDelete={handleDeleteBook} />}
      </div>
    </li>
  ))

  return (
    <div className="library" hidden={!['home', 'library', 'stats', 'settings'].includes(page)} onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
      {home && books.length === 0 && <DemoBackdrop />}
      <main className="library-main">
        {onBooksPage && trialDaysLeft > 0 && !isPremium && (
          <p className="trial-line">
            <Clock size={16} aria-hidden="true" />
            <span>Free trial <strong>{trialDaysLeft} {trialDaysLeft === 1 ? 'day' : 'days'} left</strong></span>
          </p>
        )}

        {home && (
          <div className="page-title page-title-row greet-card">
            <div className="greet-main">
              <span className="greet-chip" aria-hidden="true">
                {hour < 12 ? <Sunrise size={22} /> : hour < 18 ? <Sun size={22} /> : <Moon size={22} />}
              </span>
              <div className="greet-text">
                <p className="eyebrow">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
                <h1>{greeting}{firstName ? `, ${firstName}` : ''}</h1>
              </div>
            </div>
            {books.length > 0 && !isProcessing && (
              <UploadChoice icon={Upload} label="Upload PDF" accept=".txt,.pdf" primary onFiles={(files) => handleFileUpload(files, false)} />
            )}
          </div>
        )}

        {library && (
          <div className="page-title">
            <h1>My Library</h1>
            <p className="soft">{books.length} {books.length === 1 ? 'book' : 'books'} on this device</p>
          </div>
        )}

        {home && books.length > 0 && (
          <div className="stats stats-home">
            <StatTile icon={Languages} value={savedWords.length} label="Words saved" />
            <StatTile icon={BookOpen} value={counts.inProgress} label="In progress" />
            <StatTile icon={CheckCircle2} gold value={counts.finished} label="Finished" />
          </div>
        )}

        {home && addSection}

        {home && books.length > 0 && (
          <div className={`home-main ${current ? '' : 'is-single'}`}>
            {continueCard}
            <section className="revise" aria-labelledby="revise-title">
              <h2 id="revise-title">Vocabulary practice</h2>
              <p className="soft">
                {savedWords.length === 0
                  ? 'Tap a word while reading, then choose “Save word”.'
                  : `${savedWords.length} saved ${savedWords.length === 1 ? 'word' : 'words'} to practise.`}
              </p>
              {savedWords.length > 0 && (
                <button type="button" className="btn btn-primary btn-block" onClick={() => onGo('cards')}><Layers size={18} aria-hidden="true" />Start practice</button>
              )}
            </section>
          </div>
        )}

        {library && continueCard}
        {library && addSection}

        {home && books.length > 0 && (
          <section aria-labelledby="home-shelf-title">
            <div className="section-head">
              <h2 id="home-shelf-title">My Library</h2>
              <button type="button" className="link-btn" onClick={() => onGo('library')}>See all</button>
            </div>
            <ul className="shelf shelf-home">
              {bookList(books.slice(0, 5), false)}
              <li className="shelf-book">
                <label className="cover add-tile">
                  <Plus size={24} aria-hidden="true" />
                  <span>Add PDF</span>
                  <input type="file" className="visually-hidden" accept=".txt,.pdf" disabled={isProcessing} onChange={(e) => {
                    if (!e.target.files?.length) return
                    const files = Array.from(e.target.files)
                    e.target.value = ''
                    handleFileUpload(files, false)
                  }} />
                </label>
              </li>
            </ul>
          </section>
        )}

        {home && recent.length > 0 && (
          <section className="card" aria-labelledby="recent-title">
            <h2 id="recent-title">Recently opened</h2>
            <ul className="book-rows">
              {recent.slice(0, 3).map((book) => (
                <li key={book.id}>
                  <Cover book={book} />
                  <div>
                    <button type="button" className="stretch" onClick={() => onSelectBook(book)}><span className="book-text">{book.title}</span></button>
                    <span className="soft small">Page {pageOf(book)} of {book.totalPages}{book.lastOpened ? ` · ${openedWhen(book.lastOpened)}` : ''}</span>
                  </div>
                  <ChevronRight size={20} aria-hidden="true" />
                </li>
              ))}
            </ul>
          </section>
        )}

        {library && others.length > 0 && (
          <section aria-labelledby="shelf-title">
            <h2 id="shelf-title">{current ? 'Other books' : 'Your books'}</h2>
            <ul className="shelf">{bookList(others, true)}</ul>
          </section>
        )}

        {page === 'stats' && <StatsView books={books} savedWords={savedWords} onPractise={onPractise} />}

        {page === 'settings' && (
          <div className="settings">
            <div className="page-title">
              <h1>Settings</h1>
              <p className="soft">Your profile and account.</p>
            </div>
            <div className="set-card">
              <div className="set-row">
                <div><strong>Name</strong><span className="soft small">{effectiveProfile?.full_name || 'Not added yet'}</span></div>
                <button type="button" className="btn btn-small" onClick={() => setShowProfileModal(true)}><User size={18} aria-hidden="true" />Edit profile</button>
              </div>
              {effectiveProfile?.email && (
                <div className="set-row">
                  <div><strong>Email</strong><span className="soft small">{effectiveProfile.email}</span></div>
                </div>
              )}
            </div>
            <div className="set-card">
              {(isPremium || trialDaysLeft > 0) && (
                <div className="set-row">
                  <div><strong>Plan</strong><span className="soft small">{isPremium ? 'Subscription active' : `Free trial, ${trialDaysLeft} ${trialDaysLeft === 1 ? 'day' : 'days'} left`}</span></div>
                </div>
              )}
              <div className="set-row">
                <div><strong>Storage</strong><span className="soft small">{storageInfo ? `${storageInfo.usedMB} MB used on this device` : 'Books kept on this device'}</span></div>
                <button type="button" className="btn btn-small" onClick={() => setShowStorageModal(true)}><HardDrive size={18} aria-hidden="true" />Storage</button>
              </div>
              <div className="set-row">
                <div><strong>Sign out</strong><span className="soft small">Your books stay on this device.</span></div>
                <button type="button" className="btn btn-small" onClick={handleSignOut}><LogOut size={18} aria-hidden="true" />Sign out</button>
              </div>
              <div className="settings-credit"><p className="soft small">Credits: some translations come from <a href="https://en.wiktionary.org" target="_blank" rel="noreferrer">Wiktionary</a>, CC BY-SA 4.0.</p></div>
            </div>
          </div>
        )}
      </main>

      <footer className="library-foot">
        {storageInfo?.isWarning && <p className="notice notice-warn">{storageInfo.message}</p>}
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
