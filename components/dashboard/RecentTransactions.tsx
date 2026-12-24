'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { format } from 'date-fns'
import { formatCurrency } from '@/lib/utils'
import type { Transaction } from '@/types'

interface Props {
  transactions: Transaction[]
  categoryFilter?: string | null
}

const PAGE_LIMIT = 30

export default function RecentTransactions({ transactions, categoryFilter }: Props) {
  const [showAll, setShowAll] = useState(false)
  const visible = showAll ? transactions : transactions.slice(0, PAGE_LIMIT)
  const hidden = transactions.length - visible.length
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {categoryFilter ? `${categoryFilter} Transactions` : 'Recent Transactions'}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {transactions.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-8">
            No transactions yet. Add your first one!
          </p>
        ) : (
          <div className="space-y-3">
            {visible.map(t => (
              <div key={t.id} className="flex items-center justify-between">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex flex-col min-w-0">
                    <span className="text-sm font-medium truncate">
                      {t.description ?? t.category}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {t.category} · {format(new Date(t.date + 'T00:00:00'), 'MMM d')}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {t.is_recurring && (
                    <Badge variant="secondary" className="text-xs">Recurring</Badge>
                  )}
                  <span className={`text-sm font-semibold ${
                    t.category === 'Card Payment'
                      ? 'text-blue-500'
                      : t.type === 'income'
                      ? 'text-emerald-600'
                      : 'text-red-600'
                  }`}>
                    {t.category === 'Card Payment' ? '' : t.type === 'income' ? '+' : '-'}{formatCurrency(t.amount)}
                  </span>
                </div>
              </div>
            ))}
            {transactions.length > PAGE_LIMIT && (
              <div className="flex items-center justify-between gap-2 border-t pt-3">
                <span className="text-xs text-muted-foreground">
                  Showing {visible.length} of {transactions.length}
                </span>
                <Button variant="outline" size="sm" onClick={() => setShowAll(v => !v)}>
                  {showAll ? `Show only latest ${PAGE_LIMIT}` : `Show all (${hidden} more)`}
                </Button>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
