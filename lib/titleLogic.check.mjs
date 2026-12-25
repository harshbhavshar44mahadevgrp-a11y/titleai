// Self-check for lib/titleLogic.ts.   Run:  node lib/titleLogic.check.mjs
import assert from 'node:assert/strict'
import { FORMATS, searchYears, houseDates, buildBody, buildDocument, parseLists, unanswered, autoRef, certificateHtml, splitNames } from './reportFormat.ts'
import { applyNumberChecks, isBank, sameLender, runLC, parseVerdict, parseJSON, mergeByKey, entryKey, sortEntries, sameUnit, aboutAnotherUnit, subjectUnit, subjectUnitNo, mergeECRows, flagUnknownNondh, parseChecks, normNo, dateKey, esc, safeHtml, dropPlaceholderDocs, parseAlerts, unverifiedNumbers, mergeEntries, unreleasedCharges, encumbranceStatus, applyReview, reportBlockers } from './titleLogic.ts'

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
    // a "Referred to but not produced" list is removed, heading included
    const two = dropPlaceholderDocs(di(1, 'Sale Deed') + di(2, 'Banakhat') + '<div class="sph">Referred to but not produced</div><div class="dr"><p><span class="dn">7.</span> Sale Deed No. 2053 — referred to in the EC.</p></div>')
    assert.equal(two, di(1, 'Sale Deed') + di(2, 'Banakhat'))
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
    // right, although not printed that way: a two-digit year, 2012-13, H-AA-SS in sq. m., an ID in pieces
    const odd = 'તા. ૦૯/૦૨/૦૮ case 2012-13 area 0-36-00\n261202 0700001 862268'
    assert.deepEqual(unverifiedNumbers('2008 2013 3600 2612020700001862268', odd), [])
    assert.deepEqual(unverifiedNumbers('2009 2014 3700 2612020700001862269', odd), ['2009', '2014', '3700', '2612020700001862269'])
    // numbers looked up on the page: kept, corrected, or in doubt (null = read again)
    const say = (n, printed) => ({ n, printed })
    assert.equal(applyNumberChecks('{"e":"3541","y":"2008"}', ['3541', '2008'], [say('3541', '૩૫૫૧'), say('2008', 'derived')]), '{"e":"3551","y":"2008"}')
    assert.equal(applyNumberChecks('Rs. 480000, 13541', ['480000'], [say('480000', '4,80,000')]), 'Rs. 480000, 13541')
    for (const p of ['', '09/02/2008', '35', undefined]) assert.equal(applyNumberChecks('entry 3541', ['3541'], [say('3541', p)]), null)
    assert.equal(applyNumberChecks('entry 3541', ['3541'], undefined), null)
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
    const ph = n => '<div class="ph">' + n + '. X</div><p>text</p>', all = Array.from({ length: 25 }, (_, i) => ph(i + 1)).join('')
    const body = all + '<p>Entry No. 3534 dated 01.02.2023 was made.</p><p>Is it clear? No, wait...</p><p>Overall Encumbrance Status: NOT CLEAR</p>'
    const r = applyReview(body, [{ find: 'Entry No. 3534 dated 01.02.2023', replace: 'Entry No. 3534 dated 14.12.2023', why: 'entry date' }, { find: '<p>Is it clear? No, wait...</p>', replace: '', why: 'drafting note' }, { find: 'not in the draft at all', replace: 'x', why: '' }, { find: ph(6), replace: '', why: 'heading' }])
    assert.ok(r.html.includes('dated 14.12.2023') && !r.html.includes('wait') && r.html.includes('25. X'))
    assert.deepEqual(r.changes.map(c => c.applied), [true, true, false, false])
    assert.deepEqual(reportBlockers(r.html), { blockers: [], warnings: [] })
    const bad = reportBlockers(body.replace(ph(6), '') + '<p>Overall Encumbrance Status: CLEAR</p>')
    assert.equal(bad.blockers.length, 3); assert.equal(bad.blockers[0], 'Missing section(s): 6')
    assert.ok(bad.blockers[1].startsWith('Two different overall') && bad.blockers[2].includes('Section 25: "Is it clear? No'))
    // "..." only warns, and the warning names the section and quotes the sentence
    assert.equal(bad.warnings.length, 1); assert.ok(bad.warnings[0].includes('Section 25: "') && bad.warnings[0].includes('wait...'))
    const quote = reportBlockers(all + '<p>The stamp reads "The Naroda ... Ahmedabad". It is clear.</p>')
    assert.deepEqual(quote.blockers, []); assert.equal(quote.warnings.length, 1)
}
// the finished report: letterhead by type of bank, 25 sections, typed text escaped, nothing silently blank
{
    const person = { name: 'A <b>x</b>', address: 'Ranip', constitution: 'Individual' }
    const answers = Object.fromEntries(FORMATS.axis.asked.map(q => [q.key, 'No.']))   // "…obtained?" + "No." is a form, not a self-question
    const d = {
        format: 'axis', loanType: 'RESALE', applicant: 'A <b>x</b>', coApplicant: '', purchaser: '', ec: { read: true, clear: true, metas: [] },
        bankName: 'Axis Bank Ltd.', branch: 'Science City', date: '19.12.2026', refNo: 'Axis/1226/179/PH', barCode: '', appId: '12345678', borrower: person, mortgagor: person, presentOwner: 'M',
        propertyDescription: 'P', bounds: { East: 'E-6', West: '', North: '', South: '' }, ecSearch: 'S', encumbrance: 'NIL', answers, note: 'Check F.P. 78',
        documentsHtml: '<div class="di"><p>Deed</p></div>', areaHtml: '', chainHtml: '<ol class="chain"><li>Originally</li></ol>', certificateHtml: '<p>Certified</p>',
        lists: parseLists('<ol data-list="pre"><li>a</li></ol><ol data-list="payorder"><li>b</li></ol><ol data-list="post"><li>c</li></ol><ol data-list="mortgage"><li>d</li></ol>'),
    }
    const body = buildBody(d)
    assert.deepEqual(reportBlockers(body), { blockers: [], warnings: [] })
    assert.ok(!body.includes('Ltd..'))
    assert.ok(body.includes('A &lt;b&gt;x&lt;/b&gt;') && body.split('Check F.P. 78').length === 3)
    const priv = buildDocument(d, 'private', body), nat = buildDocument(d, 'national', body)
    assert.ok(priv.includes('private-head.svg') && priv.includes('private-mark.svg') && !priv.includes('national-') && priv.includes('<title>1226-179-A'))
    assert.ok(nat.includes('national-head.svg') && !nat.includes('private-') && !/titlematrix/i.test(priv + nat))
    // a writer that failed blocks the report; an unanswered question is "To be verified", never "Not Applicable"
    assert.equal(reportBlockers(buildBody({ ...d, documentsHtml: '', chainHtml: '', lists: {} })).blockers.length, 4)
    assert.deepEqual(unanswered({ ...answers, 8: '' }), ['8']); assert.ok(buildBody({ ...d, answers: {} }).includes('To be verified.'))
    assert.equal(autoRef('State Bank of India', new Date('2026-12-31T20:00:00Z')).slice(0, 9), 'SBI/0127/')   // the month in India
    assert.ok(autoRef('Bank of Baroda', new Date()).startsWith('BOB/') && autoRef('Axis Bank Ltd.', new Date()).startsWith('Axis/'))
    // the Jio format: its own six parts, 21 questions and two lists, whatever the letterhead
    const j = { ...d, format: 'jio', bankName: 'Jio Credit Ltd. (JCL)', branch: '', appId: 'HLA2026', purchaser: 'Asha', answers: Object.fromEntries(FORMATS.jio.asked.map(q => [q.key, 'No.'])),
        ec: { read: true, clear: true, metas: [{ ec_app_number: '2026048', ec_date: '25.12.2026', ec_from: '01.01.2013', ec_to: '25.12.2026' }] } }
    const jb = buildBody(j), heads = FORMATS.jio.heads
    assert.deepEqual(reportBlockers(jb, heads), { blockers: [], warnings: [] })
    assert.equal(reportBlockers(jb.replace('PART IV:', 'X'), heads).blockers[0], 'Missing section(s): PART IV')
    assert.equal(reportBlockers(buildBody({ ...j, documentsHtml: '', chainHtml: '', lists: {} }), heads).blockers.length, 4)
    assert.ok(jb.includes('LAN ID. HLA2026') && jb.includes('19/12/2026') && !jb.includes('19.12.2026') && jb.includes('Asha <strong>(Proposed Owner)') && jb.includes('Search Conducted Years: 13 Years.') && !jb.includes('PAY-ORDER') && !jb.includes('Bar Code'))
    for (let n = 1; n <= 21; n++) assert.ok(jb.includes('<strong>5.' + n + '</strong>'), 'question 5.' + n)
    const noEc = buildBody({ ...j, ec: { read: false, clear: false, metas: [] } })
    assert.ok(!noEc.includes('Attached herewith') && !noEc.includes('EC Applied by'))
    assert.ok(buildBody({ ...j, ec: { ...j.ec, clear: false }, encumbrance: 'SUBSISTING: HDFC' }).includes('Any Encumbrance to Specify: - SUBSISTING: HDFC'))
    assert.ok(buildDocument(j, 'national', jb).includes('size:legal') && buildDocument(j, 'national', jb).includes('national-head.svg') && priv.includes('size:A4'))
    assert.equal(searchYears('', '25.12.2026'), ''); assert.equal(houseDates('axis', '19.12.2026'), '19.12.2026')
}
// the certificate: the advocate's wording, word for word; only names, bank and result vary
{
    const text = h => h.replace(/<\/p>/g, '\n').replace(/<[^>]+>/g, '').trim()
    const c = { owner: '(1) Ramesh Kantilal Shah and (2) Meena Ramesh Shah', borrowers: ['Ramesh Kantilal Shah', 'Meena Ramesh Shah'], bankName: 'JIO CREDIT LIMITED (JCL)', refused: false, charges: ['HDFC Bank Ltd.'], conditions: [] }
    assert.equal(text(certificateHtml(c)), `In view of the foregoing, I certify that the title deeds intended to be deposited, relating to the property and offered as security by way of registered mortgage and the documents of title referred to above are perfect evidence of the title and that if the said registered mortgage is created in the manner required by law, it would satisfy the requirements of creation of registered mortgage.
I further certify that (1) Ramesh Kantilal Shah and (2) Meena Ramesh Shah have derived a valid, clear, marketable and unencumbered title in the property stated above. (Subject to Charge of HDFC Bank Ltd.)
The mortgage if created will be available to JIO CREDIT LIMITED (JCL) for the liability of the intending Borrower (1) Ramesh Kantilal Shah and (2) Meena Ramesh Shah.`)
    const clear = text(certificateHtml({ ...c, owner: 'A Shah', charges: [] }))
    assert.ok(clear.includes('A Shah has derived') && !clear.includes('Subject to'))
    const buy = text(certificateHtml({ ...c, owner: 'M/s. Example Construction, a Partnership firm', charges: [], purchaser: 'Asha Mahesh Patel' }))
    assert.ok(buy.includes('a Partnership firm has derived a valid, clear, marketable and unencumbered title in the property stated above and after the execution and registration of the sale deed unto and in favour of Asha Mahesh Patel, Asha Mahesh Patel will have and derive a valid, clear'))
    const no = text(certificateHtml({ ...c, refused: true, conditions: ['Sale Deed not produced.'] }))
    assert.ok(!/\bI (further )?certify\b/.test(no) && no.includes('(Reason: Charge of HDFC Bank Ltd.; Sale Deed not produced)') && no.includes('should not be accepted'))
    assert.deepEqual(['A & B', 'A and B', '(1) A, (2) B and (3) C', 'M/s. Shah and Sons', 'X, a Partnership Firm'].map(x => splitNames(x).length), [2, 2, 3, 1, 1])
    assert.ok(certificateHtml({ ...c, owner: '<i>x' }).includes('&lt;i&gt;x'))
}
