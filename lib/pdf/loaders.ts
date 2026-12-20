import { createClient as createServiceClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'
import { buildSplitPdf, buildTransactionsPdf, pdfFileName, type TxPdfRow } from './documents'

// Fetches the data for a PDF from the database (never trusting what the browser sends beyond ids)
// and builds it. Used by both the "download" and the "email" routes.

export const MAX_TX_ROWS = 1500
export const MAX_TX_IDS = 3000

export interface BuiltPdf { bytes: Uint8Array; filename: string; summary: string }

/** One split, as seen by the signed-in user (creator or participant — row security decides). */
export async function loadSplitPdf(supabase: SupabaseClient, splitId: string): Promise<BuiltPdf | null> {
  const { data: split } = await supabase
    .from('expense_splits')
    .select('*, split_participants(*)')
    .eq('id', splitId)
    .maybeSingle()
  if (!split) return null

  const svc = createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { data: creator } = await svc.from('profiles').select('full_name, email').eq('id', split.created_by).maybeSingle()
  const createdBy = creator?.full_name || creator?.email?.split('@')[0] || 'Someone'

  const participants = (split.split_participants ?? []) as { participant_name: string; participant_email: string | null; amount_owed: number; is_paid: boolean; paid_at: string | null }[]
  const bytes = await buildSplitPdf({
    title: split.title,
    total_amount: Number(split.total_amount),
    category: split.category,
    date: split.date,
    description: split.description,
    is_settled: split.is_settled,
    createdBy,
    participants: participants.map(p => ({
      name: p.participant_name,
      email: p.participant_email,
      amount_owed: Number(p.amount_owed),
      is_paid: p.is_paid,
      paid_at: p.paid_at,
    })),
  })
  const pending = participants.filter(p => !p.is_paid).reduce((a, p) => a + Number(p.amount_owed), 0)
  return { bytes, filename: pdfFileName(`Split ${split.title}`), summary: `${split.title} - total ${Number(split.total_amount).toFixed(2)}, pending ${pending.toFixed(2)}` }
}

/** The user's own transactions, in the order the ids were given (what they saw on screen). */
export async function loadTransactionsPdf(
  supabase: SupabaseClient,
  userId: string,
  ids: string[],
  title = 'Transactions report',
  subtitle?: string,
): Promise<BuiltPdf> {
  const wanted = [...new Set(ids)].slice(0, MAX_TX_IDS)
  const found = new Map<string, TxPdfRow>()
  for (let i = 0; i < wanted.length; i += 150) {
    const { data } = await supabase
      .from('transactions')
      .select('id, date, description, category, type, amount')
      .eq('user_id', userId)
      .in('id', wanted.slice(i, i + 150))
    for (const t of data ?? []) found.set(t.id, { date: t.date, description: t.description, category: t.category, type: t.type, amount: Number(t.amount) })
  }
  const ordered = wanted.map(id => found.get(id)).filter((r): r is TxPdfRow => !!r)
  const rows = ordered.slice(0, MAX_TX_ROWS)

  const bytes = await buildTransactionsPdf({ title, subtitle, rows, omitted: ordered.length - rows.length })
  const net = rows.reduce((a, r) => a + (r.type === 'income' ? r.amount : -r.amount), 0)
  return { bytes, filename: pdfFileName(title), summary: `${rows.length} transactions, net ${net.toFixed(2)}` }
}
