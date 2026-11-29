import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  || import.meta.env.VITE_SUPABASE_ANON_KEY

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseKey)
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null

let guestSessionPromise

async function ensureGuestName(user) {
  const metadata = user.user_metadata ?? {}
  const firstName = 'Guest'
  const lastName = 'User'
  if (metadata.first_name === firstName && metadata.last_name === lastName) return user

  const { data, error } = await supabase.auth.updateUser({
    data: { ...metadata, first_name: firstName, last_name: lastName },
  })
  if (error) throw error
  return data.user
}

export async function createGuestSession() {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.signInAnonymously({
    options: { data: { first_name: 'Guest', last_name: 'User' } },
  })
  if (error) throw error
  return ensureGuestName(data.user)
}

export function getOrCreateGuestSession() {
  if (!supabase) throw new Error('Supabase is not configured.')
  if (!guestSessionPromise) {
    guestSessionPromise = (async () => {
      const { data, error } = await supabase.auth.getSession()
      if (error) throw error
      if (data.session) {
        return data.session.user.is_anonymous
          ? ensureGuestName(data.session.user)
          : data.session.user
      }
      return createGuestSession()
    })().catch((error) => {
      guestSessionPromise = undefined
      throw error
    })
  }
  return guestSessionPromise
}
