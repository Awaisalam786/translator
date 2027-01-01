import React, { useContext } from 'react'
import { BarChart3, BookOpen, Home, Languages, Layers, Library, Settings } from 'lucide-react'
import Brand from './Brand'
import { AccessContext } from './StudentAuthGate'
import ThemeToggle from './ThemeToggle'

// One list for the side bar (wide screens) and the bottom bar (phones)
const ITEMS = [
  { id: 'home', icon: Home, short: 'Home', long: 'Dashboard' },
  { id: 'library', icon: Library, short: 'Library', long: 'My Library' },
  { id: 'reader', icon: BookOpen, short: 'Reader', long: 'Reading' },
  { id: 'words', icon: Languages, short: 'Words', long: 'Vocabulary' },
  { id: 'cards', icon: Layers, short: 'Cards', long: 'Flashcards' },
  { id: 'stats', icon: BarChart3, short: 'Stats', long: 'Statistics' }
]

export function Sidebar({ page, onGo }) {
  const { trialDaysLeft, isPremium } = useContext(AccessContext)
  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <Brand />
        <ThemeToggle />
      </div>
      <nav aria-label="Main">
        {[...ITEMS, { id: 'settings', icon: Settings, long: 'Settings' }].map(({ id, icon: Icon, long }) => (
          <button key={id} type="button" className="nav-item" aria-current={page === id ? 'page' : undefined} onClick={() => onGo(id)}>
            <Icon size={22} aria-hidden="true" />
            <span>{long}</span>
          </button>
        ))}
      </nav>
      {trialDaysLeft > 0 && !isPremium && (
        <p className="sidebar-foot">Free trial: {trialDaysLeft} {trialDaysLeft === 1 ? 'day' : 'days'} left</p>
      )}
    </aside>
  )
}

export function TopBar({ page, onGo }) {
  return (
    <header className="topbar">
      <Brand />
      <div className="topbar-actions">
      <ThemeToggle />
      <button type="button" className="icon-btn" aria-label="Settings" title="Settings" aria-current={page === 'settings' ? 'page' : undefined} onClick={() => onGo('settings')}>
        <Settings size={22} aria-hidden="true" />
      </button>
      </div>
    </header>
  )
}

export function BottomNav({ page, onGo }) {
  return (
    <nav className="bottomnav" aria-label="Main">
      {ITEMS.map(({ id, icon: Icon, short }) => (
        <button key={id} type="button" aria-current={page === id ? 'page' : undefined} onClick={() => onGo(id)}>
          <span className="bottomnav-icon"><Icon size={20} aria-hidden="true" /></span>
          <span>{short}</span>
        </button>
      ))}
    </nav>
  )
}
