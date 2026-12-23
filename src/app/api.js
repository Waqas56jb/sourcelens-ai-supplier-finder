import { AuthClient } from '@supabase/auth-js'

/** Login and API calls. Everything the app knows about the server is in this file. */
let auth = null, onLogout = () => {}

/** Prepares the login client. Returns 'setup' (backend not configured), 'out' or the logged-in user. */
export async function start(loggedOut) {
  onLogout = loggedOut
  const config = await request('/api/config', { open: true })
  if (!config.ready) return 'setup'
  auth = new AuthClient({
    url: `${config.supabaseUrl}/auth/v1`, storageKey: 'sourcelens-auth',
    headers: { apikey: config.supabaseAnonKey, Authorization: `Bearer ${config.supabaseAnonKey}` },
    persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
  })
  const { data } = await auth.getSession()
  return data.session?.user || 'out'
}

export async function login(email, password) {
  const { data, error } = await auth.signInWithPassword({ email, password })
  if (!error) return data.user
  throw new Error(error.status === 400 ? 'That email and password do not match.' : error.status === 429 ? 'Too many attempts. Please wait a minute.' : 'The login service cannot be reached. Please try again.')
}

export async function logout(message) {
  await auth?.signOut({ scope: 'local' }).catch(() => {})
  onLogout(message)
}

async function request(path, { method = 'GET', body, open = false, headers = {}, timeout = 60000 } = {}) {
  if (!open) {
    const { data } = await auth.getSession()
    if (!data.session) { onLogout('Your session has ended. Please log in again.'); throw new Error('Please log in again.') }
    headers = { ...headers, authorization: `Bearer ${data.session.access_token}` }
  }
  const isForm = body instanceof FormData
  let res
  try {
    res = await fetch(path, {
      method, headers: { ...(body && !isForm && { 'content-type': 'application/json' }), ...headers },
      body: isForm ? body : body && JSON.stringify(body), signal: AbortSignal.timeout?.(timeout),
    })
  } catch {
    throw new Error('No connection to the server. Check your internet and try again.')
  }
  if (res.headers.get('content-type')?.includes('ndjson')) return res
  const data = await res.json().catch(() => null)
  if (res.ok && data) return data
  const message = data?.error?.message || (res.status === 413 ? 'The photo is too large. Please choose a smaller one.' : 'The server could not answer. Please try again.')
  if (!open && (res.status === 401 || data?.error?.code === 'not_owner')) await logout(message)
  throw new Error(message)
}

export const api = {
  usage: () => request('/api/usage'),
  searches: async () => (await request('/api/searches')).searches,
  openSearch: (id) => request(`/api/searches/${id}`),
  saved: async () => (await request('/api/saved')).saved,
  save: async (supplier) => (await request('/api/saved', { method: 'POST', body: { supplier } })).saved,
  unsave: (key) => request(`/api/saved?key=${encodeURIComponent(key)}`, { method: 'DELETE' }),
  note: async (id, note) => (await request(`/api/saved/${id}`, { method: 'PATCH', body: { note } })).saved,
  messages: () => request('/api/messages'),
  send: async (supplier_key, language, body, product) => (await request('/api/messages/send', { method: 'POST', body: { supplier_key, language, body, product } })).message,
  testEmail: async () => (await request('/api/messages/send', { method: 'POST', body: { test: true } })).message,
  log: async (supplier, language, body) => (await request('/api/messages', { method: 'POST', body: { supplier, language, body } })).message,
  draft: async (body) => (await request('/api/message/draft', { method: 'POST', body })).text,

  /** Opens up to 8 listings of a search for their MOQ, price steps and more photos. */
  details: (search_id, keys) => request('/api/suppliers/details', { method: 'POST', body: { search_id, keys }, timeout: 130000 }),

  /**
   * Runs a search for a photo, or for { link } to a picture. cropped says the person already cut the photo to the product.
   * brand: a brand the person typed, to look for genuine stock of it.
   * onStage(name, info) fires when the server has finished that stage.
   */
  async search(photo, cropped, brand, onStage) {
    const body = new FormData()
    photo.link ? body.append('image_url', photo.link) : body.append('image', photo, 'photo')
    if (cropped) body.append('cropped', '1')
    if (brand) body.append('brand', brand)
    const res = await request('/api/search', { method: 'POST', body, headers: { accept: 'application/x-ndjson' }, timeout: 310000 })
    const reader = res.body.getReader(), decoder = new TextDecoder()
    let rest = ''
    for (;;) {
      let chunk
      try { chunk = await reader.read() } catch { break }
      if (chunk.done) break
      const lines = (rest + decoder.decode(chunk.value, { stream: true })).split('\n')
      rest = lines.pop()
      for (const line of lines.filter(Boolean)) {
        const event = JSON.parse(line)
        if (event.type === 'stage') onStage(event.stage, event)
        if (event.type === 'error') throw new Error(event.error.message)
        if (event.type === 'result') return event.result
      }
    }
    throw new Error('The connection was lost during the search. Check History in a minute, the result may still arrive there.')
  },
}
