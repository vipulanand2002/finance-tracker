'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Download, FileText, Loader2, Send } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { createClient } from '@/lib/supabase/client'

interface Props {
  open: boolean
  onClose: () => void
  heading: string
  description?: string
  /** What to build, e.g. { kind: 'split', id } or { kind: 'transactions', ids, title, subtitle } */
  request: Record<string, unknown>
}

// Download a PDF, or email it. The file is built when you ask and is not kept anywhere afterwards.
export default function SendPdfDialog({ open, onClose, heading, description, request }: Props) {
  const [own, setOwn] = useState('')
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState<'download' | 'email' | null>(null)

  useEffect(() => {
    if (!open) return
    createClient().auth.getUser().then(({ data: { user } }) => {
      setOwn(user?.email ?? '')
      setTo(prev => prev || (user?.email ?? ''))
    })
  }, [open])

  async function download() {
    setBusy('download')
    try {
      const res = await fetch('/api/pdf-export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Could not create the PDF')
      const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? 'statement.pdf'
      const url = URL.createObjectURL(await res.blob())
      const a = document.createElement('a')
      a.href = url
      a.download = name
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      toast.success('PDF downloaded')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not create the PDF')
    } finally {
      setBusy(null)
    }
  }

  async function email() {
    const list = to.split(/[,;\s]+/).map(s => s.trim()).filter(Boolean)
    if (list.length === 0) { toast.error('Enter an email address'); return }
    setBusy('email')
    try {
      const res = await fetch('/api/mail/report', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...request, to: list }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error ?? 'Could not send the email')
      toast.success(`PDF emailed to ${data.sent} ${data.sent === 1 ? 'person' : 'people'}`)
      onClose()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Could not send the email')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={v => { if (!v && !busy) onClose() }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="w-5 h-5 text-primary" /> {heading}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>

        <div className="space-y-5">
          <Button className="w-full" variant="outline" onClick={download} disabled={!!busy}>
            {busy === 'download' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
            Download PDF
          </Button>

          <div className="space-y-2">
            <Label htmlFor="pdf-to">Or email it to</Label>
            <Input id="pdf-to" value={to} onChange={e => setTo(e.target.value)} placeholder="name@example.com, another@example.com" />
            <p className="text-xs text-muted-foreground">Up to 5 addresses, separated by commas.{own ? ` Defaults to your own (${own}).` : ''}</p>
            <Button className="w-full" onClick={email} disabled={!!busy}>
              {busy === 'email' ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Send className="w-4 h-4 mr-2" />}
              Email the PDF
            </Button>
          </div>
          <p className="text-[11px] text-muted-foreground">The PDF is created when you ask and isn’t stored anywhere afterwards.</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
