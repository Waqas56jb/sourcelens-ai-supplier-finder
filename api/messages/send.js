import { ownerRoute, json, readJson, str, AppError } from '../../server/lib/http.js'
import { settings } from '../../server/lib/env.js'
import { must, useBudget } from '../../server/lib/db.js'
import { sendMail, smtpReady } from '../../server/lib/mail.js'
import { COLUMNS, TEST_KEY } from '../../server/lib/messages.js'

const EMAIL = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:"]+$/

/**
 * POST /api/messages/send { supplier_key, language, body, product? }: emails a prepared inquiry to a supplier.
 * POST /api/messages/send { test: true }: emails the owner, to check the mail settings.
 * Runs only when the owner presses the button. The address comes from the stored listing, never from the request.
 */
export const POST = ownerRoute(async (request, { db, user }) => {
  const input = await readJson(request)
  const test = input.test === true
  if (!smtpReady()) throw new AppError(503, 'smtp_not_configured', 'Email is not set up yet. Add the SMTP settings listed in the README.')

  let row, subject
  if (test) {
    subject = 'SourceLens test email'
    row = { supplier_key: TEST_KEY, supplier_name: 'Test email', language: 'en', sent_to: user.email, body: 'This is a test email from SourceLens. Your email settings work.' }
  } else {
    const key = str(input.supplier_key, 2100), body = str(input.body, 4000)
    if (!body) throw new AppError(400, 'empty_message', 'Write your message first.')
    const found = key && must(await db.from('sourcelens_results').select('supplier').eq('supplier->>key', key).limit(1))[0]
    if (!found) throw new AppError(404, 'no_supplier', 'This supplier is no longer in your results. Search again, then send the email.')
    const supplier = found.supplier, to = str(supplier.contact?.email, 254)
    if (!EMAIL.test(to)) throw new AppError(400, 'no_email', 'This supplier has no published email. Use "Open listing to send" instead.')
    subject = `Inquiry: ${str(input.product, 120) || supplier.product_title}`
    row = { supplier_key: key, supplier_name: str(supplier.supplier_name, 160) || null, supplier, language: input.language === 'zh' ? 'zh' : 'en', sent_to: to, body }
  }

  if (!(await useBudget(db, 'emails', 1, settings().maxEmails))) throw new AppError(429, 'email_limit', 'Today’s email limit is reached. You can still copy the message.')
  // Logged before sending, so an email can never leave without a trace.
  const { id } = must(await db.from('sourcelens_messages').insert({ ...row, user_id: user.id, status: 'sending' }).select('id').single())
  const finish = async (values) => must(await db.from('sourcelens_messages').update(values).eq('id', id).select(COLUMNS).single())
  try {
    await sendMail({ to: row.sent_to, replyTo: user.email, subject, text: row.body })
  } catch (err) {
    await useBudget(db, 'emails', -1)
    await finish({ status: 'failed' })
    throw err
  }
  return json({ message: await finish({ status: 'sent', sent_at: new Date().toISOString() }) }, 201)
})
