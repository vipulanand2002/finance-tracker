'use client'

import { useState } from 'react'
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
