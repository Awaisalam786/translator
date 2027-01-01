// Polyfill ES2024 Promise.withResolvers for Safari, Mobile WebViews & older Chrome
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function () {
    let resolve, reject
    const promise = new Promise((res, rej) => {
      resolve = res
      reject = rej
    })
    return { promise, resolve, reject }
  }
}

import React, { Suspense, lazy, useState, useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import StudentAuthGate from './components/StudentAuthGate'
import LibraryShelf from './components/LibraryShelf'
import VocabularyModal from './components/VocabularyModal'
import { Sidebar, TopBar, BottomNav } from './components/AppNav'
import { applyTheme, readTheme } from './components/ThemeToggle'
import { getBooksMetadata } from './services/storageService'
import { openedBooks } from './utils/bookProgress'
import AnnouncementTicker from './components/AnnouncementTicker'
import LoadBoundary from './components/LoadBoundary'
import { initStorage } from './services/storageService'
import { useBackToClose } from './utils/backToClose'

// PDF and photo code is large, so it is loaded after the library is on screen
const ReaderView = lazy(() => import('./readingTools'))

const DECK_STORAGE_KEY = 'leselampe_deck'

export default function App() {
  const [activeBook, setActiveBook] = useState(null)
  const [showDeckModal, setShowDeckModal] = useState(false)
  // Set by "Practise these" on the Statistics screen: which words to quiz, and how
  const [quizRequest, setQuizRequest] = useState(null)

  // home, library, words, cards, stats or settings. Back returns to home.
  const [page, setPage] = useState('home')

  useBackToClose(page !== 'home', () => setPage('home'))
  useBackToClose(activeBook !== null, () => setActiveBook(null))
  useBackToClose(showDeckModal, () => setShowDeckModal(false))

  // Light is the default; dark is opt in (toggle in the header). index.html applies the saved
  // choice before the first paint; this only makes sure the attribute is valid.
  useEffect(() => {
    applyTheme(readTheme())
  }, [])

  // Saved Favorite Vocabulary Deck state
  const [savedWords, setSavedWords] = useState(() => {
    try {
      const stored = localStorage.getItem(DECK_STORAGE_KEY)
      const list = stored ? JSON.parse(stored) : []
      return list.map(item => ({
        ...item,
        translation: (!item.translation || item.translation === '…' || item.translation === '...') ? item.word : item.translation
      }))
    } catch {
      return []
    }
  })

  // Initialize storage persistence on mount
  useEffect(() => {
    initStorage()
  }, [])

  // Sync savedWords to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(DECK_STORAGE_KEY, JSON.stringify(savedWords))
    } catch (e) {
      console.error('[Deck] Error saving deck:', e)
    }
  }, [savedWords])

  // "Reader" opens the book read last, at its last page
  const goTo = (next) => {
    if (next === 'reader') {
      const book = openedBooks(getBooksMetadata())[0]
      if (book) return setActiveBook(book)
      next = 'library'
    }
    setQuizRequest(null)
    setPage(next)
    window.scrollTo(0, 0)
  }

  // Multiple choice needs at least 4 saved words; with fewer, the typing quiz is used
  const practise = (words) => {
    setQuizRequest({ words, mode: savedWords.length >= 4 ? 'mcq' : 'type' })
    setPage('cards')
    window.scrollTo(0, 0)
  }

  // Toggle favorite word in deck
  const handleToggleFavorite = (item) => {
    setSavedWords((prev) => {
      const cleanTrans = (!item.translation || item.translation === '…' || item.translation === '...') ? item.word : item.translation
      const existsIndex = prev.findIndex(w => w.word.toLowerCase() === item.word.toLowerCase())

      if (existsIndex >= 0) {
        const existingTrans = prev[existsIndex].translation
        if ((!existingTrans || existingTrans === '…' || existingTrans === '...') && cleanTrans !== item.word) {
          const copy = [...prev]
          copy[existsIndex] = { ...copy[existsIndex], translation: cleanTrans, synonyms: item.synonyms || copy[existsIndex].synonyms }
          return copy
        }
        return prev.filter(w => w.word.toLowerCase() !== item.word.toLowerCase())
      } else {
        return [{
          word: item.word,
          translation: cleanTrans,
          synonyms: item.synonyms || [],
          sourceLang: item.sourceLang || 'de',
          targetLang: item.targetLang || 'en',
          dateAdded: new Date().toISOString()
        }, ...prev]
      }
    })
  }

  const handleRemoveWord = (wordToRemove) => {
    setSavedWords((prev) => prev.filter(w => w.word.toLowerCase() !== wordToRemove.toLowerCase()))
  }

  const isWordFavorite = (word) => {
    if (!word) return false
    return savedWords.some(w => w.word.toLowerCase() === word.toLowerCase())
  }

  return (
    <StudentAuthGate>
      <div className={activeBook === null ? 'app' : 'app app-reading'}>
        <AnnouncementTicker isReaderView={activeBook !== null} />
        {activeBook === null ? (
          <div className="shell">
            <Sidebar page={page} onGo={goTo} />
            <div className="shell-main">
              <TopBar page={page} onGo={goTo} />
              <LibraryShelf
                page={page}
                onGo={goTo}
                onSelectBook={(book) => setActiveBook(book)}
                savedWords={savedWords}
                onPractise={practise}
              />
              {(page === 'words' || page === 'cards') && (
                <VocabularyModal
                  asPage={page}
                  onTabChange={goTo}
                  savedWords={savedWords}
                  onClose={() => goTo('library')}
                  onRemoveWord={handleRemoveWord}
                  quizRequest={quizRequest}
                />
              )}
            </div>
            <BottomNav page={page} onGo={goTo} />
          </div>
        ) : (
          <LoadBoundary>
            <Suspense fallback={<div className="centered" role="status"><Loader2 size={28} className="spin" aria-hidden="true" /><span>Opening your book…</span></div>}>
              <ReaderView
                book={activeBook}
                onBackToLibrary={() => setActiveBook(null)}
                onOpenDeck={() => setShowDeckModal(true)}
                savedWordsCount={savedWords.length}
                onToggleFavorite={handleToggleFavorite}
                isWordFavorite={isWordFavorite}
              />
            </Suspense>
          </LoadBoundary>
        )}
      </div>

      {showDeckModal && (
        <VocabularyModal
          savedWords={savedWords}
          onClose={() => setShowDeckModal(false)}
          onRemoveWord={handleRemoveWord}
        />
      )}

    </StudentAuthGate>
  )
}
