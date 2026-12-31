import * as pdfjsLib from 'pdfjs-dist'
import { detectLanguage } from './languageDetector'
import { photosToPdf } from './photosToPdf'
import { saveLargeData } from './storageService'
import { logMobileDebug } from '../components/DebugOverlay'

// Disable external Web Workers in bookProcessor.js for 100% reliable zero-hang main-thread parsing
try {
  pdfjsLib.GlobalWorkerOptions.workerSrc = ''
} catch (e) {}

/**
 * Cross-browser FileReader helpers for mobile WebViews / iOS Safari / Android Chrome
 */
function readAsArrayBuffer(file) {
  if (typeof file.arrayBuffer === 'function') {
    return file.arrayBuffer().catch(() => readAsArrayBufferFileReader(file))
  }
  return readAsArrayBufferFileReader(file)
}

function readAsArrayBufferFileReader(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error || new Error('FileReader failed to read file ArrayBuffer.'))
    reader.readAsArrayBuffer(file)
  })
}

function isPdfBufferOrFile(file, buffer) {
  if (file?.type === 'application/pdf' || file?.name?.toLowerCase().endsWith('.pdf')) {
    return true
  }
  if (!buffer || buffer.byteLength < 4) return false
  const bytes = new Uint8Array(buffer, 0, 4)
  // Check PDF magic bytes '%PDF' (0x25, 0x50, 0x44, 0x46)
  return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46
}

/**
 * Core Book Upload Processor
 */
export async function processBookUpload({ files: chosen, isPhotosMode = false, onProgress }) {
  const files = Array.from(chosen || [])
  if (files.length === 0) {
    throw new Error('No file provided for upload.')
  }

  const bookId = 'book_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7)
  const uploadDate = new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })

  // ── Mode A: Photos of Pages. They become a PDF, and the reader finds the words ──
  const photos = files.filter(f => f.type?.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name))
  const isPhotos = isPhotosMode || photos.length === files.length
  if (isPhotos && photos.length === 0) throw new Error('Please choose JPG or PNG pictures.')

  // ── Mode B & C File Upload (.pdf or .txt) ──────────────────────────────────
  const file = files[0]
  logMobileDebug(`[BookProcessor] Upload started for 1 file(s) {"name":"${file.name}","size":${file.size},"type":"${file.type}"}`)
  onProgress?.({ status: 'Reading file...', progress: 15 })

  let arrayBuffer = null
  if (isPhotos) {
    arrayBuffer = await photosToPdf(photos, i =>
      onProgress?.({ status: `Adding page ${i + 1} of ${photos.length}...`, progress: Math.round(10 + (i / photos.length) * 60) }))
  } else try {
    arrayBuffer = await readAsArrayBuffer(file)
    logMobileDebug(`[BookProcessor] Read ArrayBuffer successfully! {"byteLength":${arrayBuffer?.byteLength}}`)
  } catch (err) {
    logMobileDebug(`❌ [BookProcessor] ArrayBuffer read failed: ${err.message}`)
  }

  const isPdf = isPhotos || arrayBuffer && isPdfBufferOrFile(file, arrayBuffer)
  logMobileDebug(`[BookProcessor] PDF Magic-Bytes Check Result: ${isPdf ? 'PDF CONFIRMED (%PDF-)' : 'Not PDF'}`)

  // ── Mode B: PDF File (Checked via Extension, MIME, or %PDF- Magic Bytes) ─────
  if (isPdf) {
    onProgress?.({ status: 'Parsing PDF document...', progress: 30 })
    logMobileDebug('[BookProcessor] Processing in Mode B: PDF Document (Main-Thread Mode)')

    let totalPages = 1
    let sampleText = ''
    let thumbnail = null

    try {
      const loadingTask = pdfjsLib.getDocument({
        data: arrayBuffer.slice(0),
        wasmUrl: `${window.location.origin}/wasm/`, // needed to draw the cover of a scanned book
        disableWorker: true,
        disableStream: true,
        disableAutoFetch: false,
        isEvalSupported: false
      })

      const pdfDoc = await loadingTask.promise
      totalPages = pdfDoc.numPages || 1
      logMobileDebug('[BookProcessor] PDF.js parsed document instantly!', { totalPages })

      // Extract sample text from first page for language detection
      try {
        const page1 = await pdfDoc.getPage(1)
        thumbnail = await renderPdfThumbnail(page1)
        // A cover has too few words to tell the language, so look at a few pages
        for (let n = 1; n <= Math.min(5, totalPages) && sampleText.length < 1500; n++) {
          const textContent = await (await pdfDoc.getPage(n)).getTextContent()
          sampleText += textContent.items.map(it => it.str).join(' ') + ' '
        }
      } catch (e) {
        logMobileDebug(`⚠️ [BookProcessor] PDF metadata/thumbnail notice: ${e.message}`)
      }
    } catch (pdfErr) {
      logMobileDebug(`❌ [BookProcessor] PDF.js parsing error: ${pdfErr.message}`)
      throw new Error(pdfErr.name === 'PasswordException'
        ? 'This PDF is locked with a password. Remove the password and upload it again.'
        : 'This PDF cannot be opened. The file may be damaged or incomplete.')
    }

    onProgress?.({ status: 'Detecting language...', progress: 85 })
    // Scans and photos have no text to check. Their file name says nothing about the
    // language ("WhatsApp Image..."), so they count as German.
    const { code: sourceLang, name: sourceLangName } = sampleText.trim().length >= 40
      ? await detectLanguage(sampleText)
      : { code: 'de', name: 'German' }

    const title = photos.length > 1 ? `Photos (${photos.length} pages)` : file.name ? file.name.replace(/\.[^/.]+$/, '') : 'PDF Document'
    const bookMetadata = {
      id: bookId,
      title,
      type: 'pdf',
      totalPages,
      sourceLang,
      sourceLangName,
      uploadDate,
      lastPage: 1,
      thumbnail
    }

    onProgress?.({ status: 'Saving PDF locally to device storage...', progress: 95 })
    logMobileDebug('[BookProcessor] Saving PDF ArrayBuffer to storage...')
    await saveLargeData(`book_blob_${bookId}`, arrayBuffer)
    logMobileDebug('[BookProcessor] Saved PDF to storage successfully!', { bookId, size: arrayBuffer.byteLength })

    return bookMetadata
  }

  // ── Mode C: Text File (.txt) ──────────────────────────────────────────────────
  onProgress?.({ status: 'Reading text file...', progress: 30 })

  let rawText = ''
  try {
    if (typeof file.text === 'function') {
      rawText = await file.text()
    } else {
      const decoder = new TextDecoder('utf-8')
      rawText = decoder.decode(arrayBuffer)
    }
  } catch (err) {
    throw new Error('Failed to read text file content.')
  }

  // Split text into ~2000-character logical reading pages
  const chunkSize = 2000
  const pages = []
  let offset = 0
  let pageNum = 1

  while (offset < rawText.length) {
    let end = Math.min(offset + chunkSize, rawText.length)
    if (end < rawText.length) {
      const lastSpace = rawText.lastIndexOf(' ', end)
      if (lastSpace > offset + 1000) end = lastSpace
    }
    const pageText = rawText.substring(offset, end).trim()
    if (pageText) {
      pages.push({ pageNumber: pageNum++, text: pageText })
    }
    offset = end
  }

  onProgress?.({ status: 'Detecting language...', progress: 85 })
  const { code: sourceLang, name: sourceLangName } = await detectLanguage(rawText.substring(0, 1500))

  const title = file.name ? file.name.replace(/\.[^/.]+$/, '') : 'Text Document'
  const bookMetadata = {
    id: bookId,
    title,
    type: 'txt',
    totalPages: pages.length,
    sourceLang,
    sourceLangName,
    uploadDate,
    lastPage: 1,
    thumbnail: null
  }

  onProgress?.({ status: 'Saving text locally to device storage...', progress: 95 })
  await saveLargeData(`book_blob_${bookId}`, pages)

  return bookMetadata
}

// ── Render PDF Page 1 as JPEG Thumbnail Data URL ─────────────────────────────
async function renderPdfThumbnail(page) {
  try {
    const vp = page.getViewport({ scale: 0.5 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(vp.width)
    canvas.height = Math.floor(vp.height)

    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    await page.render({ canvasContext: ctx, viewport: vp }).promise
    return canvas.toDataURL('image/jpeg', 0.8)
  } catch (e) {
    console.warn('[BookProcessor] renderPdfThumbnail error:', e)
    return null
  }
}

// ── Downscale large uploaded photos for OCR speed & memory ────────────────────
