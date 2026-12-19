import { createBrowserClient } from '@supabase/ssr'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabaseConfig'

// Browser client. The session lives in cookies (not localStorage) so the server — the proxy, the
// API routes — can verify who is calling. Sign-in uses the OAuth 2.0 authorization-code flow with
// PKCE.
export const supabase = createBrowserClient(SUPABASE_URL, SUPABASE_ANON_KEY)
