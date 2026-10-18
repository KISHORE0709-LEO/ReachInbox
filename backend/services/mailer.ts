import nodemailer, { Transporter } from 'nodemailer'
import fs from 'fs'
import dotenv from 'dotenv'

dotenv.config({ path: '.env.local' })
dotenv.config()

export interface AttachmentRef {
  filename: string
  path: string
  contentType: string
}

export interface MailOptions {
  from: string
  to: string
  subject: string
  text: string
  html?: string
  attachments?: AttachmentRef[]
}

export interface SendResult {
  success: boolean
  messageId?: string
  previewUrl?: string
  error?: string
}

let _transporter: Transporter | null = null

async function getTransporter(): Promise<Transporter> {
  if (_transporter) return _transporter

  const smtpHost = process.env.SMTP_HOST
  const smtpUser = process.env.SMTP_USER
  const smtpPass = process.env.SMTP_PASS
  const smtpPort = Number(process.env.SMTP_PORT) || 587

  if (smtpHost && smtpUser && smtpPass) {
    _transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
    })
    console.log(`[Mailer] Using SMTP: ${smtpHost}:${smtpPort}`)
  } else {
    const testAccount = await nodemailer.createTestAccount()
    _transporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    })
    console.log(`[Mailer] Using Ethereal test account: ${testAccount.user}`)
  }

  return _transporter
}

export async function sendEmail(options: MailOptions): Promise<SendResult> {
  try {
    const transporter = await getTransporter()

    // Build nodemailer attachments array — filter out missing files
    const attachments = (options.attachments || [])
      .filter((a) => {
        try { return fs.existsSync(a.path) } catch { return false }
      })
      .map((a) => ({
        filename: a.filename,
        path: a.path,
        contentType: a.contentType,
      }))

    const htmlBody = options.html
      || `<div style="font-family:sans-serif;line-height:1.6;color:#222;">${options.text.replace(/\n/g, '<br/>')}</div>`

    const info = await transporter.sendMail({
      from: options.from,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: htmlBody,
      attachments: attachments.length ? attachments : undefined,
    })

    const preview = nodemailer.getTestMessageUrl(info)
    if (preview) {
      console.log(`[Mailer] Preview URL: ${preview}`)
    }

    return {
      success: true,
      messageId: info.messageId,
      previewUrl: preview || undefined,
    }
  } catch (err: any) {
    console.error(`[Mailer] Send failed to ${options.to}:`, err.message)
    return { success: false, error: err.message }
  }
}
