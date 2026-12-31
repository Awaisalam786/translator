import React from 'react'
import { Check } from 'lucide-react'
import Modal from './Modal'

// The colours are in ui.css
export const THEMES = [
  { id: 'light', name: 'Light', description: 'White page, best in daylight' },
  { id: 'sepia', name: 'Sepia', description: 'Warm paper, softer on the eyes' },
  { id: 'dark', name: 'Dark', description: 'Grey page, for the evening' },
  { id: 'forest', name: 'Forest', description: 'Dark green, for the night' }
]

export default function ThemeSettingsModal({ currentTheme = 'light', onSelectTheme, onClose }) {
  return (
    <Modal title="Theme" onClose={onClose}>
      <div className="themes" role="radiogroup" aria-label="Theme">
        {THEMES.map((theme) => (
          <label key={theme.id} className="theme-choice">
            <input
              type="radio" name="theme" className="visually-hidden"
              checked={currentTheme === theme.id}
              onChange={() => onSelectTheme(theme.id)}
            />
            {/* data-theme gives the sample that theme's own colours */}
            <span className="theme-sample book-text" data-theme={theme.id} aria-hidden="true">Ein <mark>Buch</mark></span>
            <span className="theme-name">
              <strong>{theme.name}</strong>
              <span className="soft small">{theme.description}</span>
            </span>
            {currentTheme === theme.id && <Check size={20} aria-hidden="true" />}
          </label>
        ))}
      </div>
    </Modal>
  )
}
