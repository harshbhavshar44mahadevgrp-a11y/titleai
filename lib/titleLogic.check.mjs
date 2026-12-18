// Self-check for lib/titleLogic.ts.   Run:  node lib/titleLogic.check.mjs
import assert from 'node:assert/strict'
import { isBank, sameLender, runLC, parseVerdict, parseJSON, mergeByKey, entryKey, sortEntries, sameUnit, aboutAnotherUnit, normNo, dateKey, esc, safeHtml } from './titleLogic.ts'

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

// html safety
assert.equal(esc('A & B <script>'), 'A &amp; B &lt;script&gt;')
assert.ok(!/script|onerror|<img/i.test(safeHtml('<p onclick="x()">ok</p><script>alert(1)</script><img src=x onerror=alert(1)>')))
assert.ok(safeHtml('<ul class="chain"><li>Thereafter, ...</li></ul>').includes('<li>'))

console.log('titleLogic: all checks passed')
