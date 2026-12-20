'use client'

import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { FileText, Mail } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import { createClient } from '@/lib/supabase/client'

export default function EmailSettingsCard() {
  const [loaded, setLoaded] = useState(false)
  const [pdf, setPdf] = useState(true)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    createClient().auth.getUser().then(({ data: { user } }) => {
      setPdf(user?.user_metadata?.mail_pdf !== false)
      setLoaded(true)
    })
  }, [])

  async function toggle(on: boolean) {
    const previous = pdf
    setPdf(on)
    setSaving(true)
    const { error } = await createClient().auth.updateUser({ data: { mail_pdf: on } })
    setSaving(false)
    if (error) { setPdf(previous); toast.error('Could not save this setting'); return }
    toast.success(on ? 'Reminders will carry a PDF statement' : 'Reminders will list everything in the email')
  }

  if (!loaded) return <Skeleton className="h-48" />

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Mail className="w-5 h-5 text-primary" /> Emails &amp; PDFs</CardTitle>
        <CardDescription>How the reminders you send to friends look.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between gap-4 rounded-lg border px-4 py-3">
          <div className="min-w-0">
            <p className="text-sm font-medium flex items-center gap-2"><FileText className="w-4 h-4 text-muted-foreground" /> Send details as a PDF</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Reminder emails stay short — the amount due and who owes whom — and every expense behind it is listed in an attached PDF statement.
            </p>
          </div>
          <Switch checked={pdf} disabled={saving} onCheckedChange={toggle} aria-label="Send details as a PDF" />
        </div>
        <p className="text-xs text-muted-foreground">
          Turn it off to go back to long emails with everything written in the message. You can also download or email a PDF of any split from the Splits page, and of your transactions from the Transactions page.
        </p>
      </CardContent>
    </Card>
  )
}
