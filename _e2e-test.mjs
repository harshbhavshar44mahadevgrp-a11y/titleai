// TEMP end-to-end test — renders a synthetic 7/12 + FERFAR image and posts it to
// the running dev server's /api/analyze, then reports whether Revenue Record was captured.
import sharp from 'sharp'

const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;')
const lines = [
  ['VILLAGE FORM No. 7/12  (SATBARA)', 20, true],
  ['Village (Mouje): KOBA   Taluka: GANDHINAGAR   District: GANDHINAGAR', 60],
  ['Survey / Block No.: 245/2      Total Area: 2-15-30  H.Are.SqMt.', 92],
  ['Land Use (Jaminno Upyog): Non-Agricultural (Bin Kheti)', 124],
  ['Tenure: Old Tenure (Juni Sharat)   Kabjedar/Khatedar: Shreeji Developers', 156],
  ['NA Conversion: Order No. NAB/GNR/245 dated 04/06/2010', 188],
  ['Boja/Encumbrance column: NIL     Ganot/Tenant column: NIL', 220],
  ['', 252],
  ['FERFAR / MUTATION REGISTER (Gamnamuna No. 6)', 284, true],
  ['Entry No. 1121   Date: 12/03/2005   Status: Certified', 320],
  ['   Sale (Vechan): Rameshbhai Patel  ->  Sunilkumar Patel', 348],
  ['   Sale Deed No. 4521 dated 12/03/2005. Survey 245/2.', 376],
  ['Entry No. 1250   Date: 20/09/2008   Status: Rejected', 412],
  ['   Objection filed; entry rejected by Mamlatdar.', 440],
  ['Entry No. 1410   Date: 08/07/2011   Status: Certified', 476],
  ['   Sale: Sunilkumar Patel -> M/s Shreeji Developers', 504],
  ['   Sale Deed No. 7788 dated 08/07/2011. Survey 245/2.', 532],
]
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="580">
<rect width="100%" height="100%" fill="white"/>
${lines.map(([t,y,b]) => `<text x="24" y="${y}" font-family="Arial" font-size="${b?24:20}" font-weight="${b?'bold':'normal'}" fill="black">${esc(t)}</text>`).join('\n')}
</svg>`

const png = await sharp(Buffer.from(svg)).png().toBuffer()
const b64 = png.toString('base64')
console.log('rendered image bytes:', png.length)

const body = {
  images: [{ mediaType: 'image/png', data: b64, docType: 'revenue' }],
  caseType: 'lap',
  bankName: 'Test Bank',
  applicantName: 'Test Applicant',
  propertyAddress: 'Survey 245/2, Koba, Gandhinagar',
}

console.log('posting to /api/analyze ...')
const t0 = Date.now()
const res = await fetch('http://localhost:3000/api/analyze', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
})
const j = await res.json()
console.log('HTTP', res.status, ' took', ((Date.now()-t0)/1000).toFixed(1)+'s')
if (!j.success) { console.log('API error:', j.error); process.exit(1) }

const html = j.report || ''
const partIV = html.slice(html.search(/PART IV\s*[—-]/i), html.search(/PART V\s*[—-]\s*ALERTS/i))
const fails = []
const check = (title, rows) => {
  console.log('\n=== ' + title + ' ===')
  for (const [k, ok] of Object.entries(rows)) { console.log((ok ? 'PASS' : 'FAIL').padEnd(5), k); if (!ok) fails.push(k) }
}

check('REVENUE RECORD CAPTURE', {
  'Koba village in report': /koba/i.test(html),
  'Survey 245/2 in report': /245\/2/.test(html),
  'Entry 1121 (sale) in the chain': /1121/.test(partIV),
  'Entry 1410 (sale to Shreeji) in the chain': /1410/.test(partIV),
  'Chain is oldest-first (1121 before 1410)': partIV.indexOf('1121') >= 0 && partIV.indexOf('1121') < partIV.indexOf('1410'),
  'Rejected entry 1250 reported': /1250/.test(html),
  'NA order NAB/GNR/245': /NAB\/GNR\/245/i.test(html),
  'Revenue Record was recognised (no scan-failure wording)': !/Revenue Record verification could not be completed|could not be positively identified|was not found in the documents produced/i.test(html),
})

// This test uploads ONLY a revenue record. The EC must therefore be reported as not provided —
// never reconstructed from the FERFAR register.
check('EC COMES ONLY FROM AN EC', {
  'API returned zero EC rows': Array.isArray(j.ecRows) && j.ecRows.length === 0,
  'No EC table in the report': !/<table class="ec-tbl">/.test(html),
  'Report says the EC was not provided': /Encumbrance Certificate — NOT PROVIDED FOR VERIFICATION/.test(html),
  'No unconditional CLEAR without an EC': j.verdict !== 'CLEAR',
})

// MASTER SPEC §12 — the nine fixed Parts, in order.
const PARTS = [
  ['PART I', /PART I\s*[—-]\s*BORROWER, MORTGAGOR AND CURRENT OWNERSHIP/i],
  ['PART II', /PART II\s*[—-]\s*PROPERTY DESCRIPTION ALONG WITH BOUNDARIES/i],
  ['PART III', /PART III\s*[—-]\s*DESCRIPTION OF DOCUMENTS VERIFIED/i],
  ['PART IV', /PART IV\s*[—-]\s*CHRONOLOGICAL TITLE CHAIN/i],
  ['PART V', /PART V\s*[—-]\s*ALERTS/i],
  ['PART VI', /PART VI\s*[—-]\s*LEGAL OPINION/i],
  ['PART VII', /PART VII\s*[—-]\s*DOCUMENTS REQUIRED PRE-DISBURSEMENT/i],
  ['PART VIII', /PART VIII\s*[—-]\s*DOCUMENTS REQUIRED POST-DISBURSEMENT/i],
  ['PART IX', /PART IX\s*[—-]\s*FINAL RECOMMENDATION/i],
]
let prev = -1, ordered = true
const structure = {}
for (const [name, re] of PARTS) {
  const at = html.search(re)
  if (at < 0 || at < prev) ordered = false
  if (at >= 0) prev = at
  structure[name + ' present'] = at >= 0
}
check('REPORT STRUCTURE (master spec §12)', {
  ...structure,
  'Parts appear in order': ordered,
  'Sub-sections A/B/C in Part I': /A\. Borrower Details/i.test(html) && /B\. Mortgagor Details/i.test(html) && /C\. Current Ownership/i.test(html),
  'Part IV has the EC sub-section': /Details of Encumbrance Certificate/i.test(html),
  // Removed from the report on request (commit 66a3f6b) — they must stay out.
  'Removed sub-sections stay out': !/Regulatory and Statutory Compliance|Summary of Title Chain|Lending Risk Tier/i.test(html),
  'Final recommendation uses spec wording': /CLEAR AND MARKETABLE TITLE|CLEAR TITLE SUBJECT TO CONDITIONS|INSUFFICIENT DOCUMENTATION FOR FINAL TITLE CERTIFICATION/i.test(html),
  'Old "TITLE NOT CLEAR" wording gone': !/TITLE NOT CLEAR/i.test(html),
  'No "paiki" inside the property description': !/class="prop-para"[^>]*>[^<]*\bpaiki\b/i.test(html),
  'No section failed to generate': !/could not be generated/i.test(html),
  'Verdict was actually read (not PENDING)': j.verdict !== 'PENDING',
})

console.log('\nverdict returned by API:', j.verdict)
if (process.argv[2]) { const fs = await import('node:fs'); fs.writeFileSync(process.argv[2], html); console.log('report saved to', process.argv[2]) }
console.log(fails.length ? '\n' + fails.length + ' CHECK(S) FAILED' : '\nALL CHECKS PASSED')
process.exit(fails.length ? 1 : 0)
