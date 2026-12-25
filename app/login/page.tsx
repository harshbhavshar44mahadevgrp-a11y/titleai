"use client"
import { Suspense, useState } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { supabase } from '@/lib/supabase'
import { safeNext } from '@/lib/supabaseConfig'
import Logo from '@/components/Logo'

// Sign in and sign up are the same step with Google: the first sign-in creates the account.
export default function LoginPage() {
    return <Suspense><Login /></Suspense>
}

function Login() {
    const q = useSearchParams()
    const isSignup = q.get('signup') === '1'
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState(q.get('error') ? 'Google sign-in did not complete. Please try again.' : '')

    const signIn = async () => {
        setBusy(true); setError('')
        const next = safeNext(q.get('next'))
        const { error } = await supabase.auth.signInWithOAuth({
            provider: 'google',
            options: {
                redirectTo: window.location.origin + '/auth/callback?next=' + encodeURIComponent(next),
                queryParams: { prompt: 'select_account' },
            },
        })
        if (error) { setError(error.message); setBusy(false) }
    }

    return (
        <main className="flex min-h-screen flex-col bg-paper">
            <header className="mx-auto flex h-20 w-full max-w-7xl items-center justify-between px-6 lg:px-8">
                <Link href="/" aria-label="TitleMatrix home"><Logo /></Link>
                <Link href="/" className="meta uppercase tracking-[0.2em] hover:text-ink transition-colors">← Back to home</Link>
            </header>

            <div className="flex flex-1 items-center justify-center px-6 pb-24">
                <div className="rise w-full max-w-[460px] card px-8 py-10 md:px-10">
                    <div className="eyebrow mb-5">{isSignup ? 'Get started' : 'Welcome back'}</div>
                    <h1 className="display text-[44px]">{isSignup ? 'Create your account' : 'Sign in'}</h1>
                    <p className="mt-3 text-[15px] leading-[22px] text-ink-2">
                        {isSignup ? 'Use your Google account. Reports are prepaid: our team adds them to your account.' : 'Use the Google account you signed up with.'}
                    </p>

                    <button onClick={signIn} disabled={busy} className="btn btn-secondary btn-lg mt-8 w-full !bg-white">
                        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                            <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                            <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                            <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                            <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                        </svg>
                        {busy ? 'Redirecting to Google' : 'Continue with Google'}
                    </button>

                    {error && <div className="note note-stop mt-4">{error}</div>}

                    <p className="mt-8 border-t border-line pt-6 text-[13px] leading-5 text-ink-3">
                        {isSignup
                            ? <>Already have an account? <Link href="/login" className="text-ink-2 underline underline-offset-4 decoration-line-strong hover:text-ink">Sign in</Link></>
                            : <>New here? Continuing with Google creates your account. Reports are prepaid. <Link href="/plans" className="text-ink-2 underline underline-offset-4 decoration-line-strong hover:text-ink">See plans</Link></>}
                    </p>
                </div>
            </div>
        </main>
    )
}
