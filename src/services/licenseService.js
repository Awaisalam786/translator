import { supabase } from './announcementService'

// Where students send the fee. The admin edits this under Settings.
// Returns null when it cannot be read: showing a made-up number would send money astray.
export async function fetchPaymentSettings() {
  const { data, error } = await supabase.from('settings').select('*').order('id').limit(1).maybeSingle()
  if (error || !data) return null
  return {
    jazzcashNumber: data.jazz_cash_number,
    jazzcashTitle: data.jazz_cash_title,
    easypaisaNumber: data.easy_paisa_number,
    easypaisaTitle: data.easy_paisa_title,
    fee: Number(data.subscription_fee)
  }
}

// Whether the admin has turned the 3-day trial on. Off by default, and off when it cannot be read.
export async function fetchTrialEnabled() {
  try {
    const { data, error } = await supabase.from('settings').select('*').order('id').limit(1).maybeSingle()
    return !error && data?.trial_enabled === true
  } catch {
    return false
  }
}
