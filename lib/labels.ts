// Display names shared by every page. The verdict CODES ('CLEAR' …) are what the database stores;
// the labels are the report's own wording.
export const CASE_LABELS: Record<string, string> = {
    builder_purchase: 'Builder purchase',
    resale: 'Resale',
    bt: 'Balance transfer',
    seller_bt: 'Seller balance transfer',
    lap: 'Loan against property',
}

export type Tone = 'ok' | 'caution' | 'stop'
export const VERDICTS: Record<string, { label: string; short: string; tone: Tone }> = {
    'CLEAR': { label: 'Clear and marketable title', short: 'Clear', tone: 'ok' },
    'CLEAR SUBJECT TO': { label: 'Clear title, subject to conditions', short: 'Subject to conditions', tone: 'caution' },
    'NOT CLEAR': { label: 'Not certified — insufficient documentation', short: 'Not certified', tone: 'stop' },
    'PENDING': { label: 'Not certified — insufficient documentation', short: 'Not certified', tone: 'stop' },
}
export const verdictOf = (code: string) => VERDICTS[code] || VERDICTS['PENDING']

// 09 Feb 2026 — one date format everywhere.
export const fmtDate = (iso: string) => {
    const d = new Date(iso)
    return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}
