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
import ThemeSettingsModal from './components/ThemeSettingsModal'
import AnnouncementTicker from './components/AnnouncementTicker'
import LoadBoundary from './components/LoadBoundary'
import { initStorage } from './services/storageService'
import { useBackToClose } from './utils/backToClose'

// PDF and photo code is large, so it is loaded after the library is on screen
const ReaderView = lazy(() => import('./readingTools'))

const DECK_STORAGE_KEY = 'leselampe_deck'
const THEME_STORAGE_KEY = 'leselampe_theme'

export default function App() {
  const [activeBook, setActiveBook] = useState(null)
  const [showDeckModal, setShowDeckModal] = useState(false)
  const [showThemeModal, setShowThemeModal] = useState(false)

  useBackToClose(activeBook !== null, () => setActiveBook(null))
  useBackToClose(showDeckModal, () => setShowDeckModal(false))
  useBackToClose(showThemeModal, () => setShowThemeModal(false))

  // Reading Theme state ('dark' | 'sepia' | 'light' | 'forest')
  const [currentTheme, setCurrentTheme] = useState(() => {
    return localStorage.getItem(THEME_STORAGE_KEY) || 'light'
  })

  // Apply theme data attribute to document html root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', currentTheme)
    localStorage.setItem(THEME_STORAGE_KEY, currentTheme)
  }, [currentTheme])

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
          <LibraryShelf
            onSelectBook={(book) => setActiveBook(book)}
            onOpenDeck={() => setShowDeckModal(true)}
            onOpenTheme={() => setShowThemeModal(true)}
            savedWordsCount={savedWords.length}
          />
        ) : (
          <LoadBoundary>
            <Suspense fallback={<div className="centered" role="status"><Loader2 size={28} className="spin" aria-hidden="true" /><span>Opening your book…</span></div>}>
              <ReaderView
                book={activeBook}
                onBackToLibrary={() => setActiveBook(null)}
                onOpenDeck={() => setShowDeckModal(true)}
                onOpenTheme={() => setShowThemeModal(true)}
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

      {showThemeModal && (
        <ThemeSettingsModal
          currentTheme={currentTheme}
          onSelectTheme={(themeId) => setCurrentTheme(themeId)}
          onClose={() => setShowThemeModal(false)}
        />
      )}
    </StudentAuthGate>
  )
}
