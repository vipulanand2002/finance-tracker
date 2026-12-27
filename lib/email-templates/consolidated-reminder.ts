function fmt(n: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n)
}

function mdToHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .split('\n')
    .map(line => line.startsWith('- ') ? `<li style="margin:2px 0;">${line.slice(2)}</li>` : line)
    .join('<br>')
    .replace(/(<li[^>]*>.*?<\/li><br>)+/g, m => `<ul style="margin:4px 0;padding-left:16px;">${m.replace(/<br>/g, '')}</ul>`)
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd']
  const v = n % 100
  return n + (s[(v - 20) % 10] || s[v] || s[0])
}

function daysAgoStr(iso: string) {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000)
  if (diff <= 0) return 'today'
  if (diff === 1) return 'yesterday'
  return `${diff} days ago`
}

export interface ConsolidatedSplitItem {
  title: string
  total_amount: number
  category: string
  date: string
  description: string | null
  amountOwed: number
  allParticipants: { name: string; email: string; amount_owed: number; is_paid: boolean }[]
  reminderCount?: number
  lastSentAt?: string | null
}

export function buildConsolidatedReminderEmail(opts: {
  recipientName: string
  creatorName: string
  splits: ConsolidatedSplitItem[]
  appUrl: string
  oweByPerson?: { name: string; youOwe: number; owedBack: number; net: number }[]
  amountDue?: number
  owedToYouSplits?: ConsolidatedSplitItem[]
  pendingReceive?: number
  pendingPeople?: { name: string; amount: number }[]
  pendingPayPeople?: { name: string; amount: number }[]
  /** The itemised expenses are in an attached PDF, so leave the long lists out of the email */
  compact?: boolean
  /** Transactions tagged to the recipient (Balances reminders). `owe` adds to their balance, `credit` reduces it. */
  taggedItems?: { date: string; title: string; category: string; direction: 'owe' | 'credit'; total_amount: number; amount: number; note?: string }[]
}): { subject: string; html: string } {
  const { recipientName, creatorName, splits, appUrl, oweByPerson = [], amountDue, owedToYouSplits = [], pendingReceive = 0, pendingPeople = [], pendingPayPeople = [], compact = false, taggedItems = [] } = opts

  const displayCreator = capitalize(creatorName)
  const displayRecipient = capitalize(recipientName.split(' ')[0])
  const grossOwed = splits.reduce((s, sp) => s + sp.amountOwed, 0)
  // The headline is the NET due (after amounts owed back to the recipient) when
  // provided; the split cards still itemise the gross shares.
  const totalOwed = amountDue != null ? amountDue : grossOwed
  const splitCount = splits.length
  // Everything the reminder covers: splits plus any tagged transactions
  const itemCount = splitCount + taggedItems.length
  // Does this recipient owe anything, or are they purely collecting?
  const owesSomething = totalOwed > 0.009
  const collectsSomething = pendingReceive > 0.009

  // Determine highest reminder count across all splits to label the email
  const maxReminder = splits.reduce((m, sp) => Math.max(m, sp.reminderCount ?? 1), 1)
  const reminderLabel = maxReminder > 1 ? `[${ordinal(maxReminder)} Reminder] ` : ''

  const subject = owesSomething
    ? `${reminderLabel}Payment Reminder: ${fmt(totalOwed)} due${itemCount > 1 ? ` across ${itemCount} expenses` : ''}`
    : `Balance Summary: ${fmt(pendingReceive)} pending to collect`

  // Balance summary — per counterparty, the two directions (what you owe them +,
  // what they owe you back −) and the resulting net. Mirrors the app's Balances.
  const oweTally = oweByPerson.filter(o => o.youOwe > 0.009 || o.owedBack > 0.009)
  const oweBlock = oweTally.length === 0 ? '' : `
                  <!-- Balance summary -->
                  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:22px;">
                    <tr>
                      <td style="padding:16px 18px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;">
                        <div style="font-size:10px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:12px;">
                          ${oweTally.length > 1 ? 'Balance summary' : 'Your balance'}
                        </div>
                        <table width="100%" cellpadding="0" cellspacing="0" border="0">
                          ${oweTally.map((o, i) => {
                            const owes = o.net >= 0 // recipient still owes this person
                            const netColor = owes ? '#9a3412' : '#15803d'
                            const nm = capitalize(o.name)
                            const parts: string[] = []
                            if (o.youOwe > 0.009) parts.push(`<span style="color:#9a3412;">You owe <strong>+${fmt(o.youOwe)}</strong></span>`)
                            if (o.owedBack > 0.009) parts.push(`<span style="color:#15803d;">${nm} owes you <strong>&minus;${fmt(o.owedBack)}</strong></span>`)
                            return `
                          <tr>
                            <td style="padding:12px 0;${i < oweTally.length - 1 ? 'border-bottom:1px solid #e9edf2;' : ''}">
                              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                                <tr>
                                  <td style="vertical-align:middle;">
                                    <span style="display:inline-block;width:24px;height:24px;border-radius:50%;background:#334155;text-align:center;line-height:24px;font-size:11px;font-weight:700;color:#fff;vertical-align:middle;">${nm.charAt(0)}</span>
                                    <span style="display:inline-block;vertical-align:middle;margin-left:8px;font-size:13px;font-weight:600;color:#1e293b;">${nm}</span>
                                  </td>
                                  <td style="text-align:right;vertical-align:middle;white-space:nowrap;">
                                    <div style="font-size:16px;font-weight:800;color:${netColor};">${fmt(Math.abs(o.net))}</div>
                                    <div style="font-size:10px;font-weight:600;color:${netColor};text-transform:uppercase;letter-spacing:0.05em;margin-top:1px;">${owes ? 'net you owe' : 'net owed to you'}</div>
                                  </td>
                                </tr>
                              </table>
                              ${parts.length > 1 ? `<div style="margin-top:6px;font-size:11px;color:#64748b;">${parts.join('&nbsp;&nbsp;·&nbsp;&nbsp;')}</div>` : ''}
                            </td>
                          </tr>`
                          }).join('')}
                        </table>
                      </td>
                    </tr>
                  </table>`

  // "Pending to receive" box — who still owes this recipient and the total they'll
  // collect. Shown to anyone who is owed money (e.g. Kailash collecting from others).
  const pendingTally = pendingPeople.filter(p => p.amount > 0.009)
  const pendingBlock = pendingTally.length === 0 ? '' : `
                  <!-- Pending to receive -->
                  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:22px;">
                    <tr>
                      <td style="padding:16px 18px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;">
                        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:10px;">
                          <tr>
                            <td style="font-size:10px;font-weight:700;color:#047857;text-transform:uppercase;letter-spacing:0.08em;vertical-align:middle;">Pending to receive</td>
                            <td style="text-align:right;vertical-align:middle;white-space:nowrap;">
                              <span style="font-size:15px;font-weight:800;color:#047857;">${fmt(pendingReceive)}</span>
                            </td>
                          </tr>
                        </table>
                        <table width="100%" cellpadding="0" cellspacing="0" border="0">
                          ${pendingTally.map((p, i) => {
                            const nm = capitalize(p.name)
                            return `
                          <tr>
                            <td style="padding:7px 0;${i < pendingTally.length - 1 ? 'border-bottom:1px solid #c7f0db;' : ''}vertical-align:middle;">
                              <span style="display:inline-block;width:24px;height:24px;border-radius:50%;background:#059669;text-align:center;line-height:24px;font-size:11px;font-weight:700;color:#fff;vertical-align:middle;">${nm.charAt(0)}</span>
                              <span style="display:inline-block;vertical-align:middle;margin-left:8px;font-size:13px;font-weight:600;color:#065f46;">${nm}</span>
                            </td>
                            <td style="padding:7px 0;${i < pendingTally.length - 1 ? 'border-bottom:1px solid #c7f0db;' : ''}text-align:right;vertical-align:middle;white-space:nowrap;font-size:14px;font-weight:700;color:#047857;">
                              ${fmt(p.amount)}
                            </td>
                          </tr>`
                          }).join('')}
                        </table>
                        <div style="font-size:10px;color:#047857;opacity:0.85;margin-top:10px;line-height:1.5;">What these people still owe you — you'll collect this once they settle.</div>
                      </td>
                    </tr>
                  </table>`

  // "Pending to pay" box — mirror of pending-receive, in amber, showing who the
  // recipient still owes net and the total they'll pay out. Order first in the
  // layout since it's the action list the recipient needs to act on.
  const payTally = pendingPayPeople.filter(p => p.amount > 0.009)
  const pendingTotal = payTally.reduce((s, p) => s + p.amount, 0)
  const pendingPayBlock = payTally.length === 0 ? '' : `
                  <!-- Pending to pay -->
                  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:22px;">
                    <tr>
                      <td style="padding:16px 18px;background:#fff7ed;border:1px solid #fed7aa;border-radius:6px;">
                        <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:10px;">
                          <tr>
                            <td style="font-size:10px;font-weight:700;color:#9a3412;text-transform:uppercase;letter-spacing:0.08em;vertical-align:middle;">Pending to pay</td>
                            <td style="text-align:right;vertical-align:middle;white-space:nowrap;">
                              <span style="font-size:15px;font-weight:800;color:#9a3412;">${fmt(pendingTotal)}</span>
                            </td>
                          </tr>
                        </table>
                        <table width="100%" cellpadding="0" cellspacing="0" border="0">
                          ${payTally.map((p, i) => {
                            const nm = capitalize(p.name)
                            return `
                          <tr>
                            <td style="padding:7px 0;${i < payTally.length - 1 ? 'border-bottom:1px solid #fde4c4;' : ''}vertical-align:middle;">
                              <span style="display:inline-block;width:24px;height:24px;border-radius:50%;background:#c2410c;text-align:center;line-height:24px;font-size:11px;font-weight:700;color:#fff;vertical-align:middle;">${nm.charAt(0)}</span>
                              <span style="display:inline-block;vertical-align:middle;margin-left:8px;font-size:13px;font-weight:600;color:#7c2d12;">${nm}</span>
                            </td>
                            <td style="padding:7px 0;${i < payTally.length - 1 ? 'border-bottom:1px solid #fde4c4;' : ''}text-align:right;vertical-align:middle;white-space:nowrap;font-size:14px;font-weight:700;color:#9a3412;">
                              ${fmt(p.amount)}
                            </td>
                          </tr>`
                          }).join('')}
                        </table>
                        <div style="font-size:10px;color:#9a3412;opacity:0.85;margin-top:10px;line-height:1.5;">What you owe each person — settle these to clear your balance.</div>
                      </td>
                    </tr>
                  </table>`

  // One expense card. `shareLabel` names the highlighted figure ("Your Share" in
  // the you-owe section, "Owed to You" in the others-owe-you section). Reminder
  // meta (1st/2nd reminder) only shows in the you-owe section.
  const renderCard = (sp: ConsolidatedSplitItem, idx: number, count: number, shareLabel: string, showMeta: boolean) => {
    const dateStr = new Date(sp.date + 'T00:00:00').toLocaleDateString('en-IN', {
      day: 'numeric', month: 'long', year: 'numeric',
    })

    const participantRows = sp.allParticipants.map(p => `
      <tr>
        <td style="padding:9px 0;border-bottom:1px solid #f1f5f9;vertical-align:middle;">
          <span style="display:inline-block;width:26px;height:26px;border-radius:50%;background:#334155;text-align:center;line-height:26px;font-size:11px;font-weight:700;color:#fff;vertical-align:middle;">${p.name.charAt(0).toUpperCase()}</span>
          <span style="display:inline-block;vertical-align:middle;margin-left:8px;font-size:12px;color:#374151;">${p.name}</span>
        </td>
        <td style="padding:9px 0;border-bottom:1px solid #f1f5f9;text-align:right;vertical-align:middle;white-space:nowrap;">
          <div style="font-size:12px;font-weight:600;color:${p.is_paid ? '#16a34a' : '#1e293b'};">${fmt(p.amount_owed)}</div>
          <div style="font-size:10px;font-weight:600;color:${p.is_paid ? '#16a34a' : '#94a3b8'};text-transform:uppercase;letter-spacing:0.05em;margin-top:2px;">${p.is_paid ? 'Paid' : 'Pending'}</div>
        </td>
      </tr>
    `).join('')

    const spReminderLabel = sp.reminderCount && sp.reminderCount > 0 ? `${ordinal(sp.reminderCount)} reminder` : '1st reminder'
    const spLastSentStr = sp.lastSentAt ? `· last sent ${daysAgoStr(sp.lastSentAt)}` : ''

    return `
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8fafc;border:1px solid #e9edf2;border-radius:6px;margin-bottom:12px;">
        <tr>
          <td style="padding:16px 18px;">

            <!-- Header row: index + title + total -->
            <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:10px;">
              <tr>
                <td style="vertical-align:top;">
                  ${showMeta ? `<div style="margin-bottom:6px;">
                    <span style="display:inline-block;font-size:10px;font-weight:600;color:#1a2744;background:#e8ecf5;border-radius:20px;padding:2px 10px;">${spReminderLabel}</span>
                    ${spLastSentStr ? `<span style="font-size:10px;color:#94a3b8;margin-left:6px;">${spLastSentStr}</span>` : ''}
                  </div>` : ''}
                  <div style="font-size:10px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:4px;">${idx + 1} of ${count}</div>
                  <div style="font-size:14px;font-weight:700;color:#1e293b;margin-bottom:3px;">${sp.title}</div>
                  <div style="font-size:11px;color:#64748b;">${sp.category}&nbsp;·&nbsp;${dateStr}</div>
                  ${sp.description ? `<div style="font-size:11px;color:#94a3b8;margin-top:2px;">${mdToHtml(sp.description)}</div>` : ''}
                </td>
                <td style="vertical-align:top;text-align:right;padding-left:12px;white-space:nowrap;">
                  <div style="font-size:10px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:4px;">Bill Total</div>
                  <div style="font-size:16px;font-weight:700;color:#1e293b;">${fmt(sp.total_amount)}</div>
                </td>
              </tr>
            </table>

            <!-- Highlighted figure -->
            <div style="padding-top:10px;border-top:1px solid #e9edf2;margin-bottom:10px;">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;vertical-align:middle;">${shareLabel}</td>
                  <td style="text-align:right;vertical-align:middle;white-space:nowrap;">
                    <span style="font-size:17px;font-weight:800;color:#1a2744;">${fmt(sp.amountOwed)}</span>
                  </td>
                </tr>
              </table>
            </div>

            <!-- Participants -->
            <div style="padding-top:10px;border-top:1px solid #e9edf2;">
              <div style="font-size:10px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:2px;">Participants</div>
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                <tbody>${participantRows}</tbody>
              </table>
            </div>

          </td>
        </tr>
      </table>
    `
  }

  const sectionHeading = (text: string) =>
    `<div style="font-size:12px;font-weight:700;color:#1e293b;letter-spacing:0.02em;margin:0 0 12px;">${text}</div>`

  const hasOwed = owedToYouSplits.length > 0
  const splitCards =
    (hasOwed ? sectionHeading('Splits you owe') : '') +
    splits.map((sp, idx) => renderCard(sp, idx, splitCount, 'Your Share', true)).join('')

  const owedCards = !hasOwed ? '' : `
                  <div style="height:1px;background:#f1f5f9;margin:4px 0 20px;"></div>
                  ${sectionHeading('Splits where others owe you')}
                  ${owedToYouSplits.map((sp, idx) => renderCard(sp, idx, owedToYouSplits.length, 'Owed to You', false)).join('')}`

  // Tagged transactions: a compact list (one line each) with a subtotal per direction.
  const taggedBlock = (() => {
    if (taggedItems.length === 0) return ''
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const section = (list: typeof taggedItems, heading: string, color: string) => {
      if (list.length === 0) return ''
      const sorted = [...list].sort((a, b) => b.date.localeCompare(a.date))
      const total = sorted.reduce((s, t) => s + t.amount, 0)
      return `
                  ${sectionHeading(heading)}
                  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f8fafc;border:1px solid #e9edf2;border-radius:6px;margin-bottom:12px;">
                    ${sorted.map((t, i) => `
                    <tr>
                      <td style="padding:10px 14px;${i < sorted.length ? 'border-bottom:1px solid #e9edf2;' : ''}vertical-align:top;">
                        <div style="font-size:13px;font-weight:600;color:#1e293b;">${esc(t.title)}</div>
                        <div style="font-size:11px;color:#64748b;margin-top:2px;">${esc(t.category)}&nbsp;·&nbsp;${new Date(t.date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}${t.note ? `&nbsp;·&nbsp;${esc(t.note)}` : ''}</div>
                      </td>
                      <td style="padding:10px 14px;${i < sorted.length ? 'border-bottom:1px solid #e9edf2;' : ''}text-align:right;vertical-align:top;white-space:nowrap;">
                        <div style="font-size:13px;font-weight:700;color:${color};">${fmt(t.amount)}</div>
                        ${Math.abs(t.total_amount - t.amount) > 0.009 ? `<div style="font-size:10px;color:#94a3b8;margin-top:2px;">of ${fmt(t.total_amount)}</div>` : ''}
                      </td>
                    </tr>`).join('')}
                    <tr>
                      <td style="padding:10px 14px;font-size:11px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:0.06em;">${sorted.length} transaction${sorted.length !== 1 ? 's' : ''}</td>
                      <td style="padding:10px 14px;text-align:right;white-space:nowrap;font-size:15px;font-weight:800;color:${color};">${fmt(total)}</td>
                    </tr>
                  </table>`
    }
    return `<div style="height:1px;background:#f1f5f9;margin:4px 0 20px;"></div>` +
      section(taggedItems.filter(t => t.direction === 'owe'), 'Tagged transactions you owe', '#9a3412') +
      section(taggedItems.filter(t => t.direction === 'credit'), 'Tagged transactions already paid by you', '#15803d')
  })()

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width,initial-scale=1.0"/>
  <title>Payment Reminder</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">

<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f6f8fb;">
  <tr>
    <td align="center" style="padding:40px 16px 48px;">
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:540px;">

        <!-- BRAND ROW -->
        <tr>
          <td style="padding:0 0 20px;">
            <span style="font-size:13px;font-weight:700;color:#475569;letter-spacing:0.04em;text-transform:uppercase;">Finance Tracker</span>
          </td>
        </tr>

        <!-- MAIN CARD -->
        <tr>
          <td style="background:#ffffff;border-radius:8px;border:1px solid #e2e8f0;overflow:hidden;">

            <!-- Card top accent bar -->
            <div style="height:4px;background:#1a2744;border-radius:8px 8px 0 0;"></div>

            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding:36px 36px 0;">

                  <!-- Headline: amount due if they owe, else amount to collect -->
                  <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:#94a3b8;text-transform:uppercase;letter-spacing:0.08em;">
                    ${owesSomething ? (itemCount > 1 ? `Total Due — ${itemCount} Expenses` : 'Amount Due') : 'Pending to Receive'}
                  </p>
                  <p style="margin:0 0 6px;font-size:42px;font-weight:800;color:${owesSomething ? '#1a2744' : '#047857'};letter-spacing:-1px;line-height:1;">${fmt(owesSomething ? totalOwed : pendingReceive)}</p>
                  <p style="margin:0 0 28px;font-size:12px;color:#94a3b8;">${owesSomething ? 'Requested by' : 'Shared by'} <strong style="color:#475569;font-weight:600;">${displayCreator}</strong></p>

                  <!-- Divider -->
                  <div style="height:1px;background:#f1f5f9;margin-bottom:28px;"></div>

                  <!-- Greeting -->
                  <p style="margin:0 0 6px;font-size:14px;font-weight:600;color:#1e293b;">Dear ${displayRecipient},</p>
                  <p style="margin:0 0 24px;font-size:13px;color:#64748b;line-height:1.7;">
                    ${owesSomething
                      ? `You have ${itemCount === 1 ? 'a pending payment' : `<strong style="color:#1e293b;">${itemCount} pending payments</strong>`} for shared expenses. Your net balance is summarised below, with each expense itemised after.`
                      : `Here's your balance summary for shared expenses — <strong style="color:#1e293b;">${fmt(pendingReceive)}</strong> is pending to be collected from others. The details are below.`}
                  </p>

                  ${oweBlock}

                  ${pendingPayBlock}

                  ${pendingBlock}

                  ${compact ? `<p style="margin:0 0 4px;padding:12px 14px;background:#f1f5f9;border-radius:6px;font-size:13px;line-height:1.55;color:#475569;">Every expense behind these numbers is itemised in the attached PDF statement.</p>` : `<!-- Split cards -->
                  ${splitCards}`}

                  ${!compact && splitCount > 1 ? `
                  <!-- Grand total row -->
                  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:8px;">
                    <tr>
                      <td style="padding:14px 18px;background:#f1f5f9;border-radius:6px;">
                        <table width="100%" cellpadding="0" cellspacing="0" border="0">
                          <tr>
                            <td style="font-size:12px;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:0.06em;vertical-align:middle;">Your share across these expenses</td>
                            <td style="text-align:right;vertical-align:middle;white-space:nowrap;">
                              <span style="font-size:22px;font-weight:800;color:#1a2744;">${fmt(grossOwed)}</span>
                            </td>
                          </tr>
                        </table>
                      </td>
                    </tr>
                  </table>
                  ` : ''}

                  ${compact ? '' : owedCards}

                  ${compact ? '' : taggedBlock}

                </td>
              </tr>

              <!-- CTA row -->
              <tr>
                <td style="padding:24px 36px 36px;">
                  <table width="100%" cellpadding="0" cellspacing="0" border="0">
                    <tr>
                      <td align="center" style="background:#1a2744;border-radius:6px;">
                        <a href="${appUrl}/splits" style="display:block;padding:14px 0;color:#ffffff;font-size:13px;font-weight:600;text-decoration:none;text-align:center;letter-spacing:0.02em;">View and Settle Payments</a>
                      </td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

          </td>
        </tr>

        <!-- FOOTER -->
        <tr>
          <td style="padding:24px 0 0;">
            <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.7;text-align:center;">
              Sent by <strong style="color:#64748b;">${displayCreator}</strong> via Finance Tracker
              &nbsp;·&nbsp;
              <a href="${appUrl}" style="color:#94a3b8;text-decoration:none;">Open App</a>
            </p>
          </td>
        </tr>

      </table>
    </td>
  </tr>
</table>

</body>
</html>`.trim()

  return { subject, html }
}
