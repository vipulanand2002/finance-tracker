import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { createTransporter, displayName, EMAIL_RE, fromAddress, mailConfigured, pdfCoverEmail } from '@/lib/mailer'
import { loadSplitPdf, loadTransactionsPdf, MAX_TX_IDS } from '@/lib/pdf/loaders'

// POST /api/mail/report — email a PDF statement (built now, attached, never stored).
//   { kind: 'transactions', ids: string[], title?, subtitle?, to?: string[], note? }
//   { kind: 'split', id, to?: string[], note? }
// `to` defaults to the signed-in user's own address; at most 5 recipients.
export const maxDuration = 30

const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? 'https://finance-tracker.vercel.app'

export async function POST(request: Request) {
  if (!mailConfigured()) {
    return NextResponse.json({ error: 'Email service not configured — add BREVO_SMTP_USER and BREVO_SMTP_KEY to Vercel env vars' }, { status: 503 })
  }
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({})) as { kind?: string; id?: string; ids?: unknown; title?: string; subtitle?: string; to?: unknown; note?: string }

  const requested = Array.isArray(body.to) ? body.to.filter((x): x is string => typeof x === 'string').map(s => s.trim().toLowerCase()) : []
  const recipients = [...new Set(requested.length > 0 ? requested : [user.email?.toLowerCase() ?? ''])].filter(Boolean)
  if (recipients.length === 0 || recipients.length > 5) return NextResponse.json({ error: 'Choose between 1 and 5 recipients' }, { status: 400 })
  const bad = recipients.find(r => !EMAIL_RE.test(r))
  if (bad) return NextResponse.json({ error: `“${bad}” isn’t a valid email address` }, { status: 400 })

  let built
  let heading = 'Statement'
  if (body.kind === 'split' && typeof body.id === 'string') {
    built = await loadSplitPdf(supabase, body.id)
    if (!built) return NextResponse.json({ error: 'Split not found' }, { status: 404 })
    heading = 'Split statement'
  } else if (body.kind === 'transactions' && Array.isArray(body.ids)) {
    const ids = body.ids.filter((x): x is string => typeof x === 'string').slice(0, MAX_TX_IDS)
    if (ids.length === 0) return NextResponse.json({ error: 'No transactions to send' }, { status: 400 })
    heading = (body.title || 'Transactions report').slice(0, 80)
    built = await loadTransactionsPdf(supabase, user.id, ids, heading, body.subtitle?.slice(0, 120))
  } else {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 })
  }

  const { data: profile } = await supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle()
  const sender = displayName(user, profile?.full_name)
  const html = pdfCoverEmail({ sender, heading, summary: built.summary + '.', note: body.note?.slice(0, 500), appUrl: APP_URL })

  const transporter = createTransporter()
  const failed: string[] = []
  for (const to of recipients) {
    try {
      await transporter.sendMail({
        from: fromAddress(sender),
        to,
        subject: `${heading} from ${sender}`,
        html,
        attachments: [{ filename: built.filename, content: Buffer.from(built.bytes), contentType: 'application/pdf' }],
      })
    } catch (err) {
      console.error('[mail/report] failed for', to, err instanceof Error ? err.message : err)
      failed.push(to)
    }
  }
  if (failed.length === recipients.length) return NextResponse.json({ error: 'The email could not be sent. Please try again.' }, { status: 502 })
  return NextResponse.json({ sent: recipients.length - failed.length, failed })
}
