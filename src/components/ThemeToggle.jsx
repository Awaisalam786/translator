import React, { useState } from 'react'
import { Moon, Sun } from 'lucide-react'

export const THEME_KEY = 'leselampe_theme'

// Light is the default. Only the exact value "dark" turns the dark theme on;
// anything else (including values an older build stored) means light.
export function readTheme() {
  try { return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light' } catch { return 'light' }
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light')
}

// Moon in light mode, sun in dark mode. index.html sets the saved theme before the first paint.
export default function ThemeToggle() {
  const [theme, setTheme] = useState(() => (document.documentElement.dataset.theme === 'dark' ? 'dark' : readTheme()))
  const dark = theme === 'dark'

  function toggle() {
    const next = dark ? 'light' : 'dark'
    applyTheme(next)
    try { localStorage.setItem(THEME_KEY, next) } catch { /* private mode: the choice lasts until reload */ }
    setTheme(next)
  }

  const Icon = dark ? Sun : Moon
  return (
    <button
      type="button"
      className="icon-btn theme-toggle"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      aria-pressed={dark}
      onClick={toggle}
    >
      <Icon size={22} aria-hidden="true" />
    </button>
  )
}
