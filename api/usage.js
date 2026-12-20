import { ownerRoute, json } from '../server/lib/http.js'
import { usageToday } from '../server/lib/db.js'

/** GET /api/usage: what was used today, plus the estimated cost for the main owner. */
export const GET = ownerRoute(async (_request, { db, main }) => json(await usageToday(db, main)))
