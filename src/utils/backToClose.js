import { useEffect, useRef } from 'react'

// Phones have a back button. It should close what is open (a popup, a dialog, a book)
// before it leaves the site. Each open thing gets one step in the browser history.
//
// `open` lists what is open, newest last. `steps` is how many steps history holds for us;
// it is kept in history.state, so it survives a reload. settle() makes the two agree.
const open = []
const stepsNow = () => window.history.state?.leselampeOpen || 0
let steps = stepsNow()
let goingBack = false
let planned = false

function settle() {
  planned = false
  if (goingBack) return // popstate calls again
  if (steps > open.length) {
    goingBack = true
    window.history.go(open.length - steps)
  } else {
    while (steps < open.length) {
      steps += 1
      window.history.pushState({ ...window.history.state, leselampeOpen: steps }, '')
    }
  }
}

// Wait until React is done: closing the menu and opening a dialog is then no change at all
function plan() {
  if (planned) return
  planned = true
  setTimeout(settle, 0)
}

window.addEventListener('popstate', () => {
  steps = stepsNow()
  if (goingBack) goingBack = false
  else open.splice(steps).reverse().forEach(item => item.close())
  plan() // also undoes "forward", which has nothing to open again
})

// After a reload nothing is open, but the old steps are still there
if (steps > 0) {
  if (document.readyState === 'complete') plan()
  else window.addEventListener('load', plan, { once: true })
}

export function useBackToClose(isOpen, onClose) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!isOpen) return
    const item = { close: () => closeRef.current() }
    open.push(item)
    plan()
    return () => {
      const at = open.indexOf(item)
      if (at >= 0) open.splice(at, 1)
      plan()
    }
  }, [isOpen])
}
