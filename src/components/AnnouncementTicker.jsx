import React, { useState, useEffect, useContext } from 'react'
import { ExternalLink, X } from 'lucide-react'
import {
  fetchActiveAnnouncement,
  subscribeToAnnouncementRealtime,
  parseSpeedToDuration,
  isAnnouncementDismissed,
  dismissAnnouncement
} from '../services/announcementService'
import { AccessContext } from './StudentAuthGate'
import { readableOn } from '../utils/contrast'

// Closing hides this message only. A new text shows the line again.
const versionOf = (a) => `${a.text}|${a.linkUrl}`

export default function AnnouncementTicker({ isReaderView = false }) {
  const { isPremium } = useContext(AccessContext)
  const [announcement, setAnnouncement] = useState(null)
  const [closed, setClosed] = useState('')

  useEffect(() => {
    fetchActiveAnnouncement().then(data => data && setAnnouncement(data))
    // Changes made in the admin panel appear without a refresh
    return subscribeToAnnouncementRealtime(data => data && setAnnouncement(data))
  }, [])

  if (!announcement?.enabled) return null
  // Subscribers see it in the library only; everyone else sees it everywhere
  if (isPremium && isReaderView) return null

  const version = versionOf(announcement)
  if (closed === version || isAnnouncementDismissed(announcement.id, version)) return null

  const close = () => {
    dismissAnnouncement(announcement.id, version)
    setClosed(version)
  }

  const duration = announcement.speedDuration || parseSpeedToDuration(announcement.speed)
  const Tag = announcement.linkUrl ? 'a' : 'span'
  const link = announcement.linkUrl ? { href: announcement.linkUrl, target: '_blank', rel: 'noopener noreferrer' } : {}

  return (
    <div
      role="region"
      aria-label="Announcement"
      className={`ticker ${announcement.pauseOnHover ? 'ticker-pauses' : ''}`}
      style={{
        // Chosen in the admin panel
        '--ticker-bg': announcement.backgroundColor,
        '--ticker-ink': readableOn(announcement.backgroundColor, announcement.textColor),
        '--ticker-size': announcement.fontSize,
        '--ticker-weight': announcement.fontWeight,
        '--ticker-time': duration,
        '--ticker-loop': announcement.loop ? 'infinite' : 1
      }}
    >
      <div className="ticker-window">
        {/* The key restarts the movement when the speed changes */}
        <Tag key={`${duration}_${version}`} className="ticker-text" {...link}>
          {announcement.showIcon && announcement.icon && <span aria-hidden="true">{announcement.icon}</span>}
          <span>{announcement.text}</span>
          {announcement.linkUrl && <ExternalLink size={14} aria-hidden="true" />}
        </Tag>
      </div>
      <button type="button" className="ticker-close" onClick={close} aria-label="Close announcement">
        <X size={18} aria-hidden="true" />
      </button>
    </div>
  )
}
