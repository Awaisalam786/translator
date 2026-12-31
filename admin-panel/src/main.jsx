import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './admin.css'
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

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
