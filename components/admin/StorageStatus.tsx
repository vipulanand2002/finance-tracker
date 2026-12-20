'use client'

import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Loader2, RefreshCw, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

interface Report { scanned: number; totalBytes: number; orphans: number; orphanBytes: number; deleted: number; skipped?: string }
interface Data { usage: { bucket: string; files: number; bytes: number }[]; unused: Report }

const size = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)
const LABEL: Record<string, string> = { 'split-docs': 'Split receipts & card pictures', receipts: 'Transaction receipts' }

// Admin: what the app's stored files add up to, and clearing the ones nothing uses.
export default function StorageStatus() {
  const [data, setData] = useState<Data | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setBusy(true)
    try {
      const res = await fetch('/api/admin/storage', { cache: 'no-store' })
      if (!res.ok) throw new Error()
      setData(await res.json())
    } catch {
      toast.error('Could not read storage')
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => { Promise.resolve().then(load) }, [load])

  async function clean() {
    if (!confirm('Delete the files nothing refers to any more? Files still used by a split, transaction or card are never touched.')) return
    setBusy(true)
    try {
      const res = await fetch('/api/admin/storage', { method: 'POST' })
      const { report } = await res.json() as { report: Report }
      if (report.skipped) toast.warning(report.skipped)
      else toast.success(`Removed ${report.deleted} unused file${report.deleted !== 1 ? 's' : ''}`)
    } catch {
      toast.error('Cleanup failed')
    } finally {
      await load()
    }
  }

  if (!data) return <Skeleton className="h-48" />
  const { usage, unused } = data

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between space-y-0">
        <CardTitle className="text-base">Stored files</CardTitle>
        <Button size="sm" variant="outline" onClick={load} disabled={busy}>
          {busy ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <RefreshCw className="w-4 h-4 mr-2" />} Refresh
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="divide-y rounded-lg border">
          {usage.map(u => (
            <li key={u.bucket} className="flex items-center justify-between px-3 py-2.5 text-sm">
              <span>{LABEL[u.bucket] ?? u.bucket}</span>
              <span className="text-muted-foreground">{u.files} file{u.files !== 1 ? 's' : ''} · {size(u.bytes)}</span>
            </li>
          ))}
        </ul>

        <div className="rounded-lg border px-3 py-3 space-y-2">
          <p className="text-sm">
            {unused.skipped
              ? <span className="text-amber-600">{unused.skipped}</span>
              : unused.orphans === 0
                ? <span className="text-emerald-600 font-medium">No unused files — nothing to clean.</span>
                : <><span className="font-medium">{unused.orphans} unused file{unused.orphans !== 1 ? 's' : ''}</span> <span className="text-muted-foreground">({size(unused.orphanBytes)}) that no split, transaction or card refers to.</span></>}
          </p>
          {unused.orphans > 0 && !unused.skipped && (
            <Button size="sm" onClick={clean} disabled={busy}><Trash2 className="w-4 h-4 mr-2" /> Clean up now</Button>
          )}
        </div>

        <p className="text-xs text-muted-foreground">
          Unused files are also cleared automatically: when a split or card picture is deleted or replaced, when old settled splits are removed, and in a weekly sweep. Newly uploaded files get a grace period (7 days, or 2 for card pictures) before they can count as unused. PDF statements are never stored — they are made when you ask and sent straight on.
        </p>
      </CardContent>
    </Card>
  )
}
