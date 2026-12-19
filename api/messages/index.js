import { ownerRoute, json, readJson, str, AppError } from '../../server/lib/http.js'
import { must } from '../../server/lib/db.js'
import { checkSupplier } from '../../server/lib/suppliers.js'
import { COLUMNS, TEST_KEY } from '../../server/lib/messages.js'

/** GET /api/messages: the outreach log, oldest first within the latest 300, plus the last test email. */
export const GET = ownerRoute(async (_request, { db }) => {
  const rows = must(await db.from('sourcelens_messages').select(COLUMNS).neq('supplier_key', TEST_KEY).order('created_at', { ascending: false }).limit(300))
  const tests = must(await db.from('sourcelens_messages').select('status, sent_to, created_at').eq('supplier_key', TEST_KEY).order('created_at', { ascending: false }).limit(1))
  return json({ messages: rows.reverse(), last_test: tests[0] || null })
})

/** POST /api/messages { supplier, language, body }: logs a message the owner copied. Emails are logged by /api/messages/send. */
export const POST = ownerRoute(async (request, { db, user }) => {
  const input = await readJson(request)
  const supplier = checkSupplier(input.supplier), body = str(input.body, 4000)
  if (!body) throw new AppError(400, 'empty_message', 'Write your message first.')
  const row = { user_id: user.id, supplier_key: supplier.key, supplier_name: str(supplier.supplier_name, 160) || null, supplier, language: input.language === 'zh' ? 'zh' : 'en', body }
  return json({ message: must(await db.from('sourcelens_messages').insert(row).select(COLUMNS).single()) }, 201)
})
