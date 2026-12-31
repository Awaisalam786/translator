import React, { useState, useEffect, useRef } from 'react'
import { ArrowLeft, Bookmark, ChevronLeft, ChevronRight, Loader2, Palette } from 'lucide-react'
import { getLargeData, saveBooksMetadata, getBooksMetadata } from '../services/storageService'
import TranslationSlip from './TranslationSlip'
import VisualPdfReader from './VisualPdfReader'
import { useBackToClose } from '../utils/backToClose'
import { splitWords, joinBrokenWords, sentenceFinder } from '../services/wordTokens'

export default function ReaderView({
  book,
  onBackToLibrary,
  savedWordsCount = 0,
  onOpenDeck,
  onOpenTheme,
  onToggleFavorite,
  isWordFavorite
}) {
  const [currentPage, setCurrentPage] = useState(book.lastPage || 1)
  const [targetLang, setTargetLang] = useState(() => localStorage.getItem('leselampe_target_lang') === 'ur' ? 'ur' : 'en')
  const [bookData, setBookData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [toolSlot, setToolSlot] = useState(null) // place in the bottom bar for the PDF zoom buttons

  // Word Selection & Translation Slip State
  const [selectedWord, setSelectedWord] = useState(null)
  const [selectedRect, setSelectedRect] = useState(null)
  const [selectedTokenKey, setSelectedTokenKey] = useState(null)
  const [sentenceContext, setSentenceContext] = useState('')

  // Did the tap that is happening now pick a word?
  const pickedWordRef = useRef(false)

  // Handle word tap in text / OCR / PDF layer
  const handleWordTap = (word, context = '', rect = null, tokenKey = null) => {
    const clean = (word || '').replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '').trim() || word
    if (clean && clean.length > 0) {
      pickedWordRef.current = true
      setSelectedWord(clean)
      setSentenceContext(context)
      setSelectedRect(rect)
      setSelectedTokenKey(tokenKey)
    }
  }

  // Remember when the book was opened, for "Continue reading"
  useEffect(() => {
    saveBooksMetadata(getBooksMetadata().map(b => b.id === book.id ? { ...b, lastOpened: Date.now() } : b))
  }, [book.id])

  // Persist target language choice
  useEffect(() => {
    localStorage.setItem('leselampe_target_lang', targetLang)
  }, [targetLang])

  // Load main book data blob from storage
  useEffect(() => {
    let isMounted = true
    setLoading(true)

    getLargeData(`book_blob_${book.id}`).then((data) => {
      if (isMounted) {
        setBookData(data)
        setLoading(false)
      }
    })

    return () => {
      isMounted = false
    }
  }, [book.id])

  // Save current page state on navigation
  const handlePageChange = (newPage) => {
    const validPage = Math.max(1, Math.min(book.totalPages, newPage))
    setCurrentPage(validPage)
    clearSelection()
    document.querySelectorAll('.pdf-scroll, .reader-main').forEach(el => { el.scrollTop = 0 })

    // Update lastPage in books metadata
    const books = getBooksMetadata()
    const updated = books.map(b => b.id === book.id ? { ...b, lastPage: validPage } : b)
    saveBooksMetadata(updated)
  }

  const clearSelection = () => {
    setSelectedWord(null)
    setSelectedRect(null)
    setSelectedTokenKey(null)
    setSentenceContext('')
  }

  // The popup has no backdrop, so a tap on another word shows that word at once.
  // A tap on the page that hits no word closes the popup. So does zooming (the zoom buttons
  // are a React child of the page, so their clicks arrive here), because the word moves.
  const handlePageClick = () => {
    if (!pickedWordRef.current && window.getSelection()?.isCollapsed !== false) clearSelection()
  }

  useBackToClose(selectedWord !== null, clearSelection)

  // A quick sideways swipe turns the page. Not on a zoomed page, where the finger moves the
  // page itself, and not from the edge of the screen, where phones use the swipe for "back".
  const swipeRef = useRef(null)
  const handleTouchStart = (e) => {
    const { clientX: x, clientY: y } = e.touches[0]
    const scroller = e.currentTarget.querySelector('.pdf-scroll')
    const movesSideways = scroller && scroller.scrollWidth > scroller.clientWidth + 2
    const browserZoom = window.visualViewport?.scale > 1.01 // possible on a text page
    const fromEdge = x < 28 || x > window.innerWidth - 28
    swipeRef.current = e.touches.length > 1 || movesSideways || browserZoom || fromEdge ? null : { x, y, time: Date.now() }
  }
  const handleTouchEnd = (e) => {
    const start = swipeRef.current
    swipeRef.current = null
    if (!start || Date.now() - start.time > 600) return
    const dx = e.changedTouches[0].clientX - start.x
    const dy = e.changedTouches[0].clientY - start.y
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return
    const target = currentPage + (dx < 0 ? 1 : -1)
    if (target >= 1 && target <= book.totalPages) handlePageChange(target)
  }

  // The same for a text page, but one that was zoomed with two fingers can move sideways
  const mainRef = useRef(null)
  useEffect(() => {
    const view = window.visualViewport
    if (!view || book.type === 'pdf') return
    const update = () => { mainRef.current.style.touchAction = view.scale > 1.01 ? 'manipulation' : 'pan-y pinch-zoom' }
    update()
    view.addEventListener('resize', update)
    return () => view.removeEventListener('resize', update)
  }, [book.type])

  const isPdf = book.type === 'pdf'

  return (
    <div className={`reader ${selectedWord ? 'has-slip' : ''}`}>
      <header className="reader-head">
        <button type="button" className="icon-btn" onClick={onBackToLibrary} aria-label="Back to your books" title="Back to your books">
          <ArrowLeft size={22} aria-hidden="true" />
        </button>
        <h1 className="reader-title">{book.title}</h1>
        <select className="reader-lang" value={targetLang} aria-label="Translate to" onChange={(e) => setTargetLang(e.target.value)}>
          <option value="en">English</option>
          <option value="ur">اردو</option>
        </select>
        {onOpenTheme && (
          <button type="button" className="icon-btn" onClick={onOpenTheme} aria-label="Theme" title="Theme">
            <Palette size={20} aria-hidden="true" />
          </button>
        )}
        {onOpenDeck && (
          <button type="button" className="icon-btn reader-deck" onClick={onOpenDeck} aria-label={`Saved words: ${savedWordsCount}`} title="Saved words">
            <Bookmark size={20} aria-hidden="true" />
            <span aria-hidden="true">{savedWordsCount}</span>
          </button>
        )}
      </header>

      <main
        ref={mainRef}
        className={`reader-main ${isPdf ? 'reader-main-pdf' : ''}`}
        onPointerDownCapture={() => { pickedWordRef.current = false }}
        onClick={handlePageClick}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => { swipeRef.current = null }}
      >
        {loading ? (
          <div className="centered" role="status">
            <Loader2 size={28} className="spin" aria-hidden="true" />
            <span>Opening your book…</span>
          </div>
        ) : !bookData ? (
          <div className="centered" role="alert">
            <h2>This book is no longer on this device</h2>
            <p className="soft">The browser removed the file. This happens when its data is cleared or the storage is full. Delete the book and add it again.</p>
            <button type="button" className="btn btn-primary" onClick={onBackToLibrary}>Back to your books</button>
          </div>
        ) : (
          <>
            {isPdf && (
              <VisualPdfReader
                fileBuffer={bookData}
                bookId={book.id}
                sourceLang={book.sourceLang || 'de'}
                currentPage={currentPage}
                onSelectWord={handleWordTap}
                onPinch={clearSelection}
                toolSlot={toolSlot}
              />
            )}

            {book.type === 'txt' && Array.isArray(bookData) && (
              <TextViewer
                pageText={bookData[currentPage - 1]?.text ?? bookData[currentPage - 1]}
                sourceLang={book.sourceLang || 'de'}
                selectedTokenKey={selectedTokenKey}
                onWordTap={handleWordTap}
              />
            )}
          </>
        )}
      </main>

      {selectedWord && (
        <TranslationSlip
          word={selectedWord}
          sourceLang={book.sourceLang || 'de'}
          targetLang={targetLang}
          sentenceContext={sentenceContext}
          targetRect={selectedRect}
          isFavorite={isWordFavorite ? isWordFavorite(selectedWord) : false}
          onToggleFavorite={onToggleFavorite}
          onClose={clearSelection}
        />
      )}

      <nav className="reader-bar" aria-label="Pages">
        <div className="reader-pages">
          <button type="button" className="icon-btn" onClick={() => handlePageChange(currentPage - 1)} disabled={currentPage <= 1} aria-label="Previous page">
            <ChevronLeft size={24} aria-hidden="true" />
          </button>
          <span aria-live="polite"><span className="visually-hidden">Page </span>{currentPage} / {book.totalPages}</span>
          <button type="button" className="icon-btn" onClick={() => handlePageChange(currentPage + 1)} disabled={currentPage >= book.totalPages} aria-label="Next page">
            <ChevronRight size={24} aria-hidden="true" />
          </button>
        </div>
        {isPdf && <div className="reader-zoom" ref={setToolSlot} />}
      </nav>
    </div>
  )
}

// Text page: every word is its own span
function TextViewer({ pageText, sourceLang, selectedTokenKey, onWordTap }) {
  if (!pageText) return <p className="centered soft">This page is empty.</p>

  const paragraphs = joinBrokenWords(pageText).split(/\r?\n\r?\n/)

  return (
    <article className="text-page book-text" lang={sourceLang}>
      {paragraphs.map((para, pIdx) => {
        const sentenceAt = sentenceFinder(para, sourceLang)
        return (
          <p key={pIdx}>
            {splitWords(para).map(({ text: token, isWord, index }, tIdx) => {
              if (!isWord) return token
              const key = `${pIdx}_${tIdx}`
              return (
                <span
                  key={tIdx}
                  className={`tappable-word ${selectedTokenKey === key ? 'is-picked' : ''}`}
                  onClick={(e) => onWordTap(token, sentenceAt(index), e.currentTarget.getBoundingClientRect(), key)}
                >
                  {token}
                </span>
              )
            })}
          </p>
        )
      })}
    </article>
  )
}
