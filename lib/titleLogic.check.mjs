// Self-check for lib/titleLogic.ts.   Run:  node lib/titleLogic.check.mjs
import assert from 'node:assert/strict'
import { isBank, sameLender, runLC, parseVerdict, parseJSON, mergeByKey, entryKey, sortEntries, sameUnit, aboutAnotherUnit, subjectUnit, subjectUnitNo, mergeECRows, flagUnknownNondh, parseChecks, normNo, dateKey, esc, safeHtml, dropPlaceholderDocs, parseAlerts, unverifiedNumbers, mergeEntries, unreleasedCharges, encumbranceStatus, applyReview, reportBlockers } from './titleLogic.ts'

// lenders: real ones yes, developers / societies / people no
for (const n of ['HDFC Bank Ltd', 'Bajaj Housing Finance Limited', 'SBI', 'L.I.C. Housing Finance', 'The Kalupur Commercial Co-operative Bank', 'Tata Capital', 'સ્ટેટ બેંક ઓફ ઇન્ડિયા']) assert.ok(isBank(n), n)
for (const n of ['Vardhaman Kutir (Koba) Co. Op. Housing Society Limited', 'M/s. Sevi Infrastructure Limited', 'Shreeji Developers Pvt. Ltd.', 'Republic Realty', 'Felicity Patel', 'Bobby Shah', 'Axis Developers', '']) assert.ok(!isBank(n), n)

assert.ok(sameLender('SBI', 'State Bank of India, Sector 21 Branch'))
assert.ok(sameLender('HDFC Bank', 'HDFC Bank Ltd.'))
assert.ok(!sameLender('Bank of India', 'State Bank of India'))
assert.ok(!sameLender('HDFC Bank', 'ICICI Bank'))

const row = (n, type, a, l, d, no) => ({ row_number: n, col1_type: type, col3_aapnar: a, col4_lenar: l, col5_date: d, col6_deed_no: no })
// a sale to a housing society / developer is NOT a mortgage
let lc = runLC([row(1, 'Sale Deed', 'Vinod Parikh HUF', 'Vardhaman Kutir Co. Op. Housing Society Limited', '23/10/2003', '6704'), row(2, 'Sale Deed', 'Sevi Infrastructure Limited', 'Sunil Patel', '05/02/2026', '3342')])
assert.equal(lc.status, 'CLEAR')
// mortgage then release by the same lender written differently -> discharged
lc = runLC([row(1, 'Mortgage Deed', 'Ramesh Patel', 'State Bank of India', '01/02/2015', '111'), row(2, 'Reconveyance Deed', 'SBI', 'Ramesh Patel', '10/03/2020', '222')])
assert.equal(lc.status, 'CLEAR WITH PRIOR RELEASE'); assert.equal(lc.released[0].release_deed_no, '222'); assert.equal(lc.released[0].m_row, 1)
// a release by bank A must not close bank B's mortgage; a release dated BEFORE the mortgage must not close it
lc = runLC([row(1, 'Mortgage Deed', 'X', 'ICICI Bank Ltd', '01/01/2018', '5'), row(2, 'Mortgage Release Deed', 'HDFC Bank Ltd', 'X', '01/01/2019', '6')])
assert.equal(lc.status, 'ENCUMBERED'); assert.equal(lc.unmatched.length, 1)
lc = runLC([row(1, 'Mortgage Release Deed', 'HDFC Bank', 'X', '01/01/2010', '6'), row(2, 'Mortgage Deed', 'X', 'HDFC Bank', '01/01/2018', '5')])
assert.equal(lc.active.length, 1)
// a family Release Deed is a title document, not a mortgage release
lc = runLC([row(1, 'Release Deed', 'Lilaben Somabhai', 'Amrutbhai Somabhai', '01/01/2000', '9')])
assert.equal(lc.status, 'CLEAR'); assert.equal(lc.unmatched.length, 0)

// verdict: only the dedicated line counts
assert.equal(parseVerdict('Boundaries are not clearly stated.\nFINAL_VERDICT: CLEAR'), 'CLEAR')
assert.equal(parseVerdict('It is not clear whether NA was granted.\n**FINAL_VERDICT:** **CLEAR SUBJECT TO** conditions'), 'CLEAR SUBJECT TO')
assert.equal(parseVerdict('FINAL VERDICT - NOT CLEAR'), 'NOT CLEAR')
assert.equal(parseVerdict('title is not clear at all'), '')

// truncated JSON keeps its complete entries
const cut = parseJSON('{"village":"Koba","entries":[{"e":"1121","d":"12/03/2005"},{"e":"1250","d":"20/09/2008"},{"e":"1410","d":"08/0')
assert.equal(cut.entries.length, 2); assert.equal(cut.village, 'Koba')
assert.equal(parseJSON('```json\n{"a":1}\n```').a, 1); assert.equal(parseJSON('no json'), null)

// overlapping chunk reads merge field-by-field, Gujarati digits included
const merged = mergeByKey([{ e: '2302', d: '14/02/1995', r: '' }, { e: 'No. ૨૩૦૨', d: '', r: 'Somabhai died; heirs mutated' }], entryKey)
assert.equal(merged.length, 1); assert.equal(merged[0].d, '14/02/1995'); assert.ok(merged[0].r.includes('heirs'))
assert.equal(normNo('No. ૨૩૦૨.'), '2302'); assert.equal(dateKey('૧૪.૦૨.૧૯૯૫'), 19950214)

// chain order: by date, undated entries slotted in by Nondh number
assert.deepEqual(sortEntries([{ e: '5815', d: '30/06/2021' }, { e: '2369', d: '' }, { e: '2302', d: '14/02/1995' }, { e: '2887', d: '15/11/2003' }]).map(x => x.e), ['2302', '2369', '2887', '5815'])

// unit filter
assert.ok(sameUnit('D-401', '401')); assert.ok(!sameUnit('C-401', 'D-401')); assert.ok(!sameUnit('401', '401A'))
assert.ok(!aboutAnotherUnit('sale of Flat No. D-401 to Sunil Patel', '401'))
assert.ok(aboutAnotherUnit('sale of Flat No. 301 to someone else', '401'))
assert.ok(!aboutAnotherUnit('NA permission for Survey No. 210', '401'))

// unit filter: "No." optional, unit kinds kept apart, "4th floor" is not a unit number
assert.equal(subjectUnitNo('Flat 401, Block D, Satvan Harmony'), '401')
assert.equal(subjectUnitNo('Flat No.D-401'), 'D-401')
assert.equal(subjectUnitNo('Flat on 4th floor'), '')
assert.ok(aboutAnotherUnit('sale of Shop No. 4 to X', '4', 'flat'))
assert.ok(!aboutAnotherUnit('sale of Unit No. 4 to X', '4', 'flat'))
assert.equal(subjectUnit('Shop No: 12 ground floor').kind, 'shop')

// EC rows: an undated re-read of a dated row is the same row, not a second mortgage
const ecm = mergeECRows([row(1, 'Mortgage Deed', 'X', 'HDFC Bank', '01/01/2018', '5'), row(2, 'Mortgage Deed', 'X', 'HDFC Bank', '', '5'), row(3, 'Mortgage Release Deed', 'HDFC Bank', 'X', '01/01/2020', '9')])
assert.equal(ecm.length, 2)
assert.equal(runLC(ecm.map((r, i) => ({ ...r, row_number: i + 1 }))).status, 'CLEAR WITH PRIOR RELEASE')
// same deed number in two different years stays two rows
assert.equal(mergeECRows([row(1, 'Sale Deed', 'A', 'B', '01/01/2010', '5'), row(2, 'Sale Deed', 'C', 'D', '01/01/2015', '5')]).length, 2)

// chain: a Mutation Entry No. that was never read is flagged, a read one is untouched
const fl = flagUnknownNondh('<li>Thereafter, as per the Mutation Entry No. 2302 dated ...</li><li>Thereafter, as per the Mutation Entry No. 9871 dated ...</li>', new Set(['2302']))
assert.deepEqual(fl.flagged, ['9871']); assert.ok(fl.html.includes('No. 2302 dated')); assert.ok(fl.html.includes('9871 [not found'))

// the five checks: each is read from its own line; a missing line is "not assessed", not a pass
const pc = parseChecks(`analysis text ...
---CHECKS---
OWNERSHIP: ESTABLISHED — Sale Deed Sr. No. 6704 dated 23.10.2003
CHAIN: ESTABLISHED — entries 2302 to 5815 are continuous
**ENCUMBRANCE:** NOT ESTABLISHED — Mortgage Deed No. 37424 in favour of HDFC Bank has no release
REVENUE: ESTABLISHED - 7/12 matches the deeds
CONDITIONS:
- Release Deed for Mortgage Deed No. 37424
- Original Sale Deed Sr. No. 6704
---END CHECKS---
FINAL_VERDICT: CLEAR SUBJECT TO`)
assert.deepEqual(pc.checks.map(c => c.ok), [true, true, false, true, null])
assert.ok(pc.checks[2].reason.includes('37424')); assert.equal(pc.conditions.length, 2)
assert.deepEqual(parseChecks('no block here').checks.map(c => c.ok), [null, null, null, null, null])
assert.equal(parseChecks('---CHECKS---\nOWNERSHIP: ESTABLISHED\nCONDITIONS:\n- None\n---END CHECKS---').conditions.length, 0)

// html safety
assert.equal(esc('A & B <script>'), 'A &amp; B &lt;script&gt;')
assert.ok(!/script|onerror|<img/i.test(safeHtml('<p onclick="x()">ok</p><script>alert(1)</script><img src=x onerror=alert(1)>')))
assert.ok(safeHtml('<ul class="chain"><li>Thereafter, ...</li></ul>').includes('<li>'))

console.log('titleLogic: all checks passed')

// Part III: an entry that only says a document is missing is removed, and the rest are renumbered
{
    const di = (n, t) => '<div class="di"><p><span class="dn">' + n + '.</span> ' + t + '</p></div>'
    const out = dropPlaceholderDocs('<p>intro</p>' + di(1, 'Copy of "Sale Deed" dated "01.02.2015"') + di(2, 'N.A. Order - NOT AVAILABLE') + di(3, 'RERA Certificate not provided for verification') + di(4, 'Encumbrance Certificate dated "05.01.2026"'))
    assert.equal((out.match(/class="di"/g) || []).length, 2)
    assert.ok(out.includes('<span class="dn">1.</span> Copy of "Sale Deed"') && out.includes('<span class="dn">2.</span> Encumbrance Certificate'))
    assert.ok(!/not available|not provided/i.test(out) && out.startsWith('<p>intro</p>'))
    // the "Referred to but not produced" list keeps its entries and its own numbering
    const two = dropPlaceholderDocs(di(1, 'Sale Deed') + di(2, 'Banakhat') + '<div class="sph">Referred to but not produced</div><div class="dr"><p><span class="dn">7.</span> Sale Deed No. 2053 — referred to in the EC.</p></div>')
    assert.ok(two.includes('<span class="dn">2.</span> Banakhat') && two.includes('<span class="dn">1.</span> Sale Deed No. 2053') && two.includes('Referred to but not produced'))
}
// alerts: read out of the model's blocks for the report page
{
    const a = parseAlerts('<hr><div class="ph">ALERTS</div><div class="ib"><div><span class="sh">CRITICAL</span></div><div class="it">1. Title chain break</div><p>No deed links A &amp; B. Entry 3551.</p><p><span class="sg">Direction:</span> Obtain the sale deed.</p></div><div class="ib"><div><span class="sl">LOW</span></div><div class="it">2. No material adverse findings</div><p>Nothing noted.</p></div>')
    assert.equal(a.length, 2)
    assert.deepEqual(a[0], { severity: 'CRITICAL', title: 'Title chain break', text: 'No deed links A & B. Entry 3551.', direction: 'Obtain the sale deed.' })
    assert.equal(a[1].severity, 'LOW'); assert.equal(a[1].direction, '')
    assert.deepEqual(parseAlerts(''), [])
}
// a cheaper reader's numbers are checked against the page's own text
{
    const layer = 'નોંધ નંબર ૩પપ૧ તા. 09/02/2022 Rs. 12,32,000.00 Doc 2053 ID 10717261\n13371264 entry 3197'
    assert.deepEqual(unverifiedNumbers('{"e":"3551","date":"09.02.2022","amt":"1232000","deed":"2053","id":"1071726113371264"}', layer), [])
    assert.deepEqual(unverifiedNumbers('entry 3541 dated 09/02/2022, deed 2053, also 3197 and 2586', layer), ['3541', '2586'])
    assert.deepEqual(unverifiedNumbers('page 12, p3, 104/18', layer), [])   // short numbers are not checked
}
// one mutation entry read from a summary line (order date only) and from its register row:
// the entry date, status and certification date come from the register row, whichever came first
{
    const sum = { e: '3534', d: '01/02/2023', cd: '', s: 'Cancelled', r: 'SCA 1553/2022, order dated 01.02.2023.' }
    const reg = { e: '3534', d: '14/12/2023', cd: '26/12/2023', s: 'Rejected', r: 'Entry made as per order dated 01.02.2023 of the High Court in SCA 1553 of 2022, Samyak Developers versus State.' }
    for (const m of [mergeEntries([sum, reg, sum]), mergeEntries([reg, sum])]) {
        assert.equal(m.length, 1); assert.equal(m[0].d, '14/12/2023'); assert.equal(m[0].cd, '26/12/2023'); assert.equal(m[0].s, 'Rejected'); assert.ok(m[0].r.startsWith('Entry made'))
    }
    assert.equal(mergeEntries([{ e: '2302', d: '14/02/1995', r: '' }, { e: 'No. ૨૩૦૨', d: '', r: 'Somabhai died; heirs mutated' }])[0].d, '14/02/1995')
}
// EC result vs overall encumbrance status: one unreleased charge outside the EC is NOT CLEAR
{
    const nil = runLC([]), line = 'HDFC Bank Ltd. — deposit of title deeds — List of Documents dated 27.11.2026 — NOT RELEASED ;; SBI — old loan — NOC produced — RELEASED ;; IIFL — project loan — Banakhat clause 19 — unreleased'
    assert.equal(unreleasedCharges(line).length, 2); assert.deepEqual(unreleasedCharges('NONE'), []); assert.deepEqual(unreleasedCharges(''), [])
    let e = encumbranceStatus(nil, true, line)
    assert.equal(e.ecResult, 'NIL registered encumbrance'); assert.equal(e.overall, 'NOT CLEAR, charges outside EC pending release'); assert.equal(e.clear, false)
    e = encumbranceStatus(nil, true, 'NONE'); assert.equal(e.overall, 'CLEAR'); assert.equal(e.clear, true)
    e = encumbranceStatus(nil, true, 'SBI — old loan — NOC produced — RELEASED'); assert.equal(e.clear, true)
    e = encumbranceStatus(nil, false, 'NONE'); assert.equal(e.clear, false); assert.ok(e.overall.startsWith('NOT CLEAR'))
    e = encumbranceStatus(runLC([row(1, 'Mortgage Deed', 'X', 'ICICI Bank Ltd', '01/01/2018', '5')]), true, 'NONE'); assert.equal(e.ecResult, 'Registered encumbrance subsisting'); assert.equal(e.clear, false)
}
// the reviewer's corrections are applied only where the quoted span exists; headings cannot be removed
{
    const ph = n => '<hr><div class="ph">PART ' + n + ' — X</div><p>text</p>'
    const body = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].map(ph).join('') + '<p>Entry No. 3534 dated 01.02.2023 was made.</p><p>Is it clear? No, wait...</p><p>Overall Encumbrance Status: NOT CLEAR</p>'
    const r = applyReview(body, [{ find: 'Entry No. 3534 dated 01.02.2023', replace: 'Entry No. 3534 dated 14.12.2023', why: 'entry date' }, { find: '<p>Is it clear? No, wait...</p>', replace: '', why: 'drafting note' }, { find: 'not in the draft at all', replace: 'x', why: '' }, { find: '<hr><div class="ph">PART IX — X</div>', replace: '', why: 'bad' }, { find: 'abc', replace: 'd', why: 'too short' }])
    assert.ok(r.html.includes('dated 14.12.2023') && !r.html.includes('wait') && r.html.includes('PART IX — X'))
    assert.deepEqual(r.changes.map(c => c.applied), [true, true, false, false])
    assert.deepEqual(reportBlockers(r.html), { blockers: [], warnings: [] })
    const bad = reportBlockers(body.replace(ph('VII'), '') + '<p>Overall Encumbrance Status: CLEAR</p>')
    assert.equal(bad.blockers.length, 3); assert.ok(bad.blockers[0].includes('Part VII'))
    assert.ok(bad.blockers[1].startsWith('Two different overall') && bad.blockers[2].includes('PART IX: "Is it clear? No'))
    // "..." only warns, and the warning names the Part and quotes the sentence
    assert.equal(bad.warnings.length, 1); assert.ok(bad.warnings[0].includes('PART IX: "') && bad.warnings[0].includes('wait...'))
    const quote = reportBlockers(['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'].map(ph).join('') + '<p>The stamp reads "The Naroda ... Ahmedabad". It is clear.</p>')
    assert.deepEqual(quote.blockers, []); assert.equal(quote.warnings.length, 1)
}
