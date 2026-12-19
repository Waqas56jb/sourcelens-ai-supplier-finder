import { ownerRoute, errorBody, json } from '../server/lib/http.js'
import { runSearch } from '../server/lib/search.js'

/**
 * POST /api/search: multipart field "image", or image_url in a form or JSON body.
 * With "Accept: application/x-ndjson" each finished stage is sent as a line, then the result.
 * Otherwise the reply is one JSON object.
 */
export const POST = ownerRoute(async (request, auth) => {
  if (!(request.headers.get('accept') || '').includes('application/x-ndjson')) return json(await runSearch(request, auth, () => {}))

  const encoder = new TextEncoder()
  let open = true
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event) => { if (open) controller.enqueue(encoder.encode(JSON.stringify(event) + '\n')) }
      try {
        const result = await runSearch(request, auth, (stage, info) => send({ type: 'stage', stage, ...info }))
        send({ type: 'result', result })
      } catch (err) {
        send({ type: 'error', ...errorBody(err).body })
      }
      if (open) controller.close()
    },
    cancel() { open = false }, // the search still finishes, so paid results reach the history
  })
  return new Response(stream, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } })
})
