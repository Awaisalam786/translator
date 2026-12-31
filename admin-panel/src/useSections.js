import { useEffect, useRef, useState } from 'react'

// The open section lives in the address (#payments), so it survives a reload.
// Back: closes what is open, then goes to the first section, then leaves the panel.
export function useSections(ids) {
  const home = ids[0]
  const fromUrl = () => {
    const id = window.location.hash.slice(1)
    return ids.includes(id) ? id : home
  }

  const [section, setSection] = useState(fromUrl)
  const [overlay, setOverlay] = useState(null)
  const openRef = useRef(null) // the overlay on screen, readable from late answers
  const nextRef = useRef(null) // section to open once the overlay's history step is gone
  const closingRef = useRef(false)
  const countRef = useRef(0)

  const show = (value) => {
    openRef.current = value
    setOverlay(value)
  }

  const goTo = (id) => {
    const now = fromUrl()
    const base = window.location.pathname + window.location.search
    if (id === now) {
      window.scrollTo(0, 0)
      return
    }
    if (id === home && window.history.state?.fromHome) {
      window.history.back() // the listener below does the rest
      return
    }
    if (id === home) window.history.replaceState(null, '', base)
    else if (now === home) window.history.pushState({ fromHome: true }, '', `#${id}`)
    else window.history.replaceState(window.history.state, '', `#${id}`)
    setSection(id)
    window.scrollTo(0, 0)
  }

  useEffect(() => {
    // A reload with something open leaves its step behind
    if (window.history.state?.overlay) window.history.back()

    const onPop = () => {
      closingRef.current = false
      const hadOverlay = Boolean(openRef.current)
      show(null)
      setSection(fromUrl())
      const next = nextRef.current
      nextRef.current = null
      if (next) goTo(next)
      else if (!hadOverlay) window.scrollTo(0, 0)
    }
    // Chrome may close a dialog itself on a second Back or Escape, without asking first
    const onClose = (e) => { if (e.target.isConnected && e.target.tagName === 'DIALOG') closeOverlay() }
    const onKey = (e) => { if (e.key === 'Escape' && openRef.current?.type === 'more') closeOverlay() }
    window.addEventListener('popstate', onPop)
    document.addEventListener('close', onClose, true)
    document.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('popstate', onPop)
      document.removeEventListener('close', onClose, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [])

  const openOverlay = (value) => {
    if (openRef.current) return
    window.history.pushState({ ...window.history.state, overlay: true }, '')
    show({ ...value, id: ++countRef.current })
  }

  // Changes the overlay only if it is still the one on screen
  const updateOverlay = (id, change) => {
    if (openRef.current?.id === id) show({ ...openRef.current, ...change })
  }

  const closeOverlay = (id) => {
    if (!openRef.current || closingRef.current) return
    if (id !== undefined && openRef.current.id !== id) return
    if (window.history.state?.overlay) {
      closingRef.current = true
      window.history.back()
    } else {
      show(null)
    }
  }

  const openSection = (id) => {
    if (openRef.current) {
      nextRef.current = id
      closeOverlay()
    } else {
      goTo(id)
    }
  }

  return { section, openSection, overlay, openOverlay, updateOverlay, closeOverlay }
}
