import React, { useEffect, useLayoutEffect, useRef, useState, useCallback } from 'react'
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

// Phones have little memory, and iPhones refuse a canvas above 16.7 million pixels. Above
// this size a zoomed page is drawn with fewer pixels, never with a different layout.
const MAX_CANVAS_PIXELS = window.matchMedia('(pointer: coarse)').matches ? 8e6 : 16e6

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
  onPinch,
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
  // The page and the width the word boxes were measured for. While a new zoom is being
  // drawn, the old boxes are stretched, so words can be tapped all the time.
  const [layer, setLayer] = useState({ page: 0, w: 0 })

  const renderTaskRef = useRef(null)
  const ocrCanvasRef = useRef(null) // sharp copy of a scanned page, for OCR only
  const pointerDownPosRef = useRef({ x: 0, y: 0, time: 0 })
  const drawnRef = useRef(null) // the page that is on the canvas now, complete
  const wordsPageRef = useRef(0) // the page whose words are ready, OCR included
  const pageSizeRef = useRef({ w: 0, h: 0 }) // at scale 1
  const scalesRef = useRef({ now: 1, width: 1, min: 0.4, max: 3 })
  const zoomPointRef = useRef(null) // the spot that has to stay where it is during a zoom
  const pinchRef = useRef(null)
  const pinchedRef = useRef(false)
  const tapTimerRef = useRef(null)
  const lastScrollRef = useRef(0)

  // ── Load PDF Document ─────────────────────────────────────────────────────
  useEffect(() => {
    if (!fileBuffer) return
    setLoading(true)
    setPdfError(null)
    setPdfDoc(null)
    setTextItems([])
    drawnRef.current = null
    wordsPageRef.current = 0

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

      const css = wrapperEl ? getComputedStyle(wrapperEl) : null
      const pad = (a, b) => css ? parseFloat(css[a]) + parseFloat(css[b]) : 24
      const availW = Math.max(100, clientW - pad('paddingLeft', 'paddingRight'))
      // The top is counted twice: below, there can be extra room for the word popup
      const availH = Math.max(100, clientH - pad('paddingTop', 'paddingTop'))
      pageSizeRef.current = { w: vp.width, h: vp.height }

      const fitW = (vp.width && vp.width > 0) ? (availW / vp.width) : 1.0
      const fitH = (vp.height && vp.height > 0) ? (availH / vp.height) : 1.0

      const calculatedFitW = Math.max(0.05, Math.min(fitW, 2.2))
      const calculatedFitP = Math.max(0.05, Math.min(fitW, fitH, 1.8))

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

  scalesRef.current = {
    now: effectiveScale,
    width: autoScaleW,
    min: Math.min(0.4, autoScaleP, autoScaleW),
    max: Math.max(1, Math.min(3, autoScaleW * 6))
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
    // A new zoom of the same page: the old picture stays, stretched, until the new one is ready
    const keep = drawnRef.current === currentPage
    setPageLoading(!keep)
    if (!keep) drawnRef.current = null
    setIsOcrScanning(false)
    setNoWordsFound(false)
    ocrCanvasRef.current = null

    async function render() {
      try {
        const page = await pdfDoc.getPage(currentPage)
        if (cancelled) return

        const pageSize = page.getViewport({ scale: 1 })
        pageSizeRef.current = { w: pageSize.width, h: pageSize.height }
        const dpr = Math.min(
          Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5)),
          Math.sqrt(MAX_CANVAS_PIXELS / (pageSize.width * pageSize.height)) / effectiveScale
        )
        const renderScale = effectiveScale * dpr

        const viewport = page.getViewport({ scale: renderScale })
        const visible = canvasRef.current
        if (!visible) return
        const canvas = keep ? document.createElement('canvas') : visible

        canvas.width = Math.floor(viewport.width)
        canvas.height = Math.floor(viewport.height)

        const cssWidth = Math.floor(viewport.width / dpr)
        const cssHeight = Math.floor(viewport.height / dpr)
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
        if (keep) {
          visible.width = canvas.width
          visible.height = canvas.height
          visible.getContext('2d').drawImage(canvas, 0, 0)
          canvas.width = canvas.height = 0 // gives the memory back at once
        }
        drawnRef.current = currentPage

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
        const isScan = tokens.length < 8
        const hasWords = keep && wordsPageRef.current === currentPage
        if (isScan) {
          logMobileDebug(`[VisualPdfReader] Scanned/Image PDF detected on Page ${currentPage} (${tokens.length} text items). Starting Page OCR...`)
          setIsOcrScanning(!hasWords)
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
                setLayer({ page: currentPage, w: cssWidth })
                wordsPageRef.current = currentPage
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
        // The words of a scan come from OCR a moment later. Until then the stretched ones do.
        if (!(isScan && hasWords)) {
          setTextItems(tokens)
          setLayer({ page: currentPage, w: cssWidth })
          if (!isScan) wordsPageRef.current = currentPage
        }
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

  // 1, except for the moment between a zoom and its new drawing
  const stretch = layer.w > 0 && containerSize.w > 0 ? containerSize.w / layer.w : 1
  const wordsShown = !pageLoading && layer.page === currentPage

  // ── Word Selection Dispatcher ─────────────────────────────────────────────
  const selectToken = useCallback((token) => {
    if (!token || !token.word) return
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()

    setSelectedWordToken(token)
    setTapScanningPos(null)

    const clickRect = {
      left: rect.left + token.x * stretch,
      top: rect.top + token.y * stretch,
      bottom: rect.top + (token.y + token.h) * stretch,
      right: rect.left + (token.x + token.w) * stretch,
      width: token.w * stretch,
      height: token.h * stretch
    }

    logMobileDebug(`[VisualPdfReader] 🎯 Selected Word: "${token.word}"`)
    onSelectWord(token.word, token.sentence || '', clickRect)
  }, [onSelectWord, stretch])

  // ── Mobile Touch & Click Tap-to-Translate Fallback Handler ────────────────
  const handleTapOnPage = useCallback(async (clientX, clientY) => {
    const canvas = canvasRef.current
    if (!canvas || !wordsShown) return
    const rect = canvas.getBoundingClientRect()
    if (!rect || rect.width === 0 || rect.height === 0) return

    const domX = clientX - rect.left
    const domY = clientY - rect.top

    const matchedToken = findTokenAt(textItems, domX / stretch, domY / stretch)
    if (matchedToken) {
      selectToken(matchedToken)
      return
    }

    if (stretch !== 1) return // the sharp picture is not there yet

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
  }, [textItems, selectToken, sourceLang, stretch, wordsShown])

  // ── Tap, long press, or drag ─────────────────────────────────────────────
  const handlePointerDown = (e) => {
    if (!e.isPrimary) return
    pinchedRef.current = false
    pointerDownPosRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: Date.now(),
      touch: e.pointerType !== 'mouse'
    }
  }

  // The word is looked up on click, not here: a popup that opened now would be under the
  // finger when the click arrives, and one of its buttons would be pressed.
  // The browser sends no click for a finger that rests on the word, or for a tap soon after
  // a swipe. Those are handled here, but a tap that only stops a moving page is not a lookup.
  const handlePointerUp = (e) => {
    const down = pointerDownPosRef.current
    if (!e.isPrimary || !down.touch) return
    down.upX = e.clientX
    down.upY = e.clientY
    const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) <= 12
    const wasMoving = down.time - lastScrollRef.current < 120
    if (still && !wasMoving && !pinchedRef.current) {
      clearTimeout(tapTimerRef.current)
      tapTimerRef.current = setTimeout(() => handleTapOnPage(down.upX, down.upY), 80)
    }
  }

  const handleClick = (e) => {
    clearTimeout(tapTimerRef.current)
    const down = pointerDownPosRef.current
    if (down.touch) {
      // The browser already told a tap from a scroll. Use the finger's own position: the
      // click may have been moved to a neighbour.
      if (!pinchedRef.current) handleTapOnPage(down.upX ?? e.clientX, down.upY ?? e.clientY)
      return
    }

    // With a mouse, dragging selects text and does not look up a word
    const selection = window.getSelection()
    const hasSelection = selection && !selection.isCollapsed && selection.toString().trim().length > 0
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 || hasSelection) return
    handleTapOnPage(e.clientX, e.clientY)
  }

  // ── Zoom ──────────────────────────────────────────────────────────────────
  // spot = { x, y } on screen, and fx, fy: the same spot as a part of the page (0 to 1)
  const zoomTo = useCallback((wanted, spot) => {
    const { min, max, width } = scalesRef.current
    const scale = Math.min(max, Math.max(min, wanted))
    zoomPointRef.current = spot
    // Close to the full width counts as the full width, and then follows a turned phone
    const fits = spot.pinch && Math.abs(scale / width - 1) < 0.05
    setScaleMode(fits ? 'width' : 'custom')
    setCustomScale(fits ? null : scale)
    const final = fits ? width : scale
    const { w, h } = pageSizeRef.current
    const size = { w: Math.floor(w * final), h: Math.floor(h * final) }
    // The same size (at the smallest or largest zoom) is not drawn again, so it stays exact
    setContainerSize(old => Math.abs(old.w - size.w) <= 1 ? { ...old } : size)
  }, [])

  const spotAt = (x, y) => {
    const page = containerRef.current.getBoundingClientRect()
    return { x, y, fx: (x - page.left) / page.width, fy: (y - page.top) / page.height }
  }

  // After the page has its new size, put the spot back where it was
  useLayoutEffect(() => {
    const spot = zoomPointRef.current
    const page = containerRef.current
    const view = wrapperRef.current
    if (!page || !view) return
    page.style.transform = ''
    if (!spot) return
    zoomPointRef.current = null
    const rect = page.getBoundingClientRect()
    view.scrollLeft += rect.left + spot.fx * rect.width - spot.x
    view.scrollTop += rect.top + spot.fy * rect.height - spot.y
  }, [containerSize])

  // A page that fits the width moves up and down only. Sideways is then free for the swipe
  // that turns the page; without this, some browsers take it as "back" and close the book.
  useLayoutEffect(() => {
    const view = wrapperRef.current
    if (view) view.style.touchAction = view.scrollWidth > view.clientWidth + 2 ? '' : 'pan-y'
  })

  // Two fingers zoom the page only, so the buttons and the popup stay in place
  useEffect(() => {
    const view = wrapperRef.current
    if (loading || !view) return

    const measure = (touches) => {
      const [a, b] = touches
      return {
        x: (a.clientX + b.clientX) / 2,
        y: (a.clientY + b.clientY) / 2,
        gap: Math.max(20, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY))
      }
    }

    const start = (e) => {
      if (e.touches.length !== 2 || !containerRef.current || drawnRef.current == null) return
      if (e.cancelable) e.preventDefault()
      const at = measure(e.touches)
      const page = containerRef.current.getBoundingClientRect()
      pinchRef.current = {
        gap: at.gap, last: at, ratio: 1, base: scalesRef.current.now, spot: spotAt(at.x, at.y),
        left: page.left + view.scrollLeft, top: page.top + view.scrollTop
      }
      pinchedRef.current = true
      onPinch?.()
    }

    const move = (e) => {
      const pinch = pinchRef.current
      if (!pinch || e.touches.length < 2) return
      if (e.cancelable) e.preventDefault()
      const at = measure(e.touches)
      const { min, max } = scalesRef.current
      const ratio = Math.min(max, Math.max(min, pinch.base * at.gap / pinch.gap)) / pinch.base
      const width = containerRef.current.offsetWidth
      const height = containerRef.current.offsetHeight
      const x = at.x - pinch.spot.fx * width * ratio - (pinch.left - view.scrollLeft)
      const y = at.y - pinch.spot.fy * height * ratio - (pinch.top - view.scrollTop)
      pinch.last = at
      pinch.ratio = ratio
      containerRef.current.style.transformOrigin = '0 0'
      containerRef.current.style.transform = `translate(${x}px, ${y}px) scale(${ratio})`
    }

    const end = (e) => {
      const pinch = pinchRef.current
      if (!pinch || e.touches.length > 1) return
      pinchRef.current = null
      zoomTo(pinch.base * pinch.ratio, { ...pinch.spot, x: pinch.last.x, y: pinch.last.y, pinch: true })
    }

    const events = { touchstart: start, touchmove: move, touchend: end, touchcancel: end }
    for (const [name, run] of Object.entries(events)) view.addEventListener(name, run, { passive: false })
    return () => { for (const [name, run] of Object.entries(events)) view.removeEventListener(name, run) }
  }, [loading, onPinch, zoomTo])

  if (loading) {
    return (
      <div className="centered" role="status">
        <Loader2 size={28} className="spin" aria-hidden="true" />
        <span>Opening your book…</span>
      </div>
    )
  }

  const zoomBy = (step) => {
    const view = wrapperRef.current?.getBoundingClientRect()
    if (!view || !containerRef.current) return
    // Keeps the middle of the screen in the middle, and the top line on top
    const top = Math.max(view.top, containerRef.current.getBoundingClientRect().top)
    zoomTo(+(effectiveScale + step).toFixed(2), spotAt(view.left + view.width / 2, top))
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

      <div ref={wrapperRef} className="pdf-scroll" onScroll={() => { lastScrollRef.current = Date.now() }}>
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
            onClick={handleClick}
            style={containerSize.w > 0 ? { width: `${containerSize.w}px`, height: `${containerSize.h}px` } : undefined}
          >
            {/* The render code above sets the size of the canvas */}
            <canvas ref={canvasRef} style={containerSize.w > 0 ? { width: `${containerSize.w}px`, height: `${containerSize.h}px` } : undefined} />

            {wordsShown && textItems.length > 0 && (
              <div
                className="pdf-text-layer"
                lang={sourceLang}
                style={stretch !== 1 ? { width: `${layer.w}px`, height: `${containerSize.h / stretch}px`, transform: `scale(${stretch})` } : undefined}
              >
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
