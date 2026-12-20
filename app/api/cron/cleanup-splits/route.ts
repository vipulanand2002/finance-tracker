import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'
import { removeUnreferencedUrls, sweepOrphans } from '@/lib/storage-cleanup'

// Daily: remove splits that were settled more than 6 months ago, to save space.
// Splits linked to a trip are never touched. Deleting a split also removes its
// participants and notifications; transactions that were linked to it stay (they
// just lose the link), so spending history is unchanged.
const KEEP_MONTHS = 6
const BATCH = 100

export async function GET(request: Request) {
  if (request.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)

  const cutoff = new Date()
  cutoff.setMonth(cutoff.getMonth() - KEEP_MONTHS)

  const { data, error } = await supabase
    .from('expense_splits')
    .select('id')
    .eq('is_settled', true)
    .is('trip_id', null)
    .not('settled_at', 'is', null)
    .lt('settled_at', cutoff.toISOString())
    .limit(1000)

  // settled_at column missing → migration 049 hasn't been run yet: no splits are deleted, but the
  // storage sweep below still runs
  const missingMigration = !!error && error.message.includes('settled_at')
  if (error && !missingMigration) return NextResponse.json({ error: error.message }, { status: 500 })

  const ids = missingMigration ? [] : (data ?? []).map((r: { id: string }) => r.id)
  let deleted = 0
  let filesRemoved = 0
  for (let i = 0; i < ids.length; i += BATCH) {
    const chunk = ids.slice(i, i + BATCH)
    // Note the receipt files first, delete the splits, then remove files nothing else uses
    const { data: withFiles } = await supabase.from('expense_splits').select('receipt_url, receipt_url_2').in('id', chunk)
    const { error: delErr } = await supabase.from('expense_splits').delete().in('id', chunk)
    if (delErr) return NextResponse.json({ error: delErr.message, deleted }, { status: 500 })
    deleted += chunk.length
    filesRemoved += await removeUnreferencedUrls(supabase, (withFiles ?? []).flatMap((r: { receipt_url: string | null; receipt_url_2: string | null }) => [r.receipt_url, r.receipt_url_2]))
  }

  // Once a week (Sundays, UTC), also remove files no row refers to (abandoned uploads, replaced card pictures)
  let storage: Awaited<ReturnType<typeof sweepOrphans>> | null = null
  if (new Date().getUTCDay() === 0 || new URL(request.url).searchParams.get('storage') === '1') {
    storage = await sweepOrphans(supabase)
    console.log('[cleanup] storage sweep:', JSON.stringify(storage))
  }

  return NextResponse.json({ deleted, filesRemoved, olderThan: cutoff.toISOString(), storage, ...(missingMigration ? { skippedSplits: 'run migration 049_split_settled_at.sql' } : {}) })
}
