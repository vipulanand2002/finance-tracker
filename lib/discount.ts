// Discounts on a transaction.
//
// The transaction's own `amount` is always the ORIGINAL amount (what left your
// account), so totals, budgets and monthly spend never change. The discount only
// reduces what other people are asked to pay: tagged friends and split totals.

export type DiscountType = 'percent' | 'amount'

export function round2(n: number) {
  return Math.round(n * 100) / 100
}

/** How much the discount takes off `amount` (never more than the amount itself). */
export function discountAmount(amount: number, type?: string | null, value?: number | string | null): number {
  const v = Number(value)
  if (!(amount > 0) || !(v > 0) || (type !== 'percent' && type !== 'amount')) return 0
  const raw = type === 'percent' ? (amount * Math.min(v, 100)) / 100 : v
  return round2(Math.min(raw, amount))
}

/** What others are charged: the original amount minus the discount. */
export function chargeableAmount(amount: number, type?: string | null, value?: number | string | null): number {
  return round2(amount - discountAmount(amount, type, value))
}

interface Discountable {
  amount: number
  type?: string
  discount_type?: string | null
  discount_value?: number | string | null
}

/** Amount to use when working out what a tagged friend owes (expenses only). */
export function taggedAmount(t: Discountable): number {
  if (t.type && t.type !== 'expense') return t.amount
  return chargeableAmount(Number(t.amount), t.discount_type, t.discount_value)
}
