import nodemailer from 'nodemailer'
import type { User } from '@supabase/supabase-js'

// Shared email plumbing (Brevo SMTP) for the routes that send PDFs.

export const mailConfigured = () => !!process.env.BREVO_SMTP_USER && !!process.env.BREVO_SMTP_KEY

export function createTransporter() {
  const user = process.env.BREVO_SMTP_USER
  const pass = process.env.BREVO_SMTP_KEY
  if (!user || !pass) throw new Error('BREVO_SMTP_USER and BREVO_SMTP_KEY env vars are required')
  return nodemailer.createTransport({ host: 'smtp-relay.brevo.com', port: 587, secure: false, auth: { user, pass } })
}

export function fromAddress(senderName: string) {
  const addr = process.env.BREVO_FROM_EMAIL ?? process.env.BREVO_SMTP_USER ?? 'noreply@example.com'
  return `Finance Tracker (via ${senderName}) <${addr}>`
}

export function displayName(user: User, profileName?: string | null) {
  return user.user_metadata?.full_name || user.user_metadata?.name || profileName || user.email?.split('@')[0] || 'Someone'
}

/** Per-user preference (Settings → Emails): put the details in an attached PDF and keep emails short. Default on. */
export const wantsPdf = (user: User) => user.user_metadata?.mail_pdf !== false

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A short, plain email whose real content is the attached PDF. */
export function pdfCoverEmail(opts: { sender: string; heading: string; summary: string; note?: string; appUrl: string }) {
  const html = `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f6f8fb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fb;"><tr><td align="center" style="padding:32px 16px;">
<table width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border-radius:10px;border:1px solid #e5e9f0;">
<tr><td style="height:4px;background:#1a2744;border-radius:10px 10px 0 0;"></td></tr>
<tr><td style="padding:28px 28px 24px;">
  <div style="font-size:11px;font-weight:700;letter-spacing:.08em;color:#64748b;text-transform:uppercase;">Finance Tracker</div>
  <div style="font-size:20px;font-weight:800;color:#1a2744;margin:6px 0 12px;">${esc(opts.heading)}</div>
  <p style="font-size:14px;line-height:1.6;color:#334155;margin:0 0 14px;">${esc(opts.sender)} sent you a statement. ${esc(opts.summary)}</p>
  ${opts.note ? `<p style="font-size:14px;line-height:1.6;color:#334155;margin:0 0 14px;">${esc(opts.note)}</p>` : ''}
  <p style="font-size:13px;color:#64748b;margin:0;">The full details are in the attached PDF.</p>
</td></tr>
</table>
<div style="font-size:11px;color:#94a3b8;margin-top:16px;">Sent with <a href="${opts.appUrl}" style="color:#94a3b8;">Finance Tracker</a></div>
</td></tr></table></body></html>`
  return html
}
