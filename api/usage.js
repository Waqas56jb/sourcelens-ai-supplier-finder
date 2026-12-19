import { ownerRoute, json } from '../server/lib/http.js'
import { usageToday } from '../server/lib/db.js'

/** GET /api/usage: today's searches used and remaining (UTC day). */
export const GET = ownerRoute(async (_request, { db }) => json(await usageToday(db)))
