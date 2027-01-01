import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { Volume2, Bookmark, BookmarkCheck, X, Copy, Check } from 'lucide-react'
import Meaning from './Meaning'
import { translateWord, fetchSynonyms } from '../services/translationService'
import { logWordLookup, logWordSynonyms } from '../services/wordLookupService'

// Where the word is now. The page may have scrolled or changed size since the tap.
const pickedWordRect = () =>
  document.querySelector('.pdf-word-highlight, .tappable-word.is-picked')?.getBoundingClientRect()

// Below this size the popup is a sheet at the bottom. The same sizes are in index.css.
const BY_THE_WORD = '(min-width: 768px) and (min-height: 500px)'

export default function TranslationSlip({
  word,
  sourceLang = 'de',
  targetLang = 'en',
  sentenceContext = '',
  targetRect = null,
  isFavorite = false,
  onToggleFavorite,
  onChangeLang,
  onClose
}) {
  const [loading, setLoading] = useState(true)
  const [translation, setTranslation] = useState('…')
  const [synonyms, setSynonyms] = useState([])
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [copied, setCopied] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const slipRef = useRef(null)

  // Fetch translation & synonyms
  useEffect(() => {
    if (!word) return

    let isMounted = true
    setLoading(true)
    setTranslation('…')
    setSynonyms([])

    const loadData = async () => {
      // 1. Fetch translation (resolves first/independently)
      const transRes = await translateWord(word, sourceLang, targetLang, sentenceContext)
      logWordLookup({ word, translation: transRes, sourceLang, targetLang })
      if (isMounted) {
        setTranslation(transRes)
        setLoading(false)
      }

      // 2. Fetch synonyms in book's original language (sourceLang)
      try {
        const synRes = await fetchSynonyms(word, sourceLang, sentenceContext)
        logWordSynonyms({ word, sourceLang, synonyms: synRes })
        if (isMounted) {
          setSynonyms(synRes)
        }
      } catch (e) {
        // Omit synonyms if unavailable
      }
    }

    loadData()

    return () => {
      isMounted = false
    }
  }, [word, sourceLang, targetLang, sentenceContext, attempt])

  // On wide screens the popup sits by the word. On phones it is a sheet at the bottom.
  // Either way the page moves when the word would be out of sight.
  useLayoutEffect(() => {
    const slip = slipRef.current
    if (!slip) return
    const wide = window.matchMedia(BY_THE_WORD)
    const reader = slip.parentElement
    const main = reader.querySelector('.reader-main')
    const scroller = main.querySelector('.pdf-scroll') || main

    const place = () => {
      slip.style.left = slip.style.top = slip.style.maxHeight = ''
      const rect = pickedWordRect() || targetRect
      if (!rect) return
      const area = main.getBoundingClientRect()
      if (!wide.matches) {
        // However long the answer is, the word keeps a strip of the page
        slip.style.maxHeight = `${Math.max(150, area.height - rect.height - 28)}px`
        return
      }
      const { width, height } = slip.getBoundingClientRect()
      const roomAbove = rect.top - 16 - area.top
      const roomBelow = area.bottom - rect.bottom - 16
      const below = height <= roomBelow || (height > roomAbove && roomBelow >= roomAbove)
      const shown = Math.min(height, Math.max(160, below ? roomBelow : roomAbove))
      const top = below ? rect.bottom + 8 : rect.top - 8 - shown
      slip.style.left = `${Math.max(area.left + 12, Math.min(rect.left - 8, area.right - width - 12))}px` // inside the reader card
      slip.style.top = `${Math.max(area.top + 8, Math.min(top, area.bottom - 8 - shown))}px`
      if (shown < height) slip.style.maxHeight = `${shown}px`
    }

    const reveal = () => {
      const rect = pickedWordRect() || targetRect
      if (!rect) return
      const area = main.getBoundingClientRect()
      const bottom = (wide.matches ? area.bottom : slip.getBoundingClientRect().top) - 16
      const right = scroller.clientWidth + scroller.getBoundingClientRect().left - 8
      let top = 0
      if (rect.top < area.top + 8) top = rect.top - area.top - 8
      else if (rect.bottom > bottom) top = Math.min(rect.bottom - bottom, rect.top - area.top - 8)
      let left = 0
      if (rect.left < area.left) left = rect.left - area.left - 8
      else if (rect.right > right) left = Math.min(rect.right - right, rect.left - area.left - 8)
      if (!top && !left) return
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      scroller.scrollBy({ top, left, behavior: still ? 'auto' : 'smooth' })
    }

    // Runs once now, again when the answer makes the popup taller, and when the phone is turned
    const update = () => {
      place()
      // Room to scroll the last lines out from under the sheet
      reader.style.setProperty('--slip-room', wide.matches ? '0px' : `${Math.ceil(slip.offsetHeight) + 28}px`)
      reveal()
    }
    const watch = new ResizeObserver(update)
    update()
    watch.observe(slip)
    watch.observe(main)
    const page = main.querySelector('.pdf-page')
    if (page) watch.observe(page)
    document.addEventListener('scroll', place, true)
    return () => {
      watch.disconnect()
      reader.style.removeProperty('--slip-room')
      document.removeEventListener('scroll', place, true)
    }
  }, [word, targetRect])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!word) return null

  // A long word, or text the reader has made larger, does not fit beside the buttons
  const letter = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16
  const ownLine = word.length * letter > 230 || letter > 20

  // ── Pronunciation ─────────────────────────────────────────────────────────
  const handlePronounce = (e) => {
    e.stopPropagation()
    if (!('speechSynthesis' in window) || !word) return

    window.speechSynthesis.cancel()

    const utterance = new SpeechSynthesisUtterance(word)
    const localeMap = {
      de: 'de-DE', fr: 'fr-FR', es: 'es-ES', en: 'en-US', it: 'it-IT',
      pt: 'pt-PT', ru: 'ru-RU', ur: 'ur-PK', ar: 'ar-SA', hi: 'hi-IN',
      tr: 'tr-TR', nl: 'nl-NL', zh: 'zh-CN', ja: 'ja-JP'
    }
    const fullLocale = localeMap[sourceLang] || 'de-DE'
    utterance.lang = fullLocale
    utterance.rate = 0.9

    const voices = window.speechSynthesis.getVoices()
    const matchingVoice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(sourceLang.toLowerCase()))
    if (matchingVoice) {
      utterance.voice = matchingVoice
    }

    utterance.onstart = () => setIsSpeaking(true)
    utterance.onend = () => setIsSpeaking(false)
    utterance.onerror = () => setIsSpeaking(false)

    setIsSpeaking(true)
    window.speechSynthesis.speak(utterance)
  }

  const handleCopy = (e) => {
    e.stopPropagation()
    const cleanTrans = (!translation || translation === '…' || translation === '...') ? word : `${word} — ${translation}`
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(cleanTrans).catch(() => {})
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 1600)
  }

  const handleFavoriteClick = (e) => {
    e.stopPropagation()
    if (onToggleFavorite) {
      const cleanTrans = (!translation || translation === '…' || translation === '...') ? word : translation
      onToggleFavorite({
        word,
        translation: cleanTrans,
        synonyms,
        sourceLang,
        targetLang
      })
    }
  }

  // DOM order is word, then meaning. The styles put the meaning on top.
  return (
    <section ref={slipRef} className={`slip ${ownLine ? 'has-long-word' : ''}`} aria-label={`Meaning of ${word}`}>
      <span className="slip-word book-text" lang={sourceLang}>{word}</span>

      {onChangeLang && (
        <div className="slip-lang" role="group" aria-label="Meaning in">
          <button type="button" aria-pressed={targetLang === 'en'} onClick={() => onChangeLang('en')}>English</button>
          <button type="button" aria-pressed={targetLang === 'ur'} lang="ur" onClick={() => onChangeLang('ur')}>اردو</button>
        </div>
      )}

      <div className={`slip-meaning ${translation?.length > 48 ? 'is-long' : ''}`} aria-live="polite">
        {loading ? (
          <span className="slip-wait">Translating…</span>
        ) : translation ? (
          <Meaning text={translation} />
        ) : (
          <span className="slip-none">
            No translation found.
            <button type="button" className="link-btn" onClick={() => setAttempt(n => n + 1)}>Try again</button>
          </span>
        )}
      </div>

      {!loading && synonyms?.length > 0 && (
        <p className="slip-similar">Similar: <span className="book-text" lang={sourceLang}>{synonyms.slice(0, 4).join(', ')}</span></p>
      )}

      <div className="slip-actions">
        <button type="button" className={`icon-btn ${isSpeaking ? 'is-on' : ''}`} onClick={handlePronounce} aria-label={`Listen to ${word}`} title="Listen">
          <Volume2 size={20} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn" onClick={handleCopy} aria-label={copied ? 'Copied' : 'Copy word and meaning'} title={copied ? 'Copied' : 'Copy'}>
          {copied ? <Check size={20} aria-hidden="true" /> : <Copy size={20} aria-hidden="true" />}
        </button>
        <button type="button" className="btn btn-small" aria-pressed={isFavorite} onClick={handleFavoriteClick} disabled={loading}>
          {isFavorite ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bookmark size={18} aria-hidden="true" />}
          {isFavorite ? 'Saved' : 'Save word'}
        </button>
      </div>

      <button type="button" className="icon-btn slip-close" onClick={onClose} title="Close" aria-label="Close">
        <X size={20} aria-hidden="true" />
      </button>
    </section>
  )
}
