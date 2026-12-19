import nodemailer from 'nodemailer'
import { settings } from './env.js'
import { AppError, str } from './http.js'

export const smtpReady = (s = settings()) => Boolean(s.smtp.host && s.smtp.user && s.smtp.pass && s.smtp.from)

const REASONS = {
  EAUTH: 'The mail server refused the login. Check SMTP_USER and SMTP_PASS.',
  EENVELOPE: 'The mail server refused this address.',
  EMESSAGE: 'The mail server refused this message.',
}

/** Sends one plain-text email. Resolves once the mail server has accepted it. */
export async function sendMail({ to, replyTo, subject, text }) {
  const { smtp } = settings()
  if (!smtpReady()) throw new AppError(503, 'smtp_not_configured', 'Email is not set up yet. Add the SMTP settings listed in the README.')
  const transport = nodemailer.createTransport({
    host: smtp.host, port: smtp.port, secure: smtp.port === 465, requireTLS: smtp.port !== 465,
    auth: { user: smtp.user, pass: smtp.pass },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 20000,
    disableFileAccess: true, disableUrlAccess: true,
  })
  try {
    await transport.sendMail({ from: { name: 'SourceLens', address: smtp.from }, to: { name: '', address: to }, replyTo, subject: str(subject.replace(/\s+/g, ' '), 150), text })
  } catch (err) {
    console.error('smtp:', err.code, err.responseCode || '')
    throw new AppError(502, 'smtp_error', REASONS[err.code] || 'The mail server could not be reached. Please try again.')
  } finally {
    transport.close()
  }
}
