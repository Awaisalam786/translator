import React, { useEffect, useRef, useState, useCallback } from 'react'
import { createPortal } from 'react-dom'
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { ZoomIn, ZoomOut, Loader2, MoveHorizontal, Scan, X } from 'lucide-react'
import { logMobileDebug } from './DebugOverlay'
import { recognizePageWithCache, recognizeTapCrop, getTapWorker } from '../services/ocrService'
import { buildTokens, addSentences, findTokenAt } from '../services/wordTokens'

// Set local PDF.js worker from local Vite build bundle (0ms offline load, never times out)
try {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker
} catch (e) {}

// About 215 dpi for an A4 page
const OCR_PAGE_WIDTH = 1800

const getLocalOrigin = () => {
  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    return window.location.origin
  }
  return ''
}

export default function VisualPdfReader({
  fileBuffer,
  bookId = 'pdf_book',
  sourceLang = 'de',
  currentPage = 1,
  onSelectWord,
  toolSlot = null
}) {
  const canvasRef = useRef(null)
  const containerRef = useRef(null)
  const wrapperRef = useRef(null)

  const [pdfDoc, setPdfDoc] = useState(null)
  const [pdfError, setPdfError] = useState(null)
  const [scaleMode, setScaleMode] = useState('width')
  const [customScale, setCustomScale] = useState(null)
  const [autoScaleW, setAutoScaleW] = useState(1.0)
  const [autoScaleP, setAutoScaleP] = useState(1.0)
  const [loading, setLoading] = useState(true)
  const [pageLoading, setPageLoading] = useState(false)
  const [textItems, setTextItems] = useState([])
  const [isOcrScanning, setIsOcrScanning] = useState(false)
  const [noWordsFound, setNoWordsFound] = useState(false)
  const [tapScanningPos, setTapScanningPos] = useState(null)
  const [selectedWordToken, setSelectedWordToken] = useState(null)
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 })

  const renderTaskRef = useRef(null)
  const ocrCanvasRef = useRef(null) // sharp copy of a scanned page, for OCR only
  const pointerDownPosRef = useRef({ x: 0, y: 0, time: 0 })

  // ── Load PDF Document ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!fileBuffer) return
    setLoading(true)
    setPdfError(null)
    setPdfDoc(null)
    setTextItems([])

    const getFreshBuffer = () => {
      try {
        if (fileBuffer instanceof ArrayBuffer) {
          return fileBuffer.slice(0)
        }
        if (fileBuffer?.buffer instanceof ArrayBuffer) {
          return fileBuffer.buffer.slice(0)
        }
        if (fileBuffer instanceof Uint8Array) {
          return new Uint8Array(fileBuffer).buffer.slice(0)
        }
      } catch (e) {}
      return fileBuffer
    }

    const loadPdfDoc = async () => {
      const origin = getLocalOrigin()
      const docParams = {
        data: getFreshBuffer(),
        cMapUrl: `${origin}/cmaps/`,
        cMapPacked: true,
        standardFontDataUrl: `${origin}/standard_fonts/`,
        // Decoders for scanned pages (CCITT, JBIG2, JPEG 2000). Without them the text
        // of a scanned book is missing. Copied from node_modules/pdfjs-dist/wasm.
        wasmUrl: `${origin}/wasm/`,
        disableStream: true,
        disableAutoFetch: false,
        isEvalSupported: true
      }

      try {
        let pdf = null
        try {
          const loadingTask = pdfjsLib.getDocument(docParams)
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Worker initialization timeout')), 30000)
          )
          pdf = await Promise.race([loadingTask.promise, timeoutPromise])
        } catch (wErr) {
          logMobileDebug(`⚠️ [VisualPdfReader] Worker notice: ${wErr.message}. Retrying in Main-Thread mode...`)
          // Fallback with full local cmaps and standard fonts so no fonts are ever missing
          const fallbackTask = pdfjsLib.getDocument({
            ...docParams,
            data: getFreshBuffer(),
            disableWorker: true,
            isEvalSupported: true
          })
          pdf = await fallbackTask.promise
        }

        logMobileDebug(`[VisualPdfReader] PDF document loaded successfully! Total pages: ${pdf.numPages}`)
        setPdfDoc(pdf)
        setLoading(false)
      } catch (err) {
        console.error('[VisualPdfReader] Document loading failed:', err)
        logMobileDebug(`❌ [VisualPdfReader] PDF loading error: ${err.message}`)
        setPdfError(err.message || 'Could not parse PDF file format. The file may be corrupt or encrypted.')
        setLoading(false)
      }
    }

    loadPdfDoc()
  }, [fileBuffer])

  // ── Recalculate Fit Width and Fit Page Scales ──────────────────────────────
  const updateScales = useCallback(() => {
    if (!pdfDoc) return
    pdfDoc.getPage(currentPage || 1).then(page => {
      const vp = page.getViewport({ scale: 1 })
      const wrapperEl = wrapperRef.current
      const clientW = wrapperEl ? wrapperEl.clientWidth : (window.innerWidth || 360)
      const clientH = wrapperEl ? wrapperEl.clientHeight : (window.innerHeight || 640)

      const availW = Math.max(280, clientW - 24)
      const availH = Math.max(380, clientH - 24)

      const fitW = (vp.width && vp.width > 0) ? (availW / vp.width) : 1.0
      const fitH = (vp.height && vp.height > 0) ? (availH / vp.height) : 1.0

      const calculatedFitW = Math.max(0.25, Math.min(fitW, 2.2))
      const calculatedFitP = Math.max(0.2, Math.min(fitW, fitH, 1.8))

      setAutoScaleW(calculatedFitW)
      setAutoScaleP(calculatedFitP)
    }).catch(e => {
      console.warn('[VisualPdfReader] Page viewport error:', e)
      setAutoScaleW(1.0)
      setAutoScaleP(1.0)
    })
  }, [pdfDoc, currentPage])

  useEffect(() => {
    updateScales()
    window.addEventListener('resize', updateScales)
    return () => window.removeEventListener('resize', updateScales)
  }, [updateScales])

  // Active Effective Scale
  let effectiveScale = autoScaleW
  if (scaleMode === 'custom' && customScale) {
    effectiveScale = customScale
  } else if (scaleMode === 'page') {
    effectiveScale = autoScaleP
  } else {
    effectiveScale = autoScaleW
  }

  // Clear active word highlight when page changes
  useEffect(() => {
    setSelectedWordToken(null)
    setTapScanningPos(null)
  }, [currentPage])

  // ── Render PDF Page to Canvas & Extract Interactive Words ─────────────────
  useEffect(() => {
    if (!pdfDoc || effectiveScale <= 0) return
    let cancelled = false
    setPageLoading(true)
    setIsOcrScanning(false)
    setNoWordsFound(false)
    ocrCanvasRef.current = null

    async function render() {
      try {
        const page = await pdfDoc.getPage(currentPage)
        if (cancelled) return

        const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5))
        const renderScale = effectiveScale * dpr

        const viewport = page.getViewport({ scale: renderScale })
        const canvas = canvasRef.current
        if (!canvas) return

        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)

        const cssWidth = Math.floor(viewport.width / dpr)
        const cssHeight = Math.floor(viewport.height / dpr)
        canvas.style.width = `${cssWidth}px`
        canvas.style.height = `${cssHeight}px`
        setContainerSize({ w: cssWidth, h: cssHeight })

        const ctx = canvas.getContext('2d')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, canvas.width, canvas.height)

        if (renderTaskRef.current) {
          try { renderTaskRef.current.cancel() } catch (e) {}
          renderTaskRef.current = null
        }

        const renderTask = page.render({ canvasContext: ctx, viewport })
        renderTaskRef.current = renderTask

        try {
          await renderTask.promise
          renderTaskRef.current = null
        } catch (renderErr) {
          renderTaskRef.current = null
          if (renderErr?.name === 'RenderingCancelledException' || renderErr?.message?.includes('cancelled')) {
            return
          }
          throw renderErr
        }

        if (cancelled) return

        logMobileDebug(`[VisualPdfReader] Page ${currentPage} rendered: ${canvas.width}x${canvas.height}px`)

        // ── Text Extraction Phase ──────────────────────────────────────────
        let content = null
        try {
          content = await page.getTextContent({ disableCombineTextItems: true })
        } catch (e1) {
          try {
            content = await page.getTextContent()
          } catch (e2) {}
        }

        const mCtx = document.createElement('canvas').getContext('2d')
        const pieces = []

        for (const it of content?.items || []) {
          if (!it.str) continue

          const tx = pdfjsLib.Util.transform(viewport.transform, it.transform)
          const size = Math.hypot(tx[2], tx[3]) / dpr || Math.hypot(tx[0], tx[1]) / dpr
          const width = it.width * effectiveScale
          const str = it.str.normalize('NFC')

          // Character positions: measured in a similar font, scaled to the real width
          mCtx.font = `${size}px ${content.styles?.[it.fontName]?.fontFamily || 'sans-serif'}`
          const measured = mCtx.measureText(str).width
          const ratio = measured > 0 ? width / measured : 0
          const edges = [0]
          for (let i = 1; i <= str.length; i++) edges.push(mCtx.measureText(str.slice(0, i)).width * ratio)

          pieces.push({ str, x: tx[4] / dpr, baseline: tx[5] / dpr, size, edges })
        }

        const tokens = buildTokens(pieces, sourceLang)

        if (cancelled) return

        // ── OCR Fallback for Scanned / Image PDFs ("Pixel Words") ─────────
        if (tokens.length < 8 && canvas) {
          logMobileDebug(`[VisualPdfReader] Scanned/Image PDF detected on Page ${currentPage} (${tokens.length} text items). Starting Page OCR...`)
          setIsOcrScanning(true)
          // Eagerly warm up tap worker so on-demand taps respond in milliseconds
          getTapWorker(sourceLang).catch(() => {})

          // The screen copy is too small to read reliably, so OCR gets its own sharp one
          const renderForOcr = async () => {
            const ocrViewport = page.getViewport({ scale: OCR_PAGE_WIDTH / page.getViewport({ scale: 1 }).width })
            const ocrCanvas = document.createElement('canvas')
            ocrCanvas.width = Math.floor(ocrViewport.width)
            ocrCanvas.height = Math.floor(ocrViewport.height)
            await page.render({ canvasContext: ocrCanvas.getContext('2d'), viewport: ocrViewport }).promise
            if (!cancelled) ocrCanvasRef.current = ocrCanvas
            return ocrCanvas
          }

          recognizePageWithCache(bookId, currentPage, renderForOcr, cssWidth, cssHeight, sourceLang, () => cancelled)
            .then(ocrTokens => {
              if (cancelled) return
              setIsOcrScanning(false)
              if (ocrTokens && ocrTokens.length > 0) {
                logMobileDebug(`[VisualPdfReader] ✅ OCR complete! Added ${ocrTokens.length} interactive words to Page ${currentPage}`)
                setTextItems(addSentences(ocrTokens, sourceLang))
              } else if (tokens.length === 0) {
                setNoWordsFound(true)
              }
            })
            .catch(err => {
              if (cancelled) return
              setIsOcrScanning(false)
              logMobileDebug(`⚠️ [VisualPdfReader] OCR notice: ${err.message}`)
            })
        }

        logMobileDebug(`[VisualPdfReader] Page ${currentPage}: ${tokens.length} vector text tokens ready.`)
        setTextItems(tokens)
        setPageLoading(false)
      } catch (e) {
        if (!cancelled) {
          console.error('[VisualPdfReader] Render error:', e)
          logMobileDebug(`❌ [VisualPdfReader] Render error: ${e.message}`)
          setPageLoading(false)
          setIsOcrScanning(false)
        }
      }
    }

    render()
    return () => {
      cancelled = true
      if (renderTaskRef.current) {
        try { renderTaskRef.current.cancel() } catch (e) {}
        renderTaskRef.current = null
      }
    }
  }, [pdfDoc, currentPage, effectiveScale, bookId, sourceLang])

  // ── Word Selection Dispatcher ─────────────────────────────────────────────
  const selectToken = useCallback((token) => {
    if (!token || !token.word) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()

    setSelectedWordToken(token)
    setTapScanningPos(null)

    const clickRect = {
      left: rect.left + token.x,
      top: rect.top + token.y,
      bottom: rect.top + token.y + token.h,
      right: rect.left + token.x + token.w,
      width: token.w,
      height: token.h
    }

    logMobileDebug(`[VisualPdfReader] 🎯 Selected Word: "${token.word}"`)
    onSelectWord(token.word, token.sentence || '', clickRect)
  }, [onSelectWord])

  // ── Mobile Touch & Click Tap-to-Translate Fallback Handler ────────────────
  const handleTapOnPage = useCallback(async (clientX, clientY) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return

    const domX = clientX - rect.left
    const domY = clientY - rect.top

    const matchedToken = findTokenAt(textItems, domX, domY)
    if (matchedToken) {
      selectToken(matchedToken)
      return
    }

    // INSTANT TAP-TO-OCR FALLBACK: For Scanned / Image PDFs ("Pixel Words")
    logMobileDebug(`[VisualPdfReader] Tap at (${Math.round(domX)}, ${Math.round(domY)}) - running Instant Tap OCR...`)
    setTapScanningPos({ x: domX, y: domY })

    const source = ocrCanvasRef.current || canvas
    const pixelsPerCssPixel = source.width / rect.width
    try {
      const cropToken = await Promise.race([
        recognizeTapCrop(source, domX, domY, pixelsPerCssPixel, sourceLang),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Tap OCR timeout')), 12000))
      ])

      setTapScanningPos(null)
      if (cropToken && cropToken.word) {
        setTextItems(prev => {
          const exists = prev.some(t => t.word === cropToken.word && Math.abs(t.x - cropToken.x) < 25 && Math.abs(t.y - cropToken.y) < 25)
          return exists ? prev : [...prev, cropToken]
        })
        selectToken(cropToken)
      } else {
        logMobileDebug(`[VisualPdfReader] Tap at (${Math.round(domX)}, ${Math.round(domY)}) detected no text.`)
      }
    } catch (e) {
      setTapScanningPos(null)
      logMobileDebug(`⚠️ [VisualPdfReader] Tap OCR notice: ${e.message}`)
    }
  }, [textItems, selectToken, sourceLang])

  // ── Single Click vs Drag Selection Discriminator ─────────────────────────
  const handlePointerDown = (e) => {
    pointerDownPosRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now()
    }
  }

  const handlePointerUp = (e) => {
    const dx = Math.abs(e.clientX - pointerDownPosRef.current.x)
    const dy = Math.abs(e.clientY - pointerDownPosRef.current.y)
    const dist = Math.hypot(dx, dy)

    // Check if user has an active text selection from dragging
    const selection = window.getSelection()
    const hasSelection = selection && !selection.isCollapsed && selection.toString().trim().length > 0

    // If dragged (> 6px movement) or text is selected, allow native text selection and DO NOT trigger single-word tap dictionary
    if (dist > 6 || hasSelection) {
      return
    }

    handleTapOnPage(e.clientX, e.clientY)
  }

  if (loading) {
    return (
      <div className="centered" role="status">
        <Loader2 size={28} className="spin" aria-hidden="true" />
        <span>Opening your book…</span>
      </div>
    )
  }

  const zoomBy = (step) => {
    setScaleMode('custom')
    setCustomScale(s => Math.min(3.0, Math.max(0.4, +((s ?? effectiveScale) + step).toFixed(2))))
  }

  const fitTo = (mode) => {
    setScaleMode(mode)
    setCustomScale(null)
  }

  const zoomTools = (
    <>
      <button type="button" className="icon-btn" onClick={() => zoomBy(-0.15)} aria-label="Zoom out" title="Zoom out">
        <ZoomOut size={20} aria-hidden="true" />
      </button>
      <span className="zoom-level">{Math.round(effectiveScale * 100)}%</span>
      <button type="button" className="icon-btn" onClick={() => zoomBy(0.15)} aria-label="Zoom in" title="Zoom in">
        <ZoomIn size={20} aria-hidden="true" />
      </button>
      <button type="button" className="icon-btn zoom-fit" onClick={() => fitTo(scaleMode === 'width' ? 'page' : 'width')} title={scaleMode === 'width' ? 'Fit whole page' : 'Fit page width'}>
        {scaleMode === 'width' ? <Scan size={20} aria-hidden="true" /> : <MoveHorizontal size={20} aria-hidden="true" />}
        <span>{scaleMode === 'width' ? 'Fit whole page' : 'Fit page width'}</span>
      </button>
    </>
  )

  return (
    <div className="pdf-view">
      {toolSlot && createPortal(zoomTools, toolSlot)}

      {isOcrScanning && (
        <p className="pdf-status" role="status">
          <Loader2 size={16} className="spin" aria-hidden="true" />
          Preparing text…
        </p>
      )}

      {noWordsFound && (
        <div className="pdf-note" role="status">
          <p>No words found on this page. Try a sharper or larger photo.</p>
          <button type="button" className="icon-btn" onClick={() => setNoWordsFound(false)} aria-label="Close message">
            <X size={20} aria-hidden="true" />
          </button>
        </div>
      )}

      <div ref={wrapperRef} className="pdf-scroll">
        {pdfError ? (
          <div className="centered" role="alert">
            <h2>This PDF did not open</h2>
            <p className="soft">The file may be damaged or locked. Try to add it again, or add photos of the pages.</p>
            <p className="soft small">{pdfError}</p>
          </div>
        ) : (
          <div
            ref={containerRef}
            className={`pdf-page ${pageLoading ? 'is-loading' : ''}`}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            style={containerSize.w > 0 ? { width: `${containerSize.w}px`, height: `${containerSize.h}px` } : undefined}
          >
            {/* The render code above sets the size of the canvas */}
            <canvas ref={canvasRef} style={containerSize.w > 0 ? { width: `${containerSize.w}px`, height: `${containerSize.h}px` } : undefined} />

            {!pageLoading && textItems.length > 0 && (
              <div className="pdf-text-layer" lang={sourceLang}>
                {selectedWordToken && textItems.filter(t => t === selectedWordToken || (t.group != null && t.group === selectedWordToken.group)).map((t, i) => (
                  <div
                    key={i}
                    className="pdf-word-highlight"
                    style={{ left: `${t.x - 2}px`, top: `${t.y - 1}px`, width: `${t.w + 4}px`, height: `${t.h + 2}px` }}
                  />
                ))}

                {textItems.map((token, idx) => (
                  <span
                    key={`${token.word}_${idx}`}
                    data-token-idx={idx}
                    className="pdf-text-word"
                    style={{
                      left: `${token.x}px`,
                      top: `${token.y}px`,
                      width: `${token.w}px`,
                      height: `${token.h}px`,
                      fontSize: `${Math.max(9, Math.round(token.h * 0.82))}px`,
                      lineHeight: `${token.h}px`
                    }}
                  >
                    {token.word + ' '}
                  </span>
                ))}
              </div>
            )}

            {tapScanningPos && (
              <div className="pdf-tap" style={{ left: `${tapScanningPos.x}px`, top: `${tapScanningPos.y}px` }} />
            )}

            {pageLoading && (
              <div className="pdf-loading"><Loader2 size={28} className="spin" aria-hidden="true" /></div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
