import { Readable } from 'node:stream'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { loadEnv } from 'vite'

/** Serves /api/* during "npm run dev", with the same files and URLs Vercel uses. */
export default function devApi() {
  return {
    name: 'sourcelens-dev-api',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root
      for (const [k, v] of Object.entries(loadEnv('development', root, ''))) process.env[k] ??= v
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url, 'http://localhost')
        if (!url.pathname.startsWith('/api/')) return next()
        const route = url.pathname.replace(/\/+$/, '')
        if (!/^(\/[a-zA-Z0-9-]+)+$/.test(route)) { res.statusCode = 404; return res.end() }
        const file = [`${route}.js`, `${route}/index.js`, `${route.replace(/\/[^/]+$/, '')}/[id].js`].map((f) => join(root, f)).find(existsSync)
        try {
          const handler = file && (await server.ssrLoadModule(file))[req.method]
          if (!handler) { res.statusCode = file ? 405 : 404; return res.end() }
          const chunks = [] // read in full first, as Vercel does
          for await (const chunk of req) chunks.push(chunk)
          const body = ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks)
          const reply = await handler(new Request(url, { method: req.method, headers: req.headers, body }))
          res.writeHead(reply.status, Object.fromEntries(reply.headers))
          if (reply.body) Readable.fromWeb(reply.body).pipe(res)
          else res.end()
        } catch (err) {
          server.config.logger.error(String(err.stack || err))
          if (!res.headersSent) res.statusCode = 500
          res.end()
        }
      })
    },
  }
}
