// Money: what a report is sold for, and what it costs to generate. One place, used by the price
// list, the Billing page and the server (which records each report's AI cost as it is produced).

// ── what customers pay: per report, by volume ──────────────────────────────────────────
export const TIERS = [
    { name: 'Starter', range: '1 – 100', price: 999, saving: '', includes: 'All five case types · print or save as PDF · email support' },
    { name: 'Professional', range: '101 – 200', price: 899, saving: '10% less', includes: 'Everything in Starter · priority support · report history' },
    { name: 'Enterprise', range: '201 – 500', price: 799, saving: '20% less', includes: 'Everything in Professional · dedicated support · custom letterhead' },
    { name: 'High enterprise', range: '501 – 999', price: 699, saving: '30% less', includes: 'Everything in Enterprise · dedicated manager · priority API access' },
]
export const FREE_REPORTS = 1     // every account's first report

// The price list as the database holds it (admins edit it); TIERS above is the fallback used
// until it loads, and the seed of the price_tiers table.
export interface Tier { name: string; range: string; price: number; includes: string }

// The per-report rate of a plan, by its name; the first tier's rate when there is no plan (or an
// unknown name) — that is what the next report would cost.
export function rateFor(planName: string | null | undefined, tiers: Tier[] = TIERS): number {
    const p = String(planName || '').trim().toLowerCase()
    return (tiers.find(t => t.name.toLowerCase() === p) || tiers[0] || TIERS[0]).price
}

// "9% less" against the first tier's price, or '' for the first tier itself.
export const savingOf = (t: Tier, tiers: Tier[]) => {
    const base = tiers[0]?.price || 0
    const pct = base ? Math.round((1 - t.price / base) * 100) : 0
    return pct > 0 ? pct + '% less' : ''
}

// The models an admin may give a customer (per role). null/'' = the server default.
export const MODEL_OPTIONS = [
    { id: 'claude-opus-5-5', label: 'Opus 5.5', note: 'most capable · dearest' },
    { id: 'claude-sonnet-5-5', label: 'Sonnet 5.5', note: 'balanced · half the price of Opus' },
    { id: 'claude-haiku-5-5', label: 'Haiku 5.5', note: 'fastest · cheapest' },
]
export const isModelOption = (id: unknown): id is string => MODEL_OPTIONS.some(m => m.id === id)

// ── what a report costs us: AI tokens ──────────────────────────────────────────────────
// Rupees per US dollar. The AI provider bills in dollars; set NEXT_PUBLIC_USD_INR to the rate on
// your card statement to keep the rupee figures exact.
export const USD_INR = Number(process.env.NEXT_PUBLIC_USD_INR) || 95

// US dollars per million tokens (Anthropic list prices, checked 2026-12-19):
// fresh input · output · cache write (5-minute) · cache read.
const RATES: { match: RegExp; input: number; output: number; write: number; read: number }[] = [
    { match: /opus-5-5/, input: 4, output: 20, write: 5, read: 0.20 },
    { match: /sonnet-5-5/, input: 2, output: 10, write: 2.5, read: 0.10 },
    { match: /opus/, input: 5, output: 25, write: 6.25, read: 0.50 },       // Opus 5 / 4.x (a fallback model)
    { match: /sonnet-5/, input: 2, output: 10, write: 2.5, read: 0.20 },
    { match: /sonnet/, input: 3, output: 15, write: 3.75, read: 0.30 },
    { match: /haiku-5-5/, input: 0.1, output: 0.5, write: 0.125, read: 0.01 },
    { match: /haiku/, input: 1, output: 5, write: 1.25, read: 0.10 },
]
const DEAREST = RATES[0]

// The cost of ONE model reply, from the usage block the API returns with it. `model` is the model
// that actually answered (it can differ from the one asked when a fallback steps in).
export function replyUsd(model: string, u: { input_tokens?: number; output_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number }): number {
    const r = RATES.find(x => x.match.test(model || '')) || DEAREST
    return ((u.input_tokens || 0) * r.input + (u.output_tokens || 0) * r.output
        + (u.cache_creation_input_tokens || 0) * r.write + (u.cache_read_input_tokens || 0) * r.read) / 1e6
}

// The cost of a stored report version. Versions saved since 2026-12-19 carry the exact figure
// (`usd`, summed reply by reply). Older ones only carry token totals without the model, so they
// are priced as if the dearest model read everything: an upper estimate, never an understatement.
export interface StoredUsage { input?: number; output?: number; cached?: number; calls?: number; usd?: number }
export function versionUsd(usage: StoredUsage | null | undefined): { usd: number; estimated: boolean } {
    if (!usage) return { usd: 0, estimated: true }
    if (typeof usage.usd === 'number' && usage.usd > 0) return { usd: usage.usd, estimated: false }
    const cached = usage.cached || 0, fresh = Math.max(0, (usage.input || 0) - cached)
    return { usd: (fresh * DEAREST.input + cached * DEAREST.read + (usage.output || 0) * DEAREST.output) / 1e6, estimated: true }
}

// ₹1,49,000 — Indian digit grouping. Whole rupees by default; pass 2 for paise.
export const inr = (n: number, digits = 0) =>
    (n < 0 ? '−' : '') + '₹' + Math.abs(n).toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits })
