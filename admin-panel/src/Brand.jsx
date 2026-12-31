import React from 'react'

// The reading lamp. Colours come from the .brand rules in ui.css.
export default function Brand({ as: Tag = 'span', className = '', suffix = '' }) {
  return (
    <Tag className={`brand ${className}`}>
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path className="shade" d="M9 4h14l5 12H4z" />
        <path className="stem" d="M15 16h2v8h-2z" />
        <rect className="stem" x="9" y="24" width="14" height="3" rx="1.5" />
        <circle className="stem" cx="16" cy="16.5" r="2.2" />
      </svg>
      <span>Leselampe{suffix && ` ${suffix}`}</span>
    </Tag>
  )
}
