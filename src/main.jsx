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

// Polyfill Array.prototype.at for older desktop/mobile browsers (Windows 7 Chrome/Safari)
if (!Array.prototype.at) {
  Array.prototype.at = function (n) {
    n = Math.trunc(n) || 0
    if (n < 0) n += this.length
    if (n < 0 || n >= this.length) return undefined
    return this[n]
  }
}

// Polyfill Object.hasOwn
if (!Object.hasOwn) {
  Object.hasOwn = function (obj, prop) {
    return Object.prototype.hasOwnProperty.call(obj, prop)
  }
}

// Polyfill globalThis
if (typeof globalThis === 'undefined') {
  (function () {
    if (typeof self !== 'undefined') { self.globalThis = self }
    else if (typeof window !== 'undefined') { window.globalThis = window }
    else if (typeof global !== 'undefined') { global.globalThis = global }
  })()
}

import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import interRegular from '@fontsource/inter/files/inter-latin-400-normal.woff2?url'
import interSemibold from '@fontsource/inter/files/inter-latin-600-normal.woff2?url'

// Start the two Inter weights used on the first screen (body and headings) as
// soon as the page loads. Other weights and Literata download when first used.
const preloadFont = (href) => {
  const link = document.createElement('link')
  link.rel = 'preload'
  link.as = 'font'
  link.type = 'font/woff2'
  link.crossOrigin = 'anonymous'
  link.href = href
  document.head.appendChild(link)
}
preloadFont(interRegular)
preloadFont(interSemibold)

// The keyboard makes the page shorter. Keep the field that is being typed in on screen.
window.addEventListener('resize', () => {
  const field = document.activeElement
  if (field?.matches('input, textarea')) field.scrollIntoView({ block: 'nearest' })
})

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
