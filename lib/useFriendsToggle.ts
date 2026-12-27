'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import type { Transaction } from '@/types'

export type FriendsMode = 'on' | 'off' | 'only'
export const FRIENDS_MODES: { value: FriendsMode; label: string }[] = [
  { value: 'on', label: 'Friends On' },
  { value: 'off', label: 'Friends Off' },
  { value: 'only', label: 'Only Friends' },
]

const STORAGE_KEY = 'ft_friends_mode'
const LEGACY_KEY = 'ft_include_friends' // the earlier on/off toggle

/** How the dashboard and cards treat money shared with friends: everything, only yours, or only theirs. */
export function useFriendsMode(): [FriendsMode, (v: FriendsMode) => void] {
  const [mode, setModeState] = useState<FriendsMode>(() => {
    if (typeof window === 'undefined') return 'on'
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'on' || saved === 'off' || saved === 'only') return saved
    return localStorage.getItem(LEGACY_KEY) === 'false' ? 'off' : 'on'
  })

  function setMode(v: FriendsMode) {
    setModeState(v)
    localStorage.setItem(STORAGE_KEY, v)
  }

  return [mode, setMode]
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
 * Splits the transactions by who they belong to.
 * - off: a split expense counts only your own share (amount minus what the others owe); anything
 *   else tagged to a friend is left out.
 * - only: the other side of that — the friends' part of each split, plus everything tagged to a friend.
 * A split that isn't known yet is kept at its full amount (off) / left out (only) rather than guessed.
 */
export function applyFriendsMode(txs: Transaction[], mode: FriendsMode, othersTotals: Map<string, number> | null): Transaction[] {
  if (mode === 'on') return txs
  const round2 = (n: number) => Math.round(n * 100) / 100
  const out: Transaction[] = []
  for (const t of txs) {
    if (t.split_id && t.type === 'expense') {
      const others = othersTotals?.get(t.split_id)
      if (others === undefined) { if (mode === 'off') out.push(t); continue }
      const amount = mode === 'off' ? round2(Number(t.amount) - others) : round2(Math.min(others, Number(t.amount)))
      if (amount > 0.009) out.push({ ...t, amount })
      continue
    }
    if (isFriendLinked(t) === (mode === 'only')) out.push(t)
  }
  return out
}
