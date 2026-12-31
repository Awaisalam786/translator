import React, { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { Volume2, Bookmark, BookmarkCheck, X, Copy, Check } from 'lucide-react'
import Meaning from './Meaning'
import { translateWord, fetchSynonyms } from '../services/translationService'
import { logWordLookup } from '../services/wordLookupService'

// Where the word is now. The page may have scrolled or changed size since the tap.
const pickedWordRect = () =>
  document.querySelector('.pdf-word-highlight, .tappable-word.is-picked')?.getBoundingClientRect()

export default function TranslationSlip({
  word,
  sourceLang = 'de',
  targetLang = 'en',
  sentenceContext = '',
  targetRect = null,
  isFavorite = false,
  onToggleFavorite,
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

  // On wide screens the popup sits by the word. On phones it is a sheet above the page
  // buttons, and the page moves up when the sheet would cover the word.
  useLayoutEffect(() => {
    const slip = slipRef.current
    if (!slip) return
    const wide = window.matchMedia('(min-width: 768px)')

    const place = () => {
      if (!wide.matches) {
        slip.style.left = slip.style.top = ''
        return
      }
      const rect = pickedWordRect() || targetRect
      if (!rect) return
      const { width, height } = slip.getBoundingClientRect()
      const left = Math.max(12, Math.min(rect.left - 8, window.innerWidth - width - 12))
      const below = rect.bottom + 8
      const fitsBelow = below + height < window.innerHeight - 72
      slip.style.left = `${left}px`
      slip.style.top = `${fitsBelow ? below : Math.max(64, rect.top - height - 8)}px`
    }

    const reveal = () => {
      if (wide.matches) return
      const rect = pickedWordRect() || targetRect
      const hidden = rect ? rect.bottom + 16 - slip.getBoundingClientRect().top : 0
      if (hidden > 0) (document.querySelector('.pdf-scroll') || document.querySelector('.reader-main'))?.scrollBy({ top: hidden, behavior: 'smooth' })
    }

    // Runs once now, and again when the answer makes the popup taller
    const grow = new ResizeObserver(() => { place(); reveal() })
    place()
    grow.observe(slip)
    window.addEventListener('resize', place)
    document.addEventListener('scroll', place, true)
    return () => {
      grow.disconnect()
      window.removeEventListener('resize', place)
      document.removeEventListener('scroll', place, true)
    }
  }, [word, targetRect])

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  if (!word) return null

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
    <section ref={slipRef} className="slip" aria-label={`Meaning of ${word}`}>
      <span className="slip-word book-text" lang={sourceLang}>{word}</span>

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
