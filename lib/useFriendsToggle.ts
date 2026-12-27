'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Transaction } from '@/types'

const STORAGE_KEY = 'ft_include_friends'

/** Whether the dashboard counts transactions shared with friends (splits and tagged ones). */
export function useFriendsToggle(): [boolean, (v: boolean) => void] {
  const [include, setIncludeState] = useState(() => {
    if (typeof window === 'undefined') return true
    const saved = localStorage.getItem(STORAGE_KEY)
    return saved !== null ? saved === 'true' : true
  })

  function setInclude(v: boolean) {
    setIncludeState(v)
    localStorage.setItem(STORAGE_KEY, String(v))
  }

  return [include, setInclude]
}

/** A split expense, or any transaction (expense or income) tagged to a friend. */
export function isFriendLinked(t: Pick<Transaction, 'split_id' | 'contact_id' | 'contact_ids'>): boolean {
  return !!t.split_id || !!t.contact_id || (t.contact_ids?.length ?? 0) > 0
}

/**
 * For each split, how much the OTHER participants owe (split id → amount). With Friends off,
 * your own spend on a split transaction is its amount minus this, so only your share counts.
 * `null` until loaded; only fetched while `enabled`.
 */
export function useSplitOthersTotals(enabled: boolean): Map<string, number> | null {
  const [totals, setTotals] = useState<Map<string, number> | null>(null)

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    ;(async () => {
      try {
        const { data: { user } } = await createClient().auth.getUser()
        const myId = user?.id ?? ''
        const myEmail = (user?.email ?? '').toLowerCase()
        const res = await fetch('/api/splits')
        const splits = res.ok ? await res.json() : []
        if (cancelled || !Array.isArray(splits)) return
        type P = { participant_user_id?: string | null; participant_email?: string | null; amount_owed: number }
        const map = new Map<string, number>()
        for (const sp of splits as { id: string; split_participants?: P[] }[]) {
          const others = (sp.split_participants ?? []).filter(p =>
            !((!!p.participant_user_id && p.participant_user_id === myId) ||
              (!!myEmail && p.participant_email?.toLowerCase() === myEmail)))
          map.set(sp.id, others.reduce((a, p) => a + Number(p.amount_owed), 0))
        }
        setTotals(map)
      } catch { /* keep showing full amounts */ }
    })()
    return () => { cancelled = true }
  }, [enabled])

  return totals
}

/**
 * The view with Friends off: a split expense counts only your own share (amount minus what
 * the others owe), and anything else tagged to a friend is left out. A split that isn't
 * known yet is kept at its full amount rather than disappearing.
 */
export function withoutFriendShares(txs: Transaction[], othersTotals: Map<string, number> | null): Transaction[] {
  const out: Transaction[] = []
  for (const t of txs) {
    if (t.split_id && t.type === 'expense') {
      const others = othersTotals?.get(t.split_id)
      if (others === undefined) { out.push(t); continue }
      const own = Math.round((Number(t.amount) - others) * 100) / 100
      if (own > 0.009) out.push({ ...t, amount: own })
      continue
    }
    if (!isFriendLinked(t)) out.push(t)
  }
  return out
}
