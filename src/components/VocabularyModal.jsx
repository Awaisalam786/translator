import React, { useState } from 'react'
import { Bookmark, CheckCircle2, ChevronLeft, ChevronRight, RotateCcw, Search, Trash2, Volume2, XCircle } from 'lucide-react'
import Modal from './Modal'
import Meaning from './Meaning'
import McqQuiz from './McqQuiz'
import { speakWord } from '../services/translationService'
import { logQuizAnswer } from '../utils/quizLog'

// A dialog over the reader, or a full page ('words' or 'cards') from the menu
export default function VocabularyModal({
  asPage,
  onTabChange,
  savedWords = [],
  onClose,
  onRemoveWord,
  quizRequest
}) {
  const [tab, setTab] = useState(quizRequest ? 'quiz' : 'list') // 'list', 'flashcards', 'quiz'
  const [quizMode, setQuizMode] = useState(quizRequest?.mode || 'mcq') // 'mcq' or 'type'
  const activeTab = !asPage ? tab : asPage === 'words' ? 'list' : tab === 'quiz' ? 'quiz' : 'flashcards'
  const setActiveTab = (next) => {
    setTab(next)
    onTabChange?.(next === 'list' ? 'words' : 'cards')
  }
  const [direction, setDirection] = useState('orig_to_target') // 'orig_to_target' or 'target_to_orig'
  const [searchTerm, setSearchTerm] = useState('')

  // Flashcards state
  const [cardIndex, setCardIndex] = useState(0)
  const [isFlipped, setIsFlipped] = useState(false)

  // Quiz Mode state
  const [quizIndex, setQuizIndex] = useState(0)
  const [userAnswer, setUserAnswer] = useState('')
  const [isAnswered, setIsAnswered] = useState(false)
  const [isCorrect, setIsCorrect] = useState(false)
  const [score, setScore] = useState(0)

  const filteredWords = savedWords.filter(item =>
    item.word.toLowerCase().includes(searchTerm.toLowerCase()) ||
    (item.translation && item.translation.toLowerCase().includes(searchTerm.toLowerCase()))
  )

  const currentCard = filteredWords[cardIndex] || savedWords[cardIndex]
  const currentQuizItem = savedWords[quizIndex]

  // Flashcard controls
  const handleNextCard = () => {
    setIsFlipped(false)
    setCardIndex(prev => (prev + 1) % savedWords.length)
  }

  const handlePrevCard = () => {
    setIsFlipped(false)
    setCardIndex(prev => (prev - 1 + savedWords.length) % savedWords.length)
  }

  // Helper to sanitize translation from loading placeholders ('…')
  const getDisplayTranslation = (item) => {
    if (!item) return ''
    if (!item.translation || item.translation === '…' || item.translation === '...') {
      return item.word
    }
    return item.translation
  }

  // Quiz submission & scoring
  const handleCheckAnswer = (e) => {
    e.preventDefault()
    if (!currentQuizItem || !userAnswer.trim()) return

    const expected = direction === 'orig_to_target'
      ? getDisplayTranslation(currentQuizItem)
      : currentQuizItem.word

    // "lock, padlock; castle": any one meaning counts, but it has to be a whole meaning
    const tidy = (text) => text.toLowerCase().replace(/\([^)]*\)/g, '').replace(/^(to|the|a|an|der|die|das)\s+/, '').replace(/[.!?۔]/g, '').trim()
    const answer = tidy(userAnswer.trim())
    const match = answer !== '' && [expected, ...expected.split(/[,;،؛/]/)].some(meaning => tidy(meaning.trim()) === answer)

    setIsCorrect(match)
    logQuizAnswer(currentQuizItem.word, match, 'type')
    if (match) {
      setScore(prev => prev + 1)
    }
    setIsAnswered(true)
  }

  const handleNextQuiz = () => {
    setUserAnswer('')
    setIsAnswered(false)
    setIsCorrect(false)
    setQuizIndex(prev => (prev + 1) % savedWords.length)
  }

  const handleResetQuiz = () => {
    setQuizIndex(0)
    setScore(0)
    setUserAnswer('')
    setIsAnswered(false)
    setIsCorrect(false)
  }

  const wordFirst = direction === 'orig_to_target'
  const empty = savedWords.length === 0

  // One side of a card or question: the book word, or its meaning
  const side = (item, isWord) => isWord
    ? <span className="book-text" lang={item.sourceLang || 'de'}>{item.word}</span>
    : <Meaning text={getDisplayTranslation(item)} />

  // Long words and long meanings get smaller letters, so the card still fits on a phone
  const isLong = (item, isWord) => isWord ? item.word.length > 16 : getDisplayTranslation(item).length > 48

  const listen = (item, label = false) => (
    <button type="button" className={label ? 'btn btn-small' : 'icon-btn'} onClick={() => speakWord(item.word, item.sourceLang || 'de')} aria-label={`Listen to ${item.word}`} title="Listen">
      <Volume2 size={20} aria-hidden="true" />
      {label && 'Listen'}
    </button>
  )

  const count = `${savedWords.length} ${savedWords.length === 1 ? 'word' : 'words'}`

  const content = (
    <>
      {empty ? (
        <div className="centered deck-empty">
          <Bookmark size={32} aria-hidden="true" />
          <h3>No saved words yet</h3>
          <p className="soft">Tap a word in a book, then choose “Save word”. You can practise it here.</p>
          <button type="button" className="btn btn-primary" onClick={onClose}>{asPage ? 'Go to your books' : 'Close and read'}</button>
        </div>
      ) : (
        <div className="deck">
          <div className="segments" role="group" aria-label="View">
            <button type="button" aria-pressed={activeTab === 'list'} onClick={() => setActiveTab('list')}>List</button>
            <button type="button" aria-pressed={activeTab === 'flashcards'} onClick={() => setActiveTab('flashcards')}>Cards</button>
            <button type="button" aria-pressed={activeTab === 'quiz'} onClick={() => setActiveTab('quiz')}>Quiz</button>
          </div>

          {(activeTab === 'flashcards' || (activeTab === 'quiz' && quizMode === 'type')) && (
            <div className="deck-direction">
              <label htmlFor="deck-direction">Show first</label>
              <select id="deck-direction" className="input" value={direction} onChange={(e) => setDirection(e.target.value)}>
                <option value="orig_to_target">The book word</option>
                <option value="target_to_orig">The meaning</option>
              </select>
            </div>
          )}

          {activeTab === 'list' && (
            <>
              <div className="search-box">
                <Search size={18} aria-hidden="true" />
                <input type="search" enterKeyHint="search" autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input" aria-label="Search your words" placeholder={`Search ${count}`} value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
              </div>
              {filteredWords.length === 0 && <p className="soft">No saved word matches “{searchTerm}”.</p>}
              <ul className="rows word-cards">
                {filteredWords.map((item) => (
                  <li key={item.word}>
                    <div className="rows-text">
                      <span className="deck-word book-text" lang={item.sourceLang || 'de'}>{item.word}</span>
                      <span className="word-meaning">
                        <span className="soft small">{item.targetLang === 'ur' ? 'Urdu' : 'English'}</span>
                        <Meaning text={getDisplayTranslation(item)} />
                      </span>
                      {item.synonyms?.length > 0 && <span className="soft small">Similar: <span className="book-text" lang={item.sourceLang || 'de'}>{item.synonyms.join(', ')}</span></span>}
                    </div>
                    {listen(item)}
                    <button type="button" className="icon-btn is-danger" onClick={() => onRemoveWord(item.word)} aria-label={`Remove ${item.word}`} title="Remove">
                      <Trash2 size={20} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {activeTab === 'flashcards' && currentCard && (
            <div className="practice">
              <p className="soft">Card {cardIndex + 1} of {savedWords.length}</p>
              <div className="progress" aria-hidden="true"><i style={{ width: `${Math.min(100, ((cardIndex + 1) / savedWords.length) * 100)}%` }} /></div>
              <button type="button" className="flashcard" onClick={() => setIsFlipped(!isFlipped)}>
                <span className={`flashcard-front ${isLong(currentCard, wordFirst) ? 'is-long' : ''}`}>{side(currentCard, wordFirst)}</span>
                {isFlipped ? (
                  <span className={`flashcard-back ${isLong(currentCard, !wordFirst) ? 'is-long' : ''}`} aria-live="polite">
                    {side(currentCard, !wordFirst)}
                    {currentCard.synonyms?.length > 0 && <span className="soft small">Similar: <span className="book-text">{currentCard.synonyms.join(', ')}</span></span>}
                  </span>
                ) : (
                  <span className="soft">Tap to see the answer</span>
                )}
              </button>
              <div className="practice-row">
                <button type="button" className="btn" onClick={handlePrevCard}><ChevronLeft size={18} aria-hidden="true" />Back</button>
                {listen(currentCard, true)}
                <button type="button" className="btn btn-primary" onClick={handleNextCard}>Next<ChevronRight size={18} aria-hidden="true" /></button>
              </div>
            </div>
          )}

          {activeTab === 'quiz' && (
            <div className="segments" role="group" aria-label="Quiz type">
              <button type="button" aria-pressed={quizMode === 'mcq'} onClick={() => setQuizMode('mcq')}>Multiple choice</button>
              <button type="button" aria-pressed={quizMode === 'type'} onClick={() => setQuizMode('type')}>Type the answer</button>
            </div>
          )}

          {activeTab === 'quiz' && quizMode === 'mcq' && (
            <McqQuiz savedWords={savedWords} startWords={quizRequest?.words} onTyping={() => setQuizMode('type')} />
          )}

          {activeTab === 'quiz' && quizMode === 'type' && currentQuizItem && (
            <form className="practice" onSubmit={handleCheckAnswer}>
              <p className="soft">Question {quizIndex + 1} of {savedWords.length}, {score} correct so far</p>
              <p className={`quiz-word ${isLong(currentQuizItem, wordFirst) ? 'is-long' : ''}`}>{side(currentQuizItem, wordFirst)}</p>
              <div className="field">
                <label htmlFor="quiz-answer">{wordFirst ? 'What does it mean?' : 'What is the word in the book?'}</label>
                <input id="quiz-answer" className="input" type="text" dir="auto" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="go" value={userAnswer} onChange={(e) => setUserAnswer(e.target.value)} disabled={isAnswered} />
              </div>

              {!isAnswered ? (
                <button type="submit" className="btn btn-primary btn-block" disabled={!userAnswer.trim()}>Check answer</button>
              ) : (
                <>
                  <div className={`notice ${isCorrect ? 'notice-ok' : 'notice-error'}`} role="status">
                    {isCorrect ? <CheckCircle2 size={22} aria-hidden="true" /> : <XCircle size={22} aria-hidden="true" />}
                    <div>
                      <strong>{isCorrect ? 'Correct' : 'Not quite'}</strong>
                      {!isCorrect && <p className="quiz-answer">The answer is {side(currentQuizItem, !wordFirst)}</p>}
                    </div>
                  </div>
                  <button type="button" className="btn btn-primary btn-block" onClick={handleNextQuiz}>Next question</button>
                </>
              )}
              <button type="button" className="link-btn" onClick={handleResetQuiz}><RotateCcw size={16} aria-hidden="true" />Start again</button>
            </form>
          )}
        </div>
      )}
    </>
  )

  if (!asPage) return <Modal title="Your words" onClose={onClose} tall>{content}</Modal>

  return (
    <main className="deck-page">
      <div className="page-title">
        <h1>{asPage === 'words' ? 'Vocabulary notebook' : 'Flashcards'}</h1>
        <p className="soft">{asPage === 'words' ? `${count} saved` : 'Flip a card, or test yourself with the quiz.'}</p>
      </div>
      {content}
    </main>
  )
}
