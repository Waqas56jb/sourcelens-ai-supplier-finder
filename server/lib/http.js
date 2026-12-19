import { requireOwner } from './auth.js'

/** An error whose message is written for the person using the app. */
export class AppError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } })

/** Turns any thrown value into a safe body. Details of unexpected errors go to the log only. */
export function errorBody(err) {
  if (err instanceof AppError) return { status: err.status, body: { error: { code: err.code, message: err.message } } }
  console.error(err)
  return { status: 500, body: { error: { code: 'server_error', message: 'Something went wrong on the server. Please try again.' } } }
}

/** Wraps a handler that needs the owner to be logged in. It receives (request, { db, user }). */
export const ownerRoute = (fn) => async (request) => {
  try {
    return await fn(request, await requireOwner(request))
  } catch (err) {
    const { status, body } = errorBody(err)
    return json(body, status)
  }
}

export async function readJson(request) {
  try {
    const body = await request.json()
    if (body && typeof body === 'object' && !Array.isArray(body)) return body
  } catch { /* handled below */ }
  throw new AppError(400, 'bad_request', 'The request body must be a JSON object.')
}

/** Last path segment, e.g. the id in /api/saved/:id. Only UUIDs are valid. */
export function idFromPath(request) {
  const id = new URL(request.url, 'http://localhost').pathname.split('/').filter(Boolean).pop()
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id || '')) throw new AppError(400, 'bad_id', 'That id is not valid.')
  return id
}

export const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
