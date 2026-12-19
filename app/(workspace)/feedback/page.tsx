"use client"
import { useState } from 'react'
import Link from 'next/link'
import { Star, Check } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import AppShell from '@/components/AppShell'

const ACCURACY_OPTIONS = [
    { id: 'perfect', label: 'Yes, the report was accurate' },
    { id: 'slow', label: 'Yes, but it was slow' },
    { id: 'errors', label: 'No, I found errors' },
]
const RATING_LABELS = ['', 'Very poor', 'Poor', 'Average', 'Good', 'Excellent']

export default function FeedbackPage() {
    const [rating, setRating] = useState(0)
    const [hover, setHover] = useState(0)
    const [accuracy, setAccuracy] = useState('')
    const [suggestion, setSuggestion] = useState('')
    const [email, setEmail] = useState('')
    const [submitting, setSubmitting] = useState(false)
    const [done, setDone] = useState(false)
    const [error, setError] = useState('')

    const submit = async () => {
        if (!rating) return
        setSubmitting(true); setError('')
        const { data: { user } } = await supabase.auth.getUser()
        const accuracyText = ACCURACY_OPTIONS.find(a => a.id === accuracy)?.label || ''
        const { error } = await supabase.from('feedback').insert({
            user_id: user?.id || null,
            user_email: email || user?.email || '',
            type: 'quick_feedback',
            message: `Accuracy: ${accuracyText}\n\nSuggestion: ${suggestion}`,
            rating,
        })
        setSubmitting(false)
        if (error) { setError('Your feedback could not be sent. Please try again.'); return }
        setDone(true)
    }

    if (done) return (
        <AppShell title="Feedback" width="max-w-[760px]">
            <div className="card flex flex-col items-center px-6 py-16 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-seal text-on-seal"><Check size={20} strokeWidth={2} /></span>
                <h2 className="mt-5 text-[17px] leading-6 font-medium text-ink">Thank you</h2>
                <p className="mt-1.5 max-w-[40ch] text-[14px] leading-[22px] text-ink-2">Your feedback has been recorded and will be read by the team.</p>
                <Link href="/upload" className="btn btn-secondary mt-6">Back to new report</Link>
            </div>
        </AppShell>
    )

    const shown = hover || rating
    return (
        <AppShell title="Feedback" subtitle="Tell us what worked and what did not. It takes under a minute." width="max-w-[760px]">
            <div className="card divide-y divide-line">
                <fieldset className="p-6">
                    <legend className="section-title">How would you rate TitleMatrix overall?</legend>
                    <div className="mt-4 flex items-center gap-4">
                        <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
                            {[1, 2, 3, 4, 5].map(n => (
                                <button key={n} type="button" onClick={() => setRating(n)} onMouseEnter={() => setHover(n)} aria-label={n + ' of 5'} aria-pressed={rating === n}
                                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg transition-colors duration-150 hover:bg-raised">
                                    <Star size={20} strokeWidth={1.5} className={n <= shown ? 'fill-bar-caution text-bar-caution' : 'text-ink-3'} />
                                </button>
                            ))}
                        </div>
                        {shown > 0 && <span className="text-[14px] leading-5 text-ink-2">{RATING_LABELS[shown]}</span>}
                    </div>
                </fieldset>

                <fieldset className="p-6">
                    <legend className="section-title">Was your report accurate?</legend>
                    <div className="mt-4 flex flex-col gap-2">
                        {ACCURACY_OPTIONS.map(opt => (
                            <label key={opt.id} className={`flex cursor-pointer items-center gap-3 rounded-[10px] border px-4 py-3 text-[14px] leading-5 transition-colors duration-150 ${accuracy === opt.id ? 'border-seal bg-seal-soft text-ink' : 'border-line-strong bg-sheet text-ink-2 hover:bg-raised'}`}>
                                <input type="radio" name="accuracy" className="sr-only" checked={accuracy === opt.id} onChange={() => setAccuracy(opt.id)} />
                                <span className={`flex h-4 w-4 flex-none items-center justify-center rounded-full border ${accuracy === opt.id ? 'border-seal' : 'border-line-strong'}`}>
                                    {accuracy === opt.id && <span className="h-2 w-2 rounded-full bg-seal" />}
                                </span>
                                {opt.label}
                            </label>
                        ))}
                    </div>
                </fieldset>

                <div className="p-6">
                    <label className="section-title block" htmlFor="suggestion">What is one thing we should improve?</label>
                    <textarea id="suggestion" className="field mt-4" rows={4} value={suggestion} onChange={e => setSuggestion(e.target.value)} placeholder="A wrong figure, a missing section, something slow or confusing" />
                    <label className="label mt-5" htmlFor="fb-email">Email for a reply <span className="font-normal text-ink-3">(optional)</span></label>
                    <input id="fb-email" type="email" className="field" value={email} onChange={e => setEmail(e.target.value)} placeholder="Defaults to your account email" />
                </div>

                <div className="flex items-center justify-between gap-4 p-6">
                    <span className="text-[13px] leading-5 text-ink-3">{rating ? '' : 'Choose a rating to send'}</span>
                    <button className="btn btn-accent" onClick={submit} disabled={!rating || submitting}>{submitting ? 'Sending' : 'Send feedback'}</button>
                </div>
            </div>
            {error && <div className="note note-stop mt-4">{error}</div>}
        </AppShell>
    )
}
