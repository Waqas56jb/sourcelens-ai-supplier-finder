import { ownerRoute, json, idFromPath } from '../../server/lib/http.js'
import { openSearch } from '../../server/lib/search.js'

/** GET /api/searches/:id: reopens stored results. No AI or marketplace call is made. */
export const GET = ownerRoute(async (request, { db }) => json(await openSearch(db, idFromPath(request))))
