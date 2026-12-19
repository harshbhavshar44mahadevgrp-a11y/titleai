// Each environment names its OWN Supabase project, so development never touches live data:
//   development (npm run dev, this PC)  -> .env.local
//   production  (Vercel)                -> Vercel → Settings → Environment Variables → Production
// There is deliberately no fallback value: a missing variable must fail loudly ("URL and API key
// are required") rather than silently send one environment's users into the other's database.
// The publishable key is a PUBLIC client key (safe in the browser; data is protected by RLS).
export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || ''
export const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''

// A post-login destination must be a path on THIS site — never "//evil.com" or "/\evil.com",
// which browsers treat as another host (open-redirect).
export function safeNext(next: string | null | undefined, fallback = '/upload'): string {
    const n = String(next || '')
    return n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/\\') ? n : fallback
}
