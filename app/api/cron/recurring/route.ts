import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

const pad = (n: number) => String(n).padStart(2, '0')
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate() // month is 1-12

export async function GET(request: Request) {
  const authHeader = request.headers.get('authorization')
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  )

  const now = new Date()
  const currentMonth = now.getUTCMonth() + 1
  const currentYear = now.getUTCFullYear()
  const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1
  const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear

  // Last month as [first day, first day of this month). Using a real range instead of
  // "-31" matters: "2026-11-31" is not a date, so the query errored for every 30-day
  // month (and February) and no recurring transactions were copied.
  const from = `${lastMonthYear}-${pad(lastMonth)}-01`
  const to = `${currentYear}-${pad(currentMonth)}-01`
  const thisMonthFrom = to
  const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1
  const nextMonthYear = currentMonth === 12 ? currentYear + 1 : currentYear
  const thisMonthTo = `${nextMonthYear}-${pad(nextMonth)}-01`

  const { data: recurringTx, error: readError } = await supabase
    .from('transactions')
    .select('*')
    .eq('is_recurring', true)
    .gte('date', from)
    .lt('date', to)
  if (readError) return NextResponse.json({ error: readError.message }, { status: 500 })

  if (!recurringTx?.length) {
    return NextResponse.json({ message: 'No recurring transactions found', created: 0 })
  }

  // Skip anything already copied this month, so a re-run never creates duplicates
  const { data: existing } = await supabase
    .from('transactions')
    .select('user_id, amount, category, description')
    .eq('is_recurring', true)
    .gte('date', thisMonthFrom)
    .lt('date', thisMonthTo)
  const sig = (t: { user_id: string; amount: number | string; category: string; description: string | null }) =>
    `${t.user_id}|${Number(t.amount)}|${t.category}|${t.description ?? ''}`
  const already = new Set((existing ?? []).map(sig))

  const inserts = recurringTx
    .filter(t => !already.has(sig(t)))
    .map(t => {
      // Same day of the month, clamped (a 31st becomes the 28th/30th in shorter months)
      const day = Math.min(Number(String(t.date).slice(8, 10)), daysIn(currentYear, currentMonth))
      return {
        user_id: t.user_id,
        amount: t.amount,
        type: t.type,
        category: t.category,
        description: t.description,
        date: `${currentYear}-${pad(currentMonth)}-${pad(day)}`,
        is_recurring: true,
        receipt_url: null,
      }
    })

  if (inserts.length === 0) {
    return NextResponse.json({ message: 'Already up to date', created: 0 })
  }

  const { error } = await supabase.from('transactions').insert(inserts)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  return NextResponse.json({ message: 'Recurring transactions created', created: inserts.length })
}
