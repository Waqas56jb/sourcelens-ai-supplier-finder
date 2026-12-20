/**
 * Sets up the database from this computer: npm run setup:db
 * Reads .env.local. Nothing here is deployed.
 *
 * The Supabase project may be shared with other live apps, so the schema runs in one transaction that
 * compares every database object before and after. If anything that is not named sourcelens_ would
 * change, the whole transaction is rolled back. Project settings and migration history are never touched.
 *
 * npm run setup:db -- --check   tries the schema, shows the difference and always rolls back
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { loadEnv } from 'vite'
import pg from 'pg'

const env = loadEnv('development', process.cwd(), '')
const need = (name) => env[name] || (console.error(`Missing in .env.local: ${name}`), process.exit(1))
const checkOnly = process.argv.includes('--check')

const OURS = `n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg\\_t%'`
const LISTS = {
  schemas: `select nspname x from pg_namespace n where ${OURS}`,
  relations: `select n.nspname||'.'||c.relname||' ['||c.relkind::text||'] rls='||c.relrowsecurity||' acl='||coalesce(c.relacl::text,'') x from pg_class c join pg_namespace n on n.oid=c.relnamespace where ${OURS} and c.relkind in ('r','p','v','m','S','i','I','f')`,
  columns: `select n.nspname||'.'||c.relname||' '||md5(string_agg(a.attname||format_type(a.atttypid,a.atttypmod)||a.attnotnull||coalesce(pg_get_expr(d.adbin,d.adrelid),''), ',' order by a.attnum)) x from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=c.oid and d.adnum=a.attnum where ${OURS} and a.attnum>0 and not a.attisdropped and c.relkind in ('r','p','v','m','f') group by n.nspname, c.relname`,
  functions: `select n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||') '||md5(p.prosrc||p.prosecdef::text||coalesce(p.proconfig::text,''))||' acl='||coalesce(p.proacl::text,'') x from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${OURS}`,
  policies: `select schemaname||'.'||tablename||' '||policyname||' '||cmd||' '||md5(coalesce(qual,'')||coalesce(with_check,'')||roles::text) x from pg_policies`,
  triggers: `select n.nspname||'.'||c.relname||' '||t.tgname||' '||t.tgenabled::text||' '||md5(pg_get_triggerdef(t.oid)) x from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal`,
  constraints: `select n.nspname||'.'||coalesce(r.relname,'')||' '||k.conname||' '||md5(pg_get_constraintdef(k.oid)) x from pg_constraint k join pg_namespace n on n.oid=k.connamespace left join pg_class r on r.oid=k.conrelid where ${OURS}`,
  types: `select n.nspname||'.'||t.typname x from pg_type t join pg_namespace n on n.oid=t.typnamespace where ${OURS} and t.typtype in ('e','d')`,
  buckets: `select id||' public='||public||' limit='||coalesce(file_size_limit::text,'')||' '||coalesce(allowed_mime_types::text,'') x from storage.buckets`,
}
async function inventory(db) {
  const out = {}
  for (const [kind, sql] of Object.entries(LISTS)) out[kind] = (await db.query(sql)).rows.map((r) => r.x).sort()
  return out
}
/** Lines present in only one of the two lists. */
const only = (a, b) => Object.entries(a).flatMap(([kind, list]) => { const other = new Set(b[kind]); return list.filter((x) => !other.has(x)).map((x) => `${kind}: ${x}`) })
const ours = (line) => /^\w+: (\w+\.)?(objects )?sourcelens_/.test(line)

async function applySchema() {
  const db = new pg.Client({
    host: need('SUPABASE_DB_HOST'), port: 5432, database: 'postgres', user: `postgres.${need('SUPABASE_PROJECT_REF')}`,
    password: need('SUPABASE_DB_PASSWORD'), ssl: { rejectUnauthorized: false },
  })
  await db.connect()
  try {
    await db.query('begin')
    // Never make the other apps wait: give up quickly if a shared table is busy.
    await db.query(`set local lock_timeout = '3s'; set local statement_timeout = '60s'`)
    const before = await inventory(db)
    await db.query(readFileSync('supabase/schema.sql', 'utf8'))
    const after = await inventory(db)
    const added = only(after, before), removed = only(before, after)
    const foreign = [...added, ...removed].filter((line) => !ours(line))
    if (foreign.length) throw new Error(`Rolled back. These objects of other apps would change:\n${foreign.join('\n')}`)
    await db.query(checkOnly ? 'rollback' : 'commit')
    const count = (x) => Object.values(x).reduce((n, list) => n + list.length, 0)
    console.log(`Objects before: ${count(before)}, after: ${count(after)}. Objects of other apps changed: 0.`)
    console.log(`Added (${added.length}):\n${added.map((x) => '  + ' + x.replace(/ acl=.*| [0-9a-f]{32}/g, '')).join('\n') || '  none'}`)
    if (removed.length) console.log(`Replaced (${removed.length}):\n${removed.map((x) => '  - ' + x.replace(/ acl=.*| [0-9a-f]{32}/g, '')).join('\n')}`)
    if (checkOnly) return console.log('Check only: rolled back, nothing was saved.')
    writeFileSync('supabase/.temp/objects.local', JSON.stringify({ before, after }, null, 1))
    await addOwners(db)
  } catch (err) {
    await db.query('rollback').catch(() => {})
    throw err
  } finally {
    await db.end()
  }
}

/** [email, name of the setting with its password] for every account that may use the app. */
function people() {
  const list = `${env.OWNER_EMAIL || ''},${env.OWNER_EMAILS || ''}`.toLowerCase().split(/[,;\s]+/).filter(Boolean)
  const out = new Map(list.map((email) => [email, 'OWNER_PASSWORD']))
  if (env.CLIENT_EMAIL) out.set(env.CLIENT_EMAIL.trim().toLowerCase(), 'CLIENT_PASSWORD')
  return [...out]
}

/** Creates each login that does not exist yet and adds it to sourcelens_owner. An existing login keeps its password. */
async function addOwners(db) {
  const list = people()
  if (!list.length) console.log('No logins added. Missing in .env.local: OWNER_EMAIL')
  if (!env.CLIENT_EMAIL) console.log('No client login. Missing in .env.local: CLIENT_EMAIL, CLIENT_PASSWORD')
  for (const [n, [email, secret]] of list.entries()) {
    const who = `Login ${n + 1}`
    const find = async () => (await db.query('select id from auth.users where lower(email) = $1', [email])).rows[0]?.id
    let id = await find()
    if (id) console.log(`${who} already exists in this project. Its password was not changed.`)
    else if (!env[secret]) { console.log(`${who} was not created. Missing in .env.local: ${secret}`); continue }
    else {
      const key = need('SUPABASE_SERVICE_ROLE_KEY')
      const res = await fetch(`${need('SUPABASE_URL')}/auth/v1/admin/users`, {
        method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: env[secret], email_confirm: true }),
      })
      if (!res.ok) throw new Error(`${who} could not be created (${res.status}): ${(await res.json().catch(() => ({}))).msg || 'unknown error'}`)
      id = await find()
      console.log(`${who} created, email confirmed.`)
    }
    await db.query('insert into public.sourcelens_owner (user_id) values ($1) on conflict do nothing', [id])
  }
  console.log(`Accounts that may use the app: ${(await db.query('select count(*)::int n from public.sourcelens_owner')).rows[0].n}`)
}

applySchema().catch((err) => { console.error(err.message); process.exit(1) })
