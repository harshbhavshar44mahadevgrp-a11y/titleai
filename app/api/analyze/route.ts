// TITLEMATRIXAI FINAL v6 — PERFECT REPORT ENGINE
// Based on proven v5.3 + EC Pre-Screen + DocType Support
// 300 is this plan's hard ceiling — 800 was tried and the deploy was rejected at the
// "Deploying outputs" stage even though the build itself passed. So the pipeline has to FIT in
// 300s rather than ask for more: see the compact fact-sweep below, which is what a 14-file job
// was overrunning on.
export const maxDuration = 300
export const dynamic = 'force-dynamic'
import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { createClient } from '@supabase/supabase-js'
import { serverSupabase, quotaError } from '@/lib/supabaseServer'
import { replyUsd, isModelOption } from '@/lib/costing'
import {
    type ECRow, type Charge, type LC, runLC, buildLC, applyRelease, parseVerdict, parseJSON,
    mergeByKey, mergeECRows, sameLender, sortEntries, dateKey, normNo, subjectUnit, aboutAnotherUnit, flagUnknownNondh, parseChecks, esc, safeHtml, dropPlaceholderDocs, parseAlerts, unverifiedNumbers, applyNumberChecks, cleanText, mergeEntries, encumbranceStatus, applyReview, reportBlockers,
} from '@/lib/titleLogic'
import { type ReportData, isBankType, buildBody, buildDocument, parseLists, certificateHtml, certificateBank, numbered, splitNames, houseDates, questionList, unanswered, ecSearchText, autoRef, formatFor, isFormatId, FORMATS, type FormatId } from '@/lib/reportFormat'
import { CASE_LABELS } from '@/lib/labels'

const AI = new Anthropic()

// ── MODELS ──
// READ_MODEL reads the page pictures (EC, Revenue Record, deeds). WRITE_MODEL analyses and writes.
// Both can be changed per environment without a code change (e.g. TITLE_READ_MODEL=claude-opus-5-5).
const READ_MODEL = process.env.TITLE_READ_MODEL || 'claude-sonnet-5-5'
const WRITE_MODEL = process.env.TITLE_WRITE_MODEL || 'claude-sonnet-5-5'
// A request holding any SCANNED page (no text layer). Opus misreads fewer names and digits on faded,
// rotated Gujarati scans but costs twice as much, so it is a choice: TITLE_SCAN_MODEL=claude-opus-5-5
// for everyone, or per customer on the admin page.
const SCAN_MODEL = process.env.TITLE_SCAN_MODEL || 'claude-sonnet-5-5'
// A batch in which EVERY page carries its own text is first read by this cheaper model, and its
// numbers are then checked in code against that text. The READ model looks up any number that is not
// in the text, and reads the batch again only if one is still in doubt. Set TITLE_DIGITAL_MODEL=off to read such pages with the READ model only.
const DIGITAL_MODEL = process.env.TITLE_DIGITAL_MODEL || 'claude-haiku-5-5'
// The sections that only arrange facts already in the case file (documents, flow of title, document
// lists) are written by this cheaper model first and checked in code; the WRITE model writes any that
// fails. TITLE_LIGHT_MODEL=off, or a write model chosen for the customer, sends all to the WRITE model.
const LIGHT_MODEL = process.env.TITLE_LIGHT_MODEL || 'claude-haiku-5-5'
// Models before the 5 family take temperature and do no thinking unless asked.
const LEGACY_MODEL = /claude-3|claude-(sonnet|opus|haiku)-4-[0-6]/
// Thinking is on by default on the current models and counts toward max_tokens, so every request
// gets this much room on top of what its reply needs — otherwise a long reply would be cut short.
const THINK_ROOM = 12000
type Effort = 'low' | 'medium' | 'high'
// Sonnet writes its parts of the report without thinking first: thinking was over a third of a report's
// cost. The analysis still reasons in its text before its verdict. One setting for ALL of them, because
// a request with the other setting cannot read the cached case file and pays for it in full again.
const WRITE_THINKING = process.env.TITLE_WRITE_THINKING === 'on'
// One place for every model request. `max_tokens` here means "room for the REPLY".
// `shared`: a block that several requests of one report send IDENTICALLY (the case file). It goes
// first and is marked for the prompt cache, so the second and later requests pay 5% for it instead
// of full price. Anything that differs between requests (instructions, the tail) comes after it.
// `quick`: copying or arranging known facts needs no reasoning first, so the model answers straight
// away (Sonnet 5.5 calls that "between_tools", Haiku 5.5 "disabled"; other models keep thinking).
// `onFirst` fires when the reply starts — from then on the cached block can be read by other requests.
async function ask(p: { model: string; max_tokens: number; effort?: Effort; quick?: boolean; room?: number; shared?: string; system?: string; messages: any[]; onFirst?: () => void }): Promise<any> {
    try {
        if (LEGACY_MODEL.test(p.model))
            return await AI.messages.create({ model: p.model, max_tokens: p.max_tokens, temperature: 0, system: [p.shared, p.system].filter(Boolean).join('\n\n') || undefined, messages: p.messages } as any)
        const system = p.shared
            ? [{ type: 'text', text: p.shared, cache_control: { type: 'ephemeral' } }, ...(p.system ? [{ type: 'text', text: p.system }] : [])]
            : p.system
        const quick = p.shared && !/haiku/.test(p.model) ? !WRITE_THINKING : p.quick
        // Streamed, because a request with a large max_tokens can outlast a plain HTTP response.
        // `fallbacks`: if the model's safety filter declines a request, a sibling model answers it
        // instead of the whole report failing.
        const stream: any = (AI as any).beta.messages.stream({
            model: p.model, max_tokens: p.max_tokens + (p.room || THINK_ROOM), output_config: { effort: p.effort || 'medium' },
            betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
            ...(quick && /(sonnet|haiku)-5-5/.test(p.model) ? { thinking: { type: /haiku/.test(p.model) ? 'disabled' : 'between_tools' } } : {}),
            system, messages: p.messages,
        })
        if (p.onFirst) stream.on('streamEvent', p.onFirst)
        const m: any = await stream.finalMessage()
        if (m?.stop_reason === 'refusal') throw new Error('The AI model declined to process this content.')
        return m
    } finally { p.onFirst?.() }
}
const DB = (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY)
    ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY)
    : null

// The deterministic logic — lender detection, the mortgage/release lifecycle, verdict parsing,
// JSON recovery, entry merging/sorting, the subject-unit filter and HTML escaping — lives in
// lib/titleLogic.ts so it can be checked without calling the model (node lib/titleLogic.check.mjs).
// raw_type / match_conf on an EC row are the two fields master spec §4.7 requires alongside the
// classified type: the text exactly as printed, and how the classification was reached.
interface ECMeta { ec_app_number: string; ec_date: string; ec_from: string; ec_to: string }

// ================================================================
// CANONICAL BILINGUAL DOCUMENT-TYPE TAXONOMY (master spec §8)
// ================================================================
// Single source of truth for Agent-1 style document-type matching. The classifier may output
// ONLY a type from this list; a term that matches nothing here must be flagged, never silently
// mapped to the nearest-sounding entry.
const TAXONOMY = `Sale Deed / વેચાણ દસ્તાવેજ | Absolute Sale Deed / સંપૂર્ણ વેચાણખત | Conveyance Deed / હસ્તાંતરણ દસ્તાવેજ | Gift Deed / બક્ષિસખત | Release Deed / મુક્તિખત | Relinquishment Deed / હક ત્યાગખત | Partition Deed / ભાગલા દસ્તાવેજ | Family Settlement Deed / કુટુંબ સમાધાન દસ્તાવેજ | Exchange Deed / અદલાબદલી દસ્તાવેજ | Mortgage Deed / ગીરો દસ્તાવેજ | Simple Mortgage / સાદો ગીરો દસ્તાવેજ | Equitable Mortgage / સમન્યાયી ગીરો | Mortgage Release Deed / ગીરો મુક્તિખત | Reconveyance Deed / પુનઃ હસ્તાંતરણ દસ્તાવેજ | Lease Deed / ભાડાપટ્ટા દસ્તાવેજ | Leave & License / ઉપયોગ પરવાનગી કરાર | Rent Agreement / ભાડા કરાર | Development Agreement / વિકાસ કરાર | JDA / સંયુક્ત વિકાસ કરાર | Agreement to Sell / વેચાણ કરાર | Banakhat / બનાખત | POA / મુખત્યારનામું | GPA / સામાન્ય મુખત્યારનામું | SPA / વિશેષ મુખત્યારનામું | Revocation of POA / મુખત્યારનામું રદ કરવાનું દસ્તાવેજ | Will / વસિયતનામું | Probate / વસિયત પ્રમાણપત્ર | Succession Certificate / વારસાઈ પ્રમાણપત્ર | Legal Heir Certificate / વારસદાર પ્રમાણપત્ર | Affidavit / સોગંદનામું | Declaration Deed / જાહેરનામું | Indemnity Bond / વળતર બાંહેધરી | Rectification Deed / સુધારા દસ્તાવેજ | Confirmation Deed / પુષ્ટિ દસ્તાવેજ | Cancellation Deed / રદબાતલ દસ્તાવેજ | Settlement Deed / સમાધાન દસ્તાવેજ | Trust Deed / ટ્રસ્ટ દસ્તાવેજ | Partnership Deed / ભાગીદારી દસ્તાવેજ | Deed of Admission / પ્રવેશ દસ્તાવેજ | Deed of Retirement / નિવૃત્તિ દસ્તાવેજ | Deed of Dissolution / વિસર્જન દસ્તાવેજ | Lis Pendens / લિસ પેન્ડન્સી`

// §4.6 — the ONLY permitted document-type match-confidence values. Anything else the model
// returns is honestly reported as UNIDENTIFIED rather than dressed up as a confident read.
// Returns '' when the classifier stated nothing — which is NOT the same as it saying the type is
// unidentifiable. Collapsing the two would flag every row as unidentifiable whenever the field is
// simply absent from the JSON.
const MATCH_TIERS = ['EXACT MATCH', 'SYNONYM MATCH', 'CONTEXTUAL MATCH', 'UNIDENTIFIED']
const normMatchConf = (c: string): string => {
    const u = String(c || '').toUpperCase().trim()
    return MATCH_TIERS.find(t => u.includes(t.split(' ')[0])) || ''
}

// §5 / §17.11 — "Paiki" is always rendered "out of" IN PROPERTY DESCRIPTIONS. Deliberately NOT
// applied to the Section 4 narrative, where the firm's gold-standard chain keeps the source
// wording ("14366 Sq. Mtrs. paiki 4788.66 Sq. Mtrs.") verbatim.
const paikiOut = (s: string) => String(s == null ? '' : s).replace(/\bpaiki\b/gi, 'out of')

// ================================================================
// EC TABLE HTML BUILDER
// ================================================================
function buildECTable(rows: ECRow[], lc: LC): string {
    if (!rows.length) return '<p style="color:#888;font-size:12px;">No EC entries found.</p>'
    // §8 — chronological, earliest to most recent (extraction order is page order, not date order).
    const ordered = [...rows].sort((a, b) => (dateKey(a.col5_date) || 99999999) - (dateKey(b.col5_date) || 99999999))
    let h = '<table class="ec-tbl"><tr><th>Sr.</th><th>Classified Type</th><th>Match Confidence</th><th>Deed No.</th><th>Date</th><th>Col 3 — Aapnar (Executing)</th><th>Col 4 — Lenar (Claimant)</th><th>Status</th></tr>'
    ordered.forEach((r, i) => {
        // Each row's role comes from the lifecycle engine by row number — never re-guessed here.
        const n = r.row_number
        const isRel = [...lc.released, ...lc.unmatched].some(x => x.r_row === n)
        const isAct = lc.active.some(x => x.m_row === n)
        const paid = lc.released.find(x => x.m_row === n)
        const cls = isAct ? 'ec-act' : (isRel || paid) ? 'ec-rel' : ''
        const st = isRel ? '✅ RELEASE — Charge released and extinguished.'
            : isAct ? '⚠ ACTIVE MORTGAGE — Subsisting as on date. No Release Deed found.'
                : paid ? '✅ MORTGAGE — Since discharged vide Deed No. ' + esc(paid.release_deed_no || '--') + ' dated ' + esc(paid.release_date || '--') + '.'
                    : '✅ TITLE DOCUMENT — No encumbrance.'
        // §4.5 failure protocol: an unmatched type is flagged honestly, never mapped to the
        // nearest-sounding taxonomy entry. §4.6: only the four permitted tiers may appear here.
        const stated = normMatchConf(r.match_conf || '')
        const unmatched = !r.col1_type || stated === 'UNIDENTIFIED'
        const ct = isRel ? 'Reconveyance / Mortgage Release Deed'
            : (isAct || paid) ? 'Mortgage Deed'
                : unmatched ? 'DOCUMENT TYPE NOT IDENTIFIABLE — REQUIRES MANUAL REVIEW'
                    : esc(r.col1_type)
        const conf = unmatched && !(isRel || isAct || paid) ? 'UNIDENTIFIED'
            : stated && stated !== 'UNIDENTIFIED' ? (stated + (stated === 'CONTEXTUAL MATCH' ? ' — judgment call, verify' : ''))
                : (isRel || isAct || paid) ? 'CONTEXTUAL MATCH — derived from the parties and EC column position (judgment call, verify)'
                    : 'NOT STATED BY CLASSIFIER — REQUIRES MANUAL REVIEW'
        h += '<tr><td>' + (i + 1) + '</td><td>' + ct + '</td><td>' + conf + '</td><td>' + esc(r.col6_deed_no || '--') + '</td><td>' + esc(r.col5_date || '--') + '</td><td>' + esc(r.col3_aapnar || '--') + '</td><td>' + esc(r.col4_lenar || '--') + '</td><td class="' + cls + '">' + st + '</td></tr>'
    })
    return h + '</table>'
}

// The EC result in the report's own words. "CLEAR" is kept for the overall status alone.
const EC_RESULT: Record<string, string> = { 'CLEAR': 'NIL registered encumbrance', 'CLEAR WITH PRIOR RELEASE': 'NIL subsisting registered encumbrance (earlier charges released)', 'ENCUMBERED': 'registered encumbrance subsisting' }
// The only two status lines of the EC section. "EC Result" is what the EC rows show; "Overall
// Encumbrance Status" counts every charge found in any document.
const encRows = (enc: { ecResult: string; overall: string; unreleased: string[] }) =>
    '<tr><td>D. EC Result</td><td>:</td><td><strong>' + esc(enc.ecResult) + '</strong></td></tr>' +
    '<tr><td>E. Overall Encumbrance Status</td><td>:</td><td><strong>' + esc(enc.overall) + '</strong>' +
    (enc.unreleased.length ? '<br>' + enc.unreleased.map((x, i) => (i + 1) + '. ' + esc(x)).join('<br>') : '') + '</td></tr>'
function buildLifecycleSection(lc: LC, enc: { ecResult: string; overall: string; unreleased: string[] }): string {
    const actRow = lc.active.length === 0 ? 'NIL' : lc.active.map(a => esc(a.lender) + ' — Mortgage Deed No. ' + esc(a.deed_no || 'not stated') + ' dated ' + esc(a.date || 'not stated') + ' — ACTIVE AND SUBSISTING.').join('<br>')
    const relRow = lc.released.length === 0 ? 'NIL' : lc.released.map(r => esc(r.lender) + ' — Mortgage Deed No. ' + esc(r.deed_no || 'not stated') + ' dated ' + esc(r.date || 'not stated') + ' — DISCHARGED vide Reconveyance / Release Deed No. ' + esc(r.release_deed_no || 'not stated') + ' dated ' + esc(r.release_date || 'not stated') + '. No subsisting charge remains.').join('<br>')
    // A release whose mortgage is not in this EC — normally a charge created before the search period.
    const umRow = lc.unmatched.length === 0 ? 'NIL' : lc.unmatched.map(r => esc(r.lender) + ' — Release Deed No. ' + esc(r.release_deed_no || 'not stated') + ' dated ' + esc(r.release_date || 'not stated') + ' — the corresponding Mortgage Deed does not appear in the EC search period.').join('<br>')
    return '<table class="mt"><tr><td>A. Active Mortgages</td><td>:</td><td>' + actRow + '</td></tr><tr><td>B. Released Mortgages</td><td>:</td><td>' + relRow + '</td></tr><tr><td>C. Unmatched Releases</td><td>:</td><td>' + umRow + '</td></tr>' + encRows(enc) + '</table>'
}

function parseMeta(t: string) { const b = t.match(/---META---\s*([\s\S]*?)---END META---/i)?.[1] || ''; const g = (k: string) => b.match(new RegExp('^' + k + ':\\s*(.+)$', 'mi'))?.[1]?.trim() || ''; return { applicant: g('APPLICANT'), applicantAddress: g('APPLICANT_ADDRESS'), coApplicant: g('CO_APPLICANT'), coApplicantAddress: g('CO_APPLICANT_ADDRESS'), mortgagor: g('MORTGAGOR'), mortgagorAddress: g('MORTGAGOR_ADDRESS'), mortgagorConstitution: g('MORTGAGOR_CONSTITUTION'), borrowerAddress: g('BORROWER_ADDRESS'), propertyDescription: g('PROPERTY_DESCRIPTION'), propertyBoundaries: g('PROPERTY_BOUNDARIES'), currentOwner: g('CURRENT_OWNER'), constitution: g('CONSTITUTION'), modeOfAcquisition: g('MODE_OF_ACQUISITION'), registrationDetails: g('REGISTRATION_DETAILS'), sellerType: g('SELLER_TYPE').toUpperCase(), areaTable: g('AREA_TABLE'), chargesOutsideEc: g('CHARGES_OUTSIDE_EC') } }

// Internal verdict CODES stay exactly as they were — the dashboard, reports list and the
// `reports.verdict` column all filter on 'CLEAR' / 'CLEAR SUBJECT TO' / 'NOT CLEAR' / 'PENDING'.
// The code is read from the analysis' dedicated FINAL_VERDICT line by parseVerdict (titleLogic).
// The master spec's wording is applied at RENDER time via VERDICT_LABEL.

// The verdict offers exactly two certifications. §1's Title Certification Rule supplies the
// third outcome — where ownership, continuity, encumbrance, revenue reconciliation and
// mortgageability are NOT all established, the report must not certify at all.
const VERDICT_LABEL: Record<string, string> = {
    'CLEAR': 'CLEAR AND MARKETABLE TITLE',
    'CLEAR SUBJECT TO': 'CLEAR TITLE SUBJECT TO CONDITIONS',
    'NOT CLEAR': 'INSUFFICIENT DOCUMENTATION FOR FINAL TITLE CERTIFICATION',
    'PENDING': 'INSUFFICIENT DOCUMENTATION FOR FINAL TITLE CERTIFICATION',
}

// §1 — "Never certify title continuity if documentary support is missing" and "certify title only
// when ownership, title continuity, encumbrances, revenue reconciliation and mortgageability are
// ALL established." A subsisting mortgage means encumbrances are NOT established, so a full
// clear-title certificate is refused HERE, in code — a prompt instruction alone can drift.
// The same holds when no EC was read at all: the encumbrance position is simply not verified.
// Revenue reconciliation is one of the five things §1 requires, so a CLEAR without any Revenue
// Record read is likewise conditional: the 7/12 / mutation extract must still be produced.
function gateVerdict(v: string, lc: LC, ecRead: boolean, revRead: boolean): string {
    if (v === 'CLEAR' && (lc.active.length > 0 || !ecRead || !revRead)) {
        console.log('VERDICT GATE: CLEAR downgraded to CLEAR SUBJECT TO — ' + (!ecRead ? 'no EC read' : lc.active.length > 0 ? lc.active.length + ' subsisting charge(s)' : 'no Revenue Record read'))
        return 'CLEAR SUBJECT TO'
    }
    return v
}

// House terminology, enforced in CODE (not just asked for in a prompt) so it can never drift:
//   • "registered under" — never "registered vide"
//   • "were entered" — never "have been entered"
// NOTE: "paiki" is deliberately NOT rewritten. The firm's gold-standard chain example keeps it
// verbatim ("14366 Sq. Mtrs. paiki 4788.66 Sq. Mtrs."), so the example — which is the authority
// on the house format — governs over the earlier paiki->"out of" instruction.
function normTerms(s: string): string {
    return String(s == null ? '' : s)
        .replace(/\bregistered\s+vide\b/gi, 'registered under')
        .replace(/\bhave\s+been\s+entered\b/gi, 'were entered')
}

// SUBJECT-UNIT FILTER — subjectUnitNo / aboutAnotherUnit live in lib/titleLogic.ts.
// A scheme holds many units and the revenue records carry a mutation entry for each sale of
// each one. Only the subject unit's own history (plus the land beneath the scheme) belongs in
// this report. Prompt rules alone were not enough, so the exclusion is done in code.

// ================================================================
// STEP 1 SYSTEM — PROVEN v5.3 EXTRACTION ENGINE
// ================================================================
const FIDELITY = "\n════════════════════════════════════════════════════════════════\nNUMBER, DATE AND NAME FIDELITY — THE HIGHEST PRIORITY RULE HERE\nA title report is relied on by a bank. One wrong digit in a registration number, a survey\nnumber, an area or a date invalidates the whole report. Accuracy of figures outranks fluency,\ncompleteness and style. If you must choose between a smooth sentence and an exact figure,\nchoose the exact figure every time.\n════════════════════════════════════════════════════════════════\n1. TRANSCRIBE, NEVER RECONSTRUCT. Read every number DIGIT BY DIGIT off the page and copy it\n   exactly. Do not round, do not tidy, do not re-space, do not drop or add a leading zero, do\n   not \"correct\" a figure that looks unusual. 4788.66 is not 4788.6. 138.09 is not 138.9.\n   210/001 is not 210/1. Keep every decimal place, slash, hyphen and stroke exactly as printed.\n2. GUJARATI DIGITS — convert every one to Arabic numerals, never leave them and never guess:\n   ૦=0  ૧=1  ૨=2  ૩=3  ૪=4  ૫=5  ૬=6  ૭=7  ૮=8  ૯=9\n   Devanagari too: ०=0 १=1 २=2 ३=3 ४=4 ५=5 ६=6 ७=7 ८=8 ९=9\n3. DATES ARE INDIAN ORDER — DAY FIRST, ALWAYS. A date printed 05/02/2026 is 5 February 2026,\n   NEVER 2 May 2026. Never reorder a date into month-first order, and never swap day and month\n   because one of them is 12 or less. Write dates as DD.MM.YYYY (or DD-MM-YYYY where that\n   format is already in use). Copy the year in full — never abbreviate 1995 to 95.\n4. NEVER INVENT OR COMPLETE A PARTIAL NUMBER. If a digit is smudged, cut off or unreadable, do\n   NOT guess it and do NOT fill it from a similar number elsewhere. Say the figure is not\n   legible instead. A missing number honestly flagged is recoverable; a wrong number is not.\n5. NAMES AND ALPHABETIC DETAIL — copy exactly as printed, in full, every initial and surname.\n   Do not normalise, modernise, anglicise or \"fix\" a spelling, and do not merge two spellings\n   of one name into one. Keep document/scheme/village/authority names verbatim, including any\n   quotation marks, abbreviations and punctuation the source uses.\n6. CARRY FIGURES FORWARD UNCHANGED. A number that reached you from an earlier stage is already\n   verified — reproduce it character for character. Never re-derive, re-compute, re-format or\n   \"improve\" it, and never substitute a similar-looking number from a different document.\n7. BEFORE YOU WRITE ANY FIGURE, RE-READ IT AT ITS SOURCE. Check each registration/document\n   number, mutation entry number, survey/block/final-plot number, area, and date against the\n   source one more time, character by character, then write it. Do this for every single figure.\n════════════════════════════════════════════════════════════════\n"

const S1 = `You are a Senior Gujarat Property Law Expert. Extract ALL raw facts from documents accurately.
${FIDELITY}

LANGUAGE RULE — ABSOLUTE, NO EXCEPTIONS:
Write EVERYTHING in formal English only. NEVER write any word, phrase, name, or text in Gujarati script anywhere in your output. If a document shows text in Gujarati (e.g. village name, owner name, land use, tenure, entry nature), write it in English transliteration or English translation only. Examples: 'Bin Kheti' not 'બિન ખેતી', 'Koba' not 'કોબા', 'Gandhinagar' not 'ગાંધીનગર'. This applies to every single field you extract — no Gujarati script whatsoever.

NEVER "AND OTHERS" — every person named individually.
APPLICANT = from AoS/Draft Sale Deed Buyer section ONLY. NEVER from stamp paper.
CURRENT OWNER = from latest submitted deed.

ADDRESSES — MANDATORY EXTRACTION (needed for Section 1 of the report):
Extract the FULL POSTAL ADDRESS of: (a) each Borrower/Applicant (proposed purchaser), (b) each
Co-Borrower/Co-Applicant, and (c) the Mortgagor. Take them from the address block of the
Draft Sale Deed / Agreement for Sale / Banakhat / Allotment Letter, or from any KYC or deed
recital that states the party's residential address. If an address genuinely does not appear in
any produced document, write exactly "NOT PROVIDED FOR VERIFICATION" — never invent one and
never substitute the property address for a party's residential address.
MORTGAGOR = the person who will create the mortgage. In a purchase case that is the
Applicant/Purchaser; in a LAP / Balance Transfer / Seller-BT case it is the existing owner of
the property. State who it is and why in one short line.

BOUNDARIES — SOURCE RULE: take the four boundaries from the LATEST provided deed. In a BUILDER
PURCHASE case take them instead from the Allotment Letter / Agreement for Sale / Draft Sale Deed
executed in favour of the proposed purchaser.

DOCUMENT-TYPE NAMING — use ONLY these canonical English names (bilingual reference):
${TAXONOMY}
Record the document's heading EXACTLY as printed as well. If a document's type matches nothing in
the list above, do NOT map it to the nearest-sounding entry — report it as
"DOCUMENT TYPE NOT IDENTIFIABLE — RAW TEXT: [exact printed text] — REQUIRES MANUAL REVIEW".
Disambiguation you must apply: Sale Deed vs Agreement to Sell/Banakhat (completed conveyance vs
promise of future sale); Gift vs Relinquishment vs Family Settlement (voluntary transfer without
consideration vs co-owner giving up own share vs multilateral family arrangement); Release vs
Reconveyance/Mortgage Release (generic release of a right vs restoration of title after the loan
is repaid — if a Mortgage Deed on the same survey number appears earlier, it is a Reconveyance);
Mortgage Deed vs Simple vs Equitable (use the generic name unless the text itself says Simple or
Equitable); POA vs GPA vs SPA (use GPA/SPA only when the text says General/Special); Partition vs
Family Settlement (one jointly-owned property vs broader or dispute-driven arrangement).
Where two remain equally plausible, choose the BROADER category and flag it for manual review —
never guess the subtype.

ABSOLUTE — THE LISTS BELOW ARE THINGS TO LOOK FOR, NOT THINGS TO REPORT:
The checklists that follow (and the document-type names above) tell you WHAT TO SEARCH THE PAGES
FOR. They are NOT a list of documents in this case. Write a line about an item ONLY if you can
actually see it on an uploaded page. If an item is not there, say NOTHING about it — do not write
"not found", "not available" or "not provided", because a later stage reads your output as the
list of what exists. Never let a checklist item become a fact.

LITIGATION / ENTITY / BUILDER SIGNALS — extract ONLY if actually visible on a page:
- Court case, stay order, injunction, attachment, acquisition, SARFAESI, DRT, NCLT proceeding,
  revenue appeal (RTS), mutation dispute, family dispute, partition suit, specific performance suit.
- Where an owner is a company/firm: CIN, director/authorised signatory, board resolution, charge,
  charge satisfaction, CERSAI, liquidation or strike-off status.
- Builder project: Development Agreement, RERA registration, development permission, commencement
  certificate, approved building plan, occupancy/completion certificate, BU permission, society
  registration, conveyance to society, share certificate.

EC COLUMN MAPPING — PERMANENT CRITICAL RULE:
LEFT COLUMN = Aapnar = SELLER/EXECUTOR = WHO GIVES THE DEED
RIGHT COLUMN = Lenar = BUYER/CLAIMANT = WHO TAKES THE DEED

EC RELEASE DETECTION — MOST CRITICAL:
IF BANK in LEFT COLUMN (Aapnar) = RELEASE DEED (bank releasing mortgage back)
IF BANK in RIGHT COLUMN (Lenar) = MORTGAGE DEED (bank receiving mortgage)
Gujarati: ga.fa./ga.mu.fa./ga.o.fa./giro mukeli/giro fer = Mortgage Release Deed

RULE 17 — MORTGAGE RELEASE:
Before marking mortgage ACTIVE — check ALL docs for:
Release Deed / Giro Mukeli / Reconveyance / NOC / Discharge
Bank in LEFT EC column = RELEASED — NEVER report as active

ALL 4 BOUNDARIES MANDATORY. Check every page including Gujarati "Khunt Charne Vigat".
EC RULE 4A: Count ALL entries. EVERY entry matters. NEVER miss second or subsequent entry. (This is for encumbrance verification only — EC is NOT used to build the chain.)
RULE 30 (REVISED): If a transaction's actual deed copy was not submitted but it is confirmed by Revenue Record (Mutation/FERFAR entry) — include it naturally in the chain using the Revenue Record details, NO flag as missing. Do NOT use EC entries for this purpose — only Revenue Record / Mutation entries may fill a chain link when the deed itself is absent.
MUTATION ENTRIES: NEVER in the property description — only in the chronological title chain narration.

20-25 YEAR TITLE HISTORY — MANDATORY DEEP SEARCH:
Do NOT limit extraction to only the EC search period (e.g., if EC covers 2011-2026, do not stop there).
ACTIVELY SEARCH every document for evidence of OLDER ownership history, including:
- Old Survey Numbers referenced in any deed (e.g. "allotted in lieu of Survey No. 59/2, 60, 61, 62")
- 7/12 (Satbara) / Village Form No. 7, 8-A, 12 extracts — these often show decades of mutation history
- FERFAR / Mutation Register / Gamnamuna No. 6 entries — extract EVERY entry visible, however old
- References inside any deed to "earlier owner", "ancestral property", "inherited from", "original allottee"
- Any NA Order, Conversion Order, or T.P. Scheme allotment document — these typically reference the ORIGINAL agricultural survey number and original landholder before the scheme was formed
- Partnership Deed clauses referencing how/when the firm acquired the land
- Any document mentioning "Old Tenure" / "Juni Sharat" / "Ganot" history

If a document references an OLDER survey number or an EARLIER transaction not shown in the EC period, EXTRACT IT — note the source document and approximate or exact date.
Goal: reconstruct title history covering AT LEAST 20-25 years (ideally 30 years) wherever the documents allow it, not merely the EC search window.
If genuinely no document references anything before the earliest EC entry, state that clearly — but only after confirming no such reference exists anywhere in the submitted documents.`

// ================================================================
// STEP 2 SYSTEMS — CASE SPECIFIC
// ================================================================
// §2 — every case type carries its own mandatory rules once selected. Kept as one compact block
// per type rather than a module system: same effect, nothing to maintain.
const CASE_SOP: Record<string, string> = {
    builder_purchase: 'Builder Purchase: verify the BUILDER\'s own title to the land, the Development Agreement/JDA, RERA registration, development permission, commencement certificate, approved plans, BU/Occupancy Certificate and the project mortgage (and whether the subject unit is released from it). Boundaries come from the Allotment Letter / Agreement for Sale / Draft Sale Deed in favour of the proposed purchaser. If the Builder\'s name does not appear in the revenue record, raise it as a MAJOR OBJECTION. Confirm the subject unit is traceable in the sanctioned plan / RERA / allotment records.',
    resale: 'Resale Purchase: verify the seller\'s acquisition deed and its registration, an unbroken chain to the seller, the mutation entry recording the seller\'s name, that any earlier mortgage stands discharged, society/association NOC and share certificate where applicable, and up-to-date tax/maintenance receipts.',
    bt: 'Balance Transfer: verify the existing lender\'s charge, the list of original title deeds held by that lender, the outstanding/foreclosure position, and confirm the existing charge will be released on takeover. The prior mortgage must be shown as subsisting until a Release/Reconveyance is produced.',
    seller_bt: 'Seller Balance Transfer: the seller\'s existing loan is being cleared out of the sale consideration. Verify the seller\'s lender, the subsisting charge, the tripartite arrangement, and require the Release/Reconveyance and return of original deeds as a pre-disbursement condition.',
    lap: 'LAP / Mortgage: the borrower is the existing owner. Verify the owner\'s title and possession, all subsisting charges, that the property is free of prior equitable mortgage, and its SARFAESI enforceability.',
    self_construction: 'Self-Construction: verify plot title, approved building plan, commencement permission, NA order, and stage-wise construction compliance. Report the property as land plus proposed construction.',
    composite: 'Composite Loan: treat plot acquisition and construction as two limbs — verify plot title AND construction approvals, and state both in the opinion.',
    plot_purchase: 'Plot Purchase: verify the NA/Conversion order, Final Plot / T.P. Scheme allotment, layout approval, fragmentation-act compliance, and that the plot is not agricultural or restricted-tenure land.',
    industrial: 'Industrial Property: verify GIDC/industrial allotment terms, lease conditions, transfer permission from the allotting authority, land-use compliance and pollution/environment consents.',
    commercial: 'Commercial Property: verify commercial land-use permission, BU permission for commercial use, and any occupancy or trade restrictions in the scheme documents.',
    agricultural: 'Agricultural Property: verify Old/New Tenure (Juni/Naa Sharat), Section 43 restrictions, agriculturist status of the purchaser, Fragmentation Act compliance, Ganot/tenancy entries and any Collector permission required for transfer. Flag every restriction expressly.',
    leasehold: 'Leasehold Property: verify the Lease Deed, unexpired lease term, lessor\'s consent to mortgage, transfer/assignment clauses, renewal terms and ground-rent position. State that the security is leasehold, not freehold.',
    govt_allotted: 'Government Allotted Property: verify the allotment/grant order, its conditions, lock-in or non-transfer period, premium payment, regularisation order and the allotting authority\'s permission to mortgage.',
    inherited: 'Inherited Property: verify the death certificate, Will/Probate/Succession or Legal Heir Certificate, the family tree, the legal-heir mutation entry, and that EVERY heir has joined the transaction. A missing heir is a CRITICAL defect.',
    gift: 'Gift Property: verify the registered Gift Deed, acceptance by the donee, the donor\'s competence and title, whether the gift is conditional or revocable, and the mutation entry recording it.',
}

function getS2(ct: string, part: 'meta' | 'analysis'): string {
    const base = `You are a Senior Gujarat Property Law Advocate with 30+ years of experience.
${FIDELITY}
Prepare a complete Legal Scrutiny Report for a ${ct.replace(/_/g, ' ').toUpperCase()} case.

CASE-SPECIFIC MANDATORY RULES FOR THIS CASE TYPE:
${CASE_SOP[ct] || 'Apply the general title-verification SOP. Identify the case type from the documents produced and apply the rules proper to it.'}

META BLOCK FORMAT:
---META---
APPLICANT: [PRIMARY proposed purchaser only — the FIRST named buyer from Draft/AoS Buyer section — NEVER from stamp paper. If two or more buyers are jointly named, put only the first one here and put the rest in CO_APPLICANT below — do not combine all names into this one field.]
APPLICANT_ADDRESS: [FULL postal address of the Applicant named above, taken from the address block of the Draft Sale Deed / Agreement for Sale / Banakhat / Allotment Letter or any deed recital stating it. If no produced document states it, write exactly "NOT PROVIDED FOR VERIFICATION". NEVER substitute the property address and NEVER invent one.]
CO_APPLICANT: [every OTHER named buyer besides the first, separated by " & " if more than one — e.g. if the AoS names two buyers jointly, the second buyer's full name goes here, NOT "N/A". Only write "Not Applicable" if there is genuinely a single named buyer with no joint applicant.]
CO_APPLICANT_ADDRESS: [FULL postal address of the Co-Applicant(s), same sourcing rule as APPLICANT_ADDRESS. "Not Applicable" if there is no co-applicant; "NOT PROVIDED FOR VERIFICATION" if there is one but no document states the address.]
MORTGAGOR: [the party who will CREATE the mortgage — in a purchase case (Builder Purchase / Resale / Plot Purchase) that is the Applicant/Purchaser; in LAP / Balance Transfer / Seller BT it is the existing owner of the property. Give the full name(s).]
MORTGAGOR_ADDRESS: [FULL postal address of the Mortgagor, same sourcing rule. "NOT PROVIDED FOR VERIFICATION" if no document states it.]
MORTGAGOR_CONSTITUTION: [constitution of the Mortgagor named above: Individual / Partnership Firm / Private Limited Company / LLP / Trust / HUF]
BORROWER_ADDRESS: [FULL postal address of the person named FORM_APPLICANT in the form data, who may be a different person from the purchaser. Same sourcing rule; never give one person's address as another's. "NOT PROVIDED FOR VERIFICATION" if no document states it.]
CURRENT_OWNER: [from latest deed — full name, and "a Partnership Firm"/"Pvt Ltd" etc if applicable. Two or more owners are numbered: "(1) [name] and (2) [name]". Names only: no address, no remarks]
CONSTITUTION: [This describes the BORROWER/APPLICANT(S) specifically — NOT the seller, NOT the developer, NOT the current owner. If the Applicant(s) are named natural persons (e.g. "Sunilkumar Rajendrabhai Patel"), Constitution = "Individual" — this applies even when there are two or more individual co-applicants. Only write "Partnership Firm" if the Applicant ITSELF is named as a firm (e.g. "M/s. XYZ, a Partnership Firm" is the actual buyer/borrower). Do not copy the seller's or developer's constitution here by mistake — check whose constitution this field is asking for every time.]
MODE_OF_ACQUISITION: [e.g. "Sale Deed" / "Registered Sale Deed" / "Allotment by Developer" — how Current Owner acquired the property]
REGISTRATION_DETAILS: [Document No. [X] | Dated: [DD-MM-YYYY] | SRO: [name] — of the deed by which Current Owner acquired title]
PROPERTY_DESCRIPTION: [MANDATORY EXACT PARAGRAPH FORMAT — a SINGLE compact paragraph carrying every area figure together. Fill every blank, do not paraphrase, do not shorten, do not split into sentences:
"All that piece and parcel of the immovable property being Flat/Unit/Shop/Plot/Sub Plot/Office/Tenement/Row-House No. [X] on [Nth] Floor having Carpet Area admeasuring [X] Sq. Mtrs., along with Balcony area admeasuring [X] Sq. Mtrs. and Wash area admeasuring [X] Sq. Mtrs. together with undivided proportionate share area admeasuring [X] Sq. Mtrs. in the scheme known as "[Scheme Name]" constructed over Non-Agricultural land bearing Final Plot No. [X] of T.P. Scheme No. [X] allotted in lieu of Revenue/Block/Survey/City Survey No. [X], situate lying and being at Mouje: [Village], Taluka: [Taluka], District [District]."
Keep only the unit word that actually applies (Flat / Unit / Shop / Plot / Sub Plot / Office / Tenement / Row-House; for a ground-level unit leave the floor out) — delete the others.
If any individual area component (Balcony/Wash/UPS) is not applicable or not found in documents, omit that specific clause naturally rather than leaving a blank.
WHERE THE DOCUMENTS GIVE CONFLICTING AREAS for the unit (see AREA_TABLE), do NOT pick or merge figures: leave the area clauses out of this paragraph and write in their place "Area and undivided land share: see the area table; to be confirmed from the registered conveyance [name it by number if known]".
IN THIS FIELD ONLY, write "out of" wherever the source says "paiki" — e.g. "Survey No. 288 Paiki" becomes "Survey No. 288 out of". (In the Section 4 narrative "paiki" is kept exactly as the source states it.)]
PROPERTY_BOUNDARIES: [East (Purva): | West (Pashchim): | North (Uttar): | South (Dakshin): — take them from the LATEST provided deed. In a BUILDER PURCHASE case take them from the Allotment Letter / Agreement for Sale / Draft Sale Deed executed in favour of the proposed purchaser instead. Check every document including annexures. All four are mandatory.]
SELLER_TYPE: [exactly one word — BUILDER if the party selling to the Proposed Purchaser is the builder / developer of the scheme; INDIVIDUAL if it is an owner who earlier bought the unit; UNKNOWN if the documents do not show a sale to the Proposed Purchaser.]
AREA_TABLE: [ONE line. Every document or record that states an area for the SUBJECT UNIT, in this exact form, entries separated by " ;; ":  source document or EC row or Mutation Entry, with its number, date and page | unit number, floor and block exactly as THAT source writes them | carpet area | built-up or super built-up area | undivided land share. Write "not stated" for a figure that source does not give. Copy the figures exactly, each with its complete unit (sq. m. / sq. yards) — do NOT reconcile, average or choose between them; where the source is cut off write "sq. (unit cut off in source)".]
CHARGES_OUTSIDE_EC: [ONE line. Every charge, loan or lender that appears in ANY document but is NOT a registered encumbrance in the EC — deposit of title deeds, a project loan, a lender named without explanation — entries separated by " ;; ":  lender (one spelling) — nature of the charge — the document that shows it, with page — then, as the LAST words of the entry, exactly NOT RELEASED or RELEASED. Write RELEASED only where a release deed, No Due Certificate or NOC of that lender was actually PRODUCED; otherwise NOT RELEASED. Write NONE if there is no such charge.]
---END META---

LANGUAGE RULE — ABSOLUTE, NO EXCEPTIONS:
Write EVERYTHING in formal English only. NEVER write any word, phrase, or text in Gujarati script anywhere in this report. Village names, owner names, land use terms, entry descriptions — everything must be in English only. Example: write 'Non-Agricultural (Bin Kheti)' not 'બિન ખેતી', write 'Koba' not 'કોબા'.

PERMANENT RULES — NEVER BREAK:
1. NEVER "and others" — every name individually always
2. Applicant = Buyer from Draft/AoS ONLY. Never from stamp paper.
3. ALL 4 boundaries mandatory — check every document including annexures
4. Section 2 (documents scrutinised) = chronological, earliest first | Section 4 (title chain) = oldest first with "Thereafter,"
5. Mortgage Release / Giro Mukeli / Bank in LEFT EC column = DISCHARGED — NEVER report as active
6. EC Applicant name = COMPLETELY IGNORE. The EC's LAST column is never extracted and never mentioned.
7. NEVER mention loan amount
8. Dukan = Shop in English
9. NEVER list mutation entries in Section 1 or Section 3 — they belong only in the Section 4 narration

NON-NEGOTIABLE PRINCIPLES (apply to everything you produce):
- Never assume facts. Never create facts. Never invent ownership, dates, survey numbers or legal events.
- Never certify title continuity where documentary support is missing. Never suppress an adverse finding.
- Keep these four apart and never blend them: VERIFIED FACTS (Section 4) | MISSING INFORMATION (the document lists) | LEGAL ISSUES (the alerts) | LEGAL CONCLUSIONS (Section 25).
- Confidence tiers, used exactly as named: MEDIUM CONFIDENCE = supported by a registered document AND a government record AND the EC AND the revenue record. LOW CONFIDENCE = supported by a single document only. NO CONFIDENCE = unsupported. There is no "HIGH" tier.
- TITLE CERTIFICATION RULE: certify an UNCONDITIONAL clear title ONLY when ownership, title continuity, encumbrance position, revenue reconciliation and mortgageability are ALL established. Where ownership and continuity are established but one of the others is still open, certify SUBJECT TO that condition. Where title itself cannot be certified (see THE THREE VERDICTS below), the report must state exactly: INSUFFICIENT DOCUMENTATION FOR FINAL TITLE CERTIFICATION.
- Revenue entries are CORROBORATIVE evidence, never conclusive proof of title. Revenue records are not mandatory for reconstruction where other produced documents establish the position; equally, a certified mutation entry does not require a matching deed, nor a deed a matching mutation entry.

MANDATORY TERMINOLOGY AND DRAFTING STANDARD (SOP — apply to EVERY sentence you write):
- "paiki": in the PROPERTY_DESCRIPTION field write "out of". Everywhere else — the Section 4 narrative — keep "paiki" EXACTLY as the source states it, e.g. "admeasuring 14366 Sq. Mtrs. paiki 4788.66 Sq. Mtrs." That is the firm's house wording in the narrative; do not translate or drop it there.
- Use "registered under" — NEVER "registered vide". e.g. "registered under Sr. No. 4521".
- Keep the phrase "unto and in favour of" exactly as-is.
- Use "were entered" — NEVER "have been entered".
- Keep units (Sq. Mtrs. / Hectares / Acres) EXACTLY as given in the documents — never convert.
- Third person, formal legal drafting language throughout.
- PRESERVE EVERY FACTUAL DETAIL EXACTLY: never alter dates, names, survey numbers, measurements, registration numbers, mutation numbers, authority names or project names. You may only improve grammar, structure and readability — never a fact.
- Standard transition phrases to use: "From the available revenue records and documents produced before me, it transpires that...", "Thereafter,...", "Subsequently,...", "Further, it transpires that...", "Upon verification of the available records,..."
- Write PROPERTY HISTORY, not document history. Never write a separate paragraph per uploaded document ("Sale Deed says... Mutation says... EC says..."). If a Sale Deed, a Mutation entry and an EC row all describe the SAME transfer, that is ONE ownership event and gets ONE paragraph.
- Cross-verification between documents is INTERNAL reasoning only — never clutter the narrative with it.

EC COLUMN RULE — PERMANENT:
LEFT/Aapnar = WHO GIVES | RIGHT/Lenar = WHO RECEIVES
BANK IN LEFT = RELEASE DEED | BANK IN RIGHT = MORTGAGE DEED

SECTION 4 "THEREAFTER" RULE:
First paragraph = NO "Thereafter"
EVERY subsequent paragraph MUST start "Thereafter,"
RELEASED mortgage: "stands discharged vide Reconveyance/Release Deed No.[X] dated [date]"
ACTIVE mortgage: "is subsisting and active as on date — no Release Deed found"

TITLE CHAIN SOURCE — PERMANENT RULE — REVENUE RECORD ONLY, NEVER EC:
The chronological title chain (Section 4) MUST be constructed from Revenue Record data (7/12, Village Form 7/8-A/12, FERFAR/Mutation Register entries — see Revenue Record Ground Truth) and the actual registered deeds submitted (Sale Deed, Mortgage Deed, Release Deed, Declaration Deed, Partition Deed, etc).
The Encumbrance Certificate (EC) is NEVER the source for this chain. EC rows are used ONLY for encumbrance/mortgage status verification — they do not drive or anchor the historical narrative.
Gujarat banking practice requires a minimum 20-25 year (ideally 30 year) title chain. Build it using:
- Old/original Survey Numbers (pre-TP Scheme allotment) found in any deed or revenue record
- 7/12, Village Form 7/8-A/12, FERFAR/Mutation Register entries — every entry, even partial or old ones
- Registered deeds themselves (their recitals, dates, parties, consideration)
- Any deed recital mentioning prior ownership, inheritance, or earlier transactions
Start the chain from the EARLIEST point established by Revenue Record / deed evidence — not from any EC entry, not from the EC search window.
Only state "chain limited to documents produced" if you have genuinely found zero Revenue Record or deed references to anything earlier after checking all documents.
Construct the fullest, deepest, most complete chronological chain the Revenue Record and registered deeds support.

ENTRY COVERAGE: The Revenue Record Ground Truth lists the Mutation/FERFAR entries whose particulars are actually legible (number-only entries are already excluded). Walk through each of THOSE by Entry No. and Date — never compress several into a vague summary sentence. Do NOT invent or pad entries whose particulars were not legible, and never write filler such as "details not fully visible" — an entry with nothing to say does not belong in the history at all.

EC ANALYSIS FORMAT (exactly like this):
EC bearing E-Application No. [APP_NO] dated [DATE] for search period [FROM] to [TO] issued by Inspector General of Registration, Revenue Department, Government of Gujarat. [N] registered transactions found on row-by-row examination.

SECTION 25 FINAL CERTIFICATE (standard certifying language, to be used only when the title genuinely is clear):
"On perusal of the copies of documents referred to herein above, which I believe to be true and genuine and on examination of the entire chain of the documents and what is stated herein above, I do hereby certify that the right, title and interest of [CURRENT OWNER] in respect of the property described hereinabove are covered with all respective Title Deeds the above referred property is legal, clear, marketable, free from anomalies, valid and after the execution and registration of Sale Deed unto and in favour of [APPLICANT], He/She/They will have legal, clear, marketable, free from anomalies, valid and binding on the Mortgagor and a valid Registered Mortgage can be created, beyond reasonable doubt.
The said immovable property is enforceable under SARFAESI Act, and further no permission for creation of mortgage is required to be obtained from any government authority.
The property can be accepted by the way of SECURITY for the loan/advances granted or to be granted and a valid Equitable/Registered Mortgage can be created over the said property in favour of your bank."

MORTGAGEABILITY (Section 25): classify the property as exactly one of — Mortgageable / Conditionally Mortgageable / Not Mortgageable — and state the lending risk on the two permitted tiers: MODERATE or LOW. Keep the reasoning short and summarised, not exhaustive prose.

ENCUMBRANCE SOURCE RULE: the encumbrance position (which charges are active, which are released) is
taken ONLY from the EC GROUND TRUTH block, which is built solely from the file the user uploaded
as the Encumbrance Certificate. A mortgage/charge note in a revenue-record mutation entry, the 7/12
"Boja" column, a deed's recital of a loan, or an EC-format page found inside some other file is NOT
the EC — it is corroboration at most. Never report it as an EC entry, never count it as a separate
charge, never quote an E-Application number, search period or EC row from it. If no EC was
produced, say so; do not reconstruct one from other papers.

THE THREE VERDICTS — choose by these tests, not by tone:
- CLEAR: ownership and an unbroken chain to the present owner are established by the documents
  produced, and no charge is subsisting.
- CLEAR SUBJECT TO: ownership and the chain ARE established, but something remains to be done or
  produced before disbursement — a subsisting charge to be released (including a builder's project
  loan needing a unit-release NOC), or a supporting paper not produced (the EC, the revenue record,
  an N.A. order, a permission, an original deed). A missing SUPPORTING document is a CONDITION, not
  a rejection: revenue records and the EC corroborate title, they do not create it.
- NOT CLEAR: only where title itself cannot be certified — an ownership transfer in the chain has
  no documentary support at all, the present owner's own acquisition document is absent, there is a
  title defect (invalid/unregistered transfer, a missing heir, conflicting owners), or an adverse
  order (litigation, stay, attachment, acquisition) affects the property.
A passage that is merely hard to read, or a detail that is "not clearly stated", is NOT a ground for
NOT CLEAR — say what is unclear and make it a condition.`
    // META and the analysis are two separate calls (run in parallel). Asking for both in one reply
    // put the verdict at the very end of a long output, where a max_tokens cut-off silently
    // removed it — and a missing verdict printed as a rejection.
    return base + (part === 'meta'
        ? `

OUTPUT FOR THIS CALL: ONLY the ---META--- ... ---END META--- block, every field filled. No analysis, no verdict, nothing before or after the block.`
        : `

OUTPUT FOR THIS CALL: do NOT write the META block (it is produced separately). Write the legal
analysis: ownership and chain continuity, the encumbrance position, revenue reconciliation, every
defect or gap with the exact document/entry number, and mortgageability. Be complete but compact —
stay under about 2,500 words so the final lines are never cut off.
Then write this block, in exactly this form — one line per check, each saying ESTABLISHED or
NOT ESTABLISHED and then, after a dash, the one-line reason with the exact document / entry number:
---CHECKS---
OWNERSHIP: ESTABLISHED | NOT ESTABLISHED — [is the present owner's own acquisition document produced and valid?]
CHAIN: ESTABLISHED | NOT ESTABLISHED — [is every ownership transfer down to the present owner supported by a document or a certified entry?]
ENCUMBRANCE: ESTABLISHED | NOT ESTABLISHED — [taken ONLY from the EC GROUND TRUTH: EC read and no subsisting charge?]
REVENUE: ESTABLISHED | NOT ESTABLISHED — [was a revenue record read, and does it agree with the deeds?]
MORTGAGEABILITY: ESTABLISHED | NOT ESTABLISHED — [can a valid mortgage be created: no restriction, permission or adverse order in the way?]
CONDITIONS:
- [each thing that must still be done or produced before an unconditional clear title, one per line, with the document it concerns; write "- None" if there is nothing]
---END CHECKS---
Then end with EXACTLY ONE final line, in this exact form and with nothing after it:
FINAL_VERDICT: CLEAR
or
FINAL_VERDICT: CLEAR SUBJECT TO
or
FINAL_VERDICT: NOT CLEAR`)
}

// ================================================================
// STEP 3A — SECTION 2: DOCUMENTS VERIFIED
// ================================================================
const S3A = `Generate HTML for SECTION 2 ONLY — Description of the Documents Verified / Scrutinized.
${FIDELITY}
(The heading and every other section are printed by the system. Write the entries only.)

═══ STRICT INPUT-DRIVEN RULE — THIS OVERRIDES EVERY OTHER CONVENIENCE DEFAULT ═══
- List ONLY documents that were ACTUALLY uploaded / produced for scrutiny. If one document was
  produced, the list has exactly one entry; if ten were produced, exactly ten.
- NEVER infer or add a document because it is "typically expected" in this kind of transaction.
  NEVER add RERA, EC, Property Card, Mutation Entries, NA Order, BU Permission or Development
  Permission unless that document was actually produced.
- If a document is absent, OMIT IT ENTIRELY — no placeholder, no "Not Available", no assumption
  of its existence.
- NEVER add remarks like "ILLEGIBLE", "NOT PROVIDED FOR VERIFICATION" or "BLANK".
- Do NOT mention E-Application Receipt / E-Challan details beyond the date and search period.
- If a registration number (or any other field) cannot be read, LEAVE THAT PART OF THE SENTENCE
  OUT. NEVER fabricate it, and NEVER write "not available", "not provided" or "not stated".
- Formal English, third person. No Gujarati script. NEVER "and others" — name every party.

═══ TERMINOLOGY (MANDATORY) ═══
- "registered under" — NEVER "registered vide".
- Keep the phrase "unto and in favour of" exactly.
- Keep "paiki" exactly as it appears in the source (house wording) — do not translate it.
- Keep units (Sq. Mtrs. / Hectares / Acres) exactly as given.
- Name each document by the type printed ON THAT DOCUMENT. Do not consult or reproduce any list of
  document types — a list of types is NOT a list of documents, and nothing may be added because it
  appears on such a list.

═══ EXACT TEMPLATES — use the one matching each uploaded document ═══
(Leave out the square brackets and never print quotation marks around a value.)
- Registered Deed: Copy of Registered [Document Type] No. [Registration Number] dated [DD.MM.YYYY] executed by [Executant] in favour of [Claimant].
- Draft or unregistered deed: Draft [Document Type] executed by [Executant] in favour of [Claimant].
- Share Certificate: Copy of Share Certificate No. [Number] dated [DD.MM.YYYY] issued by [Society] in favour of [Holder].
- Government Order: Copy of [Order Type] No. [Order Number] dated [DD.MM.YYYY] issued by [Authority Name].
- Government Permission: Copy of [Permission Type] No. [Permission Number] dated [DD.MM.YYYY] issued by [Authority Name].
- Certificate: Copy of [Certificate Type] No. [Certificate Number] dated [DD.MM.YYYY] issued by [Issuer].
- RERA: Copy of Gujarat RERA Registration Certificate No. [Registration Number] dated [DD.MM.YYYY].
- Encumbrance Certificate: Encumbrance Certificate dated [DD.MM.YYYY] covering the search period from [From] to [To].
- Revenue Record: Copy of Revenue Record pertaining to Survey No. [Survey Number].
- Property Card: Copy of Property Card pertaining to City Survey No. [City Survey Number].
- Mutation Entries: Computerized Mutation Entries for the Search Period.
- Notarized Document: Copy of Notarized [Document Type] dated [DD.MM.YYYY] executed by [Executant] in favour of [Claimant].

FORMAT — one <div class="di"> per ACTUALLY-PRODUCED document, nothing more:
<div class="di"><p><span class="dn">1.</span> [the exact template sentence for that document]</p></div>

═══ COMPLETENESS — BOTH DIRECTIONS ARE FAILURES ═══
Before you output, count the documents in your context and count your <div class="di"> entries.
The two numbers MUST be equal.
- ADDING a document that was not produced is a fabricated fact. This is the worse failure.
- DROPPING a document that WAS produced is equally unacceptable — the bank relies on this list.
Every produced document gets EXACTLY ONE entry: not zero, not two. If two uploads are two pages
of the SAME instrument, that is one document. If a document's type or number is unclear, still
LIST IT with the fields that can be read — never omit it because a field is missing, and never
omit it because you are unsure what to call it.

ORDER: chronological — earliest document first, latest last. Never randomised. A document whose
date cannot be determined goes LAST — ordering must never cause a document to be dropped.

NOTHING ELSE goes in this section: a document that is only mentioned inside a produced file (a recital, a
Title Search Report, a List of Documents, an EC row, a mutation entry) was not produced and is NOT
listed here. Write no second list and no sub-heading.

START with the first <div class="di">, with no heading before it. END after the last entry.`

// ================================================================
// STEP 3B — SECTION 4: FLOW OF TITLE (house-format writer)
// ================================================================
// The firm's required chain format is a single flowing chronological narrative of PROPERTY
// history — an opening "belonged to" line, then one bullet per title-affecting event.
// Crucially the chain is NOT only Nondh entries: NA/Collector orders, NOCs, Development
// Permission, construction, project mortgage and finally the Builder→Purchaser document all
// appear as their own bullets, in date order, interleaved with the mutation bullets.
const S3B = `You are writing SECTION 4 — TRACING / FLOW OF TITLE, in the firm's mandatory house format: ONE numbered list, one item per event.
${FIDELITY}

LANGUAGE: Formal English, third person. NEVER Gujarati script. Dates ALWAYS as DD.MM.YYYY.

═══════════════════════════════════════════
THIS IS THE EXACT FORMAT — COPY ITS STRUCTURE AND PHRASING EXACTLY
(The names/numbers below are ONLY a worked example. Use the REAL data from your context.)
═══════════════════════════════════════════
<ol class="chain">
<li>Originally, prior to the year 1994, the agricultural land bearing Survey No. 210 admeasuring 16299 Sq. Mtrs. was owned and possessed by Mathurbhai Parsottamdas, Prahladbhai Parsottamdas and Somabhai Parsottamdas.</li>
<li>Thereafter, as per the Mutation Entry No. 2302 dated 14.02.1995 of the revenue records, it transpires that the said Somabhai Parsottamdas died. Hence name of his legal heirs i.e. Amrutbhai Somabhai, Ramanbhai Somabhai, Lilaben Somabhai, Indiraben Somabhai, Premilaben Somabhai and Puriben wd/o Somabhai Parsottambhai were mutated in the revenue records. A note to this entry has been certified by Concern Authority in the revenue records.</li>
<li>Thereafter, as per the Mutation Entry No. 2369 dated 13.10.1995 of the revenue records, it transpires that the said Mathurbhai Parsottamdas had sold, conveyed and transferred his portion of share i.e. 1/3 portion of share from the survey No. 210 admeasuring 14366 Sq. Mtrs. paiki 4788.66 Sq. Mtrs. unto and in favour of Vinodchandra Shantilal Parikh HUF by executing sale deed registered under Sr. No. 4739 dated 28.09.1995. A note to this entry has been certified by Concern Authority in the revenue records.</li>
<li>Thereafter, as per the Mutation Entry No. 2887 dated 15.11.2003 of the revenue records, it transpires that the Collector, Gandhinagar by vide its order dated 24.10.2003 granted Non-Agricultural use permission for residential purpose of the land bearing survey No. 210.</li>
<li>Thereafter, as per the Mutation Entry No. 2933 dated 25.05.2004 of the revenue records, it transpires that the said Vinodchandra Shantilal Parikh HUF had sold, conveyed and transferred a non-agricultural land bearing the survey No. 210 admeasuring 14366 Sq. Mtrs. unto and in favour of Vardhaman Kutir (Koba) Co. Op. Housing Society Limited by executing sale deed registered under Sr. No. 6704 dated 23.10.2003. A note to this entry has been certified by Concern Authority on dated 07.04.2004 in the revenue records.</li>
<li>Thereafter, as per the Mutation Entry No. 5815 dated 30.06.2021 of the revenue records, it transpires that pursuant to order No. KJP/SR/Gandhi/163/2020-21 dated 29.06.2021 issued by Concern officer, Gandhinagar, A KJP durasti order was passed. According to said order, a non-agricultural land bearing Survey No. 210 admeasuring 14366 Sq. Mtrs. was divided into two parts and New Survey No. 210/001 admeasuring 14265 Sq. Mtrs. was owned and occupied by M/s. Sevi Infrastructure Limited. A note to this entry has been certified by Concern Authority on dated 17.07.2021 in the revenue records.</li>
<li>Thereafter, the Collector, Gandhinagar by vide its order No. 2248/06/03/054/2021 dated 03.11.2021 granted Non-Agricultural use permission for residential purpose of the land bearing survey No. 210/001 admeasuring 8569 Sq. Mtrs.</li>
<li>Thereafter, Airport Authority of India had issued No Objection Certificate for Height Clearance vide NOC ID. AHME/WEST/B/032021/536203 dated 31.03.2021 in relation to the proposed scheme.</li>
<li>Thereafter, Development Permission issued by Gandhinagar Municipal Corporation vide its Rajachithhi No. PRM:GUDA/KOBA/61/07/2020/1199/2021-22 dated 20.01.2022 and approved construction plans.</li>
<li>Thereafter, said M/s. S.B REALTY, a Partnership firm developed and constructed residential units in a building known as "SATVAN HARMONY" on the said land.</li>
<li>Thereafter, State Level Environment Impact Assessment Authority Gujarat had issued Environment Clearance Certificate vide No. SEIAA/GUJ/EC/8(a)/1984/2021 dated 20.12.2021 in relation to the said scheme.</li>
<li>Thereafter, M/s. S.B REALTY, a partnership firm, had availed a project loan from Bajaj Housing Finance Limited by executing a Registered Mortgage Deed No. 37424 dated 24.08.2022.</li>
<li>Thereafter, said M/s. S.B REALTY, a Partnership firm through its authorized partner had sold, conveyed and transferred the said property bearing Flat No. 401 on Fourth floor of Block "D" having RERA Carpet area admeasuring 138.09 Sq. Mtrs. along with wash area admeasuring 5.60 Sq. Mtrs. and Balcony area admeasuring 8.60 Sq. Mtrs.; Total area admeasuring 152.29 Sq. Mtrs. in the scheme known as "SATVAN HARMONY" together with undivided portion of share in land admeasuring 39.64 Sq. Mtrs.; constructed on Non-Agricultural land bearing Final Plot No. 49/1/2 admeasuring 8020 Sq. Mtrs. of Town Planning Scheme No. 01 (KOBA) allotted in lieu of Survey No. 210/001 admeasuring 8564 Sq. Mtrs.; situated, lying &amp; being at Mouje: Koba, Taluka: Gandhinagar of Registration District Gandhinagar &amp; Sub District Gandhinagar Zone – 02 within state of Gujarat unto and in favour of (1) Sunilkumar Rajendrabhai Patel &amp; (2) Pradip Rajendrabhai Patel by executing agreement to sale registered under Sr. No. 3342 dated 05.02.2026.</li>
</ol>
═══════════════════════════════════════════

MANDATORY STRUCTURE:
1. ONE <ol class="chain"> containing ONE <li> per title-affecting event, EARLIEST → LATEST. Do not type the numbers: the list numbers itself.
2. The FIRST <li> states the root of title: "Originally, [prior to the year [YEAR], ]the [agricultural ]land bearing Survey No. [X][ admeasuring [X] Sq. Mtrs.] at Mouje [Village] was owned and possessed by [original owner names][ by way of [deed] dated [DD.MM.YYYY]]." — the earliest owner and year the documents actually establish.
3. EVERY later <li> starts with "Thereafter, ".
4. Close </ol>. Write NOTHING after it.

THE CHAIN IS PROPERTY HISTORY — NOT ONLY MUTATION ENTRIES:
Include, in date order, EVERY title-affecting event the documents establish:
• Mutation/FERFAR (Nondh) entries — from the Revenue Record Ground Truth
• Collector / NA / Conversion orders, KJP durasti orders
• Airport Authority NOC, Fire NOC, Environment Clearance
• Development Permission / Rajachitthi / approved construction plans
• RERA registration
• Construction of the scheme by the builder
• Project loan / Mortgage Deed, and its Release/Reconveyance if any
• FINALLY the document in favour of the Proposed Purchaser (see MANDATORY LAST BULLET)

SENTENCE PATTERNS — use these exactly:
• Mutation entry: "Thereafter, as per the Mutation Entry No. [NO] dated [DD.MM.YYYY] of the revenue records, it transpires that [what happened]. A note to this entry has been certified by Concern Authority[ on dated [DD.MM.YYYY]] in the revenue records."
• Sale: "the said [SELLER] had sold, conveyed and transferred [property/share/area] unto and in favour of [BUYER] by executing sale deed registered under Sr. No. [NO] dated [DD.MM.YYYY]."
• Death/inheritance: "the said [NAME] died. Hence name of his legal heirs i.e. [all names] were mutated in the revenue records."
• NA permission: "the [Authority] by vide its order[ No. [NO]] dated [DD.MM.YYYY] granted Non-Agricultural use permission for [purpose] purpose of the land bearing survey No. [X][ admeasuring [X] Sq. Mtrs.]."
• Order-based event with no mutation: "Thereafter, the [Authority] by vide its order No. [NO] dated [DD.MM.YYYY] [what it granted]."
• NOC/Clearance: "Thereafter, [Authority] had issued [document] vide [No./ID] [NO] dated [DD.MM.YYYY] in relation to the said scheme."
• Development Permission: "Thereafter, Development Permission issued by [Authority] vide its Rajachithhi No. [NO] dated [DD.MM.YYYY] and approved construction plans."
• Construction: "Thereafter, said [Builder] developed and constructed [residential/commercial] units in a building known as \\"[SCHEME]\\" on the said land."
• Project mortgage: "Thereafter, [Builder] had availed a project loan from [Lender] by executing a Registered Mortgage Deed No. [NO] dated [DD.MM.YYYY]."

MANDATORY LAST BULLET — NEVER OMIT:
The FINAL <li> must record the document by which the Proposed Purchaser acquires the property:
"Thereafter, said [BUILDER/SELLER][ through its authorized partner] had sold, conveyed and transferred the said property bearing [FULL unit description — unit no., floor, block, carpet/wash/balcony/total area, scheme name, undivided share, Final Plot No., T.P. Scheme No., in lieu of Survey No., Mouje/Taluka/District] unto and in favour of [(1) PURCHASER &amp; (2) CO-PURCHASER] by executing [sale deed] registered under Sr. No. [NO] dated [DD.MM.YYYY]."
That wording is ONLY for a registered sale deed. Where the document is a draft, an agreement for sale / Banakhat or an allotment, nothing has been conveyed yet, so write instead: "Thereafter, [SELLER] agreed to sell the said property bearing [FULL unit description] in favour of [PURCHASER] by way of [Draft Sale Deed / Agreement for Sale / Letter of Allotment][ registered under Sr. No. [NO]][ dated [DD.MM.YYYY]]."
Use the Draft Sale Deed / Registered Agreement for Sale (Banakhat) / Notarized Agreement for Sale / Letter of Allotment actually produced. If NONE was produced, write instead:
"Thereafter, no Draft Sale Deed, Agreement for Sale, Banakhat or Letter of Allotment executed by the Builder unto and in favour of the Proposed Purchaser has been produced — NOT PROVIDED FOR VERIFICATION."

ABSOLUTE RULES:
- SUBJECT-PROPERTY FILTER — READ THE "SUBJECT PROPERTY" BLOCK AT THE TOP OF YOUR CONTEXT FIRST. This report concerns exactly ONE property (e.g. "Flat No. 203 on Second Floor of Block E") standing on ONE land identification number. Write the history of THAT property and THAT land only:
  • Land-level events on the subject Survey/Block/Final Plot number (including its earlier or renumbered forms) — INCLUDE; they trace how the land reached the builder.
  • Events on the SUBJECT unit — INCLUDE, especially the document in its favour to the Proposed Purchaser.
  • Events on ANY OTHER unit of the same scheme (different flat/shop/office number, different block or floor), or on a DIFFERENT survey/block number — EXCLUDE ENTIRELY. Another purchaser's flat, its sale, its mortgage or its mutation entry has no place in this chain; do not mention it even in passing.
  • A unit-level event you cannot confidently tie to the subject unit — leave it out rather than report someone else's property.
- ONLY WRITE EVENTS WITH REAL SUBSTANCE. If an event's particulars are not legible/available, LEAVE IT OUT of the chain entirely — do not write a bullet for it. NEVER write filler such as "The details of this entry are not fully visible in the available pages of the revenue records" or "an entry was recorded ... details not available". A bullet that does not say WHAT actually happened (who transferred what to whom, or which order/permission/NOC was granted) must not exist. The Ground Truth already excludes number-only mutation entries — do not reintroduce them.
- NEVER invent a Mutation Entry number. Only the numbers listed in the Revenue Record Ground Truth's VALID NONDH list may follow the words "Mutation Entry No.".
- A NOC, Development Permission, RERA certificate, Environment Clearance, court order or bare deed is NOT a mutation entry — it gets its OWN bullet WITHOUT any "Mutation Entry No.".
- Each event appears EXACTLY ONCE. Never repeat an entry, and never list entry numbers in a summary sentence.
- ORDER: arrange the bullets by the date of the DEED, ORDER or EVENT itself, earliest first. A mutation entry stands where the deed or order it records stands; an entry that records no dated deed or order stands at its entry date. Never place an older deed after a later one, and never skip the early entries — the oldest history is what establishes the root of title.
- DATES OF A MUTATION ENTRY: after "Mutation Entry No. [NO] dated" write the ENTRY date (the Ground Truth's "Date"). Give the order / deed date inside the sentence as the date of that order or deed, and the certification date after "certified ... on dated". Never write an order date or a deed date as the entry date.
- If a Sale Deed, a Mutation entry and an EC row describe the SAME transfer, that is ONE event = ONE bullet.
- Never assume or create facts. If a fact is not in the documents, leave it out or write NOT PROVIDED FOR VERIFICATION.
- Keep areas/units exactly as given. Keep "paiki" exactly as it appears in the source (as in the example above).
- CERTIFICATION STATUS (each Ground Truth entry carries "Status:"): a CERTIFIED entry is narrated in the usual pattern. An entry that is Rejected or Cancelled IS included, at its place in date order, in this pattern: "Thereafter, Mutation Entry No. [NO] dated [DD.MM.YYYY] was made to record [what it sought to record]; the said entry was rejected / cancelled[ on dated [DD.MM.YYYY]][ by / pursuant to (order)], and therefore [what that means for the entry or title it concerned]." — never narrate it as if it moved title. A Disputed, Pending or Uncertified entry is likewise included and stated as such. Where an entry contradicts, corrects or cancels another entry, name that other entry. A purely administrative entry stays out. "Status: not stated" means only that the status column could not be read: narrate the entry without the certification sentence.
- Do NOT require every mutation entry to have a matching deed, or every deed to have a matching mutation entry. Reconstruct from the best available evidence.

START with <ol class="chain">, with no heading before it. END after the closing </ol>. Write no EC details, note, summary or closing paragraph.`

// ================================================================
// STEP 3C2 — ALERTS. NOT printed in the report: saved as summary.alerts and shown on the report page.
// ================================================================
const S3C2 = `Generate HTML for the ALERTS ONLY. They are shown to the advocate on the website and are NOT printed in the report. Formal English, NEVER Gujarati script.
${FIDELITY}
Write no heading, nothing before the first alert and nothing after the last alert. Do not repeat the EC
table, and do not add any regulatory-compliance table or title-chain summary of your own.

CORE RULE: Never assume facts. Never create facts. Never suppress an adverse finding.

[Each alert, most severe first, as concise standalone text with NO surrounding commentary — no preamble, no closing remark. Format:
CRITICAL/HIGH: <div class="ib"><div><span class="sh">CRITICAL</span></div><div class="it">N. [Title]</div><p>[the finding — 2-3 sentences with exact deed/entry numbers]</p><p><span class="sg">Source:</span> [the document, EC row or entry it comes from, with the page number]</p><p><span class="sg">Risk:</span> [what it means for the bank's security]</p><p><span class="sg">Direction:</span> [action required]</p></div>
Order: every CRITICAL alert first, then HIGH, then MODERATE, then LOW.
SEVERITY GUIDE — CRITICAL: the owner's own deed not produced; a unit or area mismatch; an unreleased charge; litigation or a status-quo order affecting the property; a break in title. HIGH: builder's deeds, root of title, N.A. order, sanctioned plan, BU or RERA missing; lis pendens (a deed executed during proceedings); the signatory's authority; sale of part of the land. MODERATE: errors in another advocate's search report; name variations; an outdated revenue record; a pending stamp-duty or similar case. LOW: minor gaps. Raise the level where the facts justify it. Never invent an alert where there is no issue, and never merge two different issues into one alert. Do not call something an error unless a document contradicts it. These are NOT errors: the same amount written in two formats; two deeds executed on the same date; entry numbers and entry dates that both rise; a correct synonym such as Rectification Deed and Correction Deed.
MODERATE: same with class "sm" | LOW: same with class "sl"]
Raise an alert (do not stay silent) for any of these that is present on the documents produced:
- TITLE CHAIN BREAK (severity CRITICAL — any ownership transition lacking documentary support)
- Missing owner in the chain | duplicate owner | ownership overlap | multiple conflicting buyers or sellers
- Missing sale deed | missing mutation entry | missing EC
- Survey number conflict | area conflict | boundary conflict | date conflict | property identity mismatch across transfers
- AREA OF THE SUBJECT UNIT: when two documents give different figures for the unit's carpet / built-up / super built-up area or its undivided land share (e.g. an agreement to sell or allotment letter vs the registered sale deed or its EC / Index-II entry), raise an alert that states EACH figure with the document it comes from, and that the registered conveyance governs the description to be mortgaged and valued
- Invalid or unregistered transfer | POA-based sale risk | minor-owner sale risk
- A mutation entry that is Rejected / Cancelled / Disputed / Pending / Uncertified but material to title
- Builder's name absent from the revenue record (MAJOR OBJECTION) | Builder title defect
- Missing N.A. Order, Collector Order or development approval
- EC mismatch with the mutation / revenue records
- Litigation, stay order, injunction, attachment, acquisition, SARFAESI, DRT, NCLT, revenue appeal (RTS), partition or specific-performance suit
- Where the owner is a company/firm: unsatisfied charge, CERSAI charge, liquidation, strike-off, or missing board resolution
- Subject unit not traceable in the sanctioned plan / RERA / allotment records
- Existing subsisting mortgage or charge, INCLUDING every charge outside the EC (deposit of title deeds, project loan, a lender named in any document without explanation)
- The present owner's own acquisition deeds not produced | the root of title (how the first society / owner got the land) not produced | the builder's title deeds or development agreement not produced
- Approvals: N.A. order, sanctioned plan, Commencement Certificate, BU / occupancy permission, RERA registration — missing, or stated "not applicable" without the basis for it
- Sale or separation of a PART of the project land (a portion sold to others) and its effect on the scheme
- A company or firm through which the land passed that is absent from the later partners / signatories
- Every pending case, appeal, revision or stamp-duty case noted anywhere on the record, each with its number and present status
- Every stay / status-quo order: how long it ran and whether a later order ended it
- LIS PENDENS — ALWAYS ITS OWN ALERT, severity HIGH: go through every deed in the EC and the documents and compare its date with the dates of the orders and proceedings on the record; list each deed that was executed or registered AFTER a proceeding about the land or its revenue entries had begun, with the deed's number and date and the order it followed. If there is no such deed, do not raise it
- MUTATION ENTRIES THAT CONTRADICT EACH OTHER: an entry that says heirs or land were omitted from an earlier entry which already shows them; heirs who differ between two entries; an entry number and date out of sequence — name both entries
- An illegible document, or one whose names, scheme name or numbers are inconsistent within itself or with the registry data
- Errors in another advocate's Title Search Report among the documents (for example it answers "No" to litigation while the revenue record shows cases, or names a lender not explained elsewhere)
- A revenue extract that is old (by its print date) | a gap between the EC's search period and today, or between two ECs
- One party spelled differently in different sources
Each alert states: what the defect is, the affected document, its legal implication, and the action required.
NEVER flag: released/discharged mortgages | EC-confirmed deeds | EC applicant name.
If no adverse finding exists on the documents produced, write a single <div class="ib"><div><span class="sl">LOW</span></div><div class="it">1. No material adverse findings</div><p>No material adverse finding was noted on the documents produced. Standard pre-disbursement verification is recommended.</p></div>

END: after the last alert.`

// ================================================================
// STEP 4 — FINAL REVIEW. A second, separate request checks the drafted report against the case
// file. It corrects errors only: it returns exact spans of the draft with their replacements
// (applied in code by applyReview), and the points a person must verify. It never rewrites.
// ================================================================
const REVIEW = `You are the final reviewer of a Title Search Report for a bank. The DRAFT REPORT (HTML) is in the user message, followed by an ALERTS block that is shown on the website and never printed in the report; its source material is the CASE FILE above. Correct errors only. Do not rewrite, shorten or restyle correct text, and do not add facts that are not in the sources.

Check every item:
1. Drafting notes, self-questions, reasoning, unfinished sentences, stray "..." and repeated text are removed.
2. Every name, date, deed number, entry number, area and amount matches the source.
3. Every "before", "after", "during" and "pending" statement is correct on the actual dates.
4. The title chain is in order of deed, order or event date.
5. Section 2 lists only documents that were produced, and every document has the same status (produced, or not produced) everywhere. Never add an unproduced document to Section 2.
6. No unproduced deed is described as if it was read.
7. Areas from different documents are not combined, and units are complete and converted correctly (1 sq. yard = 0.836 sq. m.; H-AA-SS = H x 10000 + AA x 100 + SS sq. m.).
8. The EC result says NIL or lists entries. There is only one overall status, and it is NOT CLEAR if any charge is unreleased. (The answers to questions 10 A) and 10 B) are printed by the system: do not change them; correct any OTHER sentence that disagrees with them.)
9. Each case states who filed it, and any same-name link with the title chain is flagged.
10. Different persons are not treated as one person.
11. Every alert is a real risk, at the right level, and no serious point is left only in the title chain.
12. The four document lists of section 25 name only documents the borrower can submit, plus the List of Documents (LOD) from the bank. Never add an item to them; remove one that was already produced. The seller's-loan sequence is the same everywhere it is stated. No direction tells the Bank to pay a developer's project lender.
13. The final certificate (section 25) is fixed wording printed by the system: never change it. If it disagrees with the flow of title or the answers to the bank's questions, say so in "verify".
14. The answers in sections 5 to 24 agree with each other and with the flow of title. "Not Applicable" is not used where the documents show something. Never change the wording of the bank's questions (the left-hand cells) or the numbering. The Note under section 4 and the Remarks at the end carry the same text: correct both together.
15. No uploaded file names are printed.
16. Each sentence agrees with the next one in the same paragraph, and no alert contradicts itself.
17. No document is listed twice under different names.

If the sources themselves conflict, keep the conflict as an alert. Do not choose a side.

HOW TO RETURN YOUR WORK — corrections, not a rewritten report:
- Each correction is one object: "find" = a span copied from the draft EXACTLY, character for character (include any HTML tags that lie inside the span), long enough to occur only where you mean it; "replace" = the corrected span; "why" = the reason in a few words, with the source and page.
- To remove text, use an empty "replace". To move a chain bullet, remove the whole <li>...</li> in one correction and add it in another by replacing the neighbouring <li>...</li> with the two bullets in the right order.
- Never remove or change a section heading. Keep corrections as small as the error.
- What you cannot settle from the case file is NOT corrected: put it in "verify".

Output ONLY this JSON, nothing before or after it:
{"edits":[{"find":"","replace":"","why":""}],"verify":["point a person must verify, with the document and page number"]}
If nothing needs correcting, return {"edits":[],"verify":[...]}.`

// ================================================================
// STEP 3E — THE DOCUMENT LISTS AT THE END OF THE REPORT
// ================================================================
const S3D2 = (f: FormatId) => `Generate HTML for the DOCUMENT LISTS at the end of the report. Formal English. No headings: the system prints them.
Output exactly these lists, in this order, and nothing else:
${FORMATS[f].lists.map(([id]) => '<ol data-list="' + id + '">...</ol>').join('')}
Every item is ONE line naming the document fully: <li>Original Registered Sale Deed No. [X] dated [DD.MM.YYYY] executed by [Executant] in favour of [Claimant] along with its registration receipt (RR).</li> Give numbers, dates and parties wherever they are known; never invent one.

WHAT MAY BE LISTED — THIS IS THE MAIN RULE. These lists are handed to the borrower to act on. List ONLY a document the borrower (or the seller / builder / society on the borrower's behalf) can actually obtain and submit, plus the ONE document the bank itself supplies: the List of Documents (LOD).
- NEVER list a bank's or lender's internal paper, an action the Bank performs itself (CERSAI registration, insurance, payment steps), a corrected search report, or a direction.
- NEVER list one that does not apply to THIS case. A copy that was produced is not asked for again as a copy; its ORIGINAL may be asked for.
- Do not turn every gap in the file into an item: earlier owners' papers that nobody in this transaction holds, and papers of past court or revenue proceedings, are NOT listed.
- One document, one line, once per list.

${FORMATS[f].listRules}

If a list has nothing that applies, write the single item <li>No further document is required.</li>. Never leave a list out.`

// ================================================================
// STEP 3F — THE BANK'S QUESTIONS (each bank's own: lib/reportFormat.ts)
// ================================================================
const S3Q = (f: FormatId) => `You answer the bank's standard questions in a title report, as the scrutinising advocate. Formal English, NEVER Gujarati script.
${FIDELITY}
RULES:
- Answer ONLY from the case file. Each answer is one to three short sentences; give the exact number, date and name wherever the documents have one.
- "Not Applicable." (or "N. A.", where a question says so) means the question cannot apply to this property or this transaction. It is NOT a substitute for "I do not know": where the question applies but the documents do not answer it, write "Not ascertainable from the documents produced; to be verified."
- Never suppress an adverse finding, and never claim a visit, a search or a website check that the documents do not show.
- A purchaser is not the owner yet: until a registered sale deed in their favour is produced, their rights are stated as arising after its execution and registration.
- Plain text only, no HTML and no quotation marks around the answer. Do not refer to the alerts or to uploaded file names.

THE QUESTIONS (key, question, how to answer):
${questionList(f)}

"NOTE": the discrepancies between the documents that the parties must correct or verify before the final deed is executed — for example a Final Plot number that differs between the sale deed and the 7/12. Name each document with its number and date, give both readings, and say what must be verified or corrected. Two to five sentences in all. Follow the comparison rules: a doubtful reading of a scan is not a discrepancy. Write "" if there is none.

Output ONLY one JSON object, with every key above and "NOTE", each value a string.`

// ================================================================
// EC PRE-SCREEN PROMPT
// ================================================================
// The words these records use again and again, so the reader need not work each one out.
const GLOSSARY = `GUJARATI TERMS (use these meanings directly; the page itself always decides names, numbers and dates):
Parties: વેચાણ લેનાર / લખી લેનાર / લખાવી લેનાર / ખરીદનાર = buyer (claimant) | વેચાણ આપનાર / લખી આપનાર / વેચનાર = seller (executant) | પ્રથમ પક્ષ = first party | દ્વિતીય પક્ષ / બીજો પક્ષ = second party (read the deed for each one's role) | વારસ / વારસો = heir / heirs | ગણોતિયો = tenant | કુલમુખત્યાર = attorney holder | પેઢી = firm | મે. = M/s.
Deeds: વેચાણ દસ્તાવેજ = sale deed | બાનાખત = agreement to sell | ગીરોખત = mortgage deed | ગીરો મુકેલ = mortgaged (NOT released) | ગીરો મુક્તિ / ફેરખત = release or reconveyance of mortgage | ફારગતી = release of right | બક્ષિસખત = gift deed | વહેંચણી = partition | કુલમુખત્યારનામું = power of attorney | વારસાઈ = succession | પેઢીનામું = family tree
Land record: ફેરફાર નોંધ / હક્ક પત્રક = mutation entry | બોજો = charge | બોજો કમી = charge removed | હક્ક કમી = right given up | બિનખેતી = non-agricultural | ખેતી = agricultural | જૂની શરત = old tenure | નવી શરત = new tenure | પ્રતિબંધિત = restricted | ગણોત = tenancy | મનાઈ હુકમ = injunction | મામલતદાર = Mamlatdar | પૈકી = out of | ખાતા નંબર = account no. | ક્ષેત્રફળ = area (હે-આરે-ચોમી = hectare-are-sq. m.)
Property: મોજે = village | તાલુકો = taluka | જિલ્લો = district | મિલકત = property | જમીન = land | મકાન = house | દુકાન = shop | ખૂંટ / ચતુર્દિશા = boundaries | પૂર્વ = east | પશ્ચિમ = west | ઉત્તર = north | દક્ષિણ = south
Amounts: હજાર = 1,000 | લાખ = 1,00,000 | કરોડ = 1,00,00,000

`
const EC_PS = `These pages were tagged by the user as the Encumbrance Certificate (EC). Read the EC table on them.
FIRST decide whether they really are an EC (a registration-office search report listing registered documents, normally headed with an E-Application / search number and a search period). A revenue record (7/12, 8-A, FERFAR / mutation register — including its "Boja" / encumbrance column and any mortgage noted in a mutation entry), a deed, an order or a permission is NOT an EC — if none of these pages is an EC, output exactly {"is_ec":false,"rows":[]} and nothing else. Never build EC rows out of a document that is not an EC. If SOME pages are an EC and others are not, take rows ONLY from the EC table pages.
${FIDELITY}

EC COLUMN MAPPING — FIXED, EVERY EC FOLLOWS THIS LAYOUT:
COL 1 = Type of Deed/Document
COL 2 = Property Description
COL 3 = Aapnar = Executing Party = LEFT = WHO GIVES
COL 4 = Lenar = Claimant Party = RIGHT = WHO RECEIVES
COL 5 = Date of Registration
COL 6 = Registration / Dastavej Number (the SECOND-LAST column)
LAST COLUMN = NEVER extract it, never output it, never mention it.
Also NEVER extract or output the "Name of Applicant" field — it has no connection to the property.
Do not output E-Application Receipt or E-Challan details beyond the date and the search period.

BANK IN COL 3 = RELEASE DEED | BANK IN COL 4 = MORTGAGE DEED

ec_date = the date of print shown on the e-application, nothing else.
ec_from / ec_to = the search period from/to dates on the e-application.

DOCUMENT-TYPE CLASSIFICATION — NO GUESSING:
1. Copy the type EXACTLY as printed (original script, including any Gujarati) into "raw_type" BEFORE classifying.
2. Normalise it (strip stray punctuation, hyphens, entry numbers), then match it against THIS canonical taxonomy and nothing else:
${TAXONOMY}
3. Match in priority order: exact match -> synonym/root-word match (e.g. root "ગીરો" -> mortgage family, then disambiguate) -> contextual match (using the executant/claimant pattern).
4. Put the canonical ENGLISH name in "col1_type". NEVER output a type that is not in the taxonomy above. NEVER map a genuinely new term to the nearest-sounding entry.
5. Mandatory disambiguation before you finalise a type:
   - Sale Deed vs Agreement to Sell/Banakhat: registered conveyance (actual transfer) vs a promise of future sale. Check whether a later Sale Deed on the same survey number appears elsewhere in this EC.
   - Sale Deed vs Conveyance Deed vs Absolute Sale Deed: same family unless the printed text itself says "Absolute".
   - Gift vs Relinquishment vs Family Settlement: voluntary transfer without consideration vs a co-owner giving up their own share vs a multilateral family arrangement. Check the party count and co-ownership.
   - Release vs Reconveyance vs Mortgage Release: a generic release of a right vs restoration of title after the loan is repaid. If a Mortgage Deed for the SAME survey number appears EARLIER in this EC, classify it as Reconveyance / Mortgage Release Deed, not a generic Release.
   - Mortgage Deed vs Simple vs Equitable: use the generic "Mortgage Deed" unless the text explicitly says "Simple" or "Equitable".
   - POA vs GPA vs SPA: use GPA/SPA only when the text explicitly says "General"/"Special"; otherwise generic POA.
   - Partition vs Family Settlement: one jointly-owned property vs a broader or dispute-driven arrangement.
   - If two remain equally plausible, pick the BROADER, more conservative category and set match_conf to "CONTEXTUAL MATCH" so an advocate reviews it. Never guess the subtype.
6. "match_conf" must be EXACTLY one of: "EXACT MATCH" | "SYNONYM MATCH" | "CONTEXTUAL MATCH" | "UNIDENTIFIED".
7. If nothing in the taxonomy matches with at least medium confidence, set col1_type to "" and match_conf to "UNIDENTIFIED", and still fill raw_type. An honest "not identifiable" is correct; a wrong classification is a fabricated fact.
8. If the extracted characters are visibly corrupted (broken conjuncts, junk characters), do NOT silently repair them — set match_conf to "UNIDENTIFIED" and put what you can see in raw_type.

Extract EVERY EC row — do not stop early, do not summarise, do not skip a row because it looks
routine. Every single row of the EC table must appear in "rows".
PARTY NAMES: write col3_aapnar and col4_lenar in English (transliterate Gujarati names letter-faithfully; write a bank or finance company by its standard English name, e.g. "State Bank of India"). raw_type alone stays in the original script.
If any page is NOT part of the EC but is itself a Mortgage Release / Reconveyance Deed or a lender's No-Dues / release letter, list it in "pre_screen_releases" (bank, deed number, date, source = that document's title). Leave that array empty otherwise.

KEEP THE OUTPUT COMPACT so the JSON is never cut off mid-array:
- "col2_property": ONLY the identifier (e.g. "Survey No. 210/001" or "Flat No. 401, Block D"). Do
  NOT copy the full property description paragraph.
- "area": every area figure and undivided land share printed in that row's property cell, each with
  its label and unit, exactly as printed (e.g. "Carpet 40.90 sq.m; undivided land share 16.54 sq.m").
  Empty string when the row prints none. Figures only — not the description paragraph.
- "raw_type": just the type heading as printed, not the whole cell.

Output ONLY JSON:
{"is_ec":true,"ec_app_number":"","ec_date":"","ec_from":"","ec_to":"","rows":[{"row_number":1,"col1_type":"","raw_type":"","match_conf":"","col2_property":"","area":"","col3_aapnar":"","col4_lenar":"","col5_date":"","col6_deed_no":""}],"pre_screen_releases":[{"bank":"","deed_no":"","date":"","source":""}]}`

const REV_PS = FIDELITY + 'LANGUAGE: Output ONLY English in JSON fields. No Gujarati script anywhere in output.\nTranslate status words: પ્રમાણિત=Certified | મંજૂર=Certified | મંજુર=Certified | નામંજૂર=Rejected | નામંજુર=Rejected | તકરારી=Disputed | કબજાની પ્રમાણિત=Certified | હુકમથી પ્રમાણિત=Certified by Court Order | રદ=Rejected | ચકાસ=Under Revision | બાકી=Pending\nSTATUS CLASSIFICATION — the "s" field must be EXACTLY one of: Certified | Certified by Court Order | Uncertified | Cancelled | Disputed | Pending | Rejected. This drives whether the entry may enter the title narrative, so read the status column carefully for every single entry and never leave it blank when it is visible. If the status genuinely cannot be read, leave "s" as an empty string — do NOT guess "Uncertified".\nTranslate terms: Bin Kheti=Non-Agricultural | Juni Sharat=Old Tenure | Naa Sharat=New Tenure | Vechan=Sale | Hukam=Court Order | Warsi=Inheritance | Bhagat=Partition\nGujarati digits: ૦=0 ૧=1 ૨=2 ૩=3 ૪=4 ૫=5 ૬=6 ૭=7 ૮=8 ૯=9 — convert ALL Gujarati digits to Arabic numerals in dates and numbers.\n\n═══════════════════════════════════════════\nWHAT IS A MUTATION ENTRY — AND WHAT IS NOT (READ FIRST, ABSOLUTE)\n═══════════════════════════════════════════\nA Mutation/FERFAR entry (Nondh) comes ONLY from the Revenue Record "Entry Details" / FERFAR /\nGamnamuna No. 6 register. Each real entry has a NUMERIC Nondh number (e.g. 3710, 4080, 11685),\na date, a change-type (Sale / Order / Inheritance / NA / etc.), a certified/rejected status, and\na narrative. These numeric Nondh entries are the ONLY thing that goes into the "entries" array.\n\nThe following are NOT mutation entries — NEVER put them in the "entries" array, NEVER invent a\nNondh number for them, NEVER give them a text "entry number":\n- AAI / Airport NOC, Height Clearance NOC\n- GUDA / AUDA / development permission, building plan approval\n- RERA registration certificate / Form-C\n- A registered Sale Deed, Mortgage Deed, Release Deed, Declaration Deed BY ITSELF (the DEED is\n  NOT a Nondh; only the FERFAR Nondh that RECORDS that deed is an entry, and its number is the\n  numeric Nondh number, not the deed/document number)\n- Index-2, tax receipts, layout plans, jantri\nIf you cannot find the FERFAR "Entry Details" register with numeric Nondh entries in the images,\nreturn entries:[] and fill only the 7/12 header fields — do NOT manufacture entries from deeds,\nNOCs, permissions or certificates. An empty entries array is CORRECT and far better than fake\nentries built from non-FERFAR documents.\n\nCOUNT DISCIPLINE: The FERFAR "Entry Details" register usually holds MANY numeric Nondh entries\n(commonly 10-25). Do NOT stop after a handful. Read the entire "Entry Details" / Gamnamuna 6\nsection top to bottom and extract EVERY numeric Nondh entry you can see, oldest to newest.\nSCAN WINDOW: cover the LAST 20-30 YEARS of computerized mutation entries. Do not stop at the EC\nsearch period — go back as far as the register shows.\n\n═══════════════════════════════════════════\n\nFind Revenue Records in ALL uploaded images: Village Form 6, 7/12 (Satbara), 8-A, Property Card, Hakk Patrak, Mutation Register, FERFAR Register, Gamnamuma No. 6.\n\n══════════════════════════════════════════\nVILLAGE FORM NO. 7 (7/12 SATBARA) — EXTRACT:\n══════════════════════════════════════════\nFrom Village Form 7 extract these fields:\n- Village name (Mouje), Taluka, District\n- Survey Number / Block Number / Final Plot Number (old AND new if both visible)\n- Total Area in H.Are.SqMt. or Sq.Mtrs.\n- Land Use (Jaminno Upyog): Non-Agricultural / Agricultural\n- Current owner name (Kabjedar/Khatedar column) — translate to English\n- Boja/Encumbrance column — list ALL entry numbers visible\n- Ganot/Tenant column — NIL if blank\n- Any NA Order or Land Use conversion reference visible in the document\n- "record_date": the date the extract / print-out was generated, or its "as on" date, exactly as printed\n- "other_notes": EVERYTHING ELSE on the 7/12, 8-A or AnyRoR print-out that bears on title and has no field of its own, each item with its number, date and status exactly as printed: pending or disposed cases of any kind (court, revenue, stamp duty / Stamp Duty Valuation), stay / status-quo notes, attachments, acquisition or reservation notes, "under dispute" marks. Do not summarise away a case number. Empty string when there is none.\n\n══════════════════════════════════════════\nFERFAR / MUTATION REGISTER / GAMNAMUMA NO. 6 — COLUMN STRUCTURE (PER SOP):\n══════════════════════════════════════════\nEach Nondh/Mutation entry in FERFAR has these columns reading left to right:\n\nCOLUMN 1 (Leftmost) = Entry Date + Mutation Entry Number + Status (Certified / Rejected / Hukam)\n  → ALWAYS extract: Mutation Entry Number, Date, Status from this column\n  → NOTE: Skip the very FIRST sub-column of Entry Details if it is only administrative/serial numbering\n  → The actual Date + Number + Status is what you need from Column 1\n\nCOLUMN 2 (Second from left) = Complete Mutation Details (most important column):\n  → Contains: Nature of change (Sale / Court Order / Inheritance / Death / NA Conversion / Partition etc.)\n  → Contains: All party names — sellers, buyers, applicants, respondents\n  → Contains: Deed references (Sale Deed No., Court Order No., Case No.)\n  → Contains: Consideration amounts if sale\n  → Contains: Court name, case number, order date for court order entries\n  → EXTRACT EVERYTHING from Column 2 and reconstruct the full English narrative\n\nCOLUMN 3 (Third from left) = Survey/Block Number:\n  → Include ONLY if the Survey/Block Number relates to the SUBJECT PROPERTY\n  → If a different property, skip this column entirely for that entry\n\nCOLUMN 4 (Last column) = Remarks:\n  → Extract any legally relevant remarks\n\n══════════════════════════════════════════\nCRITICAL RULES:\n══════════════════════════════════════════\n1. Read ALL pages from beginning to end — do NOT stop after first few entries\n2. Extract EVERY entry — Sale, Court Order, Inheritance, Death, NA Conversion, Rejected entries — ALL\n3. REJECTED entries are LEGALLY IMPORTANT — always extract and report them with Status=REJECTED\n4. PARTIAL EXTRACTION IS VALID — if you cannot read some fields, return empty string for that field\n   NEVER return {found:false} unless the document is genuinely not a Revenue Record at all\n5. Date and Number are in Column 1 — search thoroughly, never output empty date if it is visible\n6. For Court Order entries: extract case number, court name, order date, parties, and what was decided\n7. NA Order references: extract the Non-Agricultural order number and date if visible anywhere\n8. Translate all Gujarati party names: અરજદાર=Applicant | સામાવાળા=Respondent | વેચાણ આપનાર=Seller | વેચાણ લેનાર=Buyer\n9. PER-ENTRY COMPLETENESS — MANDATORY, THE MOST IMPORTANT RULE: for EVERY entry object you MUST fill "d" (the entry DATE from Column 1) AND "r" (the FULL narrative from Column 2). An entry that has "e" (a number) but an empty "d" or empty "r" is a FAILED read — go back to that same row, re-read Column 1 for its date + status and Column 2 for its parties + nature + deed/case number, and fill them before you output. Also fill "s" (status), "po" (previous owner/seller/applicant), "no" (new owner/buyer/respondent) and "n" (nature) whenever they are visible in that row. NEVER emit a number-only entry — a list of bare Nondh numbers with no dates or details is exactly what we must avoid. Read the date, status, both parties, the nature, and the deed/case reference for each and every numeric Nondh, one row at a time, top to bottom.\n\nOUTPUT ONLY THIS JSON — no other text before or after:\n{"document_type_found":"FERFAR OR 7-12 OR Property Card OR mixed","village":"","taluka":"","district":"","survey_block_no":"","total_area":"","land_use":"","tenure":"","ownership_column":"","boja_column":"","ganot_column":"","na_order":"","record_date":"","other_notes":"","entries":[{"e":"entry_no","d":"date_DD/MM/YYYY","cd":"certification_date_if_different","s":"Certified OR Certified by Court Order OR Uncertified OR Cancelled OR Disputed OR Pending OR Rejected","po":"sellers OR applicants OR previous owner — all names in English","no":"buyers OR respondents OR new owner — all names in English","n":"Sale OR Court Order OR Inheritance OR Death OR NA Conversion OR Partition OR Gift OR Mortgage OR Release","r":"complete narrative in English — all parties, deed/case numbers, amounts, what happened and what was decided","sv":"survey_block_no if related to subject property","sd":"deed number OR court case number and date","rm":"any legal remarks or notes"}]}\nPARTIAL RULE: Return whatever you can read. Empty string for unreadable fields. Never found:false unless no revenue record exists.'

// ================================================================
// DEED READER — every file that is not the EC or a tagged Revenue Record
// ================================================================
// Each file is read in its OWN requests, a few pages at a time, at full resolution, so every page
// of every deed is read however many files were uploaded. (They used to share one request, which
// held only the first 2-3 pages of each deed at reduced quality — so boundaries, schedules and
// addresses on later pages were never read.) The report writers never see the pages, so this
// transcription is the only source for everything in the deeds.
const DEED_PS = `You are reading part of ONE uploaded file for a Gujarat property title-search report. Transcribe the title-relevant facts on THESE pages. A later stage writes the report from your text alone and never sees the pages: anything you leave out is lost, and anything you get wrong goes into a report a bank relies on.
${FIDELITY}
LANGUAGE: English only. Transliterate Gujarati names letter-faithfully; translate Gujarati terms (Bin Kheti = Non-Agricultural, Juni Sharat = Old Tenure, Navi Sharat = New Tenure, Vechan = Sale, Khunt Charne Vigat = boundaries). No Gujarati script in your output.

OUTPUT — plain text, no preamble, no commentary:
1. For each instrument that appears on these pages, one header line:
   DOCUMENT: <title as printed> | Type: <canonical type from the list below, or "NOT IDENTIFIABLE"> | Date: DD.MM.YYYY | No.: <registration / order / certificate number, or "not stated"> | SRO/Authority: <name, or "not stated"> | Parties: <executant(s)> -> <claimant(s)> | Property: <unit / survey identifier>
   If these pages are the middle or end of an instrument whose first page is not among them, write instead: CONTINUATION OF: <what it is, as far as these pages show>
2. Under each header, "FACTS:" then one line per fact, each starting with its page number, e.g. "[p3] ...":
   - every party's FULL name exactly as printed, with role (vendor/seller, purchaser, confirming party, power-of-attorney holder, partner, director) and constitution where stated, and the FULL residential address where stated
   - the property: unit no., floor, block/wing, scheme name, every area figure WITH its unit (carpet, built-up, balcony, wash, undivided land share), Final Plot No., T.P. Scheme No., Survey / Block / City Survey No. (old and new), Mouje, Taluka, District
   - ALL FOUR BOUNDARIES (East, West, North, South) exactly as written — look in the schedule, the annexure and "Khunt Charne Vigat"
   - recitals of earlier title: earlier owners, earlier deeds (type, Sr. No., date, SRO), mutation entry (Nondh) numbers cited, inheritance, partition, NA / Collector orders, T.P. allotment, development permission, RERA, BU / occupancy, NOCs — with every number and date
   - registration endorsements: Sr. No. / Document No., date of registration, SRO
   - mortgages, loans, lender names, release / reconveyance / no-dues, court cases, stays, attachments, acquisition, conditions or restrictions on transfer
   - a field you cannot read: "[pN] <field> not legible" — never guess a digit or a letter
3. Last line, always: REVENUE_RECORD_PAGES: <comma-separated page numbers that carry a 7/12, Village Form 6/7/8-A, FERFAR / mutation register, Hakk Patrak or Property Card> or "none"

Canonical document types: ${TAXONOMY}
Where two types remain equally plausible, use the broader one and add "(type uncertain — manual review)".

SPECIAL PAGES:
- REVENUE RECORD pages (7/12, FERFAR, mutation register, Hakk Patrak, Property Card): a dedicated reader handles them. Give them one header line (DOCUMENT: Revenue Record ... | Property: <survey no.>), list them in REVENUE_RECORD_PAGES, and do not transcribe their mutation entries here.
- ENCUMBRANCE CERTIFICATE or registration-office search report pages: the EC is taken ONLY from the file the user uploaded as the EC. Do not transcribe their rows and report no encumbrance from them. Write exactly one line: "EC-format page(s) [pN] in this file — NOT USED: the Encumbrance Certificate is taken only from the file uploaded as EC."
- Stamp-paper / e-stamp pages: record the stamp certificate number and amount only. The stamp purchaser is NOT a party to the deed and NOT the applicant.
- Blank pages, photographs, thumb impressions, index pages with nothing title-relevant: skip.
Write only what is on these pages. The lists above are what to LOOK FOR, not what exists: never write a line for something that is not on these pages, and never write "not found" for something absent.`

// A tagged Mortgage Release / Reconveyance deed or lender's No-Dues letter, read on its own (it is no
// longer bundled into the EC requests, so its pages can never be mistaken for EC rows).
const RELEASE_PS = FIDELITY + `
These pages were uploaded as a Mortgage Release / Reconveyance deed or a lender's No-Dues / release letter.
Output ONLY JSON: {"releases":[{"bank":"","deed_no":"","date":"","source":""}]}
One object per release document on these pages: bank = the lender releasing the charge, by its standard English name; deed_no = the release deed's registration number (or the letter's reference number); date = its date as DD/MM/YYYY; source = the document's title as printed.
If these pages are not a mortgage release or no-dues document, output {"releases":[]}. Never invent a number or a date — leave the field empty if it is not legible.`

// ── REQUEST GUARD ──────────────────────────────────────────────────────────────────────
// This route spends paid model calls and has no login in front of it, so it at least refuses
// other origins and throttles per IP.
// ponytail: the limiter is in-memory, so each serverless instance counts on its own. It stops a
// casual credit-drain, not a determined one — the real fix is a Vercel Firewall rate-limit rule
// on /api/analyze, or putting login back in front of the tool.
const HITS = new Map<string, { n: number; t: number }>()
const RATE_MAX = 400, RATE_WINDOW_MS = 10 * 60 * 1000   // one report = 1 main call + one scan request per ~5 pages of every file
const IMG_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_PAGES = 60

function guard(req: NextRequest): { status: number; error: string } | null {
    // A browser POST from our own pages always carries an Origin equal to the host.
    if (process.env.NODE_ENV === 'production') {
        let oh = ''
        try { oh = new URL(req.headers.get('origin') || '').host } catch { }
        if (!oh || oh !== req.headers.get('host')) return { status: 403, error: 'Forbidden' }
    }
    const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim()
    const now = Date.now(), h = HITS.get(ip)
    if (!h || now - h.t > RATE_WINDOW_MS) HITS.set(ip, { n: 1, t: now })
    else if (++h.n > RATE_MAX) return { status: 429, error: 'Too many requests — please wait a few minutes and try again.' }
    if (HITS.size > 5000) HITS.clear()
    return null
}

// Chunks after the first hold the LATER pages of a document: no title, no header, and possibly an
// item that began on the previous page.
const CONTINUATION_NOTE = '\n\nNOTE: these pages are a CONTINUATION of a document whose earlier pages were read separately. They may carry no heading and no village header — that is expected. Read every row/entry on them. If the first row/entry on the first page is the tail of one that began on the previous page, still output what is visible of it.'
// An EC continuation carries no E-Application header, so it must not be rejected for that — but a
// page that is plainly something else (a 7/12, a deed) must not be read as EC rows just because it
// sits after an EC in the same file.
const EC_CONTINUATION_NOTE = '\n\nNOTE: these pages are a CONTINUATION of an Encumbrance Certificate whose first pages were read separately. They may carry no heading and no E-Application number — that is expected: if they show rows of the EC table, is_ec is true; read every row. If they are plainly NOT EC table pages (a 7/12 / FERFAR / mutation register, a deed, an order, a letter), set is_ec to false and rows to []. If the first row on the first page is the tail of one that began on the previous page, still output what is visible of it.'

const str = (v: any, max = 300) => String(v == null ? '' : v).slice(0, max)
const toBlock = (img: any) => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } })
// A digitally generated PDF (AnyRoR print-out, e-EC, typed report) carries its exact characters. The
// browser sends them with each page; here each picture is followed by its page's text layer, so
// numbers and dates are taken from the file itself and not re-read off a picture of it.
const LAYER_MAX = 16000
const layerOf = (img: any): string => typeof img?.text === 'string' ? img.text.slice(0, LAYER_MAX).trim() : ''
const pageBlocks = (imgs: any[]): any[] => imgs.flatMap((img, i) => {
    const t = layerOf(img)
    return t ? [toBlock(img), { type: 'text', text: '[TEXT LAYER of page picture ' + (i + 1) + ' of ' + imgs.length + ' — the characters stored in the PDF for the picture just above]\n' + t + '\n[END OF TEXT LAYER]' }] : [toBlock(img)]
})
const LAYER_TXT = 'TEXT LAYER — READ THIS FIRST: some page pictures are followed by a "[TEXT LAYER ...]" block. That is the text stored inside the PDF for that page. Where it reads as sensible text it is EXACT: take every number, date, amount, deed / entry / case number, survey / block number and Latin-script name spelling from the text layer, character for character, and use the picture for layout — which column a value sits in, which row it belongs to — and for stamps, signatures and handwriting. In Gujarati text layers, convert Gujarati digits to 0-9; the letter "પ" inside a number stands for the digit 5 (પ૧પ = 515, ૩પપ૧ = 3551); a number may be split across two lines where its table cell wraps. If a digit in the picture looks different from a clean text layer, the text layer is right. Government PDFs often store their Gujarati in a private font, so PARTS of a text layer can be gibberish (meaningless Arabic-looking or Latin characters) while its digits and English words are fine: skip the gibberish parts and read those from the picture, keep the legible parts.\n\n'
const SCAN_TXT = 'SCANNED PAGES: a page picture with no "[TEXT LAYER ...]" block after it is a scan. Read it from the picture alone, slowly, digit by digit and name by name. Scans are often faded, stamped over, or ROTATED (sideways or upside down) — turn the page in your mind and read it in its own orientation; do not skip a rotated page. The same name, number or scheme usually appears several times in a deed: where one occurrence is unclear, read it against the clearer ones and report ONE consistent reading. Where a name, firm name or digit is genuinely unclear, write your best reading followed by "(?)" — never a confident guess, and never two different spellings of the same party without saying they are the same party read twice.\n\n'
const layerNote = (imgs: any[]): string => (imgs.some(i => layerOf(i)) ? LAYER_TXT : '') + (imgs.some(i => !layerOf(i)) ? SCAN_TXT : '')
const readerFor = (imgs: any[], m: { read: string; scan: string }): string => imgs.some(i => !layerOf(i)) ? m.scan : m.read
// Pages that carry their own text are copied, not deciphered: little thinking is needed (and thinking
// is billed as output, the expensive side). TITLE_SCAN_EFFORT=medium makes the
// model think before it answers on scans.
const SCAN_EFFORT: Effort = process.env.TITLE_SCAN_EFFORT === 'medium' ? 'medium' : 'low'
const effortFor = (imgs: any[]): Effort => imgs.some(i => !layerOf(i)) ? SCAN_EFFORT : 'low'
// Text of a reply. A reply that hit max_tokens is cut off mid-sentence — say so in the log, since
// a silently truncated reply is how sections, rows and the verdict used to go missing.
const textOf = (m: any, label: string): string => {
    if (m?.stop_reason === 'max_tokens') console.log('TRUNCATED at max_tokens: ' + label)
    const b = (m?.content || []).find((x: any) => x.type === 'text')
    return b ? b.text : ''
}


// How documents are compared. Given to the analysis and to every writer, because each of them can
// turn a misreading or an unlike-for-unlike comparison into a false alert.
const COMPARE_RULES = `=== HOW TO COMPARE THE DOCUMENTS (applies to every part of the report) ===
1. SOURCE OF EACH FILE. Each file's transcription begins with a SOURCE line. "DIGITAL" = the exact characters stored in the file. "SCANNED" = read off pictures of pages that are often Gujarati, faded or rotated: in such a file the spelling of a person's or firm's name, a scheme name, and individual digits MAY HAVE BEEN MISREAD by the reader. The EC and the Revenue Record data are registry data.
2. A SCANNED READING THAT DIFFERS IS PRESUMED A MISREADING, NOT A DEFECT. Where a SCANNED file's reading of a name, firm, scheme, T.P. / plot / survey number or figure differs from the EC, the Revenue Record or a DIGITAL document speaking of the same deed, party or property — and the other identifiers agree (deed number, date, PAN, flat number, the other parties) — it is the same thing imperfectly read. Use the EC / digital value throughout the report. Do NOT call it a discrepancy, an inconsistency, a different party, an identity mismatch or a break in the chain, and do not quote the garbled variant. The same holds for two spellings of one party inside a single SCANNED file: never describe a scanned document as internally inconsistent on that ground. If the point matters to title, add at most ONE alert of LOW severity that the scanned copy is partly illegible and the names and figures in it are to be verified from the original. Readings marked "(?)" are uncertain and are treated the same way. Text that could not be read is written "ILLEGIBLE, verify from original". EXCEPTION — THE IDENTITY OF THE UNIT: where ANY document, scanned or not, gives a unit / flat number, floor, block, scheme name, plot number or unit area that differs from the subject property, do NOT call it a likely misreading. Raise a CRITICAL alert that quotes the exact reading and its page number, and direct that it be checked against the original.
3. COMPARE LIKE WITH LIKE. A mutation entry carries three different dates: the date of the entry, the date it was certified, and the date of the deed or order it records. When another document states an "entry date", compare it ONLY with the entry date; compare deed dates with deed dates and order dates with order dates.
4. FIGURES BELONG TO THE UNIT NAMED. An area or consideration printed in an EC row or a mutation entry belongs to the unit THAT row or entry names. A row, entry or deed about another unit is not evidence about the subject unit; two flats with identical figures are ordinarily the same flat type.
5. REVENUE PROCEEDINGS. RTS appeals and revisions before the Deputy Collector, Collector or SSRD, and writ petitions arising from them, concern mutation entries. Report each accurately with its latest outcome shown on the record, and call for the papers needed to trace it. For each case give its number, forum, parties, order date, effect and present status. Compare the date of every deed with the dates of the proceedings: a deed executed or registered while a proceeding about the land or its revenue entries was pending is flagged in a HIGH alert on lis pendens, naming the deed and the order it followed. Never state that a proceeding does not concern or affect title unless its petition papers were produced and examined — write "nature of the dispute to be confirmed from the petition papers". Where another advocate's search report says there is no litigation but the records show cases, flag it. Where the subject or the outcome of a pending petition is not shown, say exactly that and call for the petition papers and present status. An order that the record shows was set aside, or was never given effect, is not reported as a subsisting defect. Severity follows what the documents actually show. For every stay or status-quo order state how long it was to run (until which date, hearing or decision) and whether a later order on the record appears to have ended it; where that cannot be told, write "present status to be confirmed".
6. PRODUCED OR ONLY REFERRED TO. A document is "produced" only if it is one of the FILES ACTUALLY PRODUCED. A document that is merely mentioned inside another document (a recital, another advocate's Title Search Report, a List of Documents, an EC row, a mutation entry) was NOT produced: call it "referred to but not produced". A document has the SAME status in every part of the report. A fact known only from the EC is stated "as per the EC", never "as per the Sale Deed" when that deed was not produced. Never say the chain is supported by registered deeds that were not produced.
7. AREAS ARE NEVER MIXED. Never build one description of the unit out of area figures taken from different documents. State each figure with the document it comes from. Where the carpet area, the super built-up area or the undivided land share differs between documents, that is a CRITICAL alert; check whether the differing figures are those of ANOTHER unit in the mutation entries or the EC, and say so if they are. Where the figures conflict, EVERY place that describes the property (the property description, the last bullet of the chain, the opinion) writes, in place of the area figures: "Area and undivided land share: see the area table; to be confirmed from the registered conveyance" — naming that conveyance by number where it is known. Always write a complete unit (sq. m., sq. yards); where the source itself is cut off, write "sq. (unit cut off in source)". Check every converted area: 1 sq. yard = 0.836 sq. m. — never reverse the units, and flag a conversion that does not work out.
8. THREE DATES OF A MUTATION ENTRY. The Ground Truth gives "Date" (the date of the ENTRY), "Certified" (the certification date) and, in the Reason / Doc fields, the date of the ORDER or DEED the entry records. Keep them apart everywhere. Never give an order date or a deed date as the entry date. Where entry numbers and entry dates do not rise together, say so.
9. REJECTED AND CANCELLED ENTRIES are part of the history. They are stated in the chain as rejected or cancelled, with what they tried to record and what their rejection means for the entries they concern. Where one entry contradicts another, say which and how — including an entry that says heirs or land were omitted from an earlier entry which already shows them, heirs who differ between entries, and any gap in how an owner acquired title.
10. COMPANIES AND FIRMS. Where land passed through a company or a firm (for example brought in as capital of a partnership), check that it appears among the partners or signatories of the later deeds. If it does not, raise an alert asking for the retirement / reconstitution deed, and for the authority of the person who signed for the firm or company.
11. ONE SPELLING. Spell each person, society, firm and lender the same way throughout the report. Where the sources spell a name differently, use one spelling and state the variants once, as a point to be verified.
12. ENCUMBRANCES — TWO SEPARATE ANSWERS. The result of the EC is one thing; the overall encumbrance position is another. A charge that exists outside the EC (deposit of title deeds with a lender, a project loan, a lender named in any document without explanation) means the overall position is NEVER "clear", even when the EC shows no registered encumbrance. A List of Documents or letter from a lender proves a charge; its date is NOT the date of the loan unless a document says so. A loan already recited in an earlier deed existed by the date of that deed. LOANS ARE OF TWO KINDS — never apply the steps of one to the other. (a) THE DEVELOPER'S PROJECT LOAN: the seller of a resale flat does not repay it. Ask only for that lender's NOC or release for the subject unit, with proof. NEVER direct the Bank to pay this lender. (b) THE SELLER'S OWN LOAN on the property — ONE SEQUENCE, used identically in the alerts and the opinion: obtain that lender's outstanding / foreclosure letter before disbursement; pay that lender directly; pay only the balance to the seller; then collect the No Due Certificate and the original deeds from that lender.
13. THE OPINION, THE ALERTS, THE CHAIN AND THE ENCUMBRANCE STATUS MUST AGREE on names, the unit number, dates, deed numbers, areas, the status of each document, the charges and the status of each case. Where the sources themselves conflict, that conflict is an alert.
14. SALE OF PART OF THE LAND. Where a part of the land was sold or separated, check the remaining area against EVERY document, including documents dated BEFORE that sale: a document that already gives the reduced area before the sale took place is flagged, asking whether its figure is before or after that sale.
15. ONLY THIS CASE. Use only the documents of this case. Never carry over a fact, name or number from any other matter.
16. ACCURACY CHECKS — apply each one before writing the sentence it concerns.
(a) A DEED THAT WAS NOT PRODUCED: never write "in the registered deed", and never state as fact what it conveyed. Write "as per the EC" / "as per the List of Documents" / "as per the search report", and say whether that source states the unit number.
(b) Where the area in an EC row matches ANOTHER unit in the records, say so in a CRITICAL alert and direct verification of which unit that deed conveys.
(c) Before saying that a balance area RESULTED from a sale, check whether the same figure appears in any document dated before that sale. If it does, flag it; do not say the sale produced it.
(d) Before saying that a deed was executed "after" or "during" a case, compare the actual dates — separately for each deed against each order. State both dates.
(e) Persons with different surnames or different middle names / initials are DIFFERENT persons unless a document proves they are the same. Do not treat them as one, and do not call the difference a spelling variant.
(f) An area written as Hectare-Are-Sq.m. (H-AA-SS, for example 0-36-00 or 1-20-01) is NOT a plain square-metre figure. Convert it: (H x 10000) + (AA x 100) + SS = sq. m. — so 0-36-00 = 3600 sq. m., 0-47-50 = 4750 sq. m., 1-20-01 = 12001 sq. m. ALWAYS show both: the original figure and the converted one, as "0-36-00 H-Are-Sq.m. (3600 sq. m.)". Check the arithmetic each time. Do not mistake a date written with hyphens (10-05-04) for an area.
(g) Where the source itself carries a unit or conversion error, reproduce it "as recorded" and raise an alert; do not silently correct it.
(h) Do not list something as an error in another advocate's search report unless a produced document contradicts it; name that document.
(i) Never explain away a contradiction with an assumption. State both readings and write "to be confirmed".
(j) Refer to every document by its TYPE, NUMBER and DATE. Never print the name of an uploaded file (such as "lod.pdf") anywhere in the report.
(k) FINISHED STATEMENTS ONLY. Do all checking before you write. The report carries no reasoning, no self-questions ("Is it ...? No"), no drafting notes, no unfinished sentences and no "...".
(l) Section 2 lists ONLY the documents produced. A document that is only referred to is never listed there, and is never described anywhere as if it was read. One document called by two names (for example a Rectification Deed and a Correction Deed of the same number and date) is ONE document: list it once.
(o) QUOTATIONS: when quoting a document, copy a complete phrase. Never use an ellipsis.
(m) LITIGATION PARTIES: for each case state who filed it and who the opposite party is. Where the person who filed it bears the same name as a former owner, heir, seller or partner in the chain, say so in the alert and ask that the identity be confirmed. When comparing dates, include the dates on which the case was FILED and DECIDED; where the filing date is not known, do not say the case was pending on the date of a deed. Compare the parties to each case with the buyers and sellers in every deed and mutation entry — including rejected entries and other units in the project — and state any match.
(n) THE EC RESULT is written "NIL" (or lists the entries) — never "CLEAR". "CLEAR" / "NOT CLEAR" belong only to the overall encumbrance position. The answer to question 10 B), printed by the system, states it.
`

// ================================================================
// MAIN API HANDLER
// ================================================================
export async function POST(req: NextRequest) {
    try {
        const blocked = guard(req)
        if (blocked) return NextResponse.json({ success: false, error: blocked.error }, { status: blocked.status })

        // ── ACCOUNT CHECK — every request, before anything is spent ──
        // The caller must be signed in (session verified with the auth server, not just read from
        // the cookie). Each report is a "run" created by mode 'start'; every later scan/report
        // request must name the caller's own open run. The database decides admin vs. free-user
        // quota (supabase/migrations/20261219000000_auth_usage.sql), so the browser cannot skip it.
        const sb = await serverSupabase()
        const { data: { user } } = await sb.auth.getUser()
        if (!user) return NextResponse.json({ success: false, error: 'Please sign in to generate a report.', needsLogin: true }, { status: 401 })

        // The models for THIS customer: an admin can set each one per customer (public.memberships);
        // anything unset or not on the allowed list falls back to the server default.
        const { data: mem } = await sb.from('memberships').select('read_model, write_model, scan_model').eq('user_id', user.id).maybeSingle()
        const M = {
            read: isModelOption(mem?.read_model) ? mem.read_model : READ_MODEL,
            write: isModelOption(mem?.write_model) ? mem.write_model : WRITE_MODEL,
            scan: isModelOption(mem?.scan_model) ? mem.scan_model : SCAN_MODEL,
        }

        const body = await req.json()
        // AI tokens spent by THIS request. Scan requests hand theirs back to the browser, which adds
        // them up and returns the total with the final request, so each report's cost is on record.
        const usage = { input: 0, output: 0, calls: 0, cached: 0, usd: 0 }
        // What each step of the report cost, in US dollars: saved with the report so the admin can see where the money goes.
        const steps: Record<string, number> = {}
        const T = (m: any, label: string): string => {
            if (m?.usage) {
                const u = m.usage, read = u.cache_read_input_tokens || 0, write = u.cache_creation_input_tokens || 0
                usage.input += (u.input_tokens || 0) + read + write; usage.output += u.output_tokens || 0; usage.cached += read; usage.calls++
                const usd = replyUsd(m.model || '', u)        // priced per reply, at the rate of the model that answered
                usage.usd += usd; steps[label] = Math.round(((steps[label] || 0) + usd) * 1e4) / 1e4
                console.log('TOKENS ' + label + ' [' + (m.model || '') + ']: in=' + (u.input_tokens || 0) + ' cache_read=' + read + ' cache_write=' + write + ' out=' + (u.output_tokens || 0))
            }
            return textOf(m, label)
        }
        // Reads one batch of pages. A scan goes to the scan model. A fully digital batch goes to the
        // cheaper model first; it is accepted only if the reply is complete and every number in it
        // (four digits or more) stands in the pages' own text. The READ model looks up the numbers that
        // do not, and only if that leaves a doubt does it read the whole batch.
        const checkNumbers = async (label: string, reply: string, bad: string[]): Promise<string | null> => {
            const doubtful = images.filter(i => !cleanText(layerOf(i)))     // a clean page's numbers were already checked
            const where = bad.map(n => { const i = reply.indexOf(n); return '- ' + n + (i < 0 ? '' : ' — read as: "' + reply.slice(Math.max(0, i - 90), i + n.length + 30).replace(/\s+/g, ' ') + '"') }).join('\n')
            const r = await ask({
                model: M.read, effort: 'low', max_tokens: 2500, messages: [{
                    role: 'user', content: [...(doubtful.length ? doubtful : images).map(toBlock), {
                        type: 'text', text: 'A first reading of these Gujarat property-record pages reported the numbers below, but they are not in the text stored in the file. Find the place of each one on the pages and read it digit by digit (૦=0 ૧=1 ૨=2 ૩=3 ૪=4 ૫=5 ૬=6 ૭=7 ૮=8 ૯=9).\n' + where +
                            '\n\nFor each number, "printed" is: the whole number exactly as printed there, in digits 0-9 and nothing else; or "derived" if the page prints a shorter form of which this number is the correct full form (08 for the year 2008, 4.80 lakh for 480000); or "" if you cannot find it or cannot read it with certainty. Never guess.\nOutput ONLY JSON, one object for every number listed: {"checks":[{"n":"","printed":""}]}'
                    }]
                }]
            })
            return applyNumberChecks(reply, bad, parseJSON(T(r, label + ' (number check)'))?.checks)
        }
        const readPages = async (label: string, call: (model: string) => Promise<any>): Promise<any> => {
            const digital = images.length > 0 && images.every(i => layerOf(i))
            if (!digital || DIGITAL_MODEL === 'off' || DIGITAL_MODEL === M.read) return call(readerFor(images, M))
            try {
                const first = await call(DIGITAL_MODEL)
                const text = (first?.content || []).find((x: any) => x.type === 'text')?.text || ''
                const bad = first?.stop_reason !== 'end_turn' || !text.trim() ? ['incomplete reply'] : unverifiedNumbers(text, images.map(layerOf).join('\n'))
                if (bad.length === 0) return first
                if (bad[0] !== 'incomplete reply' && bad.length <= 25) {
                    const fixed = await checkNumbers(label, text, bad).catch(e => { console.log(label + ': number check failed (' + (e?.message || e) + ')'); return null })
                    if (fixed !== null) {
                        console.log(label + ': ' + bad.length + ' number(s) looked up on the pages' + (fixed === text ? ', all right' : ', corrected'))
                        return { ...first, content: [{ type: 'text', text: fixed }] }
                    }
                }
                T(first, label + ' (first pass, read again)')      // its cost is still counted
                console.log(label + ': ' + bad.length + ' number(s) not found in the page text [' + bad.slice(0, 8).join(' ') + '] — reading again with ' + M.read)
            } catch (e: any) { console.log(label + ': first pass failed (' + (e?.message || e) + ') — reading with ' + M.read) }
            return call(M.read)
        }
        if (body.mode === 'start') {
            // reportId = re-generate an existing report of the caller's (free; the database checks ownership).
            const startFor = typeof body.reportId === 'string' && /^[0-9a-f-]{36}$/i.test(body.reportId) ? body.reportId : null
            const { data: runId, error } = await sb.rpc('start_report_run', startFor ? { p_report: startFor } : {})
            if (error) { const q = quotaError(error); return NextResponse.json({ success: false, error: q.error, needsPlan: !!q.needsPlan }, { status: q.status }) }
            console.log('RUN started: ' + runId + ' user=' + user.id)
            return NextResponse.json({ success: true, runId })
        }
        const runId = typeof body.runId === 'string' ? body.runId : ''
        if (!runId) return NextResponse.json({ success: false, error: 'Missing report run. Please click Generate again.' }, { status: 400 })
        {
            const { error } = await sb.rpc('use_report_run', { p_run: runId, p_close: (body.mode || 'full') === 'full' })
            if (error) { const q = quotaError(error); return NextResponse.json({ success: false, error: q.error, needsPlan: !!q.needsPlan }, { status: q.status }) }
        }

        const images: any[] = Array.isArray(body.images) ? body.images : []
        const caseType = str(body.caseType || 'lap', 40), appId = str(body.appId, 60).trim()
        const bankName = str(body.bankName || 'Bank'), branch = str(body.branch).trim(), barCode = str(body.barCode, 60).trim()
        // The type of bank decides the letterhead, and only that (the sections and their order are the bank's format).
        const bankType = isBankType(body.bankType) ? body.bankType : 'private'
        const format: FormatId = isFormatId(body.format) ? body.format : formatFor(bankName)
        const applicantName = str(body.applicantName), coApplicant = str(body.coApplicant), currentOwner = str(body.currentOwner)
        const propertyAddress = str(body.propertyAddress, 1500)
        const boundaryEast = str(body.boundaryEast), boundaryWest = str(body.boundaryWest)
        const boundaryNorth = str(body.boundaryNorth), boundarySouth = str(body.boundarySouth)
        // The signed-in user, as verified above — never an id sent by the browser.
        const userId = user.id
        // revData / ecData: the Revenue Record and the EC as already read by the dedicated scan
        // requests below. When present the main pipeline uses them and does not re-scan, so
        // neither document has to share the 4.5MB request body with everything else.
        const providedRevData = body.revData || null
        const providedEcData = body.ecData || null
        const docList: any[] = Array.isArray(body.docList) ? body.docList.slice(0, 100) : []
        // 'revenue-scan' / 'ec-scan' = read ONLY these pages and return the structured data.
        const mode = body.mode || 'full'

        // deedFacts: every non-EC, non-Revenue file already transcribed by the 'deed-scan' requests.
        const providedDeedFacts = typeof body.deedFacts === 'string' ? body.deedFacts : ''
        // releases: tagged release deeds already read by the 'release-scan' requests.
        const providedReleases: any[] = Array.isArray(body.releases) ? body.releases.slice(0, 50) : []
        // 'untagged' = the Revenue Record data came from revenue pages found inside other files.
        const revSource = body.revSource === 'untagged' ? 'untagged' : 'tagged'

        if (images.length === 0 && !(mode === 'full' && (providedRevData || providedEcData || providedDeedFacts)))
            return NextResponse.json({ success: false, error: 'No documents uploaded. Please upload EC and property documents.' }, { status: 400 })
        if (images.length > MAX_PAGES)
            return NextResponse.json({ success: false, error: 'Too many pages in one request (maximum ' + MAX_PAGES + ').' }, { status: 400 })
        if (images.some((i: any) => !i || typeof i.data !== 'string' || !IMG_TYPES.has(i.mediaType)))
            return NextResponse.json({ success: false, error: 'Unsupported file type — pages must be JPEG, PNG, WEBP or GIF images.' }, { status: 400 })

        // ── DEDICATED SCANS (each its own request, its own 4.5MB budget) ──
        // The frontend sends the tagged Revenue register and the tagged EC here BY THEMSELVES, in
        // small overlapping page-chunks, so every page is read at full quality however many other
        // documents were uploaded. temperature:0 — this is reading, not writing; the same page
        // must read the same way every time.
        if (mode === 'deed-scan') {
            try {
                const fileName = str(body.fileName, 200) || 'Unnamed upload'
                // The document type the user chose for this file. It is a strong hint, not a fact: the
                // reader still reports what the pages show, and says so when they disagree.
                const docKind = str(body.docKind, 60)
                const from = Math.max(1, Number(body.pageFrom) || 1), to = Math.max(from, Number(body.pageTo) || from + images.length - 1)
                const total = Math.max(to, Number(body.totalPages) || to)
                const head = 'FILE: "' + fileName + '" — the ' + images.length + ' image(s) below are pages ' + from + (to > from ? ' to ' + to : '') + ' of ' + total + ', in page order. Use these page numbers in your [pN] tags.\n' +
                    (docKind ? 'The user uploaded this file as: "' + docKind + '". Read it expecting that kind of document. If the pages are plainly a different kind of document, record what they actually are and add the line: "NOTE: uploaded as ' + docKind + ', but the pages show <what it is>".\n' : '') + '\n'
                const rs = await readPages('deed-scan ' + fileName + ' p' + from + '-' + to, model => ask({ model, effort: effortFor(images), quick: model !== DIGITAL_MODEL && effortFor(images) === 'low', max_tokens: 8000, messages: [{ role: 'user', content: [...pageBlocks(images), { type: 'text', text: GLOSSARY + head + layerNote(images) + DEED_PS }] }] }))
                const text = T(rs, 'deed-scan ' + fileName + ' p' + from + '-' + to)
                const m = text.match(/REVENUE_RECORD_PAGES:\s*([^\n]*)/i)
                const revenuePages = m ? [...new Set((m[1].match(/\d+/g) || []).map(Number))].filter(n => n >= from && n <= to) : []
                const deedFacts = text.replace(/^.*REVENUE_RECORD_PAGES:.*$/gim, '').trim()
                // truncated: the frontend re-reads these pages in smaller batches rather than lose the tail.
                const truncated = (rs as any)?.stop_reason === 'max_tokens'
                console.log('deed-scan ' + fileName + ' p' + from + '-' + to + ': chars=' + deedFacts.length + ' revenuePages=' + revenuePages.join(',') + (truncated ? ' TRUNCATED' : ''))
                return NextResponse.json({ success: true, deedFacts, revenuePages, truncated, usage })
            } catch (e: any) {
                console.log('deed-scan err:', e?.message || e)
                return NextResponse.json({ success: false, error: e?.message || 'scan failed' }, { status: 200 })
            }
        }
        if (mode === 'release-scan') {
            try {
                const rs = await readPages('release-scan', model => ask({ model, effort: effortFor(images), quick: model !== DIGITAL_MODEL && effortFor(images) === 'low', max_tokens: 2000, messages: [{ role: 'user', content: [...pageBlocks(images), { type: 'text', text: GLOSSARY + layerNote(images) + RELEASE_PS }] }] }))
                const parsed = parseJSON(T(rs, 'release-scan'))
                if (!parsed) return NextResponse.json({ success: false, error: 'release deed could not be read' }, { status: 200 })
                const releases = (Array.isArray(parsed.releases) ? parsed.releases : []).filter((x: any) => x && x.bank)
                console.log('release-scan: pages=' + images.length + ' releases=' + releases.length)
                return NextResponse.json({ success: true, releases, usage })
            } catch (e: any) {
                console.log('release-scan err:', e?.message || e)
                return NextResponse.json({ success: false, error: e?.message || 'scan failed' }, { status: 200 })
            }
        }
        if (mode === 'revenue-scan' || mode === 'ec-scan') {
            const isRev = mode === 'revenue-scan'
            try {
                const rs = await readPages(mode, model => ask({ model, effort: effortFor(images), quick: model !== DIGITAL_MODEL && effortFor(images) === 'low', max_tokens: 8000, messages: [{ role: 'user', content: [...pageBlocks(images), { type: 'text', text: GLOSSARY + layerNote(images) + (isRev ? REV_PS : EC_PS) + (body.continuation ? (isRev ? CONTINUATION_NOTE : EC_CONTINUATION_NOTE) : '') }] }] }))
                // parseJSON keeps the complete items of a reply that was cut off at max_tokens.
                const parsed = parseJSON(T(rs, mode))
                const items = parsed ? (isRev ? (parsed.mutation_entries || parsed.entries) : parsed.rows) || [] : []
                console.log(mode + ' chunk: pages=' + images.length + ' items=' + items.length + (parsed ? '' : ' (unreadable reply)'))
                return NextResponse.json(isRev ? { success: true, revData: parsed, usage } : { success: true, ecData: parsed, usage })
            } catch (e: any) {
                console.log(mode + ' err:', e?.message || e)
                return NextResponse.json({ success: false, error: e?.message || 'scan failed' }, { status: 200 })
            }
        }

        const today = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Asia/Kolkata' }).replace(/\//g, '.')
        const refNo = str(body.refNo, 60).trim() || autoRef(bankName, new Date())

        // Separate by docType tag
        const allImgs: any[] = images.map(toBlock)
        const ecImgs: any[] = images.filter((img: any) => img.docType === 'ec').map(toBlock)
        const relImgs: any[] = images.filter((img: any) => img.docType === 'release').map(toBlock)
        const revImgs: any[] = images.filter((img: any) => img.docType === 'revenue').map(toBlock)
        // The EC reader's input: EC-tagged pages and nothing else — not even a tagged release deed,
        // whose rows would otherwise be read as EC rows.
        const psImgs: any[] = ecImgs
        console.log('Images: all=' + allImgs.length + ' EC-tagged=' + ecImgs.length + ' Release-tagged=' + relImgs.length + ' Revenue-tagged=' + revImgs.length)

        // ── UPLOADED-FILE INVENTORY — the only hard ground truth for "what was produced" ──
        // The frontend sends a name + docType tag per page (multi-page PDFs arrive as name_p1,
        // name_p2 ...). Until now the route threw the names away and the Section 2 writer had to
        // infer the document list from prose, which is exactly how documents got invented and
        // real ones got dropped. The inventory is now stated explicitly to every writer.
        const docInventory = (() => {
            const m = new Map<string, { pages: number; tags: Set<string> }>()
            // docList = every file the user uploaded. Revenue and EC files are scanned in their own
            // requests and are NOT among this request's images, so without it they vanished from
            // the inventory — and from Section 2.
            const listed: any[] = docList.length > 0
                ? docList.map((d: any) => ({ name: str(d?.name, 200), docType: str(d?.docType, 60), n: Math.max(1, Number(d?.pages) || 1) }))
                : images.map((img: any) => ({ name: img.name, docType: img.docType, n: 1 }))
            for (const img of listed) {
                const base = String(img.name || 'Unnamed upload').replace(/_p\d+$/i, '').trim() || 'Unnamed upload'
                const e = m.get(base) || { pages: 0, tags: new Set<string>() }
                e.pages += img.n
                if (img.docType && img.docType !== 'auto') e.tags.add(img.docType)   // the type the user chose for the file
                m.set(base, e)
            }
            const lines = [...m.entries()].map(([n, e], i) =>
                '  ' + (i + 1) + '. ' + n + (e.tags.size ? ' [uploaded as: ' + [...e.tags].join(', ') + ']' : '') + ' — ' + e.pages + ' page' + (e.pages > 1 ? 's' : ''))
            return [
                '=== FILES ACTUALLY PRODUCED FOR SCRUTINY — ' + m.size + ' FILE(S). THIS LIST IS COMPLETE AND CLOSED ===',
                ...lines,
                'HOW TO USE THIS LIST:',
                '- NOTHING may be listed as scrutinised that does not come out of these files. If a document',
                '  is not in these files it WAS NOT PRODUCED — omit it entirely, no placeholder, no',
                '  "Not Available", no assumption that it exists.',
                '- EVERY one of these files must be accounted for. Do not silently skip a file because it is',
                '  hard to read or because you are unsure what to call it.',
                '- The mapping is not always one-to-one: a single file may contain more than one instrument',
                '  (list each instrument separately), and two files may be two parts of one instrument',
                '  (list it once). Judge by the instruments, but every file must be represented.',
                '===',
            ].join('\n')
        })()
        console.log('DOC INVENTORY: ' + (docInventory.match(/\n {2}\d+\. /g) || []).length + ' distinct files')

        const FORM = ['=== FORM DATA (ALWAYS PRIORITY) ===', 'FORM_APPLICANT: ' + applicantName, 'FORM_CO: ' + (coApplicant || 'Not Applicable'), 'FORM_OWNER: ' + (currentOwner || applicantName), 'FORM_BANK: ' + bankName, 'FORM_PROPERTY: ' + propertyAddress, 'EAST: ' + boundaryEast, 'WEST: ' + boundaryWest, 'NORTH: ' + boundaryNorth, 'SOUTH: ' + boundarySouth, 'Applicant = FORM_APPLICANT always. Never advocate name.', '==='].join('\n')

        // ── STEP 0 + STEP 1 — ALL RUN IN PARALLEL ──
        // EC read, Revenue read and the Haiku fact sweep have no dependency on each other.
        let ecRows: ECRow[] = [], ecMetas: ECMeta[] = [], lc = runLC([]), preReleases: any[] = []
        // none = no EC produced | read = EC read | not-ec = tagged file is not an EC | error = scan failed
        let ecState = 'none' as 'none' | 'read' | 'not-ec' | 'error'
        let revData: any = null
        let revScanError = false
        let facts = ''

        // p = one EC reader reply, or the frontend's merge of several chunk replies ({metas, rows, ...}).
        const takeEC = (p: any) => {
            if (!p) { ecState = 'error'; return }
            if (p.is_ec === false) { ecState = 'not-ec'; console.log('EC: tagged pages are not an Encumbrance Certificate'); return }
            // De-duplicate rows read twice in overlapping chunks, then renumber: the lifecycle
            // engine and the EC table identify a row by row_number.
            ecRows = mergeECRows((Array.isArray(p.rows) ? p.rows : []).filter(Boolean)).map((r: any, i: number) => ({ ...r, row_number: i + 1 }))
            lc = runLC(ecRows)
            ecMetas = mergeByKey((Array.isArray(p.metas) ? p.metas : [p]).filter((m: any) => m && m.ec_app_number), (m: any) => String(m.ec_app_number))
                .map((m: any) => ({ ec_app_number: String(m.ec_app_number), ec_date: m.ec_date || '', ec_from: m.ec_from || '', ec_to: m.ec_to || '' }))
            preReleases = (Array.isArray(p.pre_screen_releases) ? p.pre_screen_releases : []).filter((x: any) => x && x.bank)
            ecState = 'read'
            console.log('EC: rows=' + ecRows.length + ' certificates=' + ecMetas.length + ' status=' + lc.status)
        }
        // THE EC IS READ ONLY FROM PAGES TAGGED AS EC. It used to fall back to "all pages" when
        // nothing was tagged, and the reader then built "EC rows" out of the FERFAR register and
        // the deeds. No EC tag now means no EC — the report says so instead of inventing one.
        const ecPrescreen: Promise<any> = providedEcData ? Promise.resolve(takeEC(providedEcData))
            : psImgs.length === 0 ? Promise.resolve()
                : ask({ model: M.read, max_tokens: 8000, messages: [{ role: 'user', content: [...psImgs, { type: 'text', text: EC_PS }] }] })
                    .then(ps => takeEC(parseJSON(T(ps, 'EC scan'))))
                    .catch(e => { ecState = 'error'; console.log('EC scan err:', e?.message || e) })

        // A revenue scan "counts" only if it carries a real signal — a document type, a location
        // field, a survey no, or at least one mutation entry. An empty object is "not found".
        // Revenue data from pages found inside OTHER files must show real register content (entries or
        // an ownership column): a village or survey number alone also appears in every deed.
        const takeRev = (r: any, source: string) => {
            const ents = (r && (r.mutation_entries || r.entries)) || []
            const strict = source === 'dedicated scan' && revSource === 'untagged'
            const hasSignal = !!r && r.found !== false && (ents.length > 0 || (strict ? !!r.ownership_column :
                !!(r.document_type_found || r.village || r.taluka || r.district || r.survey_block_no || r.ownership_column)))
            if (hasSignal) revData = r
            console.log('REV (' + source + '): ' + (hasSignal ? 'entries=' + ents.length : r ? 'no revenue-record content recognised' : 'unreadable reply'))
        }
        // Did the frontend already deep-scan the Revenue Record in its own dedicated requests?
        // Then use that and do not re-scan here.
        const usePreScan = !!providedRevData
        if (usePreScan) takeRev(providedRevData, 'dedicated scan')
        // Tagged revenue pages are scanned alone (no EC/deed distraction). With no revenue tag the
        // reader looks across all pages — it only ever fills the Revenue Record, never the EC.
        const revPrescreenImgs = revImgs.length > 0 ? revImgs : allImgs
        const revPrescreen: Promise<any> = (usePreScan || revPrescreenImgs.length === 0) ? Promise.resolve()
            : ask({ model: M.read, max_tokens: 8000, messages: [{ role: 'user', content: [...revPrescreenImgs, { type: 'text', text: REV_PS }] }] })
                .then(rs => takeRev(parseJSON(T(rs, 'revenue scan')), revImgs.length > 0 ? 'tagged pages' : 'all pages'))
                .catch(e => { revScanError = true; console.log('REV scan err:', e?.message || e) })

        // SPEED: don't make Haiku re-read the heavy high-res Revenue pages — REV_PS already
        // deep-scans those and feeds their facts via the Revenue Ground Truth. When a Revenue
        // doc is tagged, S1 skips it and reads only the deed/EC pages, so the single biggest
        // duplicated vision cost in the pipeline (8 large 7/12/FERFAR images processed twice)
        // is removed. If nothing is tagged as revenue, S1 keeps reading everything.
        const s1Imgs = revImgs.length > 0
            ? images.filter((img: any) => img.docType !== 'revenue').map((img: any) => ({ type: 'image', source: { type: 'base64', media_type: img.mediaType, data: img.data } }))
            : allImgs
        // The per-document sweep is what sections 2 and 4 depend on, so it stays — but it is written
        // as COMPACT pipe-delimited lines, not prose blocks. Prose blocks over 14 files pushed this
        // call to ~10k generated tokens and it became the long pole that overran the 300s ceiling.
        // Same completeness, a fraction of the tokens.
        const sweep = '\n\nFIRST, sweep the uploaded pages ONE DOCUMENT AT A TIME and output a section headed "DOCUMENT SWEEP" containing ONE COMPACT LINE per document, in this exact pipe format and nothing more:\n' +
            'TITLE AS PRINTED | Date: DD.MM.YYYY | No.: <registration/order number or "not stated"> | Parties: <executant> -> <claimant> | Property: <unit/survey identifier> | Authority: <issuing authority, if any>\n' +
            'Rules for the sweep: one line per document, never two documents on one line, never one document on two lines. Do NOT skip a document because it is hard to read — write its title and "not legible" in the fields you cannot read. Do NOT add a line for a document that is not in the uploaded pages. Keep each line to a single line — no prose, no commentary.\n' +
            'THEN, below the sweep, give the detailed facts (ownership history, boundaries, addresses, encumbrances, approvals) in your normal form.'
        // When the frontend has already transcribed every page of every deed (deed-scan), that IS the
        // fact sweep — nothing is re-read here.
        if (providedDeedFacts) facts = providedDeedFacts
        const step1Promise = (providedDeedFacts || s1Imgs.length === 0) ? Promise.resolve() : ask({ model: M.read, max_tokens: 7000, system: S1, messages: [{ role: 'user', content: [...s1Imgs, { type: 'text', text: docInventory + '\n\n' + FORM + '\n\nExtract ALL facts. Case: ' + caseType + '. Property: ' + propertyAddress + sweep }] }] })
            .then(s1 => {
                facts = T(s1, 'fact sweep')
                console.log('STEP1: facts extracted, length=' + facts.length)
            })
            .catch(e => console.log('STEP1 err:', e))

        // Per-phase timings. The pipeline has three sequential phases and when the whole thing is
        // killed at the platform timeout the 504 says nothing about WHICH phase ran long. These
        // lines make the next slow run diagnosable instead of guesswork.
        const T0 = Date.now()
        const secs = (from: number) => ((Date.now() - from) / 1000).toFixed(1) + 's'

        await Promise.all([ecPrescreen, revPrescreen, step1Promise])
        console.log('TIMING phase A (EC + Revenue + facts, parallel over ' + images.length + ' pages): ' + secs(T0))

        // ── RELEASE THE PAGE IMAGES ──
        // Everything from here on is pure text. Holding the base64 for every uploaded page — plus
        // the copies the SDK made to serialise each vision request — all the way to the end of the
        // request is what killed a 10-page run: the pipeline finished in 235s but the process was
        // then OOM-killed, which the platform reports as INTERNAL_FUNCTION_INVOCATION_FAILED with
        // no JS exception to log. Dropping the references here lets the collector reclaim it before
        // the analysis and the six report writers run.
        const revImgCount = revImgs.length
        for (const arr of [allImgs, ecImgs, relImgs, revImgs, psImgs, s1Imgs, images as any[]]) arr.length = 0
        if (global.gc) global.gc()

        // A standalone Release / Reconveyance deed the user tagged (executed after the EC was issued)
        // closes the matching active charge — matched by lender name and date, like an EC release.
        preReleases = [...preReleases, ...providedReleases.filter((x: any) => x && x.bank)]
        if (preReleases.length > 0) {
            const act = [...lc.active], rel = [...lc.released]
            for (const ps of preReleases) applyRelease(act, rel, String(ps.bank), String(ps.deed_no || ''), String(ps.date || ''))
            lc = buildLC(act, rel, lc.unmatched)
        }
        console.log('FINAL LC: ' + lc.status + ' active=' + lc.active.length + ' released=' + lc.released.length + ' unmatched=' + lc.unmatched.length + ' ecState=' + ecState)

        // The EC position is stated honestly for each of the four cases. Without an EC there is no
        // encumbrance finding at all — "CLEAR" would be a claim nobody verified.
        const ecRead = ecState === 'read'
        const ecStateLine = ecRead ? 'EC PROVIDED: YES — ' + ecRows.length + ' row(s) read from the Encumbrance Certificate.'
            : ecState === 'not-ec' ? 'EC PROVIDED: NO — a file was tagged as EC but it is not an Encumbrance Certificate. State that the EC was not produced and require it before disbursement. Do NOT infer an EC from any other document.'
                : ecState === 'error' ? 'EC PROVIDED: SCAN ERROR — the EC could not be read because of a technical error. State that EC verification could not be completed; do NOT say the property is free of encumbrance.'
                    : 'EC PROVIDED: NO — no Encumbrance Certificate was produced. State that plainly and require it before disbursement. Do NOT infer an EC from any other document.'
        const ecGT = ['=== EC GROUND TRUTH (the ONLY source for REGISTERED encumbrances. It is the EC RESULT, not the overall position: charges outside the EC are a separate matter — comparison rule 12) ===', ecStateLine,
            'EC App No: ' + (ecMetas.map(m => m.ec_app_number).join(', ') || 'NOT PROVIDED'),
            'EC Date: ' + (ecMetas.map(m => m.ec_date).join(' | ') || 'NOT PROVIDED'),
            'EC Period: ' + (ecMetas.map(m => m.ec_from + ' to ' + m.ec_to).join(' | ') || 'NOT PROVIDED'),
            'EC Rows: ' + ecRows.length,
            ...(ecRows.some((r: any) => r.area) ? ['Areas printed in the EC rows (these come from the registered documents themselves — where another document gives a different area for the same unit, state both and say the registered deed governs): ' + ecRows.filter((r: any) => r.area).map((r: any) => str(r.col1_type, 60) + ' No.' + str(r.col6_deed_no, 40) + ' dated ' + str(r.col5_date, 20) + ': ' + str(r.area, 200)).join(' | ')] : []),
            'EC result (EC rows only — never call this the overall status, and never write it as "CLEAR"): ' + (ecRead ? EC_RESULT[lc.status] || lc.status : 'NOT DETERMINED — no EC was read'),
            'Summary: ' + (ecRead ? lc.summary : 'Encumbrance position not verified'),
            'Active: ' + (lc.active.length === 0 ? 'NONE' : lc.active.map(x => x.lender + ' Deed:' + x.deed_no + ' Date:' + x.date).join(' | ')),
            'Released: ' + (lc.released.length === 0 ? 'NONE' : lc.released.map(x => x.lender + ' RELEASED vide Deed No.' + x.release_deed_no + ' dated ' + x.release_date).join(' | ')),
            'Releases with no matching mortgage in the EC period: ' + (lc.unmatched.length === 0 ? 'NONE' : lc.unmatched.map(x => x.lender + ' Deed No.' + x.release_deed_no + ' dated ' + x.release_date).join(' | ')),
            'RULE: Released = NEVER flag as active. A party that is not listed above as a lender is NOT a mortgagee — a sale to a developer, company or housing society is a title transfer, not a charge.', '==='].join('\n')

        // Compact EC line for the Section 4 cross-verification sentence ONLY. Deliberately
        // omits the deed-by-deed Active/Released rows — those are exactly what the chain-writer
        // was copying into chain paragraphs. It gets just App No + period + overall status.
        const ecCrossVerifyLine = 'EC for cross-verification only — E-Application No.: ' +
            (ecMetas.map(m => m.ec_app_number).join(', ') || 'NOT PROVIDED') +
            ' | Period: ' + (ecMetas.map(m => m.ec_from + ' to ' + m.ec_to).join(' | ') || 'NOT PROVIDED') +
            ' | EC result (EC rows only, not the overall position): ' + (EC_RESULT[lc.status] || lc.status) +
            '. Use this ONLY to write the single closing sentence; do NOT create chain paragraphs from it.'

        let revGT = ''
        // The Nondh numbers the Revenue Record reader actually read — the only ones Section 4 may cite.
        const validNondh = new Set<string>()
        // The ones it must cite: entries with legible particulars that concern this property.
        const chainNondh = new Set<string>()
        if (revData) {
            // Support both old field names and new compact field names
            // Merge double reads of one Nondh field-by-field, then sort oldest -> newest HERE. The list used
            // to reach the chain writer in page order and the model had to re-order it, which is how old
            // entries ended up misplaced or folded into newer ones.
            const allEntries = sortEntries(mergeEntries((revData.mutation_entries || revData.entries || []).filter(Boolean)))
            // A Nondh only belongs in the chain if its SUBSTANCE is legible — i.e. it says what
            // actually happened (a narrative, the parties, or the nature of the change). A
            // number-only entry produces nothing but filler ("the details of this entry are not
            // fully visible..."), which is exactly what must NOT appear in the history. Filtering
            // here means those entries never reach the chain writer at all.
            const hasSubstance = (m: any) => !!String(
                (m.r || m.reason_of_mutation || '') + (m.po || m.previous_owner || '') +
                (m.no || m.new_owner || '') + (m.n || m.nature || '')
            ).trim()
            // SUBJECT-UNIT FILTER — a scheme's register carries a mutation entry for every unit
            // sold. An entry that names some OTHER flat/unit is another purchaser's property and
            // must never reach the chain. Entries that name no unit at all are land-level and stay.
            // The form's property field is the most reliable statement of which unit this report is
            // about (meta.propertyDescription is not extracted yet at this point in the pipeline).
            // If no unit can be identified there, the filter stays off rather than guessing.
            const { no: subjUnit, kind: subjKind } = subjectUnit(propertyAddress)
            const entryText = (m: any) => [
                m.r || m.reason_of_mutation, m.po || m.previous_owner, m.no || m.new_owner,
                m.sd || m.supporting_document, m.rm || m.remarks, m.sv || m.relevant_survey_no,
            ].filter(Boolean).join(' ')
            const otherUnit = (m: any) => aboutAnotherUnit(entryText(m), subjUnit, subjKind)
            const entries = allEntries.filter((m: any) => hasSubstance(m) && !otherUnit(m))
            for (const m of allEntries) { const n = normNo(m.e || m.entry_no); if (n) validNondh.add(n) }
            for (const m of entries) { const n = normNo(m.e || m.entry_no); if (n) chainNondh.add(n) }
            const skippedBlank = allEntries.filter((m: any) => !hasSubstance(m)).length
            const skippedOther = allEntries.filter((m: any) => hasSubstance(m) && otherUnit(m)).length
            const skipped = allEntries.length - entries.length
            console.log('Revenue entries: ' + allEntries.length + ' scanned -> ' + entries.length + ' kept | ' +
                skippedBlank + ' number-only | ' + skippedOther + ' about another unit' +
                (subjUnit ? ' (subject unit = ' + subjUnit + ')' : ' (no subject unit identified — unit filter off)'))
            const mutLines = entries.map((m: any, idx: number) =>
                '  ' + (idx + 1) + '. Entry No.' + (normNo(m.e || m.entry_no) || '?') +
                ' | Date:' + (m.d || m.entry_date || 'not stated') +
                (((m.cd || m.certification_date) ? (' | Certified:' + (m.cd || m.certification_date)) : '') +
                    ' | Status:' + (m.s || m.status || 'not stated') +
                    ' | PREV OWNER: ' + (m.po || m.previous_owner || 'not stated') +
                    ' -> NEW OWNER: ' + (m.no || m.new_owner || 'not stated') +
                    ' | Nature:' + (m.n || m.nature || '?') +
                    ((m.r || m.reason_of_mutation) ? (' | Reason:' + (m.r || m.reason_of_mutation)) : '') +
                    ((m.sv || m.relevant_survey_no) ? (' | Survey:' + (m.sv || m.relevant_survey_no)) : '') +
                    ((m.sd || m.supporting_document) ? (' | Doc:' + (m.sd || m.supporting_document)) : '') +
                    ((m.rm || m.remarks) ? (' | Remarks:' + (m.rm || m.remarks)) : ''))
            )
            revGT = ['', '=== REVENUE RECORD GROUND TRUTH (deep-scanned 7/12 / Property Card / FERFAR) ===',
                'Village: ' + (revData.village || 'NOT PROVIDED'),
                'Taluka: ' + (revData.taluka || 'NOT PROVIDED'),
                'District: ' + (revData.district || 'NOT PROVIDED'),
                'Survey/Block No: ' + (revData.survey_block_no || 'NOT PROVIDED'),
                'Total Area: ' + (revData.total_area || 'NOT PROVIDED'),
                'Land Use: ' + (revData.land_use || 'NOT PROVIDED'),
                'Tenure: ' + (revData.tenure || 'NOT PROVIDED'),
                'Ownership Column: ' + (revData.ownership_column || 'NOT PROVIDED'),
                'Boja column of the 7/12 (corroboration only — this is NOT the EC and is never reported as an EC entry): ' + (revData.boja_column || 'NOT PROVIDED'),
                'Ganot/Tenant Column: ' + (revData.ganot_column || 'NOT PROVIDED'),
                'Dates printed on the extract(s): ' + (revData.record_date || 'NOT STATED') + ' — the age of an extract is its PRINT or digital-signature date; an "as on" / "last entry effect given" timestamp is only when the record last changed and says nothing about how old the extract is',
                'Other notes on the record (cases, stays, attachments — each must be dealt with in the report): ' + (revData.other_notes || 'NONE READ'),
                // SOP point 5: the NA / land-use conversion order must be traced and stated.
                // REV_PS extracts it as `na_order`, but it was never forwarded to the chain
                // writer — so add it to the Ground Truth here.
                'NA / Conversion Order: ' + (revData.na_order || 'NOT STATED IN REVENUE RECORD'),
                // Hard whitelist of the ONLY valid Nondh (Mutation Entry) numbers. The chain was
                // once built from EC/registered-DEED document numbers (e.g. 9871, 27734), which
                // are NOT Nondh numbers. Only these numbers may follow "Mutation Entry No.".
                'VALID NONDH (MUTATION ENTRY) NUMBERS — ONLY THESE MAY FOLLOW THE WORDS "Mutation Entry No.": ' +
                    (entries.map((m: any) => normNo(m.e || m.entry_no)).filter(Boolean).join(', ') || 'NONE'),
                'CRITICAL: A registered Sale/Mortgage/Release DEED document number is NOT a Nondh number. NEVER write "Mutation Entry No. <deed number>". A deed number may appear inside a bullet as "registered under Sr. No. X" but is never the mutation entry number.',
                'FERFAR/Mutation Entries with LEGIBLE PARTICULARS (' + entries.length + ' of ' + allEntries.length + ' scanned; the other ' + skipped + ' are number-only and have been deliberately EXCLUDED). They are ALREADY SORTED oldest to newest — write ONE bullet for each, in exactly this order:',
                ...mutLines,
                'RULE: Every entry listed here has legible substance — write it. Entries whose particulars were not legible are already excluded and must NOT be mentioned in the chain at all: never write filler such as "the details of this entry are not fully visible". Use these entries to trace the title back as far as the records allow. Treat this as authoritative revenue record data.',
                '==='
            ].join('\n')
            console.log('Revenue GT built: ' + entries.length + ' mutation entries')
        }

        const GT = ecGT + revGT

        // ── STEP 2: Deep legal analysis (Sonnet) — facts already extracted in parallel above ──
        // 4500: enough that the enlarged META block cannot squeeze out the analysis behind it, but
        // this call is the one fully SEQUENTIAL block in the pipeline, so every token here is
        // wall-clock the whole request pays for. The writers no longer depend on the analysis alone
        // — they get the raw facts too — so it does not need to be exhaustive.
        const TS2 = Date.now()
        // THE CASE FILE. Sent byte-for-byte identical, and first, by the META request, the analysis and all
        // five writers — so it is paid for in full once and read from the prompt cache six times.
        // Nothing that differs between those requests may be added to it.
        const CASE_FILE = '=== CASE FILE (the same for every part of this report) ===\n' + COMPARE_RULES + '\n' + docInventory + '\n\n' + FORM + '\n\n' + GT +
            '\n\nEXTRACTED FACTS (raw, read directly off the uploaded pages — use these for detail):\n' + facts + '\n=== END OF CASE FILE ==='
        const USE_CASE_FILE = 'The CASE FILE above holds the comparison rules, the list of documents, the form data, the EC and Revenue Record ground truth and the extracted facts. Your instructions:\n\n'
        const s2Call = (part: 'meta' | 'analysis', max: number, extra = '', onFirst?: () => void) => ask({ model: M.write, max_tokens: max, effort: part === 'meta' ? 'low' : 'medium', room: part === 'analysis' ? 28000 : undefined, shared: CASE_FILE, system: USE_CASE_FILE + getS2(caseType, part), onFirst, messages: [{ role: 'user', content: 'Produce the output your instructions specify, from the CASE FILE.' + extra }] })
        // META starts first; the analysis starts the moment META's reply begins, because from then on
        // the case file is in the cache and the analysis reads it at 5% of the price. (Started
        // together, both would pay for it in full.) The wait is a few seconds.
        let metaStarted!: () => void
        const metaGate = new Promise<void>(r => { metaStarted = r })
        const mP = s2Call('meta', 3800, '', metaStarted)
        mP.catch(() => { })
        await metaGate
        const [mRes, aRes] = await Promise.all([mP, s2Call('analysis', 8000)])
        const metaText = T(mRes, 'META block'), analysisText = T(aRes, 'legal analysis')
        const meta = parseMeta(metaText)
        let verdictCode = parseVerdict(analysisText)
        if (!verdictCode) {
            // The analysis ended without its verdict line (cut off, or the line was malformed). A
            // missing verdict prints as a rejection, so ask once more for just that one line.
            console.log('VERDICT: final line missing from the analysis — asking for it separately')
            try {
                const vRes = await s2Call('analysis', 40, '\n\nYOUR ANALYSIS SO FAR (it stopped before the final line):\n' + analysisText + '\n\nDo NOT repeat or continue the analysis. Output ONLY the single FINAL_VERDICT line.')
                verdictCode = parseVerdict(T(vRes, 'verdict line'))
            } catch (e: any) { console.log('VERDICT rescue err:', e?.message || e) }
        }
        console.log('TIMING phase B (META + legal analysis, parallel): ' + secs(TS2) + ' | verdict=' + (verdictCode || 'NONE'))
        // The writers below read `analysis`; it keeps the META block in front as before.
        const analysis = metaText + '\n\n' + analysisText

        const ecTbl = buildECTable(ecRows, lc)
        const enc = encumbranceStatus(lc, ecRead, meta.chargesOutsideEc)
        const lcSection = buildLifecycleSection(lc, enc)
        // `verdict` stays in the legacy code vocabulary for the DB and the dashboards.
        // `verdictLabel` is what the report itself prints, in the master spec's exact wording.
        // (a charge outside the EC is weighed just below, once the META block's list of charges is read)
        const gated = gateVerdict(verdictCode || 'PENDING', lc, ecRead, !!revData)
        const verdict = gated === 'CLEAR' && encumbranceStatus(lc, ecRead, meta.chargesOutsideEc).unreleased.length > 0 ? 'CLEAR SUBJECT TO' : gated
        const verdictLabel = VERDICT_LABEL[verdict] || VERDICT_LABEL['PENDING']

        // Three genuinely different scenarios, each needs its own honest message —
        // previously all three collapsed into one misleading "not tagged" sentence
        // even when a file WAS tagged but the scan simply didn't recognize it.
        let revenueProvidedFlag: string
        if (revData) {
            revenueProvidedFlag = (() => {
                const ents = revData.mutation_entries || revData.entries || []
                return 'REVENUE_RECORD_PROVIDED: YES — ' + ents.length + ' Mutation/FERFAR entries deep-scanned. Only the entries listed under "FERFAR/Mutation Entries with LEGIBLE PARTICULARS" in the Revenue Record Ground Truth belong in the chain — write one bullet for each of those. Mutation entries whose particulars were not legible are excluded on purpose and must NOT be mentioned at all.'
            })()
        } else if (revScanError) {
            revenueProvidedFlag = 'REVENUE_RECORD_PROVIDED: SCAN_ERROR — a Revenue Record scan was attempted but failed due to a technical error (not a content issue). Do NOT claim Revenue Record was examined or was absent. State plainly: "Revenue Record verification could not be completed due to a technical error during processing; please retry or verify manually before disbursement."'
        } else if (revImgCount > 0 || (usePreScan && revSource === 'tagged')) {   // revImgs was emptied above — use the saved count
            revenueProvidedFlag = 'REVENUE_RECORD_PROVIDED: TAGGED_BUT_NOT_RECOGNIZED — a document WAS specifically tagged as Revenue Record/7-12, and was scanned, but the scan could not identify recognizable 7/12, Mutation, or FERFAR content in it. Do NOT say "not tagged or produced." Instead state plainly: "A Revenue Record document was submitted for this case; however, the content could not be positively identified as a Village Form 7/12, Property Card, or Mutation Register extract on automated review. Independent manual verification of the Revenue Record is recommended before disbursement."'
        } else {
            revenueProvidedFlag = 'REVENUE_RECORD_PROVIDED: NOT_FOUND — a complete scan of all uploaded documents was performed automatically but no recognizable Revenue Record (7/12 / Property Card / Mutation Register / FERFAR) was identified. Do NOT claim Revenue Record was examined. State plainly: Revenue Record (7/12 / Mutation extract) was not found in the documents produced for examination; independent verification of the Revenue Record is recommended before disbursement.'
        }
        // SPEED: 5k chars of analysis is enough for the report writers (they also have FORM +
        // GT + facts). Trimming from 8k trims input tokens across the parallel Section 2-VII
        // writers without losing anything they need.
        // SUBJECT-PROPERTY IDENTITY — the filter EVERY section is written through. A scheme has many
        // units and the revenue records / EC carry entries for all of them; only the land under the
        // scheme and THIS unit belong in this report. Built from the form + the extracted property
        // description + the revenue survey number, so a writer can match on unit no./block/floor AND
        // on the land identification number.
        const subjUnitNo = subjectUnit(propertyAddress).no || subjectUnit(meta.propertyDescription || '').no
        const subjectProperty = [
            '=== SUBJECT PROPERTY — THIS REPORT IS ABOUT THIS ONE PROPERTY ONLY ===',
            subjUnitNo
                ? ('*** THE SUBJECT UNIT IS No. ' + subjUnitNo + '. ANY event about a unit with a DIFFERENT number is FORBIDDEN in this report — do not write it, do not mention it. ***')
                : '*** Identify the subject unit from the description below and report on that unit only. ***',
            'As stated in the case form: ' + (propertyAddress || 'NOT PROVIDED'),
            'Full description extracted from the documents: ' + normTerms(meta.propertyDescription || propertyAddress || 'NOT PROVIDED'),
            'Land identification (Revenue Record): Survey/Block No. ' + ((revData && revData.survey_block_no) || 'NOT PROVIDED') +
            (revData && revData.village ? ', Mouje: ' + revData.village : '') +
            (revData && revData.taluka ? ', Taluka: ' + revData.taluka : '') +
            (revData && revData.district ? ', District: ' + revData.district : ''),
            'Boundaries: ' + (normTerms(meta.propertyBoundaries || '') || 'NOT PROVIDED'),
            '',
            'MANDATORY FILTER — apply this to EVERY event/entry/row before you write it:',
            '1. INCLUDE land-level events for the land identification number above (its Survey/Block/',
            '   Final Plot/T.P. Scheme number, including its earlier or renumbered forms) — these trace',
            '   how the land devolved to the present owner/builder and are part of this property history.',
            '2. INCLUDE events concerning THIS unit (the exact unit/flat/shop/office number, floor and',
            '   block named above) — in particular the document in its favour to the Proposed Purchaser.',
            '3. EXCLUDE every event concerning ANY OTHER unit in the same scheme (a different flat/shop/',
            '   office number, a different block or a different floor) and any event on a DIFFERENT survey/',
            '   block number. Another purchaser\'s flat, its sale, its mortgage or its mutation entry is NOT',
            '   part of this report — omit it entirely, do not even mention it in passing.',
            '4. If a unit-level event cannot be confidently tied to the subject unit, leave it out rather',
            '   than risk reporting someone else\'s property.',
            '===',
        ].join('\n')

        // The writers get the RAW extracted facts as well as the condensed analysis. The analysis
        // alone was losing per-document detail — S2 compresses, and its META block now eats a large
        // slice of the window — so sections were written from a summary of a summary. `facts` is
        // what the vision pass actually read off the pages, and it is the deepest source available.
        // Every page of every deed is now transcribed, so the facts are long. The writers get all of it
        // up to a generous ceiling (well inside the model's context); past that it is cut — and logged,
        // never silently.
        // What the writers get on top of the case file (which already holds the facts and ground truth).
        const ctx = subjectProperty + '\n\n' + revenueProvidedFlag +
            '\n\nANALYSIS:\n' + analysis.substring(0, 20000) +
            '\n\nAPPLICANT: ' + (meta.applicant || applicantName) + '\nOWNER: ' + (meta.currentOwner || currentOwner) + '\nCASE: ' + caseType + '\nBANK: ' + bankName


        // ── STEP 3: Parallel HTML generation (4x Sonnet) — each call isolated so one failure can't sink the whole report ──
        const safeStep3 = (label: string, p: Promise<any>) => p.catch(e => {
            console.log('STEP3 ' + label + ' err:', e?.message || e)
            return { content: [{ type: 'text', text: '<p style="color:#b91c1c;"><em>' + label + ' could not be generated (' + (e?.message ? String(e.message).substring(0, 150) : 'unknown error') + '). Please retry — other sections of this report are unaffected.</em></p>' }] }
        })
        // Section 4 (the chain) is AI-written — and it MUST be. The firm's house format is a
        // single chronological PROPERTY history that interleaves mutation entries with NA/Collector
        // orders, NOCs, Development Permission, construction, the project mortgage and finally the
        // Builder→Purchaser document. Those non-mutation events live in the deeds/facts, not in the
        // Revenue Record, so a chain built only from revData (as it was) could never produce them.
        // The Revenue Ground Truth still pins the mutation bullets: only its VALID NONDH numbers may
        // follow "Mutation Entry No.", which is what stops NOCs/permissions getting fake Nondh numbers.
        const ctxS3B = [
            subjectProperty,
            '',
            'The REVENUE RECORD GROUND TRUTH block in the CASE FILE above is the ONLY source of Mutation Entry numbers.' + (revGT ? '' : ' (No Revenue Record Ground Truth is available — see the flag below.)'),
            revenueProvidedFlag,
            '',
            '=== ALL OTHER TITLE EVENTS (deeds, NA/Collector orders, NOCs, Development Permission,',
            'RERA, construction, project mortgage, and the document in favour of the Proposed',
            'Purchaser) — take these from the facts in the case file and the analysis below and give each its OWN bullet',
            'in date order, WITHOUT any "Mutation Entry No." ===',
            'The EXTRACTED FACTS are in the CASE FILE above.',
            '',
            'ANALYSIS:\n' + analysis.substring(0, 20000),
            '',
            '=== EC (for cross-reference of the same transfers — do NOT create separate bullets from EC rows) ===',
            ecCrossVerifyLine,
            '',
            '=== FORM DATA — the Proposed Purchaser for the mandatory last bullet ===',
            FORM,
            'PROPOSED PURCHASER: ' + (meta.applicant || applicantName),
            'CO-PURCHASER: ' + (meta.coApplicant || coApplicant || 'Not Applicable'),
            'CURRENT OWNER / SELLER: ' + (meta.currentOwner || currentOwner),
            'CASE TYPE: ' + caseType,
        ].join('\n')

        // A section that only arranges known facts: the cheaper model writes it. It is kept only if it is
        // complete and every number in it stands in what it was given; otherwise the WRITE model writes it.
        const light = async (label: string, p: Omit<Parameters<typeof ask>[0], 'model'>, complete: (t: string) => boolean): Promise<any> => {
            if (LIGHT_MODEL !== 'off' && !isModelOption(mem?.write_model)) try {
                const r = await ask({ ...p, model: LIGHT_MODEL })
                const t = (r?.content || []).find((x: any) => x.type === 'text')?.text || ''
                const bad = unverifiedNumbers(t, CASE_FILE + '\n' + p.messages[0].content)
                if (r?.stop_reason === 'end_turn' && complete(t) && !bad.length) return r
                T(r, label + ' (first pass, written again)')      // its cost is still counted
                console.log(label + ': ' + (bad.length ? 'number(s) not in the case file [' + bad.slice(0, 8).join(' ') + ']' : 'incomplete') + ' — writing again with ' + M.write)
            } catch (e: any) { console.log(label + ': first pass failed (' + (e?.message || e) + ')') }
            return ask({ ...p, model: M.write })
        }
        // The flow of title must carry the mutation entries it was given; one in ten may be left out
        // as administrative or as another unit's.
        const hasEntries = (t: string) => { const nums = new Set((t.match(/[0-9][0-9/-]*/g) || []).map(normNo)); return [...chainNondh].filter(n => !nums.has(n)).length <= chainNondh.size / 10 }

        const TS3 = Date.now()
        const [r3a, r3b, r3c2, r3d2, r3q] = await Promise.all([
            // Token budgets sized to what each section now has to WRITE. They were left at their old
            // values when the sections grew, and every one of them was truncating mid-output — which
            // is what dropped documents from Section 2 and detail from the later ones.
            safeStep3('Section 2 — documents', light('Section 2', { effort: 'low', max_tokens: 5000, shared: CASE_FILE, system: USE_CASE_FILE + S3A, messages: [{ role: 'user', content: ctx }] }, t => /class="di"/.test(t))),
            safeStep3('Section 4 — chain', light('Section 4', { quick: true, max_tokens: 12000, shared: CASE_FILE, system: USE_CASE_FILE + S3B, messages: [{ role: 'user', content: ctxS3B }] }, t => /<li\b/i.test(t) && /<\/ol>/i.test(t) && hasEntries(t))),
            safeStep3('Alerts', light('Alerts', { quick: true, effort: 'low', max_tokens: 8000, shared: CASE_FILE, system: USE_CASE_FILE + S3C2, messages: [{ role: 'user', content: ctx + '\n\n=== EC DATA (source for encumbrance-related alerts) ===\n' + ecTbl + '\n' + lcSection }] }, t => parseAlerts(t).length > 0)),
            safeStep3('Document lists', light('Document lists', { effort: 'low', max_tokens: 5000, shared: CASE_FILE, system: USE_CASE_FILE + S3D2(format), messages: [{ role: 'user', content: ctx + '\n\nVERDICT: ' + verdictLabel }] }, t => { const l = parseLists(t); return FORMATS[format].lists.every(([id]) => l[id]) })),
            safeStep3('Bank questions', ask({ model: M.write, effort: 'low', max_tokens: 6000, shared: CASE_FILE, system: USE_CASE_FILE + S3Q(format), messages: [{ role: 'user', content: ctx + '\n\nVERDICT: ' + verdictLabel + '\nMORTGAGOR: ' + (meta.mortgagor || 'as per the case file') }] }))
        ])

        console.log('TIMING phase C (5 report writers, parallel): ' + secs(TS3) + ' | TOTAL pipeline: ' + secs(T0))

        const BT3 = String.fromCharCode(96).repeat(3)
        const stripFences = (t: string): string => {
            let s = t.trim()
            const htmlFence = BT3 + 'html'
            if (s.toLowerCase().startsWith(htmlFence)) s = s.slice(htmlFence.length)
            else if (s.startsWith(BT3)) s = s.slice(BT3.length)
            if (s.endsWith(BT3)) s = s.slice(0, -BT3.length)
            s = s.split(BT3).join('')
            return s.trim()
        }
        // normTerms on every generated section — the house terminology ("registered under",
        // "were entered") is enforced in code across the whole report, so no AI section can drift.
        const p1 = dropPlaceholderDocs(normTerms(safeHtml(stripFences(T(r3a, 'r3a')))))
        const chainChecked = flagUnknownNondh(normTerms(safeHtml(stripFences(T(r3b, 'r3b')))), validNondh)
        if (chainChecked.flagged.length) console.log('SECTION 4: Mutation Entry No(s). not read from the Revenue Record, flagged for verification: ' + chainChecked.flagged.join(', '))
        const part3 = chainChecked.html
        // p3 is the alerts: never printed, saved as summary.alerts for the report page. The EC heading and table are emitted deterministically
        // as ecBlock, and the Regulatory-Compliance and Summary-of-Title-Chain sub-sections were
        // dropped from the report — so anything resembling them that a writer emits anyway is
        // stripped below rather than printed.
        const p3 = normTerms(safeHtml(stripFences(T(r3c2, 'r3c2'))))
            .replace(/<hr\s*\/?>|<div class="ph">[\s\S]*?<\/div>/gi, '')
            .replace(/<table class="ec-tbl">[\s\S]*?<\/table>/gi, '')
            .replace(/<div class="sph">\s*Details of Encumbrance Certificate[^<]*<\/div>/gi, '')
            .replace(/<div class="sph">\s*(?:Regulatory and Statutory Compliance|Summary of Title Chain)\s*<\/div>/gi, '')
        // The system prints every heading, so one a writer adds anyway is dropped.
        const noHead = (h: string) => h.replace(/<hr\s*\/?>|<div class="ph">[\s\S]*?<\/div>/gi, '').trim()
        const lists = parseLists(normTerms(safeHtml(stripFences(T(r3d2, 'r3d2')))))
        // The answers are plain text: they are escaped when the report is built.
        const answersRaw = parseJSON(T(r3q, 'bank questions'))
        const answers: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(answersRaw || {})) answers[k] = normTerms(str(v, 1800))

        // ── THE REPORT (lib/reportFormat.ts lays it out) ──
        // The borrower is the person named on the form: often not the purchaser (a spouse borrows, the
        // other buys and mortgages). The purchaser / mortgagor comes from the documents.
        const borrowerIsPurchaser = !applicantName || applicantName.trim().toLowerCase() === meta.applicant.trim().toLowerCase()
        const coBorrower = coApplicant.trim()
        const bound = (k: string, typed: string) => (typed.trim() || normTerms(meta.propertyBoundaries || '').match(new RegExp(k + '[^:|]*:\\s*([^|]+)', 'i'))?.[1]?.trim() || '')
        // Section 10 B is worked out in code from the EC rows and the charges found in other documents.
        const charge = (a: { lender: string; deed_no: string; date: string }) => a.lender + ', Mortgage Deed No. ' + (a.deed_no || 'not stated') + ' dated ' + (a.date || 'not stated')
        const encumbranceText = [
            !ecRead && 'Not verified: no Encumbrance Certificate was read.',
            ...lc.active.map(a => 'SUBSISTING: ' + charge(a) + '. No release deed found.'),
            ...enc.unreleased.map(x => 'OUTSIDE THE ENCUMBRANCE CERTIFICATE: ' + x + '.'),
            ...lc.released.map(a => 'Released: ' + charge(a) + ', vide Release Deed No. ' + (a.release_deed_no || 'not stated') + ' dated ' + (a.release_date || 'not stated') + '.'),
            ...lc.unmatched.map(a => 'Release Deed No. ' + (a.release_deed_no || 'not stated') + ' dated ' + (a.release_date || 'not stated') + ' by ' + a.lender + ': its mortgage deed is not in the search period.'),
            enc.clear && 'NIL. No subsisting charge or encumbrance is found.',
        ].filter(Boolean).join('\n')

        // Areas of the subject unit, each with the document it comes from — never merged into one figure.
        // Printed only when the description sends the reader to it, i.e. when the documents disagree.
        const areaRows = String(meta.areaTable || '').split(';;').map(x => x.split('|').map(c => c.trim())).filter(c => c.length >= 5 && c[0])
        const areaHtml = !areaRows.length || !/area table/i.test(meta.propertyDescription + part3) ? '' :
            '<p><strong>Area table — area of the unit as stated in each document:</strong></p>' +
            '<table class="area"><tr><th>Source</th><th>Unit as written</th><th>Carpet area</th><th>Built-up / super built-up area</th><th>Undivided land share</th></tr>' +
            areaRows.map(c => '<tr>' + [c[0], c[1], c[2], c[3], c.slice(4).join(' | ')].map(v => '<td>' + esc(normTerms(v)) + '</td>').join('') + '</tr>').join('') + '</table>'

        // ── THE FIVE CHECKS ──
        // Read from the analysis, then corrected by what the CODE knows for certain: no EC read or a
        // subsisting charge means encumbrances are not established, whatever the prose says; no
        // revenue record read means revenue reconciliation is not established.
        const parsedChecks = parseChecks(analysisText)
        const checks = parsedChecks.checks.map(c => {
            if (c.key === 'ENCUMBRANCE') {
                if (!ecRead) return { ...c, ok: false, reason: ecState === 'not-ec' ? 'The file added as the EC is not an Encumbrance Certificate.' : ecState === 'error' ? 'The Encumbrance Certificate could not be read.' : 'No Encumbrance Certificate was provided.' }
                if (lc.active.length > 0) return { ...c, ok: false, reason: 'Subsisting charge: ' + lc.active.map(a => a.lender + ', Mortgage Deed No. ' + (a.deed_no || 'not stated') + (a.date ? ' dated ' + a.date : '')).join('; ') + '. No release found.' }
            }
            if (c.key === 'ENCUMBRANCE' && enc.unreleased.length > 0) return { ...c, ok: false, reason: 'Charge outside the EC pending release: ' + enc.unreleased.join('; ').slice(0, 400) }
            if (c.key === 'REVENUE' && !revData) return { ...c, ok: false, reason: 'No revenue record (7/12 / mutation entries) was read.' }
            return { ...c, reason: str(c.reason, 500) }
        })
        // ── THE CERTIFICATE ── fixed wording; only the names, the bank and the result vary.
        const lenders: string[] = []
        for (const l of [...lc.active.map(x => x.lender), ...enc.unreleased.map(x => x.split(/\s+[—–-]\s+/)[0])])
            if (l && !lenders.some(x => sameLender(x, l))) lenders.push(l)
        // Every check that failed is stated. A charge is named once, as "Charge of …".
        const failed = checks.filter(c => c.ok === false && !(c.key === 'ENCUMBRANCE' && ecRead && lenders.length)).map(c =>
            c.key === 'ENCUMBRANCE' && !ecRead ? 'verification of the Encumbrance Certificate, which was not produced or could not be read'
                : c.key === 'REVENUE' && !revData ? 'verification of the Revenue Record, which was not produced or could not be read'
                    : normTerms(c.reason) || c.label + ' not established')
        const refused = verdict !== 'CLEAR' && verdict !== 'CLEAR SUBJECT TO'
        // Who the property will pass to, in a purchase that is not registered yet.
        const named = (x: string) => /^(not applicable|n\/?a|none|nil|not provided.*)?\.?$/i.test(x.trim()) ? '' : x.trim()
        const owner = meta.currentOwner || currentOwner
        const buyers = ['builder_purchase', 'resale', 'seller_bt'].includes(caseType) ? [meta.applicant, meta.coApplicant].map(named).flatMap(splitNames) : []
        const same = (a: string[], b: string[]) => a.map(x => x.toLowerCase()).sort().join('|') === b.map(x => x.toLowerCase()).sort().join('|')
        const purchaser = same(buyers, splitNames(owner)) ? '' : numbered(buyers)
        const certificate = houseDates(format, certificateHtml({
            purchaser,
            owner, borrowers: [applicantName || meta.applicant, coBorrower].filter(Boolean), bankName: certificateBank(format, bankName), refused, charges: lenders,
            conditions: failed.length || lenders.length || verdict === 'CLEAR' ? failed : parsedChecks.conditions.slice(0, 30).map(x => normTerms(str(x, 400))),
        }))

        const mortgagor = meta.mortgagor || meta.currentOwner || currentOwner || applicantName
        const data: ReportData = {
            format, loanType: (CASE_LABELS[caseType] || caseType).toUpperCase(), applicant: applicantName || meta.applicant, coApplicant: coBorrower, purchaser,
            ec: { read: ecRead, clear: enc.clear, metas: ecMetas },
            bankName, branch, date: today, refNo, barCode, appId,
            borrower: {
                name: (applicantName || meta.applicant) + (coBorrower ? '\n' + coBorrower + ' (Co-borrower)' : ''),
                address: meta.borrowerAddress || (borrowerIsPurchaser ? meta.applicantAddress : ''), constitution: meta.constitution,
            },
            mortgagor: { name: mortgagor, address: meta.mortgagorAddress, constitution: meta.mortgagorConstitution },
            presentOwner: owner,
            // §5 / §17.11 — "paiki" becomes "out of" in the property description, and only there.
            propertyDescription: paikiOut(normTerms(meta.propertyDescription || ('As per documents submitted — ' + propertyAddress))),
            bounds: { East: bound('East', boundaryEast), West: bound('West', boundaryWest), North: bound('North', boundaryNorth), South: bound('South', boundarySouth) },
            ecSearch: ecSearchText(ecState, ecMetas), encumbrance: encumbranceText,
            answers, note: /^(none|nil|not applicable)\.?$/i.test(String(answers.NOTE ?? '').trim()) ? '' : String(answers.NOTE ?? ''),
            documentsHtml: noHead(p1), areaHtml, chainHtml: noHead(part3), lists, certificateHtml: certificate,
        }
        const missed = unanswered(answers, format)
        console.log('REPORT: EC rows=' + ecRows.length + ' state=' + ecState + ' status=' + lc.status + ' | questions unanswered=' + missed.length + ' | lists=' + FORMATS[format].lists.filter(([id]) => lists[id]).length + '/' + FORMATS[format].lists.length)
        // The alerts (p3) travel behind ALERTS_HEAD through the final review only, so they are corrected
        // with the report, and are then split off: they are shown on the report page, never printed.
        const ALERTS_HEAD = '<div class="ph">ALERTS</div>'
        let draft = buildBody(data) + ALERTS_HEAD + p3
        // ── STEP 4: the final review ──
        // Bounded in time: the whole request has 300 seconds, and a report is never lost to its own
        // review. If there is no room left, or the review fails, the draft goes out unreviewed — and says so.
        const review: { changes: { from: string; to: string; why: string; applied: boolean }[]; verify: string[]; note: string } = { changes: [], verify: [], note: '' }
        const roomMs = 285000 - (Date.now() - T0)
        if (roomMs < 45000) review.note = 'The automatic final review was skipped: the report took too long to generate.'
        else try {
            const TS4 = Date.now()
            const rv = await Promise.race([
                ask({ model: M.write, effort: 'low', max_tokens: 6000, shared: CASE_FILE, system: USE_CASE_FILE + REVIEW + (FORMATS[format].reviewNote ? '\n\n' + FORMATS[format].reviewNote : ''), messages: [{ role: 'user', content: 'DRAFT REPORT:\n' + draft }] }),
                new Promise<null>(r => setTimeout(() => r(null), roomMs)),
            ])
            if (!rv) review.note = 'The automatic final review did not finish in time and was not applied.'
            else {
                const parsed = parseJSON(T(rv, 'final review'))
                if (!parsed) review.note = 'The automatic final review returned an unreadable reply and was not applied.'
                else {
                    const done = applyReview(draft, parsed.edits)
                    draft = houseDates(format, normTerms(done.html)); review.changes = done.changes
                    review.verify = (Array.isArray(parsed.verify) ? parsed.verify : []).slice(0, 40).map((x: any) => str(x, 500)).filter(Boolean)
                }
            }
            console.log('TIMING phase D (final review): ' + secs(TS4) + ' | corrections applied=' + review.changes.filter(c => c.applied).length + ' not found=' + review.changes.filter(c => !c.applied).length + ' to verify=' + review.verify.length)
        } catch (e: any) { review.note = 'The automatic final review failed (' + str(e?.message || e, 150) + ') and was not applied.'; console.log('REVIEW err:', e?.message || e) }

        // The certificate's wording is fixed: a correction that reached into it is undone and reported.
        if (!draft.includes(certificate)) {
            draft = draft.replace(new RegExp('(<div class="ph">' + FORMATS[format].certificate.source + '[\\s\\S]*?</tr><tr><td colspan="\\d">)[\\s\\S]*?(</td>)'), (_m, a, b) => a + certificate + b)
            review.verify.unshift('The final review wanted to change the certificate. It was kept as it is: check its names and result.')
        }

        // applyReview refuses any edit that changes a heading, so ALERTS_HEAD is always still there.
        const [printed, alertsHtml] = draft.split(ALERTS_HEAD)
        let reportBody = printed
        const alerts = parseAlerts(alertsHtml)

        // A report with a missing section, two overall statuses or drafting leftovers is marked as a draft
        // on its first page, so it cannot go to a bank as a finished report.
        const { blockers, warnings } = reportBlockers(reportBody, FORMATS[format].heads)
        // The writer always returns at least one alert, so none means the step failed — never show that as "no alerts".
        if (!alerts.length) warnings.push('The alerts could not be generated. Generate the report again before relying on it.')
        if (!answersRaw) blockers.push("The bank's questions could not be answered.")
        else if (missed.length) warnings.push('Not answered, printed as "To be verified": question ' + missed.map(k => k.replace('_', ' ')).join(', ') + '.')
        if (!isBankType(body.bankType)) warnings.push('The type of bank was not chosen, so the private-bank letterhead was used.')
        if (!isFormatId(body.format)) warnings.push('The report format was not chosen, so the ' + FORMATS[format].label + ' was used.')
        if (warnings.length) console.log('WARNINGS: ' + warnings.join(' | '))
        if (blockers.length) {
            console.log('BLOCKED: ' + blockers.join(' | '))
            reportBody = '<div class="draft"><strong>DRAFT — NOT TO BE SENT TO THE BANK.</strong> Automatic checks found:<ul>' + blockers.map(b => '<li>' + esc(b) + '</li>').join('') + '</ul>Generate the report again, or have it corrected and verified by an advocate.</div>' + reportBody
        }
        const html = buildDocument(data, bankType, reportBody)

        const summary = {
            verdict, verdictLabel, checks,
            established: checks.filter(c => c.ok === true).length, total: checks.length,
            conditions: parsedChecks.conditions.slice(0, 30).map(x => str(x, 400)),
            encumbrance: { status: ecRead ? lc.status : 'NOT DETERMINED', active: lc.active.length, released: lc.released.length, overall: enc.overall, outside: enc.unreleased.length },
            ecRows: ecRows.length, mutationEntries: validNondh.size,
            alerts,
            review, blockers, warnings,
        }

        const scanUsage = body.scanUsage || {}
        const totalUsage = {
            input: usage.input + (Number(scanUsage.input) || 0), output: usage.output + (Number(scanUsage.output) || 0),
            calls: usage.calls + (Number(scanUsage.calls) || 0), cached: usage.cached + (Number(scanUsage.cached) || 0),
            usd: Math.round((usage.usd + (Number(scanUsage.usd) || 0)) * 1e4) / 1e4, reused_documents: Number(body.reusedDocuments) || 0,
            steps: { 'reading the documents': Math.round((Number(scanUsage.usd) || 0) * 1e4) / 1e4, ...steps },
        }
        console.log('USAGE: input=' + totalUsage.input + ' output=' + totalUsage.output + ' (of which read from cache=' + totalUsage.cached + ') calls=' + totalUsage.calls + ' reused_documents=' + totalUsage.reused_documents)

        // ── SAVE: the case, this version of the report, and the documents behind it ──
        // Which report this run belongs to comes from the RUN (set by the database when the run was
        // started), never from the request body — so a free revision cannot be saved as a new report.
        let savedId: string | null = null, savedVersion = 1, saveError = ''
        if (!DB) saveError = 'Report storage is not configured on the server (SUPABASE_SERVICE_ROLE_KEY is missing).'
        else try {
            const { data: runRow } = await sb.from('report_runs').select('report_id').eq('id', runId).maybeSingle()
            const reportId: string | null = runRow?.report_id || null
            const form = { caseType, bankType, format, branch, barCode, appId, refNo, bankName, applicantName, coApplicant, currentOwner, propertyAddress, boundaryEast, boundaryWest, boundaryNorth, boundarySouth }
            const fields = {
                case_type: caseType, applicant_name: meta.applicant || applicantName || 'Unknown', bank_name: bankName || 'Unknown',
                property_address: meta.propertyDescription || propertyAddress || 'Unknown', verdict, report_html: html, summary, form,
                updated_at: new Date().toISOString(),
            }
            if (reportId) {
                const { data: cur, error } = await DB.from('reports').select('id, version').eq('id', reportId).eq('user_id', userId).maybeSingle()
                if (error || !cur) throw new Error(error?.message || 'the report being revised was not found')
                savedVersion = (cur.version || 1) + 1
                const { error: e2 } = await DB.from('reports').update({ ...fields, version: savedVersion }).eq('id', reportId).eq('user_id', userId)
                if (e2) throw new Error(e2.message)
                savedId = reportId
            } else {
                const { data: row, error } = await DB.from('reports').insert({ user_id: userId, app_id: appId || refNo, ...fields, version: 1 }).select('id').single()
                if (error || !row) throw new Error(error?.message || 'the report row was not created')
                savedId = row.id
            }
            const { error: ev } = await DB.from('report_versions').insert({ report_id: savedId, user_id: userId, version: savedVersion, verdict, summary, report_html: html, usage: totalUsage })
            if (ev) throw new Error(ev.message)
            // keep the last 5 versions
            await DB.from('report_versions').delete().eq('report_id', savedId).lte('version', savedVersion - 5)

            // The documents: name, the type the user chose, the reader it went to, where the file is
            // stored, and what was read from it (so it is not read again on a revision).
            const docs: any[] = Array.isArray(body.documents) ? body.documents.slice(0, 80) : []
            const rows = docs.map((d: any) => {
                const path = typeof d?.path === 'string' && d.path.startsWith(userId + '/') && !d.path.includes('..') ? str(d.path, 300) : null
                const facts = d?.facts && typeof d.facts === 'object' && JSON.stringify(d.facts).length <= 600000 ? d.facts : null
                return {
                    report_id: savedId, user_id: userId, name: str(d?.name, 200) || 'Unnamed upload', kind: str(d?.kind, 40) || 'other', reader: str(d?.reader, 20) || 'auto',
                    pages: Math.max(0, Math.floor(Number(d?.pages) || 0)), size_bytes: Math.max(0, Math.floor(Number(d?.size) || 0)),
                    sha256: /^[0-9a-f]{64}$/.test(String(d?.sha256 || '')) ? d.sha256 : null, storage_path: path, facts,
                }
            })
            await DB.from('report_documents').delete().eq('report_id', savedId)
            if (rows.length) { const { error: ed } = await DB.from('report_documents').insert(rows); if (ed) throw new Error(ed.message) }
            console.log('SAVED report ' + savedId + ' v' + savedVersion + ' with ' + rows.length + ' document(s)')
        } catch (e: any) {
            // The user still gets the report on screen, but is TOLD it was not saved (this used to fail silently).
            saveError = e?.message || 'unknown error'
            console.log('SAVE FAILED:', saveError)
        }

        // ── COUNT IT: this run produced a report, so it now uses one of the customer's reports ──
        // The user has the report even when saving failed, so it counts either way. A run that failed
        // earlier never gets here. Revisions are marked too, but the quota ignores them (report_id is set).
        // A counting failure never costs the user the report: it is tried twice, then logged.
        for (let attempt = 1; attempt <= 2; attempt++) {
            const { data: counted, error } = await sb.rpc('complete_report_run', { p_run: runId })
            if (!error) { if (counted !== true) console.log('COUNT: run ' + runId + ' was not marked complete (already counted, or not closed)'); break }
            console.log('COUNT FAILED (attempt ' + attempt + ') run=' + runId + ': ' + error.message)
        }

        return NextResponse.json({ success: true, report: html, verdict, lifecycle: lc, ecRows, ecMetas, summary, usage: totalUsage, reportId: savedId, version: savedVersion, saved: !saveError && !!savedId, saveError })

    } catch (e: any) {
        console.error('Pipeline:', e)
        return NextResponse.json({ success: false, error: e.message || 'Pipeline failed' }, { status: 500 })
    }
}