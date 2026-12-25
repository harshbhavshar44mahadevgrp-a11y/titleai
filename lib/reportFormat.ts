// How a finished report LOOKS. Two separate choices on the form, never mixed:
//   * the LETTERHEAD follows the type of bank chosen on the form (private / national);
//   * the FORMAT (which sections, in which order) follows the bank's own sample — see FORMATS.
// No I/O and no AI calls here, so the whole layout is checked by lib/titleLogic.check.mjs.
import { esc } from './titleLogic.ts'

// ── letterheads ─────────────────────────────────────────────────────────────────────────
// The artwork is cut from the firm's own letterhead PDFs (public/letterheads). Heights are in mm on
// an A4 page; the text of the report runs between the two.
export type BankType = 'private' | 'national'
export const isBankType = (v: unknown): v is BankType => v === 'private' || v === 'national'
export const LETTERHEADS: Record<BankType, { label: string; hint: string; head: string; foot: string; mark: string; headMm: number; footMm: number }> = {
    private: { label: 'Private bank or NBFC', hint: 'Axis, HDFC, ICICI, Bajaj Housing and similar', head: '/letterheads/private-head.svg', foot: '/letterheads/private-foot.svg', mark: '/letterheads/private-mark.svg', headMm: 36.9, footMm: 45.3 },
    national: { label: 'National bank', hint: 'SBI, Bank of Baroda, PNB, Union Bank and similar', head: '/letterheads/national-head.svg', foot: '/letterheads/national-foot.svg', mark: '', headMm: 39, footMm: 29.2 },
}
export const SIGNATORY = 'Adv. Santosh Thakrar'

// ── the bank's format ───────────────────────────────────────────────────────────────────
// Chosen on the form, separately from the letterhead. To add a bank: add its id here, its entry in
// FORMATS (questions, lists, headings) and its builder in BUILDERS.
export type FormatId = 'axis' | 'jio'
export const isFormatId = (v: unknown): v is FormatId => v === 'axis' || v === 'jio'
// Only for a report started before the format was a choice.
export const formatFor = (bankName: string): FormatId => /\bjio\b/i.test(bankName) ? 'jio' : 'axis'
// Paper, margins (mm), type size (pt) and line height, measured on each bank's sample.
export interface Page { name: string; w: number; h: number; left: number; right: number; pt: number; line: number }
export const PAGES: Record<FormatId, Page> = {
    axis: { name: 'A4', w: 210, h: 297, left: 22, right: 13, pt: 11, line: 1.7 },
    jio: { name: 'legal', w: 215.9, h: 355.6, left: 20, right: 21.5, pt: 13, line: 1.77 },
}

// ── the bank's questions (sections 5 to 24) ─────────────────────────────────────────────
// `guide` tells the writer how to answer. A question with no guide is not asked: its answer is
// fixed wording of the firm (FIXED) or is worked out in code from the EC (10_A, 10_B).
interface Q { key: string; n?: string; q: string; guide?: string }
interface Section { n: number; title?: string; rows: Q[] }
const NA = 'write "Not Applicable." if it does not apply'
const LEASE = 'only for a leasehold property; otherwise "Not Applicable."'
const POA = 'only if a produced document shows the mortgage will be created through a Power of Attorney; otherwise "Not Applicable."'
const AUTH = 'only if the property was allotted by such an authority; otherwise "Not Applicable."'
export const SECTIONS: Section[] = [
    { n: 5, rows: [{ key: '5', q: 'Describe the Nature of Tenure (Absolute ownership/ leasehold rights, occupancy / possessory rights Government owned /acquired or any other Tenure to be mentioned in detail)', guide: '"Freehold.", "Leasehold." or the exact tenure the documents show; mention any new / restricted tenure' }] },
    { n: 6, title: 'If the property is a leasehold property', rows: [
        { key: '6_A', n: 'A)', q: 'Whether lease deed has been registered as required under the law.', guide: LEASE },
        { key: '6_B', n: 'B)', q: 'Residual period of lease.', guide: LEASE },
        { key: '6_C', n: 'C)', q: 'Whether there are any prejudicial clauses or restrictive covenants in the lease deed which is likely to affect the lease hold interests offered as security.', guide: LEASE },
        { key: '6_D', n: 'D)', q: 'Whether consent/permission from the lessor (including if the lessor is a governmental authority), is required to be obtained / available for creating and enforcing the mortgage.', guide: LEASE },
        { key: '6_E', n: 'E)', q: 'Whether any prior intimation has to be given for creating mortgage?', guide: LEASE },
    ] },
    { n: 7, rows: [
        { key: '7_A', n: 'A)', q: 'If the borrower / guarantor / mortgagor has only an occupancy /possessory right, please comment on the nature of such right, the validity thereof and also the precautions to be taken by the bank. Please also specify whether the occupancy right is inheritable and assignable.', guide: 'in a purchase: "Mortgagor will have ownership rights as well as possession of the subject property after the execution and registration of the Sale Deed unto and in favour of [mortgagor]." Where the mortgagor already owns it, say so and name the deed' },
        { key: '7_B', n: 'B)', q: 'Please specify the local law which permits mortgage and sale of such occupancy/possessory rights.', guide: NA },
        { key: '7_C', n: 'C)', q: 'Please state the name of the person who has a primary/absolute right.', guide: 'the present owner; in a purchase add ", and [mortgagor] after the execution and registration of the Sale Deed in their favour"' },
        { key: '7_C1', n: '1.', q: 'Whether the permission of such person is required, and if it is so, whether obtained?', guide: NA },
        { key: '7_C2', n: '2.', q: 'Please state the manner it would affect the Bank as mortgagee of such possessory right.', guide: NA },
    ] },
    { n: 8, rows: [{ key: '8', q: 'Whether the local laws or any other law restricts the creation of the mortgage / title or sale of the property to be mortgaged to the Bank.', guide: 'state any restriction the documents show (new tenure, Section 43, fragmentation, Disturbed Areas Act, lock-in); otherwise "Not Applicable."' }] },
    { n: 9, title: "Mention if any minor's interest is involved", rows: [
        { key: '9_A', n: 'A)', q: 'If so, whether Court permission (except in case of HUF property) has been obtained for offering the property as security or is yet to be obtained.', guide: 'check every heir and owner in the chain; ' + NA },
        { key: '9_B', n: 'B)', q: 'Please specify the undivided share of the Minor (whether there is a claim or not).', guide: NA },
    ] },
    { n: 10, title: 'Whether searches had been conducted physically at the office of the:', rows: [
        { key: '10_A', n: 'A)', q: 'Sub-Registrar’s office/ Municipal/ Collector/ Taluk or such other Revenue office.' },
        { key: '10_B', n: 'B)', q: 'Please state the nature of any intervening charges or encumbrances observed / found against the property.' },
        { key: '10_C', n: 'C)', q: 'Whether the property is subject matter of any litigation or any disputes and if so, the details thereof.', guide: 'EVERY case, appeal, revision, stay or disputed entry on the record: number, forum, parties, date, present status. Only if the documents show none: "No litigation is noted in the documents produced."' },
    ] },
    { n: 11, rows: [{ key: '11', q: 'Whether No Objection Certificate under The Income Tax Act and central/ state Goods and Service Act is to be obtained. If yes, reference number be mentioned.', guide: NA }] },
    { n: 12, rows: [{ key: '12', q: 'Whether permission for conversion of land/s from Agricultural to Residential or Commercial or Industrial is to be obtained. Please mention the reference of the proceedings and the permitted land use.', guide: 'the N.A. order (number, date, authority, use) if known; or "Non-agricultural land as per 7/12."; if neither is shown, say the N.A. order is to be produced' }] },
    { n: 13, rows: [{ key: '13', q: 'Whether local revenue extracts, mutation extracts are available? If so, whether verification at Taluk Office has been made. Please furnish the details.', guide: 'whose name the 7/12, 8-A or Property Card produced shows, and for which survey number; if no revenue record was read, say it was not produced. Never claim a visit to the Taluk Office' }] },
    { n: 14, title: 'If the mortgage is to be created by an agent under a Power of Attorney, please state:', rows: [
        { key: '14_A', n: 'A)', q: 'Whether the Deed of Power of Attorney is valid and subsisting and continues to be in force.', guide: POA },
        { key: '14_B', n: 'B)', q: 'Name of the place where executed.', guide: POA },
        { key: '14_C', n: 'C)', q: 'If executed in a foreign country, whether the same is stamped after it has been brought into India', guide: POA },
        { key: '14_D', n: 'D)', q: 'Whether endorsement of Indian Consulate/ Notary of that country given.', guide: POA },
        { key: '14_E', n: 'E)', q: 'Whether the POA is properly registered and whether it gives the specific authority for the acts performed/professed to be performed by such attorney.', guide: POA },
        { key: '14_F', n: 'F)', q: 'Whether the Deed of Power of Attorney authorizes the agent to deposit the title-deeds for the specific purpose of creation of Eq. Mortgage.', guide: POA },
    ] },
    { n: 15, title: 'Whether up to date land revenue / Municipal taxes and other cess paid', rows: [
        { key: '15_A', n: 'A)', q: 'Whether the tax receipts / list receipts have been physically verified and found to be in order.', guide: 'the receipt produced (number, date, period); if none, "Latest tax bill and payment receipt to be obtained."' },
        { key: '15_B', n: 'B)', q: 'Whether taxes/ dues payable to Govt. Authorities or Statutory Authorities VIZ., PF, Sales Tax etc., are to be leviable or are a charge on the property.', guide: 'any such charge the documents show; ' + NA },
    ] },
    { n: 16, rows: [{ key: '16', q: 'Opinion on Type of Mortgage to be created.', guide: '"Registered Mortgage Deed." unless the documents require otherwise' }] },
    { n: 17, title: 'Whether Equitable Mortgage is possible on the strength of the title deeds mentioned above.', rows: [
        { key: '17_A', n: 'A)', q: 'The person/s who shall be required to deposit the title deeds with the bank be mentioned.', guide: 'the mortgagor by full name; in a purchase add "after the execution and registration of the Sale Deed in their favour"' },
        { key: '17_1', n: '1.', q: 'Whether registration/noting of equitable mortgage with the SRO is mandatory as per the state and local practices.' },
        { key: '17_2', n: '2.', q: 'Whether the Branch is a Notified Place for creation of Equitable Mortgage.' },
    ] },
    { n: 18, rows: [{ key: '18', q: 'Details of the stamp duty payable on equitable /registered mortgage as per the State Stamp Act.' }] },
    { n: 19, rows: [
        { key: '19_A', n: 'A –', q: 'Whether, property or the project of which proposed property is forming part is under the ambit of RERA:', guide: 'Yes or No, with the reason in one line (for example a scheme completed before RERA came into force). If it cannot be told from the documents, say so' },
        { key: '19_A1', n: 'A)', q: 'RERA Registration no.', guide: 'the number and date from a produced document; otherwise "NIL"' },
        { key: '19_A2', n: 'B)', q: 'Whether any adverse entries/ litigations updated on the official RERA website? If yes, opinion to be provided as per format annexed herewith;', guide: 'the RERA website was NOT consulted: if the project is RERA-registered write "To be verified on the RERA website."; otherwise "Not Applicable."' },
        { key: '19_A3', n: 'C)', q: 'Any specific remarks / Suggestions.', guide: NA },
        { key: '19_B', n: 'B –', q: 'Whether, the property is owned by or allotted by any authority (viz. MIDC, NOIDA, HSIIDC, etc) or a special economic zone property:', guide: 'Yes with the authority and the order, or "The property is not allotted by any such authority as per the documents produced."' },
        { key: '19_B1', n: 'A)', q: 'Whether there are any restrictions with regard to the use of the property?', guide: AUTH },
        { key: '19_B2', n: 'B)', q: 'Whether authority has any priority rights?', guide: AUTH },
        { key: '19_B3', n: 'C)', q: 'Are there any restriction on creation of mortgage over the property;', guide: AUTH },
        { key: '19_B4', n: 'D)', q: 'Are there any approvals or intimation required for creation of mortgage.', guide: AUTH },
        { key: '19_B5', n: 'E)', q: 'Are there any restrictions on enforcement or transfer of property;', guide: AUTH },
        { key: '19_B6', n: 'F)', q: 'Any specific remarks/ suggestions', guide: AUTH },
    ] },
    { n: 20, rows: [{ key: '20', q: 'Is there is any excess/ vacant land attracting provisions of Land Ceiling Act?', guide: 'any ceiling proceeding the documents show; ' + NA }] },
    { n: 21, rows: [{ key: '21', q: 'Is the holding of property in accordance with provisions of Land Reforms Act?', guide: 'any tenancy (Ganot) or land-reform entry the records show, with its outcome; ' + NA }] },
    { n: 22, rows: [{ key: '22', q: 'Whether there is any evidence that the land belongs to Government or if notice is issued under acquisition proceedings of the Government?', guide: 'any acquisition or government entry the records show; otherwise "No such evidence is noted in the documents produced."' }] },
    { n: 23, rows: [{ key: '23', q: 'Whether Bank’s lien/mutation/noting before concerned revenue authority / society / development authority is required pursuant to creation of mortgage. If Yes, with whom.' }] },
    { n: 24, rows: [{ key: '24', q: 'Where mortgagor is a company or LLP - Details and outcome of ROC search and CERSAI Search.', guide: '"Individual." for an individual; for a company or LLP the search produced, or "ROC and CERSAI search reports to be obtained."' }] },
]

// Standard wording of the firm, printed as it stands in every report.
const FIXED = (bank: string): Record<string, string> => ({
    '17_1': 'Yes, it is required to execute and register equitable mortgage unto and in favour of ' + bank.replace(/\.+$/, '') + '.',
    '17_2': 'The Registration Act mandates that documents relating to immovable property must be registered in the Sub-Registrar office that has jurisdiction over the area in which the property is located.',
    '18': 'Stamp duty: 0.35% of the loan amount up to 20,00,000/-\nStamp duty of Rs. 7,000/- valid up to ₹1 crore.\nAbove ₹1 crore, the rate increases to 0.70%, capped at a maximum of ₹11.2 lakhs',
    '23': 'The bank may apply to the concerned society to note a lien on the property in favour of the bank. In addition, the bank may apply to the concerned Revenue Department office to record the effect of the charge on the property.',
})

// What the questions writer must answer, and the shape of its reply.
const TYPE_Q: Q = { key: '3_TYPE', q: 'Type of property. Please mention the nature of land use permitted by the appropriate governmental authority (residential building or plot/ agricultural/ industrial shed or plot/ commercial building or plot) and the document perused to ascertain such land use.', guide: 'tenure, permitted use and the document it is taken from, e.g. "Freehold. Residential building, as per N.A. Order No. … dated …"' }
const AXIS_ASKED: Q[] = [TYPE_Q, ...SECTIONS.flatMap(s => s.rows)].filter(q => q.guide)

// ── Jio Credit: part V, and the entries of parts I and IV the documents must answer ─────
const YN = 'start with "Yes." or "No.", then only what the documents add, in a few words'
const JIO_POA = '"N. A." unless a produced document shows a sale by a Power of Attorney holder of the original landowner to the loan applicant'
const JIO_ASKED: Q[] = [
    { key: '1_NATURE', q: 'Nature / Status of the Property', guide: '"Freehold.", "Leasehold." or the exact tenure the documents show' },
    { key: '1_TYPE', q: 'Type of Property', guide: 'one or two words: "Residential", "Commercial", "Industrial" …, as permitted by the documents' },
    { key: '4_EVIDENCE', q: 'Evidence of the title of property', guide: 'the one document on which the mortgagor\'s title rests or will rest, e.g. "Draft Sale Deed to be executed by M/s. X, a Partnership firm in favour of Y." or "Registered Sale Deed No. … dated … executed by … in favour of …"' },
    { key: '5.1', q: 'Whether provisions of urban land ceiling act are applicable?', guide: '"No. The Urban Land Ceiling Act has been repealed." unless a document shows proceedings under that Act' },
    { key: '5.2', q: 'Whether any property intend to be given as security is subject to any minor’s claim/share?', guide: YN },
    { key: '5.3', q: 'Whether the property is affected by any revenue and tenancy regulations; if yes then to what extent?', guide: YN + '; mention any new / restricted tenure or tenancy entry' },
    { key: '5.4', q: 'Whether the user land has been converted into Non-Agricultural for Residential use by the order of the competent Authority?', guide: YN + ' (the N.A. order number and date)' },
    { key: '5.5', q: 'Whether up to date tax/land revenue has been paid in respect of the property?', guide: '"To be obtained." unless a current receipt was produced' },
    { key: '5.6', q: 'Whether all original documents for the last 13/30 years have been scrutinized; if not give reasons?', guide: YN + '. Say "Yes." only if the originals were produced. In a purchase not yet registered: "No. Original Registered Sale Deed to be executed and registered unto and in favour of [purchaser]."' },
    { key: '5.7', q: 'Whether required documents are available for creating a mortgage?', guide: YN + '. In a purchase not yet registered: "No. Original Registered Sale Deed to be executed and registered unto and in favour of [purchaser]."' },
    { key: '5.8', q: 'Whether all the previous owners of the property had the right and competency to transfer the property?', guide: YN + '; name any transfer that is not supported by a document' },
    { key: '5.9', q: 'Whether the proposed mortgage by deposit of title deeds is possible?', guide: YN },
    { key: '5.10', q: 'What is the tenure of the land; if it is leased?', guide: '"N. A." unless the land is leased' },
    { key: '5.11', q: 'Whether the land is Adivasi (tribal) land?', guide: YN },
    { key: '5.12', q: 'Whether the land /property are joint family property?', guide: YN },
    { key: '5.13', q: 'Whether SARFAESI Act applicable?', guide: YN + '. It does not apply to agricultural land' },
    { key: '5.14', q: 'Is land/property/flat being subject to any reservations /acquisitions/requisitions?', guide: YN + '. An acquisition of any part of the land shown in the flow of title must be stated here with its order and area' },
    { key: '5.15', q: 'Whether the property has been transferred by a power of attorney (POA) holder of the original landowner in favour of the loan applicant?', guide: JIO_POA },
    { key: '5.16', q: 'Whether the said POA holder has/had authority to sell the property under POA?', guide: JIO_POA },
    { key: '5.17', q: 'Whether POA as recorded in 5.15 is registered?', guide: JIO_POA },
    { key: '5.18', q: 'Whether any prior permission /NOC /consent required from any Authority to mortgage the Property (Authority may be Govt. / Municipal Corporation / Land Development Authority / Industrial Development Authority / Society etc.). If permission is required, specify the name of the authority from whom permission/NOC is required and list all permission/ No objection required.', guide: '"N. A." unless the documents show a restriction or a society / authority whose NOC is needed' },
    { key: '5.19', q: 'Whether any permission / consent is required to sell the property upon invocation of the mortgage. If so, indicate the Authority from whom the permission is required; Indicative Timeline to obtain such permission; and any premium payable to the Authority upon such transfer.', guide: YN },
]

// ── what differs from bank to bank ──────────────────────────────────────────────────────
export interface Format {
    label: string; hint: string; bank: string        // the choice on the form; the name it fills in
    idLabel: string; idExample: string; refExample: string
    asked: Q[]                                       // what the questions writer must answer
    lists: [string, string][]                        // the document lists: id, printed heading
    heads: string[]                                  // how each required heading begins
    certificate: RegExp                              // the heading of the certificate
    listRules: string; reviewNote: string            // for the list writer and the final reviewer
}
const PRE_ITEMS = `Draft Sale Deed / Original Notarized Agreement to Sale in favour of the purchaser | the present owner's own acquisition deed if not produced | the Encumbrance Certificate if not produced | the current 7/12 and 8-A or Property Card if not produced | N.A. order | sanctioned plan / Development Permission | BU / occupancy permission | RERA registration certificate | Original NOC issued by the society | latest property tax receipt | the NOC or release letter for the unit from each lender whose charge is not released | an Original Notarized Declaration by the owner correcting an error that is named in the Note.`
export const FORMATS: Record<FormatId, Format> = {
    axis: {
        label: 'Axis Bank format', hint: 'Title Search Report, 25 sections, A4', bank: 'Axis Bank Ltd.',
        idLabel: 'Application ID', idExample: '12345678', refExample: 'Axis/1226/179/PH',
        asked: AXIS_ASKED,
        lists: [
            ['pre', 'DOCUMENTS REQUIRED TO BE TAKEN INTO BANK CUSTODY AT PRE-DISBURSEMENT STAGE:'],
            ['payorder', 'DOCUMENTS REQUIRED TO BE COLLECTED AT THE TIME OF HANDING OVER PAY-ORDER:'],
            ['post', 'DOCUMENTS REQUIRED TO BE TAKEN INTO BANK CUSTODY AT POST DISBURSEMENT STAGE:'],
            ['mortgage', 'MANDATORY DOCUMENTS FOR CREATION OF REGISTERED MORTGAGE:'],
        ],
        heads: Array.from({ length: 25 }, (_, i) => (i + 1) + '. '), certificate: /25\./, reviewNote: '',
        listRules: `"pre" — before disbursement, normally 3 to 8 items, each only if it applies:
FIRST, in a builder purchase, balance transfer or seller balance transfer, or where a lender holds the originals: List of Documents (LOD), to be provided by the bank.
THEN: ` + PRE_ITEMS + `

"payorder" — originals handed over against the pay-order: the Original Registered Sale Deed in favour of the purchaser with its RR (a purchase) | the original of each title deed of the unit in the present owner's chain, with its RR | Original Share Certificate, duly transferred, and Original Allotment Letter (a society) | Original Lien Letter issued by the society | the No Due Certificate and registered release deed of an earlier lender whose loan is being closed.

"post" — originals the bank must hold in custody after disbursement: the same title documents as in "payorder", and the mutation entry in the purchaser's name where it applies.

"mortgage" — the short list without which the Registered Mortgage cannot be created: normally the Original Registered Sale Deed of the mortgagor, and the Original Share Certificate transferred to the mortgagor's name where there is a society.`,
    },
    jio: {
        label: 'Jio Credit format', hint: 'Legal Scrutiny Report, Parts I to VI, Legal size', bank: 'Jio Credit Ltd. (JCL)',
        idLabel: 'LAN ID', idExample: 'HLA000000000000001', refExample: 'JIO/51/2025/DP',
        asked: JIO_ASKED,
        lists: [
            ['pre', 'Following documents needs to be submitted prior to disbursal of loan/at the time of disbursement of the loan:'],
            ['post', 'Following documents are required post disbursal: (if any):'],
        ],
        heads: ['PART – 1 ', 'PART – II ', 'PART III:', 'PART IV:', 'PART V:', 'PART VI:'], certificate: /PART VI:/,
        reviewNote: `THIS REPORT IS IN PARTS, NOT NUMBERED SECTIONS. Read the checks above as follows: section 2 is Part II; section 4 is Part III; sections 5 to 24 are Part V (5.1 to 5.21); questions 10 A) and 10 B) are 5.20 and 5.21, printed by the system; the final certificate is Part VI; there are TWO document lists, not four; the Note is printed once, as REMARKS at the end. Dates are written DD/MM/YYYY: do not change that.`,
        listRules: `"pre" — to be submitted before or at the time of disbursement, normally 3 to 8 items, each only if it applies:
In a purchase, first: Draft Sale Deed to be executed by [seller / builder] in favour of [purchaser] | Original Margin Payment Receipt | Original NOC from [the builder] (a builder purchase).
Where a lender holds the originals: List of Documents (LOD), to be provided by the bank.
THEN: ` + PRE_ITEMS + `

"post" — required after disbursal: Original Registered Mortgage Deed to be executed by [mortgagor] unto and in favour of [the bank] along with RR | in a purchase, Original Registered Sale Deed to be executed by [seller / builder] in favour of [purchaser] along with RR | the original title deeds of the present owner's chain that a lender is to release | the registered release deed and No Due Certificate of an earlier lender whose loan is being closed.`,
    },
}
export const questionList = (f: FormatId) => FORMATS[f].asked.map(q => '"' + q.key + '": ' + q.q + '\n     HOW TO ANSWER: ' + q.guide).join('\n')
// Questions the writer left unanswered. They are printed as "To be verified", never as "Not Applicable".
export const unanswered = (answers: Record<string, unknown>, f: FormatId = 'axis') => FORMATS[f].asked.filter(q => !String(answers[q.key] ?? '').trim()).map(q => q.key)
// Jio writes dates 25/12/2026, Axis 25.12.2026.
export const houseDates = (f: FormatId, s: string) => f === 'jio' ? s.replace(/\b(\d{2})\.(\d{2})\.((?:19|20)\d{2})\b/g, '$1/$2/$3') : s

// The items of each <ol data-list="…"> the writer returned.
export function parseLists(html: string): Record<string, string> {
    return Object.fromEntries([...String(html || '').matchAll(/<ol[^>]*data-list="(\w+)"[^>]*>([\s\S]*?)<\/ol>/gi)].map(m => [m[1], m[2].trim()]))
}

// ── the final certificate ───────────────────────────────────────────────────────────────
// The advocate's own wording, the same in every report. Only the names, the bank and the result change;
// it is never written by the model.
export interface Certificate {
    owner: string; borrowers: string[]; bankName: string
    refused: boolean        // the documents do not support a certificate
    charges: string[]       // lenders whose charge is not released
    purchaser?: string      // a purchase not yet registered: who the title will pass to
    conditions: string[]    // anything else the title is subject to; the reasons, when refused
}
const FIRM = /\b(m\/s|ltd|limited|llp|firm|trust|society|company|associates|developers?|builders?|enterprises?|sons|bros|brothers)\b|&\s*co\b/i
// "(1) A and (2) B", "A & B" and "A and B" are two people. A firm's name is never split.
export const splitNames = (s: string): string[] =>
    (/\(1\)/.test(s) ? s.split(/\s*(?:,|;|&|\band\b)?\s*\(\d+\)\s*/i) : FIRM.test(s) ? s.split(/\n|;/) : s.split(/\n|;|\s+&\s+|\s+and\s+/i)).map(x => x.trim()).filter(Boolean)
const joinWords = (a: string[]) => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]
export const numbered = (a: string[]) => joinWords(a.length < 2 ? a : a.map((n, i) => '(' + (i + 1) + ') ' + n))

export function certificateHtml(c: Certificate): string {
    const owners = splitNames(c.owner), who = esc(numbered(owners)), bank = esc(c.bankName)
    const borrower = 'the intending Borrower ' + esc(numbered(c.borrowers.flatMap(splitNames))).replace(/\.?$/, '.')
    const has = owners.length > 1 ? 'have' : 'has'
    const list = [c.charges.length && 'Charge of ' + joinWords(c.charges), ...c.conditions.map(x => x.trim().replace(/\.+$/, ''))].filter(Boolean).join('; ')
    const p = (t: string) => '<p>' + t + '</p>'
    const buyer = esc(numbered(splitNames(c.purchaser || '')))
    const after = buyer ? ' and after the execution and registration of the sale deed unto and in favour of ' + buyer + ', ' + buyer + ' will have and derive a valid, clear, marketable and unencumbered title in the property stated above' : ''
    if (c.refused) return p('In view of the foregoing, I am unable to certify that the title deeds intended to be deposited, relating to the property and offered as security by way of registered mortgage and the documents of title referred to above are perfect evidence of the title, or that a registered mortgage created on them would satisfy the requirements of creation of registered mortgage.') +
        p('I am further unable to certify that ' + who + ' ' + has + ' derived a valid, clear, marketable and unencumbered title in the property stated above. <strong>(Reason: ' + esc(list || 'the documents produced are not sufficient') + ')</strong>') +
        p('The property should not be accepted as security by ' + bank + ' for the liability of ' + borrower.slice(0, -1) + ' until the above is resolved.')
    return p('In view of the foregoing, I certify that the title deeds intended to be deposited, relating to the property and offered as security by way of registered mortgage and the documents of title referred to above are perfect evidence of the title and that if the said registered mortgage is created in the manner required by law, it would satisfy the requirements of creation of registered mortgage.') +
        p('I further certify that ' + who + ' ' + has + ' derived a valid, clear, marketable and unencumbered title in the property stated above' + after + '.' + (list ? ' <strong>(Subject to ' + esc(list) + ')</strong>' : '')) +
        p('The mortgage if created will be available to ' + bank + ' for the liability of ' + borrower)
}

// ── the report ──────────────────────────────────────────────────────────────────────────
export interface ECMeta { ec_app_number: string; ec_date: string; ec_from: string; ec_to: string }
export interface Party { name: string; address: string; constitution: string }
export interface ReportData {
    format: FormatId
    loanType: string; applicant: string; coApplicant: string
    purchaser: string                       // empty when nobody is buying
    ec: { read: boolean; clear: boolean; metas: ECMeta[] }
    bankName: string; branch: string; date: string; refNo: string; barCode: string; appId: string
    borrower: Party; mortgagor: Party; presentOwner: string
    propertyDescription: string; bounds: { East: string; West: string; North: string; South: string }
    ecSearch: string; encumbrance: string
    answers: Record<string, unknown>; note: string
    // written by the model and already cleaned by safeHtml
    documentsHtml: string; areaHtml: string; chainHtml: string; lists: Record<string, string>
    certificateHtml: string   // from certificateHtml(), above
}

const FAILED = (what: string) => '<p class="failed">' + what + ' could not be generated. Please generate the report again.</p>'
const lines = (s: unknown) => esc(String(s ?? '').trim()).replace(/\n/g, '<br>')
const head = (n: number | string, title = '') => '<tr class="h"><td colspan="2"><div class="ph">' + (n ? n + '. ' : '') + esc(title) + '</div></td></tr>'
const wide = (html: string) => '<tr><td colspan="2">' + html + '</td></tr>'
const pair = (n: string | undefined, q: string, a: string) =>
    '<tr><td class="q">' + (n ? '<div class="qn"><span>' + esc(n) + '</span><span>' + esc(q) + '</span></div>' : esc(q)) + '</td><td class="a">' + a + '</td></tr>'

function buildTitleSearch(d: ReportData): string {
    const fixed = FIXED(d.bankName)
    const party = (p: Party) => lines(p.name) + '<br>Add.: ' + (lines(p.address) || 'NOT PROVIDED FOR VERIFICATION')
    const constitution = (p: Party) => lines(p.constitution) || 'NOT PROVIDED FOR VERIFICATION'
    const answer = (key: string) => lines(key === '10_A' ? d.ecSearch : key === '10_B' ? d.encumbrance : fixed[key] ?? (String(d.answers[key] ?? '').trim() || 'To be verified.'))
    const note = d.note.trim()
    let t = head(1, 'DETAILS OF THE BORROWER/MORTGAGOR:') +
        pair('A.', 'Name & Address of the Borrower', party(d.borrower)) +
        pair('B.', 'Constitution of the Borrower (Firm/Company/Trust, etc.)', constitution(d.borrower)) +
        pair('C.', 'Name & Address of the Proposed/Present Mortgagor/s.', party(d.mortgagor)) +
        pair('D.', 'Constitution of the Mortgagor (Individual/Firm/Company, etc.)', constitution(d.mortgagor)) +
        pair('E.', 'Present Owner of Property', lines(d.presentOwner))
    t += head(2, 'DESCRIPTION OF THE DOCUMENTS VERIFIED / SCRUTINIZED:') + wide(/class="di"/.test(d.documentsHtml) ? d.documentsHtml : FAILED('The list of documents'))
    t += head(3, 'FULL/CORRECT DESCRIPTION OF THE PROPERTY TO BE MORTGAGED:') +
        wide('<p class="prop-para">' + lines(d.propertyDescription) + '</p>' +
            (['East', 'West', 'North', 'South'] as const).map(k => '<div>' + k + ': ' + (lines(d.bounds[k]) || 'As per documents') + '</div>').join('') + d.areaHtml) +
        pair('', TYPE_Q.q, answer(TYPE_Q.key))
    t += head(4, 'TRACING/Flow of Title') + wide((/<li\b/i.test(d.chainHtml) ? d.chainHtml : FAILED('The flow of title')) + (note ? '<p class="note"><strong>Note:-</strong> ' + lines(note) + '</p>' : ''))
    for (const s of SECTIONS) t += head(s.n, s.title) + s.rows.map(r => pair(r.n, r.q, answer(r.key))).join('')
    t += head(25, 'FINAL CERTIFICATE/OPINION:') + wide(d.certificateHtml)
    t += wide('<strong>For creation of valid mortgage, the following documents are required to be submitted by the mortgagor.</strong><br>(The list should also include supporting/connecting documents like layout approval, completion certificates, possession letter, commencement certificates, revenue receipts, holding tax receipts, etc. to show that the property is marketable.)')
    for (const [id, title] of FORMATS.axis.lists) t += head('', title) + wide(d.lists[id] ? '<ol>' + d.lists[id] + '</ol>' : FAILED('This list of documents'))

    return '<h1>TITLE SEARCH REPORT</h1><p class="date">Date: ' + esc(d.date) + '</p>' +
        '<p class="refs">Ref. No. ' + esc(d.refNo) + '<br>Bar Code No. ' + esc(d.barCode) + '<br>App ID. ' + esc(d.appId) + '</p>' +
        '<p class="to"><strong>To,<br>' + esc(d.bankName) + (d.branch ? ',<br>' + esc(d.branch) : '') + '</strong></p>' +
        '<table class="tsr">' + t + '</table>' +
        (note ? '<p class="remarks"><strong>Remarks: -</strong> ' + lines(note) + '</p>' : '') +
        '<div class="close"><p><strong>I hope everything is in order and meets your expectations.</strong></p><p>Place: Ahmedabad.</p><p>Date: ' + esc(d.date) + '</p>' +
        '<div class="sign"><p>Thank You</p><p>Yours Truly,</p><div class="signspace"></div><p>' + SIGNATORY + '</p></div></div>'
}

// ── Jio Credit: LEGAL SCRUTINY REPORT, parts I to VI ────────────────────────────────────
// The bank under its own full name, as Jio's sample writes it.
const isJio = (bank: string) => /\bjio\b/i.test(bank)
export const certificateBank = (f: FormatId, bank: string) => f === 'jio' && isJio(bank) ? 'JIO CREDIT LIMITED (JCL)' : bank
// "13 Years": the whole years between two DD.MM.YYYY dates; '' when either cannot be read.
export function searchYears(from: string, to: string): string {
    const day = (s: string) => { const m = String(s).match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4})/); return m ? Date.UTC(+m[3], +m[2] - 1, +m[1]) : NaN }
    const y = Math.floor((day(to) - day(from)) / 86400000 / 365.25 + 0.01)
    return y >= 1 ? y + ' Years' : ''
}
function buildLegalScrutiny(d: ReportData): string {
    // One grid for the whole table: part I splits it in half, part V into number, question, answer.
    const cols = '<colgroup><col style="width:11%"><col style="width:35%"><col style="width:33.5%"><col style="width:20.5%"></colgroup>'
    const h = (t: string) => '<tr class="h"><td colspan="4"><div class="ph">' + esc(t) + '</div></td></tr>'
    const full = (html: string) => '<tr><td colspan="4">' + html + '</td></tr>'
    const label = (n: number, t: string) => '<div class="qn"><span>' + n + '.</span><span><strong>' + esc(t) + '</strong></span></div>'
    const row = (n: number, t: string, a: string) => '<tr><td class="q" colspan="2">' + label(n, t) + '</td><td class="a" colspan="2">' + a + '</td></tr>'
    const ask = (key: string) => lines(String(d.answers[key] ?? '').trim() || 'To be verified.')
    const bold = (a: string) => a.replace(/^(Yes|No|N\. ?A|To be (?:obtained|verified))\b\.?/, '<strong>$&</strong>')
    const q = (n: string, html: string, a: string) => '<tr><td class="q"><strong>' + n + '</strong></td><td class="q" colspan="2">' + html + '</td><td class="a">' + bold(a) + '</td></tr>'
    const note = d.note.trim(), jio = isJio(d.bankName), place = (d.branch || 'Ahmedabad').replace(/\.*$/, '.')
    const uniq = (a: string[]) => [...new Set(a.filter(Boolean))].map(esc).join(' &amp; ') || 'not legible in the copy produced'

    let t = h('PART – 1 PROPERTY DETAILS:') +
        row(1, 'Name of the Applicant/ Borrower/s:', lines(d.applicant)) + row(2, 'Name of the Co-applicant/s: (if any):', lines(d.coApplicant) || 'N. A.') +
        row(3, 'Type of Loan:', esc(d.loanType)) + row(4, 'Purpose of Loan:', esc(d.loanType)) +
        row(5, 'Name of the Property Owner/s:', lines(d.presentOwner) + (d.purchaser ? ' <strong>(Present Owner)</strong><br>' + lines(d.purchaser) + ' <strong>(Proposed Owner)</strong>' : '')) +
        '<tr class="h"><td class="q" colspan="4">' + label(6, 'Description of the Property:') + '</td></tr>' +
        full('<p class="prop-para">' + lines(d.propertyDescription) + '</p>' + d.areaHtml +
            (['East', 'West', 'North', 'South'] as const).map(k => '<div class="bd"><span class="bk">' + k.toUpperCase() + '</span>: ' + (lines(d.bounds[k]) || 'As per documents') + '</div>').join('')) +
        row(7, 'Nature / Status of the Property:', ask('1_NATURE')) + row(8, 'Type of Property:', ask('1_TYPE'))
    t += h('PART – II - LIST OF DOCUMENTS SUBMITTED BEFORE ME/US FOR SCRUTINY AND LEGAL OPINION: (SPECIFY THE DOCUMENTS ARE ORIGINAL OR XEROX):') +
        full(/class="di"/.test(d.documentsHtml) ? d.documentsHtml : FAILED('The list of documents'))
    t += h('PART III: FLOW OF TITLE OF PROPERTY: (HISTORY OF TITLE):') + full(/<li\b/i.test(d.chainHtml) ? d.chainHtml : FAILED('The flow of title'))
    t += h('PART IV: EVIDENCE OF THE TITLE OF PROPERTY') + full('<p>' + ask('4_EVIDENCE') + '</p>')
    t += h('PART V: OTHER PROVISIONS:') + JIO_ASKED.filter(x => x.key.startsWith('5.')).map(x => q(x.key, esc(x.q), ask(x.key))).join('')
    // 5.20 and 5.21 come from the EC itself, never from the writer.
    const m = d.ec.metas, years = uniq(m.map(x => searchYears(x.ec_from, x.ec_to)))
    const missing = 'No. To be obtained before disbursement.'
    t += q('5.20', 'Whether Search Report is obtained and submitted?' + (!d.ec.read ? '' : '<br>Search Report No.: ' + uniq(m.map(x => x.ec_app_number)) +
        '<br>Search Conducted Years: ' + years + '.<br>Name of the Advocate: ' + SIGNATORY + '.<br>Search Report Date: ' + uniq(m.map(x => x.ec_date))), d.ec.read ? 'Yes, Attached herewith.' : missing)
    t += q('5.21', 'Whether EC is obtained?' + (!d.ec.read ? '' : '<br>EC Details: - Yes.<br>' + (/^\d/.test(years) ? years + ' ' : '') + 'EC Obtained: - Yes.<br>Any Encumbrance to Specify: - ' +
        (d.ec.clear ? 'No.' : lines(d.encumbrance)) + '<br>EC Applied by – ' + SIGNATORY + '.'), d.ec.read ? 'Yes, Attached herewith.' : missing)
    t += h('PART VI: CERTIFICATE:') + full(d.certificateHtml)
    t += full('<strong>The following original documents to be collected by ' + (jio ? 'JCL' : esc(d.bankName)) + ' for creation of registered mortgage of the said property:</strong>')
    for (const [id, title] of FORMATS.jio.lists) t += h(title) + full(d.lists[id] ? '<ol>' + d.lists[id] + '</ol>' : FAILED('This list of documents'))

    return '<h1><u>LEGAL SCRUTINY REPORT</u></h1><p class="refline"><span>Ref No. ' + esc(d.refNo) + '</span><span class="r"><strong>Date:</strong> ' + esc(d.date) + '.</span></p>' +
        '<p class="refs">LAN ID. ' + esc(d.appId) + '</p>' +
        '<p class="to"><strong>To,<br>The Concern Officer,<br>' + (jio ? 'Jio Credit Ltd. (JCL)<br>(Earlier known as “Jio Finance Ltd.”,)' : esc(d.bankName) + ',') + '<br>' + esc(place) + '</strong></p>' +
        '<p>Dear Sir/Madam,</p><p class="sub">Legal Scrutiny Report in respect of the file of ' + esc(d.applicant.replace(/\.+$/, '')) + '.</p>' +
        '<table class="tsr lsr">' + cols + '<tbody>' + t + '</tbody></table>' +
        '<p class="remarks"><strong>REMARKS (if any): -</strong> ' + lines(note) + '</p>' +
        '<div class="close"><p><strong>I hope everything is in order and meets your expectations.</strong></p><p>Place: Ahmedabad.</p>' +
        '<div class="sign"><p>Thank You,</p><p>Yours Truly,</p><div class="signspace"></div><p>' + SIGNATORY + '.</p></div></div>'
}
const BUILDERS: Record<FormatId, (d: ReportData) => string> = { axis: buildTitleSearch, jio: buildLegalScrutiny }
export const buildBody = (d: ReportData) => houseDates(d.format, BUILDERS[d.format](d))

// Section 10: what the EC produced shows, in the bank's words.
export const ecSearchText = (state: 'none' | 'read' | 'not-ec' | 'error', metas: ECMeta[]) =>
    state === 'not-ec' ? 'Encumbrance Certificate NOT PROVIDED FOR VERIFICATION. The document submitted as the Encumbrance Certificate is not one.'
        : state === 'error' ? 'The Encumbrance Certificate could not be read because of a technical error. It is to be verified before disbursement.'
            : state === 'none' ? 'Encumbrance Certificate NOT PROVIDED FOR VERIFICATION. The search is to be completed before disbursement.'
                : metas.length ? metas.map(m => 'Online search of the Sub-Registrar Office records for the period ' + (m.ec_from || 'not stated') + ' to ' + (m.ec_to || 'not stated') + ', SRO Search No. ' + m.ec_app_number + ' dated ' + (m.ec_date || 'not stated') + '.').join('\n')
                    : 'Encumbrance Certificate examined. Its search number and period are not legible in the copy produced.'

// "Axis/1226/4821" — used when no reference number is typed. "State Bank of India" becomes SBI.
export function autoRef(bankName: string, now: Date): string {
    const w = bankName.replace(/\b(ltd|limited)\b\.?/gi, '').split(/[^A-Za-z]+/).filter(Boolean)
    const code = /^(bank|state|union|central|punjab|indian)$/i.test(w[0] || '') ? w.filter(x => !/^(and|of|the)$/i.test(x) || /^of$/i.test(x) && /^bank$/i.test(w[0])).map(x => x[0].toUpperCase()).join('') : w[0] || 'Bank'
    const [month, year] = new Intl.DateTimeFormat('en-GB', { month: '2-digit', year: '2-digit', timeZone: 'Asia/Kolkata' }).format(now).split('/')
    return (/^jio$/i.test(code) ? 'JIO' : code) + '/' + month + year + '/' + String(now.getTime()).slice(-4)
}

// ── the page ────────────────────────────────────────────────────────────────────────────
// On paper the letterhead repeats on every page: its header, footer and watermark are fixed, and the
// table's own header and footer rows (which the browser repeats) keep the text clear of them. On
// screen the report is one long sheet with the header at its top and the footer at its end.
const css = (l: { headMm: number; footMm: number }, p: Page) => `*{margin:0;padding:0;box-sizing:border-box}
@page{size:${p.name};margin:0}
body{font-family:Cambria,Georgia,'Times New Roman',serif;font-size:${p.pt}pt;line-height:${p.line};color:#000;background:#fff;width:${p.w}mm;margin:0 auto}
img{display:block;width:${p.w}mm}
.fixed-head,.fixed-foot{display:none}
.mark{position:fixed;top:50%;left:50%;width:166mm;transform:translate(-50%,-50%);z-index:-1}
.sheet{width:${p.w}mm;border-collapse:collapse;table-layout:fixed}
.sheet>thead,.sheet>tfoot{break-inside:avoid}
.sheet>thead>tr>td{height:${l.headMm * p.w / 210 + 6}mm;vertical-align:top}
.sheet>tfoot>tr>td{height:${l.footMm * p.w / 210 + 4}mm;vertical-align:bottom}
.sheet>tbody>tr>td{padding:0 ${p.right}mm 0 ${p.left}mm;vertical-align:top}
h1{font-size:${Math.max(12, p.pt)}pt;text-align:center;margin:2mm 0 4mm}
.date{text-align:right;margin-bottom:4mm}.refs{margin-bottom:8mm}.to{margin-bottom:2mm}
p{text-align:justify}
.tsr{width:100%;border-collapse:collapse;table-layout:fixed}
.tsr td{border:1px solid #000;padding:1px 8px;vertical-align:top;text-align:justify;overflow-wrap:break-word}
.tsr .q{width:49%}
.qn{display:flex;gap:8px;padding-left:4px}.qn span:first-child{flex:none;min-width:20px}
.ph{font-weight:bold;text-align:left}tr.h{break-after:avoid;break-inside:avoid}
.di p{padding-left:26px;text-indent:-26px}.dn{display:inline-block;width:26px;text-indent:0}
.tsr ol{padding-left:26px}.tsr p+p{margin-top:4px}.note{margin-top:14px}
.area{width:100%;border-collapse:collapse;margin:6px 0;font-size:9.5pt;line-height:1.4}.area td,.area th{border:1px solid #000;padding:2px 5px;text-align:left}
.refline{display:flex;justify-content:space-between;margin-bottom:3mm}.sub{text-align:center;margin-bottom:3mm}
@counter-style paren{system:extends decimal;suffix:') '}
.lsr ol{list-style:paren;padding-left:34px}.lsr .q{width:auto}.lsr .ph{text-decoration:underline}.lsr .ph{text-align:justify}.bk{display:inline-block;width:27mm}
.failed{color:#b91c1c}.draft{border:2px solid #b91c1c;color:#b91c1c;padding:10px 14px;margin-bottom:6mm;font-size:10pt;line-height:1.5}.draft ul{margin:4px 0 0 18px}
.remarks{margin:8mm 0 4mm;break-after:avoid;break-inside:avoid}.close{margin-top:6mm;break-inside:avoid}.close p{margin-bottom:3mm}
.sign p{text-align:right}.signspace{height:24mm}
@media print{.fixed-head,.fixed-foot{display:block;position:fixed;left:0;z-index:-1}.fixed-head{top:0}.fixed-foot{bottom:0}.screen{display:none}}`

export function buildDocument(d: ReportData, bankType: BankType, body: string): string {
    const l = LETTERHEADS[bankType], page = PAGES[d.format]
    // The browser offers the title as the PDF's file name: "1226-179-Ramesh Shah".
    const title = [...d.refNo.split('/').slice(1, 3), d.applicant || d.borrower.name].filter(Boolean).join('-').replace(/\s+/g, ' ')
    const img = (src: string, cls: string) => '<img class="' + cls + '" src="' + src + '" alt="">'
    return '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>' + esc(title) + '</title><style>' + css(l, page) + '</style></head><body data-format="' + d.format + '">' +
        img(l.head, 'fixed-head') + img(l.foot, 'fixed-foot') + (l.mark ? img(l.mark, 'mark') : '') +
        '<table class="sheet"><thead><tr><td>' + img(l.head, 'screen') + '</td></tr></thead><tfoot><tr><td>' + img(l.foot, 'screen') + '</td></tr></tfoot><tbody><tr><td>' + body + '</td></tr></tbody></table></body></html>'
}
