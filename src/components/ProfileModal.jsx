import React, { useState, useEffect } from 'react'
import { createClient } from '@supabase/supabase-js'
import { CheckCircle2 } from 'lucide-react'
import Modal from './Modal'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://ppyaxlytlrjtqdpbtjnk.supabase.co'
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_xfT7EODlWKoMGeJTt7GMHA_qNvN3el-'
const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

export default function ProfileModal({ userProfile, onSaveProfile, onClose }) {
  const [fullName, setFullName] = useState(userProfile?.full_name || '')
  const [phoneNumber, setPhoneNumber] = useState(userProfile?.phone_number || '')
  const [userEmail, setUserEmail] = useState(userProfile?.email || '')
  const [saving, setSaving] = useState(false)
  const [savedSuccess, setSavedSuccess] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')

  // Fetch live profile row from public.profiles on mount
  useEffect(() => {
    async function loadLatestProfile() {
      try {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          setUserEmail(user.email || '')
          const { data: prof } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single()

          if (prof) {
            console.log('[ProfileModal] Live profile loaded for user_id:', user.id, '| full_name:', prof.full_name, '| phone_number:', prof.phone_number)
            if (prof.full_name !== undefined && prof.full_name !== null) setFullName(prof.full_name)
            if (prof.phone_number !== undefined && prof.phone_number !== null) setPhoneNumber(prof.phone_number)
          }
        }
      } catch (e) {
        console.warn('[ProfileModal] Error fetching live profile:', e)
      }
    }
    loadLatestProfile()
  }, [])

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    setErrorMsg('')
    setSavedSuccess(false)

    try {
      const ok = await onSaveProfile({
        full_name: fullName.trim(),
        phone_number: phoneNumber.trim()
      })
      if (ok) {
        setSavedSuccess(true)
        setTimeout(() => {
          onClose()
        }, 1200)
      } else {
        setErrorMsg('Your profile was not saved. Check your internet and try again.')
      }
    } catch (err) {
      setErrorMsg(err.message || 'Your profile was not saved. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Profile" onClose={onClose}>
      <form className="form" onSubmit={handleSave}>
        <p className="soft">{userEmail || userProfile?.email}</p>

        <div className="field">
          <label htmlFor="profile-name">Full name</label>
          <input id="profile-name" className="input" type="text" required autoComplete="name" autoCapitalize="words" spellCheck={false} enterKeyHint="next" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>

        <div className="field">
          <label htmlFor="profile-phone">Mobile number <span className="hint">(optional)</span></label>
          <input id="profile-phone" className="input" type="tel" autoComplete="tel" enterKeyHint="done" placeholder="0300 1234567" value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
        </div>

        {errorMsg && <p className="notice notice-error" role="alert">{errorMsg}</p>}
        {savedSuccess && <p className="notice notice-ok" role="status"><CheckCircle2 size={20} aria-hidden="true" /><span>Profile saved</span></p>}

        <button type="submit" className="btn btn-primary btn-block" disabled={saving}>{saving ? 'Saving…' : 'Save profile'}</button>
      </form>
    </Modal>
  )
}
