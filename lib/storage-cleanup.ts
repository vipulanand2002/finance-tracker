import type { SupabaseClient } from '@supabase/supabase-js'

// Keeps file storage from filling up with files nothing uses any more.
//  • removeUnreferencedUrls — when a split (or card picture) goes away, delete its files, but only
//    those no other row still points to.
//  • sweepOrphans — periodic pass over the buckets this app writes receipts / card pictures to,
//    removing files no database row references and that are old enough that an upload still being
//    attached to a form can't be caught.
// Generated PDFs are never stored, so they don't appear here at all.
// Not covered on purpose: trip pictures and avatars (they have their own replace/remove flows).

type Svc = SupabaseClient

const DAY = 86_400_000
const BUCKETS = ['split-docs', 'receipts'] as const
const GRACE_MS = { default: 7 * DAY, cardArt: 2 * DAY }
const LIST_PAGE = 1000
const MAX_FILES_SCANNED = 8000

export interface StoredFile { bucket: string; path: string; size: number; createdAt: number }

export function parseStorageUrl(url: string | null | undefined): { bucket: string; path: string } | null {
  if (!url) return null
  const m = /\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/([^?]+)/.exec(url)
  return m ? { bucket: m[1], path: decodeURIComponent(m[2]) } : null
}

/** Every page of a query, so nothing is missed when building the "in use" list. */
async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return out
}

/** Keys ("bucket/path") of every file a database row currently points to. */
async function referencedKeys(svc: Svc): Promise<Set<string>> {
  const keys = new Set<string>()
  const add = (url: string | null | undefined) => { const p = parseStorageUrl(url); if (p) keys.add(`${p.bucket}/${p.path}`) }

  for (const r of await allRows<{ receipt_url: string | null; receipt_url_2: string | null }>((a, b) => svc.from('expense_splits').select('receipt_url, receipt_url_2').range(a, b))) {
    add(r.receipt_url); add(r.receipt_url_2)
  }
  for (const r of await allRows<{ receipt_url: string | null }>((a, b) => svc.from('transactions').select('receipt_url').not('receipt_url', 'is', null).range(a, b))) add(r.receipt_url)
  for (const r of await allRows<{ color: string | null }>((a, b) => svc.from('cards').select('color').like('color', 'img:%').range(a, b))) add(r.color?.slice(4))
  return keys
}

/** All files in a bucket, folders walked (user id / card-art / …). */
async function listBucket(svc: Svc, bucket: string): Promise<StoredFile[]> {
  const files: StoredFile[] = []
  const walk = async (prefix: string, depth: number): Promise<void> => {
    for (let offset = 0; files.length < MAX_FILES_SCANNED; offset += LIST_PAGE) {
      const { data, error } = await svc.storage.from(bucket).list(prefix, { limit: LIST_PAGE, offset, sortBy: { column: 'name', order: 'asc' } })
      if (error) throw new Error(error.message)
      for (const e of data ?? []) {
        if (e.id === null) { if (depth < 3) await walk(`${prefix}${e.name}/`, depth + 1) } // a folder
        else files.push({ bucket, path: `${prefix}${e.name}`, size: Number(e.metadata?.size ?? 0), createdAt: new Date(e.created_at ?? e.updated_at ?? Date.now()).getTime() })
      }
      if (!data || data.length < LIST_PAGE) break
    }
  }
  await walk('', 0)
  return files
}

export interface SweepReport {
  scanned: number
  totalBytes: number
  orphans: number
  orphanBytes: number
  deleted: number
  skipped?: string
}

/**
 * Finds (and, unless dryRun, deletes) files nothing refers to. A brake stops it if the result looks
 * wrong (e.g. "almost everything is unused"), which would point at a bug rather than real leftovers.
 */
export async function sweepOrphans(svc: Svc, opts: { dryRun?: boolean; maxDelete?: number } = {}): Promise<SweepReport> {
  const report: SweepReport = { scanned: 0, totalBytes: 0, orphans: 0, orphanBytes: 0, deleted: 0 }
  let referenced: Set<string>
  const files: StoredFile[] = []
  try {
    referenced = await referencedKeys(svc)
    for (const bucket of BUCKETS) files.push(...await listBucket(svc, bucket))
  } catch (e) {
    return { ...report, skipped: `could not read the database or storage (${e instanceof Error ? e.message : 'error'})` }
  }

  const now = Date.now()
  const orphans = files.filter(f => {
    if (referenced.has(`${f.bucket}/${f.path}`)) return false
    const grace = f.path.includes('/card-art/') ? GRACE_MS.cardArt : GRACE_MS.default
    return now - f.createdAt > grace
  })

  report.scanned = files.length
  report.totalBytes = files.reduce((a, f) => a + f.size, 0)
  report.orphans = orphans.length
  report.orphanBytes = orphans.reduce((a, f) => a + f.size, 0)

  if (files.length >= 20 && orphans.length / files.length > 0.8) {
    return { ...report, skipped: 'almost every file looked unused, which is more likely a problem than real leftovers — nothing was deleted' }
  }
  if (opts.dryRun || orphans.length === 0) return report

  const batch = orphans.slice(0, opts.maxDelete ?? 300)
  for (const bucket of BUCKETS) {
    const paths = batch.filter(f => f.bucket === bucket).map(f => f.path)
    for (let i = 0; i < paths.length; i += 50) {
      const { error } = await svc.storage.from(bucket).remove(paths.slice(i, i + 50))
      if (!error) report.deleted += Math.min(50, paths.length - i)
    }
  }
  return report
}

/** Is any row still pointing at this file? */
async function stillReferenced(svc: Svc, url: string): Promise<boolean> {
  const [s1, s2, t, c] = await Promise.all([
    svc.from('expense_splits').select('id', { count: 'exact', head: true }).eq('receipt_url', url),
    svc.from('expense_splits').select('id', { count: 'exact', head: true }).eq('receipt_url_2', url),
    svc.from('transactions').select('id', { count: 'exact', head: true }).eq('receipt_url', url),
    svc.from('cards').select('id', { count: 'exact', head: true }).eq('color', `img:${url}`),
  ])
  // If a check failed, assume it is still in use — never delete on doubt
  if (s1.error || s2.error || t.error || c.error) return true
  return (s1.count ?? 0) + (s2.count ?? 0) + (t.count ?? 0) + (c.count ?? 0) > 0
}

/** Delete the files behind these URLs, except any that something else still uses. Call after the row is gone. */
export async function removeUnreferencedUrls(svc: Svc, urls: (string | null | undefined)[]): Promise<number> {
  let removed = 0
  for (const url of [...new Set(urls.filter((u): u is string => !!u))]) {
    const p = parseStorageUrl(url)
    if (!p || !(BUCKETS as readonly string[]).includes(p.bucket)) continue
    if (await stillReferenced(svc, url)) continue
    const { error } = await svc.storage.from(p.bucket).remove([p.path])
    if (!error) removed++
  }
  return removed
}

/** Size / count per bucket for the admin page. */
export async function storageUsage(svc: Svc): Promise<{ bucket: string; files: number; bytes: number }[]> {
  const out: { bucket: string; files: number; bytes: number }[] = []
  for (const bucket of BUCKETS) {
    const files = await listBucket(svc, bucket)
    out.push({ bucket, files: files.length, bytes: files.reduce((a, f) => a + f.size, 0) })
  }
  return out
}
