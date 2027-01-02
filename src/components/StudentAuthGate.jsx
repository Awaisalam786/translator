import React, { createContext, useState, useEffect, useRef } from 'react'
import { Loader2 } from 'lucide-react'
import { fetchPaymentSettings, fetchTrialEnabled } from '../services/licenseService'
import { supabase, authReturn, googleSignInEnabled } from '../services/announcementService'
import { SignInScreen, NewPasswordScreen, PaymentScreen } from './AuthScreens'


// Never show a number that is missing or still the example from the setup: money would go astray
const EXAMPLE_NUMBER = '03001234567'
const isRealNumber = (number) => {
  const digits = String(number || '').replace(/\D/g, '')
  return digits !== '' && digits !== EXAMPLE_NUMBER
}
const canBePaid = (settings) =>
  Boolean(settings) && isRealNumber(settings.jazzcashNumber) && isRealNumber(settings.easypaisaNumber) && settings.fee > 0

// For the trial line in the library
export const AccessContext = createContext({ trialDaysLeft: 0, isPremium: false })

export default function StudentAuthGate({ children }) {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)
  // Set when someone arrives from the reset link in their email
  const [choosingPassword, setChoosingPassword] = useState(() => window.location.hash.includes('type=recovery'))
  const [authMode, setAuthMode] = useState('login') // 'login' | 'signup' | 'forgot'

  // Form Inputs
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [signupFullName, setSignupFullName] = useState('')
  const [signupPhone, setSignupPhone] = useState('')
  const [formSent, setFormSent] = useState(false) // keeps the form on screen while it is being checked
  const [errorMsg, setErrorMsg] = useState(() => (authReturn.error ? 'Google sign-in did not finish. Try again, or use your email and password.' : ''))
  const [successMsg, setSuccessMsg] = useState('')
  const [googleBusy, setGoogleBusy] = useState(false)

  // Access State
  const [trialDaysLeft, setTrialDaysLeft] = useState(3)
  const [hasActiveAccess, setHasActiveAccess] = useState(false)
  const [isPremiumUser, setIsPremiumUser] = useState(false)
  const [checkingAccess, setCheckingAccess] = useState(true)
  const [userProfile, setUserProfile] = useState(null)

  // Payment Proof Form
  const [phone, setPhone] = useState('')
  const [trxId, setTrxId] = useState('')
  const [provider, setProvider] = useState('JazzCash')
  const [submittingPayment, setSubmittingPayment] = useState(false)
  const [paymentSubmitted, setPaymentSubmitted] = useState(false)

  const [paymentError, setPaymentError] = useState('')
  const [paymentSettings, setPaymentSettings] = useState(undefined) // undefined while loading, null when unusable

  // The numbers are needed only once the trial is over
  const trialOver = Boolean(session) && !checkingAccess && !hasActiveAccess
  useEffect(() => {
    if (!trialOver) return
    let current = true
    fetchPaymentSettings().catch(() => null).then(found => {
      if (current) setPaymentSettings(canBePaid(found) ? found : null)
    })
    return () => { current = false }
  }, [trialOver])

  // Save Profile (Full Name & Phone Number) to public.profiles
  const handleSaveProfile = async ({ full_name, phone_number }) => {
    if (!session?.user) return false
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name, phone_number })
        .eq('id', session.user.id)

      if (!error) {
        console.log('[Profile] Saved full_name and phone_number for user_id:', session.user.id)
        setUserProfile(prev => ({ ...prev, full_name, phone_number }))
        return true
      }
      console.error('[AuthGate] Error updating profile:', error)
    } catch (e) {
      console.error('[AuthGate] handleSaveProfile exception:', e)
    }
    return false
  }

  // Save Full Name to public.profiles
  const handleSaveName = async (newName) => {
    if (!session?.user) return false
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ full_name: newName })
        .eq('id', session.user.id)

      if (!error) {
        setUserProfile(prev => ({ ...prev, full_name: newName }))
        return true
      }
      console.error('[AuthGate] Error updating full_name:', error)
    } catch (e) {
      console.error('[AuthGate] handleSaveName exception:', e)
    }
    return false
  }

  // After the return from Google, remove the token or error from the address bar
  // (a reset-password link is left alone: the recovery screen still needs it)
  const cleanAuthUrl = () => {
    const { hash, search, pathname } = window.location
    if (hash.includes('type=recovery')) return
    const dirty = /access_token=|refresh_token=|provider_token=|error=|error_description=/.test(hash)
      || /[?&](code|error|error_code|error_description)=/.test(search)
    // Supabase leaves a lone "#" behind after it reads the hash
    if (dirty || window.location.href.endsWith('#')) window.history.replaceState(null, '', pathname)
  }

  useEffect(() => {
    if (authReturn.error) cleanAuthUrl()
    // Someone who leaves Google with the back button must not stay on "Opening Google…"
    const reset = (e) => { if (e.persisted) setGoogleBusy(false) }
    window.addEventListener('pageshow', reset)
    // Check initial auth session
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
      if (session?.user) {
        if (authReturn.hasSession) cleanAuthUrl()
        verifyUserTrialAndAccess(session.user)
      } else {
        setLoading(false)
        setCheckingAccess(false)
      }
    })

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') setChoosingPassword(true)
      if (event === 'SIGNED_IN' && session) cleanAuthUrl()
      setSession(session)
      if (session?.user) {
        verifyUserTrialAndAccess(session.user)
      } else {
        verifiedUserIdRef.current = null
        setHasActiveAccess(false)
        setUserProfile(null)
        setLoading(false)
        setCheckingAccess(false)
      }
    })

    return () => { subscription.unsubscribe(); window.removeEventListener('pageshow', reset) }
  }, [])

  // Verify 3-Day Trial & License Status
  // Supabase reports SIGNED_IN again each time the tab gets focus. For the same user,
  // check quietly: the loading screen would close the book they are reading.
  const verifiedUserIdRef = useRef(null)
  const verifyUserTrialAndAccess = async (user) => {
    if (verifiedUserIdRef.current !== user.id) setCheckingAccess(true)
    verifiedUserIdRef.current = user.id
    console.log('[AuthGate] Verifying trial & access for User ID:', user.id, 'Email:', user.email)
    try {
      // 1. Fetch Profile for trial_started_at & full_name
      const { data: profile } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .single()

      if (profile) {
        setUserProfile(profile)
      }

      const trialStart = profile?.trial_started_at ? new Date(profile.trial_started_at) : new Date()
      const now = new Date()
      const diffTime = now.getTime() - trialStart.getTime()
      const diffDays = diffTime / (1000 * 3600 * 24)

      const trialEnabled = await fetchTrialEnabled()
      const remaining = trialEnabled ? Math.min(3, Math.max(0, Math.ceil(3 - diffDays))) : 0
      setTrialDaysLeft(remaining)
      console.log('[AuthGate] Trial Started At:', profile?.trial_started_at, '| Days Elapsed:', diffDays.toFixed(2), '| Remaining:', remaining)

      // 2. Check for active license linked to this user_id
      const { data: userLicenses, error: licErr } = await supabase
        .from('licenses')
        .select('*')
        .eq('user_id', user.id)
        .eq('status', 'Active')

      if (licErr) {
        console.error('[AuthGate] License query error:', licErr)
      }

      console.log('[AuthGate] Licenses found for user_id:', userLicenses)

      // Filter valid non-expired licenses
      const validLicense = userLicenses?.find(lic => {
        if (!lic.expires_at) return true
        return new Date(lic.expires_at) > now
      })

      const hasLicense = Boolean(validLicense)
      setIsPremiumUser(hasLicense)
      console.log('[AuthGate] Has Valid Active License?:', hasLicense, '| Valid License Object:', validLicense)

      // Access granted if within 3-day trial OR has active license
      if (!trialEnabled || diffDays <= 3 || hasLicense) {
        console.log('[AuthGate] ✅ ACCESS GRANTED!')
        setHasActiveAccess(true)
      } else {
        console.warn('[AuthGate] ❌ ACCESS BLOCKED (Trial Expired & No Active License found for user_id)')
        setHasActiveAccess(false)
      }
    } catch (e) {
      console.warn('[AuthGate] Fallback to open access:', e)
      setHasActiveAccess(true)
    } finally {
      setLoading(false)
      setCheckingAccess(false)
    }
  }

  // Handle Login
  const handleLogin = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setSuccessMsg('')
    setFormSent(true)
    setLoading(true)

    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setErrorMsg(error.message)
      setLoading(false)
    }
  }

  // Handle Sign Up
  const handleSignUp = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setSuccessMsg('')
    setFormSent(true)
    setLoading(true)

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: signupFullName.trim(),
          phone_number: signupPhone.trim()
        }
      }
    })

    if (error) {
      setErrorMsg(error.message)
      setLoading(false)
    } else {
      if (data?.user) {
        console.log('[Signup] Saved full_name and phone_number for user_id:', data.user.id, '| Full Name:', signupFullName.trim(), '| Phone:', signupPhone.trim())
        try {
          await supabase.from('profiles').upsert([{
            id: data.user.id,
            email: data.user.email,
            full_name: signupFullName.trim(),
            phone_number: signupPhone.trim(),
            trial_started_at: new Date().toISOString()
          }])
        } catch (err) {
          console.warn('[Signup] Profile upsert warning:', err)
        }
      }
      setSuccessMsg(data?.session
        ? 'Account created. Your 3 free days have started.'
        : 'Account created. Open the link we sent to your email, then sign in.')
      setLoading(false)
    }
  }

  // Handle Google OAuth Sign In. On success the browser leaves for Google, so the busy state stays on.
  const handleGoogleSignIn = async () => {
    if (googleBusy) return
    setErrorMsg('')
    setSuccessMsg('')
    setGoogleBusy(true)
    try {
      if (await googleSignInEnabled() === false) throw new Error('Unsupported provider: provider is not enabled')
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: { prompt: 'select_account' }
        }
      })
      if (error) throw error
    } catch (e) {
      const text = String(e?.message || '')
      setErrorMsg(/not enabled|unsupported provider/i.test(text)
        ? 'Google sign-in is not available yet. Use your email and password.'
        : /fetch|network/i.test(text)
          ? 'No connection. Check your internet and try again.'
          : 'Google sign-in could not start. Try again, or use your email and password.')
      setGoogleBusy(false)
    }
  }

  // Handle Password Reset
  const handleForgot = async (e) => {
    e.preventDefault()
    setErrorMsg('')
    setSuccessMsg('')

    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
    if (error) {
      setErrorMsg(error.message)
    } else {
      setSuccessMsg('We sent a reset link to your email. If you cannot find it, look in the spam folder.')
    }
  }

  // Save the new password after a reset link. Returns '' when saved, or what went wrong.
  const handleNewPassword = async (newPassword) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword })
    if (error) return error.message
    setChoosingPassword(false)
    return ''
  }

  // Submit Payment Proof
  const handlePaymentSubmit = async (e) => {
    e.preventDefault()
    if (!phone || !trxId || !session?.user || !paymentSettings) return
    setSubmittingPayment(true)
    setPaymentError('')

    try {
      const newPayment = {
        id: `trx_${Date.now()}`,
        user_id: session.user.id,
        phone,
        trx_id: trxId,
        provider,
        amount: paymentSettings.fee,
        status: 'Pending',
        date: new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
      }

      const { error } = await supabase.from('payments').insert([newPayment])
      if (error) {
        console.error('[Payment] Submit error:', error)
        setPaymentError(error.code === '23505'
          ? 'This transaction ID was already submitted. If you sent it yourself, wait for the check. If not, compare it with the message from JazzCash or EasyPaisa.'
          : 'Your payment details were not sent. Check your internet and try again.')
      } else {
        setPaymentSubmitted(true)
      }
    } catch (e) {
      console.error('[Payment] Submit error:', e)
      setPaymentError('Your payment details were not sent. Check your internet and try again.')
    } finally {
      setSubmittingPayment(false)
    }
  }

  // Handle Sign Out
  const handleSignOut = async () => {
    console.log('[SignOut] button clicked, initiating Supabase auth sign-out...')
    setLoading(true)
    try {
      const { error } = await supabase.auth.signOut()
      if (error) {
        console.error('[SignOut] Error signing out from Supabase:', error.message)
      } else {
        console.log('[SignOut] supabase.auth.signOut() completed successfully')
      }
    } catch (err) {
      console.error('[SignOut] Unexpected sign-out exception:', err)
    } finally {
      setSession(null)
      setHasActiveAccess(false)
      setCheckingAccess(false)
      setLoading(false)
      console.log('[SignOut] Auth state reset. Reloading app state...')
      window.location.reload()
    }
  }

  const changeMode = (mode) => {
    setAuthMode(mode)
    setErrorMsg('')
    setSuccessMsg('')
  }

  if (checkingAccess || (loading && (session || !formSent))) {
    return (
      <div className="centered" role="status">
        <Loader2 size={28} className="spin" aria-hidden="true" />
        <span>Loading Leselampe…</span>
      </div>
    )
  }

  if (!session) {
    return (
      <SignInScreen
        mode={authMode}
        onModeChange={changeMode}
        busy={loading}
        errorMsg={errorMsg}
        successMsg={successMsg}
        email={email} setEmail={setEmail}
        password={password} setPassword={setPassword}
        fullName={signupFullName} setFullName={setSignupFullName}
        phone={signupPhone} setPhone={setSignupPhone}
        onGoogle={handleGoogleSignIn}
        googleBusy={googleBusy}
        onSubmit={{ login: handleLogin, signup: handleSignUp, forgot: handleForgot }[authMode]}
      />
    )
  }

  if (choosingPassword) return <NewPasswordScreen onSave={handleNewPassword} onCancel={() => setChoosingPassword(false)} />

  if (!hasActiveAccess) {
    return (
      <PaymentScreen
        settings={paymentSettings}
        submitted={paymentSubmitted}
        submitting={submittingPayment}
        errorMsg={paymentError}
        provider={provider} setProvider={setProvider}
        phone={phone} setPhone={setPhone}
        trxId={trxId} setTrxId={setTrxId}
        onSubmit={handlePaymentSubmit}
        onSignOut={handleSignOut}
      />
    )
  }

  return (
    <AccessContext.Provider value={{ trialDaysLeft, isPremium: isPremiumUser }}>
      {React.isValidElement(children)
        ? React.cloneElement(children, { onSignOut: handleSignOut, userProfile, onSaveProfile: handleSaveProfile, onSaveName: handleSaveName, isPremium: isPremiumUser, trialDaysLeft })
        : children}
    </AccessContext.Provider>
  )
}
