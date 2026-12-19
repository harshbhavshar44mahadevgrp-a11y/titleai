/** @type {import('next').NextConfig} */
// Type errors now fail the build (the default). The old `eslint` key was removed in Next 16.

// ── Database safety checks: they run before every build and every `npm run dev` ──
// A failed build on Vercel is not deployed — the previous working site stays live — so stopping
// here is what keeps a wrong setting from ever reaching users.
const url = process.env.NEXT_PUBLIC_SUPABASE_URL || ''

// The first Supabase project is retired. Nothing may connect to it again, whatever a stale
// setting on Vercel or in an old .env file says.
const RETIRED = ['uenkifwpzqqxrcwmbjkr']
if (RETIRED.some(ref => url.includes(ref)))
    throw new Error('NEXT_PUBLIC_SUPABASE_URL points at a RETIRED Supabase project. Set it to the current project (see DEPLOY.md).')

// On Vercel every setting must be present: the code has no fallback database.
if (process.env.VERCEL) {
    const missing = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'ANTHROPIC_API_KEY'].filter(k => !process.env[k])
    if (missing.length)
        throw new Error('Missing Vercel environment variable(s): ' + missing.join(', ') + '. Add them in Vercel → Settings → Environment Variables (see DEPLOY.md), then redeploy.')
}

const nextConfig = {}
module.exports = nextConfig
