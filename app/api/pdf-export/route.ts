import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { loadSplitPdf, loadTransactionsPdf, MAX_TX_IDS } from '@/lib/pdf/loaders'

// POST /api/pdf-export — build a PDF on the spot and send it back to download.
//   { kind: 'split', id }
//   { kind: 'transactions', ids: string[], title?, subtitle? }
// The file is created in memory for this one response; nothing is saved anywhere.
export const maxDuration = 30

export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({})) as { kind?: string; id?: string; ids?: unknown; title?: string; subtitle?: string }

  let built
  if (body.kind === 'split' && typeof body.id === 'string') {
    built = await loadSplitPdf(supabase, body.id)
    if (!built) return NextResponse.json({ error: 'Split not found' }, { status: 404 })
  } else if (body.kind === 'transactions' && Array.isArray(body.ids)) {
    const ids = body.ids.filter((x): x is string => typeof x === 'string').slice(0, MAX_TX_IDS)
    if (ids.length === 0) return NextResponse.json({ error: 'No transactions to export' }, { status: 400 })
    built = await loadTransactionsPdf(supabase, user.id, ids, (body.title || 'Transactions report').slice(0, 80), body.subtitle?.slice(0, 120))
  } else {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  return new NextResponse(Buffer.from(built.bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${built.filename}"`,
      'Cache-Control': 'no-store',
    },
  })
}
