import { createWorker, PSM } from 'tesseract.js'
import { get, set } from 'idb-keyval'
import { logMobileDebug } from '../components/DebugOverlay'
import { evenOutLight } from './imagePrep'

// Local origin path for instant offline traineddata loading from public/
const getLangPath = () => {
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    return window.location.origin
  }
  return './public'
}

const MIN_WORD_CONFIDENCE = 40

// Drops everything around the letters and digits, such as "|", "®" or quotes
const cleanOcrWord = (text) => text.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}\p{M}]+$/gu, '')

let tapWorkerInstance = null
let tapWorkerLang = null
let tapWorkerPromise = null
let pageWorkerInstance = null
let pageWorkerLang = null
let pageQueue = Promise.resolve() // one page at a time
let pageWorkerPromise = null

/**
 * Robust helper to extract word objects from Tesseract.js v7 results
 * In v7, words are located inside blocks -> paragraphs -> lines -> words
 */
export function extractWordsFromTesseractResult(result) {
  const words = []

  // Case 1: result.data.words if present
  if (Array.isArray(result?.data?.words) && result.data.words.length > 0) {
    return result.data.words
  }

  // Case 2: Tesseract v7 hierarchical blocks
  const blocks = result?.data?.blocks || []
  for (const block of blocks) {
    for (const para of (block.paragraphs || [])) {
      for (const line of (para.lines || [])) {
        for (const word of (line.words || [])) {
          if (word && word.text) {
            words.push(word)
          }
        }
      }
    }
  }

  // Case 3: Fallback from raw text string if blocks were empty
  if (words.length === 0 && result?.data?.text) {
    const rawTokens = result.data.text.trim().split(/\s+/)
    for (const t of rawTokens) {
      const clean = t.replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, '').trim()
      if (clean && clean.length > 0) {
        words.push({
          text: clean,
          bbox: { x0: 0, y0: 0, x1: 80, y1: 30 }
        })
      }
    }
  }

  return words
}

export function normalizeOcrLang(lang) {
  if (!lang) return 'deu'
  const l = String(lang).toLowerCase().trim()
  if (l === 'de' || l === 'deu' || l === 'german') return 'deu'
  if (l === 'en' || l === 'eng' || l === 'english') return 'eng'
  if (l === 'es' || l === 'spa' || l === 'spanish') return 'spa'
  if (l === 'fr' || l === 'fra' || l === 'french') return 'fra'
  if (l === 'it' || l === 'ita' || l === 'italian') return 'ita'
  return l
}

/**
 * Dedicated lightweight worker for Instant Tap OCR
 */
export async function getTapWorker(lang = 'deu') {
  const targetLang = normalizeOcrLang(lang)
  if (tapWorkerPromise) await tapWorkerPromise
  if (tapWorkerInstance && tapWorkerLang === targetLang) return tapWorkerInstance
  // Another book in another language: its worker would misread this one
  tapWorkerInstance?.terminate()
  tapWorkerInstance = null
  tapWorkerLang = targetLang

  tapWorkerPromise = (async () => {
    try {
      const worker = await createWorker(targetLang, 1, {
        langPath: getLangPath(),
        gzip: false
      })
      tapWorkerInstance = worker
      logMobileDebug(`[OcrService] ⚡ Local Instant Tap OCR worker ready (${targetLang})!`)
      return tapWorkerInstance
    } catch (e1) {
      logMobileDebug(`⚠️ [OcrService] Tap worker ${targetLang} notice: ${e1.message}. Trying eng...`)
      try {
        const worker = await createWorker('eng', 1, {
          langPath: getLangPath(),
          gzip: false
        })
        tapWorkerInstance = worker
        return tapWorkerInstance
      } catch (e2) {
        logMobileDebug(`❌ [OcrService] Tap worker init error: ${e2.message}`)
        tapWorkerInstance = null
        return null
      }
    } finally {
      tapWorkerPromise = null
    }
  })()

  return tapWorkerPromise
}

/**
 * Background worker for full page recognition
 */
export async function getPageWorker(lang = 'deu') {
  const targetLang = normalizeOcrLang(lang)
  if (pageWorkerPromise) await pageWorkerPromise
  if (pageWorkerInstance && pageWorkerLang === targetLang) return pageWorkerInstance
  // Another book in another language: its worker would misread this one
  pageWorkerInstance?.terminate()
  pageWorkerInstance = null
  pageWorkerLang = targetLang

  pageWorkerPromise = (async () => {
    try {
      const worker = await createWorker(targetLang, 1, {
        langPath: getLangPath(),
        gzip: false
      })
      pageWorkerInstance = worker
      logMobileDebug(`[OcrService] ✅ Local Page OCR worker ready (${targetLang})!`)
      return pageWorkerInstance
    } catch (e1) {
      logMobileDebug(`⚠️ [OcrService] Page worker ${targetLang} notice: ${e1.message}. Trying eng...`)
      try {
        const worker = await createWorker('eng', 1, {
          langPath: getLangPath(),
          gzip: false
        })
        pageWorkerInstance = worker
        return pageWorkerInstance
      } catch (e2) {
        logMobileDebug(`❌ [OcrService] Page worker init error: ${e2.message}`)
        pageWorkerInstance = null
        return null
      }
    } finally {
      pageWorkerPromise = null
    }
  })()

  return pageWorkerPromise
}

/**
 * Recognize a whole page. renderPage() gives a sharp canvas and is only called when
 * the page is not cached. Coordinates are stored as fractions of the page, so they fit any zoom.
 */
export async function recognizePageWithCache(bookId, pageNum, renderPage, cssWidth, cssHeight, lang = 'deu', isCancelled = () => false) {
  const targetLang = normalizeOcrLang(lang)
  // v4: older entries were read without shadow removal
  const cacheKey = `ocr_tokens_v4_${bookId || 'pdf'}_p${pageNum}`

  // 1. Check IndexedDB cache for instant 0ms retrieval
  try {
    const cachedTokens = await get(cacheKey)
    if (Array.isArray(cachedTokens) && cachedTokens.length > 0) {
      logMobileDebug(`[OcrService] ⚡ Loaded ${cachedTokens.length} OCR tokens from IndexedDB cache for Page ${pageNum}`)
      // Rescale normalized coordinates to current CSS size
      return cachedTokens.map(t => {
        const x = t.normX != null ? Math.round(t.normX * cssWidth) : t.x
        const y = t.normY != null ? Math.round(t.normY * cssHeight) : t.y
        const w = t.normW != null ? Math.max(12, Math.round(t.normW * cssWidth)) : t.w
        const h = t.normH != null ? Math.max(12, Math.round(t.normH * cssHeight)) : t.h
        return {
          ...t,
          x,
          y,
          w,
          h,
          cx: x + w / 2,
          cy: y + h / 2
        }
      })
    }
  } catch (e) {}

  // 2. Read the page. Someone leafing quickly leaves pages behind; those are skipped.
  const myTurn = pageQueue
  let done
  pageQueue = new Promise(resolve => { done = resolve })
  await myTurn

  try {
    if (isCancelled()) return []
    const worker = await getPageWorker(targetLang)
    if (!worker || isCancelled()) return []

    const ocrInput = evenOutLight(await renderPage())
    const ocrW = ocrInput.width
    const ocrH = ocrInput.height

    const result = await worker.recognize(ocrInput, {}, { blocks: true })
    const rawWords = extractWordsFromTesseractResult(result)
    const tokens = []

    for (const w of rawWords) {
      const rawText = (w.text || '').trim()
      const clean = cleanOcrWord(rawText)
      // Low confidence is nearly always a pattern in a photo or drawing, not a word
      if (!clean || w.confidence < MIN_WORD_CONFIDENCE) continue

      const bbox = w.bbox || { x0: 0, y0: 0, x1: 50, y1: 20 }
      const normX = bbox.x0 / ocrW
      const normY = bbox.y0 / ocrH
      const normW = Math.max(0.005, (bbox.x1 - bbox.x0) / ocrW)
      const normH = Math.max(0.005, (bbox.y1 - bbox.y0) / ocrH)

      const wordX = Math.round(normX * cssWidth)
      const wordY = Math.round(normY * cssHeight)
      const wordW = Math.max(12, Math.round(normW * cssWidth))
      const wordH = Math.max(12, Math.round(normH * cssHeight))

      tokens.push({
        word: clean,
        raw: rawText,
        normX,
        normY,
        normW,
        normH,
        x: wordX,
        y: wordY,
        w: wordW,
        h: wordH,
        cx: wordX + wordW / 2,
        cy: wordY + wordH / 2
      })
    }

    logMobileDebug(`[OcrService] ✅ Full-page OCR extracted ${tokens.length} tokens for Page ${pageNum}`)

    // 3. Save normalized tokens to IndexedDB cache
    if (tokens.length > 0) {
      try {
        await set(cacheKey, tokens)
      } catch (e) {}
    }

    return tokens
  } catch (err) {
    logMobileDebug(`❌ [OcrService] Full-page OCR notice on Page ${pageNum}: ${err.message}`)
    return []
  } finally {
    done()
  }
}

/**
 * Instant On-Demand Tap-to-OCR: Crops a region around the user's tap point
 * and recognizes the word in ~100ms using dedicated tapWorker with blocks output.
 */
export async function recognizeTapCrop(canvas, domX, domY, dpr = 1, lang = 'deu') {
  if (!canvas || canvas.width === 0 || canvas.height === 0) return null

  const targetLang = normalizeOcrLang(lang)
  const worker = await getTapWorker(targetLang)
  if (!worker) return null

  try {
    const canvasX = domX * dpr
    const canvasY = domY * dpr

    // Crop a 300x100 region centered at tap coordinates
    const cropW = Math.min(300 * dpr, canvas.width)
    const cropH = Math.min(100 * dpr, canvas.height)
    const cropX = Math.max(0, Math.min(canvas.width - cropW, canvasX - cropW / 2))
    const cropY = Math.max(0, Math.min(canvas.height - cropH, canvasY - cropH / 2))

    const cropCanvas = document.createElement('canvas')
    cropCanvas.width = cropW
    cropCanvas.height = cropH
    const ctx = cropCanvas.getContext('2d')

    ctx.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH)

    const result = await worker.recognize(cropCanvas, {}, { blocks: true })
    const words = extractWordsFromTesseractResult(result)

    if (!words.length) return null

    // Find the word under the tap, or the nearest one if it is within a finger's reach
    const localCenterX = canvasX - cropX
    const localCenterY = canvasY - cropY

    let closest = null
    let minDistance = Infinity

    for (const w of words) {
      const raw = (w.text || '').trim()
      const clean = cleanOcrWord(raw)
      if (!clean) continue

      const bbox = w.bbox || { x0: 0, y0: 0, x1: cropW, y1: cropH }
      const dx = Math.max(bbox.x0 - localCenterX, 0, localCenterX - bbox.x1)
      const dy = Math.max(bbox.y0 - localCenterY, 0, localCenterY - bbox.y1)
      const dist = Math.hypot(dx, dy)

      if (dist <= 14 * dpr && dist < minDistance) {
        minDistance = dist
        const absCanvasX = cropX + bbox.x0
        const absCanvasY = cropY + bbox.y0
        const absCanvasW = bbox.x1 - bbox.x0
        const absCanvasH = bbox.y1 - bbox.y0

        closest = {
          word: clean,
          normX: absCanvasX / canvas.width,
          normY: absCanvasY / canvas.height,
          normW: absCanvasW / canvas.width,
          normH: absCanvasH / canvas.height,
          x: Math.floor(absCanvasX / dpr),
          y: Math.floor(absCanvasY / dpr),
          w: Math.max(14, Math.ceil(absCanvasW / dpr)),
          h: Math.max(14, Math.ceil(absCanvasH / dpr))
        }
      }
    }

    if (closest) {
      closest.cx = closest.x + closest.w / 2
      closest.cy = closest.y + closest.h / 2
      logMobileDebug(`[OcrService] 🎯 Instant Tap OCR identified word: "${closest.word}"`)
    }

    return closest
  } catch (err) {
    logMobileDebug(`⚠️ [OcrService] Instant Tap OCR notice: ${err.message}`)
    return null
  }
}
