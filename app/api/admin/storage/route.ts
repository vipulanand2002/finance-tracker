import { NextResponse } from 'next/server'
import { getAdmin, serviceClient } from '@/lib/admin-server'
import { storageUsage, sweepOrphans } from '@/lib/storage-cleanup'

// Admin only. GET: how much storage the app's files use, and how much of it nothing refers to
// (a dry run — nothing is deleted). POST: delete those unused files now.
export const maxDuration = 60

export async function GET() {
  if (!(await getAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const svc = serviceClient()
  const [usage, unused] = await Promise.all([storageUsage(svc), sweepOrphans(svc, { dryRun: true })])
  return NextResponse.json({ usage, unused }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST() {
  if (!(await getAdmin())) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  const report = await sweepOrphans(serviceClient())
  return NextResponse.json({ report })
}
