import { createClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { createClient as createServiceClient } from '@supabase/supabase-js'
import { removeUnreferencedUrls } from '@/lib/storage-cleanup'

// A card picture (color = 'img:<url>') that is replaced or whose card is deleted is removed from
// storage — unless another row still uses it.
const svc = () => createServiceClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
const pictureOf = (color: string | null | undefined) => (color?.startsWith('img:') ? color.slice(4) : null)

async function getUser() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return { supabase, user }
}

export async function GET() {
  const { supabase, user } = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('cards')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(request: Request) {
  const { supabase, user } = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json()
  const { data, error } = await supabase
    .from('cards')
    .insert({ ...body, user_id: user.id })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data, { status: 201 })
}

export async function PATCH(request: Request) {
  const { supabase, user } = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')
  const body = await request.json()
  const { data: before } = await supabase.from('cards').select('color').eq('id', id!).eq('user_id', user.id).maybeSingle()

  const { data, error } = await supabase
    .from('cards')
    .update(body)
    .eq('id', id!)
    .eq('user_id', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (before && body.color !== undefined && body.color !== before.color) {
    await removeUnreferencedUrls(svc(), [pictureOf(before.color)]).catch(() => 0)
  }
  return NextResponse.json(data)
}

export async function DELETE(request: Request) {
  const { supabase, user } = await getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { searchParams } = new URL(request.url)
  const id = searchParams.get('id')

  const { data: before } = await supabase.from('cards').select('color').eq('id', id!).eq('user_id', user.id).maybeSingle()

  const { error } = await supabase
    .from('cards')
    .delete()
    .eq('id', id!)
    .eq('user_id', user.id)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (before) await removeUnreferencedUrls(svc(), [pictureOf(before.color)]).catch(() => 0)
  return NextResponse.json({ success: true })
}
