"use client"
import { useSyncExternalStore } from 'react'
import { runReport, ReportError, type ReportInput, type DocFile } from './generation'

// The report queue. It lives in this module — not in any page — so reports keep generating while
// the user moves around the app, and a second report can be started while the first is running.
// It lives in the browser tab: closing or reloading the tab stops it (the tab warns first).
export const MAX_RUNNING = 2      // reports generated side by side; the rest wait their turn

export type JobStatus = 'queued' | 'running' | 'done' | 'error'
export interface Job {
    id: string
    label: string             // the applicant — what the user knows the report by
    caseLabel: string
    isRevision: boolean
    fileCount: number
    status: JobStatus
    step: number              // 0 preparing pages · 1 reading · 2 writing · 3 finished
    progress: string
    notes: string[]           // things the user must know about the finished report
    error: string
    needsPlan: boolean
    needsLogin: boolean
    reportId: string | null   // set when the report was saved (its case page can be opened)
    html: string              // the report itself, kept for a report that could not be saved
    version: number
    seen: boolean             // a finished job the user has looked at (the menu row can go)
    createdAt: number
}

// what a job needs to run; kept apart from the Job the UI sees
const inputs = new Map<string, ReportInput>()
let jobs: Job[] = []
const listeners = new Set<() => void>()
const EMPTY: Job[] = []

const emit = () => { for (const l of listeners) l() }
const patch = (id: string, p: Partial<Job>) => { jobs = jobs.map(j => j.id === id ? { ...j, ...p } : j); emit() }
const active = () => jobs.filter(j => j.status === 'queued' || j.status === 'running').length

// Leaving the page while a report is generating would lose it: ask first.
const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
const syncUnloadWarning = () => {
    if (typeof window === 'undefined') return
    if (active() > 0) window.addEventListener('beforeunload', warn)
    else window.removeEventListener('beforeunload', warn)
}

// Start queued jobs while there is room.
function pump() {
    while (jobs.filter(j => j.status === 'running').length < MAX_RUNNING) {
        const next = jobs.find(j => j.status === 'queued')
        if (!next) break
        start(next.id)
    }
    syncUnloadWarning()
}

async function start(id: string) {
    const input = inputs.get(id)
    if (!input) { patch(id, { status: 'error', error: 'This job has no documents any more. Please start it again.' }); return }
    patch(id, { status: 'running', step: 0, progress: 'Starting', error: '' })
    try {
        const res = await runReport(input, {
            step: n => patch(id, { step: n }),
            progress: text => patch(id, { progress: text }),
        })
        inputs.delete(id)      // the files are stored (or done with): let the browser free them
        patch(id, { status: 'done', step: 3, progress: '', notes: res.notes, reportId: res.reportId, html: res.reportId ? '' : res.html, version: res.version, seen: false })
    } catch (e) {
        const err = e instanceof ReportError ? e : new ReportError((e as Error)?.message || 'Unknown error')
        // keep what was already read, so "Try again" only reads what is still missing
        if (err.work.length) inputs.set(id, { ...input, files: err.work as DocFile[] })
        patch(id, { status: 'error', progress: '', error: err.message, needsPlan: err.needsPlan, needsLogin: err.needsLogin, seen: false })
    }
    pump()
}

export const generations = {
    // Adds a report to the queue. It starts at once if fewer than MAX_RUNNING are generating.
    enqueue(input: ReportInput, label: string, caseLabel: string): string {
        const id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)
        inputs.set(id, input)
        jobs = [...jobs, {
            id, label: label || 'Report', caseLabel, isRevision: !!input.editId, fileCount: input.files.length,
            status: 'queued', step: 0, progress: '', notes: [], error: '', needsPlan: false, needsLogin: false,
            reportId: null, html: '', version: 1, seen: false, createdAt: Date.now(),
        }]
        emit(); pump()
        return id
    },
    // Runs a failed job again, reusing whatever it had already read.
    retry(id: string) {
        if (!inputs.has(id)) return
        patch(id, { status: 'queued', error: '', needsPlan: false, needsLogin: false, progress: '' })
        pump()
    },
    // Removes a job that is waiting, finished or failed. A running job cannot be removed.
    dismiss(id: string) {
        const j = jobs.find(x => x.id === id)
        if (!j || j.status === 'running') return
        inputs.delete(id)
        jobs = jobs.filter(x => x.id !== id)
        emit(); pump()
    },
    // Before signing out: reports still generating would be lost, so ask once, here. Returns false
    // when the user stays. After a yes the tab's own warning is switched off, so it does not ask again.
    confirmLeave(): boolean {
        if (active() > 0 && !window.confirm('A report is still generating and will be lost if you sign out. Sign out anyway?')) return false
        window.removeEventListener('beforeunload', warn)
        return true
    },
    // Sign-out did not happen: warn again while reports are generating.
    stay() { syncUnloadWarning() },
    // The user has looked at the queue: finished jobs no longer hold the menu row open.
    markSeen() {
        if (!jobs.some(j => !j.seen && (j.status === 'done' || j.status === 'error'))) return
        jobs = jobs.map(j => (j.status === 'done' || j.status === 'error') ? { ...j, seen: true } : j)
        emit()
    },
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l) } }

// Every job, oldest first.
export function useGenerations(): Job[] {
    return useSyncExternalStore(subscribe, () => jobs, () => EMPTY)
}

// What the menu shows: jobs still going, plus finished ones nobody has looked at yet.
export const menuCount = (list: Job[]) => list.filter(j => j.status === 'queued' || j.status === 'running' || !j.seen).length
export const runningCount = (list: Job[]) => list.filter(j => j.status === 'queued' || j.status === 'running').length
