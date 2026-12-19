import { supabase } from './supabase'

// Uploaded files live in the private "documents" bucket, one folder per user. The path is the
// file's SHA-256, so the same file uploaded twice (or used in two reports) is stored once.
export const BUCKET = 'documents'
export const MAX_FILE_BYTES = 50 * 1024 * 1024      // the bucket's own limit (Supabase free plan)

// What was read from one document. Saved with the report so an unchanged document is not sent to
// the AI model again when the report is re-generated.
// Bump when the way documents are read changes (prompts, page pictures, text layer), so readings
// saved by an older reader are not reused.
export const READER_VERSION = 3

export interface DocFacts {
    _v?: number            // the READER_VERSION that produced this reading
    deed?: string          // the transcription (deeds, orders, permissions, release deeds)
    ec?: any[]             // EC reader replies, one per page-batch
    notEc?: boolean        // added as the EC, but the pages are not an Encumbrance Certificate
    rev?: any[]            // Revenue Record reader replies (also for revenue pages found inside another file)
    releases?: any[]       // { bank, deed_no, date, source } from a release deed / no-dues letter
}

export async function sha256Hex(file: Blob): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

const extOf = (name: string) => (name.match(/\.(pdf|jpe?g|png)$/i)?.[1] || 'bin').toLowerCase()

// Stores the original file. Returns its path, or a reason it was not stored — a report is never
// blocked because a file could not be kept; the document list just says the file is not available.
export async function storeFile(userId: string, file: File, sha: string): Promise<{ path: string | null; reason?: string }> {
    if (file.size > MAX_FILE_BYTES) return { path: null, reason: 'it is larger than 50 MB' }
    const path = userId + '/' + sha + '.' + extOf(file.name)
    const { error } = await supabase.storage.from(BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false })
    if (!error) return { path }
    // "already exists" = this exact file is stored already: that IS the de-duplication.
    if (/exist|duplicate|409/i.test(error.message || '') || (error as any).statusCode === '409') return { path }
    if (/policy|security|row-level/i.test(error.message || '')) return { path: null, reason: 'your file storage is full' }
    return { path: null, reason: error.message || 'the upload failed' }
}

// A short-lived link to view a stored file (the bucket is private; the link works for 10 minutes).
export async function viewUrl(path: string): Promise<string | null> {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600)
    return error ? null : data?.signedUrl || null
}

// Fetches a stored file back, e.g. to read it again after its type was changed.
export async function fetchStored(path: string, name: string): Promise<File | null> {
    const { data, error } = await supabase.storage.from(BUCKET).download(path)
    if (error || !data) return null
    const type = /\.pdf$/i.test(path) ? 'application/pdf' : /\.png$/i.test(path) ? 'image/png' : /\.jpe?g$/i.test(path) ? 'image/jpeg' : data.type
    return new File([data], name, { type })
}

export const fmtBytes = (n: number) => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'
