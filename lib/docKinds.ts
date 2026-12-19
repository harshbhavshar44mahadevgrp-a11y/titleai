// The document types a user can upload. The type is chosen by hand BEFORE the file is added — it is
// never guessed from the file name — because it decides which reader gets the file:
//   reader 'ec'      -> the EC reader. Only these files are ever read as the Encumbrance Certificate.
//   reader 'revenue' -> the Revenue Record reader (7/12, mutation entries): drives the title chain.
//   reader 'release' -> transcribed like a deed AND read by the release reader that closes a charge.
//   reader 'auto'    -> transcribed page by page; the label is passed along as a hint of what it is.
export const DOC_KINDS: { id: string; label: string; reader: string; hint: string }[] = [
    { id: 'ec', label: 'Encumbrance Certificate (EC)', reader: 'ec', hint: 'Only files added under this type are read as the Encumbrance Certificate.' },
    { id: 'revenue', label: 'Revenue record', reader: 'revenue', hint: '7/12, Village Form 6 / 8-A, FERFAR and mutation entries, Hakk Patrak, Property Card. The title chain is built from these.' },
    { id: 'sale_deed', label: 'Sale deed', reader: 'auto', hint: 'Registered sale and conveyance deeds, including earlier deeds in the chain.' },
    { id: 'agreement', label: 'Agreement for sale or allotment', reader: 'auto', hint: 'Agreement for sale, Banakhat or the allotment letter in favour of the purchaser.' },
    { id: 'draft_deed', label: 'Draft sale deed', reader: 'auto', hint: 'The draft of the deed to be executed in favour of the purchaser.' },
    { id: 'release', label: 'Mortgage release or no-dues', reader: 'release', hint: 'A release or reconveyance deed, or a lender\'s no-dues letter. It closes the matching mortgage.' },
    { id: 'order', label: 'NA or Collector order', reader: 'auto', hint: 'Non-agricultural permission, conversion and other Collector or revenue orders.' },
    { id: 'permission', label: 'Development permission or plans', reader: 'auto', hint: 'Development permission, approved plans, commencement and BU / occupancy certificates.' },
    { id: 'rera', label: 'RERA certificate', reader: 'auto', hint: 'The project\'s RERA registration certificate.' },
    { id: 'other', label: 'Other document', reader: 'auto', hint: 'Anything else: NOCs, clearances, receipts, index copies, society papers.' },
]
export const kindOf = (id: string) => DOC_KINDS.find(k => k.id === id) || DOC_KINDS[DOC_KINDS.length - 1]
