import React from 'react'

// The green glass library lamp. Colours come from the .brand rules in ui.css.
export default function Brand({ as: Tag = 'span', className = '', suffix = '' }) {
  return (
    <Tag className={`brand ${className}`}>
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path className="light" d="M7 13h18l5 15H2z" />
        <path className="stem" d="M16 13v14M10 28h12" fill="none" strokeWidth="2.4" strokeLinecap="round" />
        <path className="shade" d="M3 14C3 7.5 8 4 16 4s13 3.5 13 10z" />
      </svg>
      <span>Leselampe{suffix && ` ${suffix}`}</span>
    </Tag>
  )
}
