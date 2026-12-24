'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { format, parseISO } from 'date-fns'
import { Loader2, RotateCcw, Undo2, CheckCircle2, Link2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger } from '@/components/ui/select'
import { formatCurrency } from '@/lib/utils'
import type { Transaction } from '@/types'

// How far (in rupees) an income transaction can be from the expense and still be offered as its refund
const MATCH_RANGE = 1000
const NONE = '__none__'

const dateLabel = (d: string) => format(parseISO(d), 'dd MMM yyyy')

interface Props {
  /** Called whenever the number of refunds still pending changes (for the tab badge) */
  onPendingCount?: (n: number) => void
}

/**
 * Balances → Refunds. Lists expenses ticked "Expecting a refund". When the money
 * comes back you can match it to an income transaction (nearest amount is picked
 * for you). Matching is a link only — it never creates or changes a transaction,
 * so totals and monthly spending are untouched.
 */
export default function RefundsPanel({ onPendingCount }: Props) {
  const [loading, setLoading] = useState(true)
  const [expected, setExpected] = useState<Transaction[]>([])
  const [income, setIncome] = useState<Transaction[]>([])
  const [view, setView] = useState<'pending' | 'received'>('pending')
  const [matching, setMatching] = useState<Transaction | null>(null)
  const [pick, setPick] = useState<string>(NONE)
  const [busy, setBusy] = useState(false)

  // (The first load shows the spinner via the initial state; later reloads refresh quietly)
  const load = useCallback(async () => {
    try {
      const [e, i] = await Promise.all([
        fetch('/api/transactions?expected_refund=true').then(r => r.json()).catch(() => []),
        fetch('/api/transactions?type=income').then(r => r.json()).catch(() => []),
      ])
      const list: Transaction[] = Array.isArray(e) ? e : []
      setExpected(list)
      setIncome(Array.isArray(i) ? i : [])
      onPendingCount?.(list.filter(t => !t.refund_received_at).length)
    } finally {
      setLoading(false)
    }
  }, [onPendingCount])

  useEffect(() => { load() }, [load])

  const pending = useMemo(() => expected.filter(t => !t.refund_received_at).sort((a, b) => b.date.localeCompare(a.date)), [expected])
  const received = useMemo(
    () => expected.filter(t => !!t.refund_received_at).sort((a, b) => (b.refund_received_at ?? '').localeCompare(a.refund_received_at ?? '')),
    [expected],
  )
  const incomeById = useMemo(() => new Map(income.map(t => [t.id, t])), [income])

  // Income already matched to some refund can't be offered twice
  const taken = useMemo(() => new Set(expected.map(t => t.refund_tx_id).filter(Boolean) as string[]), [expected])

  // Income within MATCH_RANGE of the expense, nearest amount first (ties: closest date after the purchase)
  function candidatesFor(tx: Transaction) {
    const day = (d: string) => parseISO(d).getTime() / 86_400_000
    return income
      .filter(i => !taken.has(i.id) && i.category !== 'Card Payment' && Math.abs(Number(i.amount) - Number(tx.amount)) <= MATCH_RANGE)
      .map(i => ({
        tx: i,
        diff: Math.abs(Number(i.amount) - Number(tx.amount)),
        gap: Math.abs(day(i.date) - day(tx.date)) + (i.date < tx.date ? 1000 : 0), // refunds normally come after the purchase
      }))
      .sort((a, b) => a.diff - b.diff || a.gap - b.gap)
  }

  const candidates = useMemo(() => (matching ? candidatesFor(matching) : []), [matching, income, taken]) // eslint-disable-line react-hooks/exhaustive-deps

  function openMatch(tx: Transaction) {
    setMatching(tx)
    // Pre-select the nearest amount automatically
    const best = candidatesFor(tx)[0]
    setPick(best ? best.tx.id : NONE)
  }

  async function patch(id: string, body: Record<string, unknown>, okMsg: string) {
    setBusy(true)
    try {
      const res = await fetch(`/api/transactions?id=${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Could not update')
      toast.success(okMsg)
      setMatching(null)
      await load()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not update')
    } finally {
      setBusy(false)
    }
  }

  const confirmReceived = () => {
    if (!matching) return
    return patch(matching.id, {
      refund_tx_id: pick === NONE ? null : pick,
      refund_received_at: new Date().toISOString(),
    }, 'Refund marked as received')
  }

  if (loading) {
    return <div className="flex items-center justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
  }

  const shown = view === 'pending' ? pending : received
  const pendingTotal = pending.reduce((s, t) => s + Number(t.amount), 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg border overflow-hidden text-sm w-fit">
          <button className={`px-3 py-1.5 transition-colors ${view === 'pending' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-muted-foreground'}`} onClick={() => setView('pending')}>
            Waiting ({pending.length})
          </button>
          <button className={`px-3 py-1.5 border-l transition-colors ${view === 'received' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-muted-foreground'}`} onClick={() => setView('received')}>
            Received ({received.length})
          </button>
        </div>
        {view === 'pending' && pending.length > 0 && (
          <p className="text-sm text-muted-foreground">Expecting back <span className="font-semibold text-foreground">{formatCurrency(pendingTotal)}</span></p>
        )}
      </div>

      {shown.length === 0 ? (
        <div className="text-center py-14 text-muted-foreground">
          <RotateCcw className="w-9 h-9 mx-auto mb-3 opacity-60" />
          <p className="font-medium">{view === 'pending' ? 'No refunds pending' : 'No refunds received yet'}</p>
          {view === 'pending' && <p className="text-sm mt-1">Tick “Expecting a refund” when adding an expense and it will show up here.</p>}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
          {shown.map(t => {
            const linked = t.refund_tx_id ? incomeById.get(t.refund_tx_id) : null
            return (
              <div key={t.id} className="rounded-xl border bg-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-sm truncate">{t.description ?? t.category}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{dateLabel(t.date)} · {t.category}</p>
                  </div>
                  <span className="font-bold text-base text-red-600 shrink-0">{formatCurrency(Number(t.amount))}</span>
                </div>

                {view === 'pending' ? (
                  <div className="flex gap-2">
                    <Button size="sm" className="flex-1 gap-1.5" onClick={() => openMatch(t)}>
                      <CheckCircle2 className="w-4 h-4" />Refund received
                    </Button>
                    <Button size="sm" variant="outline" className="gap-1.5" disabled={busy}
                      onClick={() => patch(t.id, { expected_refund: false }, 'Removed from Refunds')}>
                      <X className="w-4 h-4" />Not expecting
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs flex-wrap">
                      <Badge variant="secondary" className="gap-1 text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="w-3 h-3" />Received {t.refund_received_at ? format(new Date(t.refund_received_at), 'dd MMM yyyy') : ''}
                      </Badge>
                      {linked ? (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Link2 className="w-3 h-3" />{linked.description ?? linked.category} · {formatCurrency(Number(linked.amount))} · {dateLabel(linked.date)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">No transaction linked</span>
                      )}
                    </div>
                    <Button size="sm" variant="ghost" className="gap-1.5 h-7 text-xs" disabled={busy}
                      onClick={() => patch(t.id, { refund_tx_id: null, refund_received_at: null }, 'Moved back to waiting')}>
                      <Undo2 className="w-3.5 h-3.5" />Undo
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ── Match the refund to an income transaction ── */}
      <Dialog open={!!matching} onOpenChange={(v, details) => { if (!v && details?.reason !== 'outside-press' && !busy) setMatching(null) }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Refund received</DialogTitle>
            <DialogDescription>
              {matching && <>For {matching.description ?? matching.category} · {formatCurrency(Number(matching.amount))} on {dateLabel(matching.date)}</>}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-1">
            <p className="text-sm font-medium">Which transaction was the refund?</p>
            <Select value={pick} onValueChange={v => { if (v) setPick(v) }}>
              <SelectTrigger>
                <span className="truncate text-sm">
                  {pick === NONE
                    ? 'No matching transaction'
                    : (() => { const c = candidates.find(x => x.tx.id === pick); return c ? `${c.tx.description ?? c.tx.category} · ${formatCurrency(Number(c.tx.amount))}` : '…' })()}
                </span>
              </SelectTrigger>
              <SelectContent>
                {candidates.map((c, i) => (
                  <SelectItem key={c.tx.id} value={c.tx.id}>
                    {c.tx.description ?? c.tx.category} · {formatCurrency(Number(c.tx.amount))} · {dateLabel(c.tx.date)}
                    {c.diff < 0.005 ? ' · exact' : ` · ${formatCurrency(c.diff)} off`}{i === 0 ? ' · nearest' : ''}
                  </SelectItem>
                ))}
                <SelectItem value={NONE}>No matching transaction (just mark received)</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {candidates.length > 0
                ? `Showing income within ${formatCurrency(MATCH_RANGE)} of this amount, nearest first. Linking only tags it — nothing is added to or removed from your totals.`
                : `No income transaction within ${formatCurrency(MATCH_RANGE)} of this amount. You can still mark it received.`}
            </p>
          </div>

          <DialogFooter className="flex-row gap-2 sm:justify-end">
            <Button variant="outline" onClick={() => setMatching(null)} disabled={busy}>Cancel</Button>
            <Button onClick={confirmReceived} disabled={busy}>
              {busy && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}Mark received
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
