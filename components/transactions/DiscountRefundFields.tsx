'use client'

import type { ReactNode } from 'react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatCurrency } from '@/lib/utils'
import { chargeableAmount, discountAmount, type DiscountType } from '@/lib/discount'

interface Props {
  /** The transaction's original amount */
  amount: number
  discountType: DiscountType | null
  discountValue: string
  onDiscountChange: (type: DiscountType | null, value: string) => void
  /** Show the discount controls (expenses only) */
  showDiscount?: boolean
  expectedRefund: boolean
  onRefundChange: (v: boolean) => void
  /** Show the "expecting a refund" checkbox (expenses only) */
  showRefund?: boolean
  /** Smaller type and tighter spacing, for dense lists like the statement import */
  compact?: boolean
  /** Another checkbox shown beside "Expecting a refund" (e.g. Recurring) */
  extra?: ReactNode
  /** Unique prefix for input ids when several are on one page */
  idPrefix?: string
}

/**
 * Discount + expected-refund controls shared by every place a transaction is added.
 *  - The discount only lowers what tagged friends / splits are charged. The
 *    transaction itself keeps its original amount, so your totals never change.
 *  - "Expecting a refund" lists the expense under Balances → Refunds.
 */
export default function DiscountRefundFields({
  amount, discountType, discountValue, onDiscountChange,
  showDiscount = true, expectedRefund, onRefundChange, showRefund = true,
  compact = false, extra, idPrefix = 'dr',
}: Props) {
  const text = compact ? 'text-xs' : 'text-sm'
  const off = discountAmount(amount, discountType, discountValue)
  const charged = chargeableAmount(amount, discountType, discountValue)

  const seg = (active: boolean) =>
    `px-2.5 py-1 transition-colors ${active ? 'bg-primary text-primary-foreground' : 'hover:bg-muted text-muted-foreground'}`

  return (
    <div className={compact ? 'space-y-2' : 'space-y-3'}>
      {showDiscount && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label className={`${text} font-medium`}>Discount <span className="text-muted-foreground font-normal">(optional)</span></Label>
            <div className={`flex rounded-md border overflow-hidden ${text}`} role="group" aria-label="Discount type">
              <button type="button" className={seg(!discountType)} onClick={() => onDiscountChange(null, '')}>None</button>
              <button type="button" className={`${seg(discountType === 'percent')} border-l`} onClick={() => onDiscountChange('percent', discountValue)}>%</button>
              <button type="button" className={`${seg(discountType === 'amount')} border-l`} onClick={() => onDiscountChange('amount', discountValue)}>₹</button>
            </div>
          </div>
          {discountType && (
            <>
              <Input
                id={`${idPrefix}-discount`}
                type="number"
                min="0"
                max={discountType === 'percent' ? 100 : undefined}
                step="0.01"
                inputMode="decimal"
                placeholder={discountType === 'percent' ? 'Discount %, e.g. 5' : 'Discount in ₹, e.g. 50'}
                value={discountValue}
                onChange={e => onDiscountChange(discountType, e.target.value)}
                className={compact ? 'h-8 text-sm' : undefined}
              />
              {off > 0 && amount > 0 && (
                <p className="text-xs text-muted-foreground">
                  Friends &amp; splits are charged <span className="font-medium text-foreground">{formatCurrency(charged)}</span>{' '}
                  ({formatCurrency(off)} off). Your expense stays {formatCurrency(amount)}.
                </p>
              )}
            </>
          )}
        </div>
      )}

      {(showRefund || extra) && (
        <div className={`grid gap-x-4 gap-y-2 ${showRefund && extra ? 'sm:grid-cols-2' : ''}`}>
          {showRefund && (
            <div className="flex items-start gap-2">
              <input
                id={`${idPrefix}-refund`}
                type="checkbox"
                className="w-4 h-4 rounded mt-0.5 accent-primary cursor-pointer"
                checked={expectedRefund}
                onChange={e => onRefundChange(e.target.checked)}
              />
              <div>
                <Label htmlFor={`${idPrefix}-refund`} className={`${text} cursor-pointer font-medium`}>Expecting a refund</Label>
                <p className="text-xs text-muted-foreground mt-0.5">Tracked in Balances → Refunds. Totals unchanged.</p>
              </div>
            </div>
          )}
          {extra}
        </div>
      )}
    </div>
  )
}
