import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'
import { nutritionCsv } from '../src/model.ts'
import { bookSchema, openBook } from './storage.ts'

const types = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.svg', 'image/svg+xml'],
  ['.jpg', 'image/jpeg'], ['.woff2', 'font/woff2'], ['.pdf', 'application/pdf'],
])
const maxBytes = 16 * 1024 * 1024

function json(res: ServerResponse, status: number, data: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(data))
}

async function readJson(req: IncomingMessage) {
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > maxBytes) return undefined
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    return null
  }
}

export function recipeServer(database: string, assets: string) {
  const store = openBook(database)

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const host = req.headers.host
    const port = req.socket.localPort
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) {
      return json(res, 403, { error: 'Use the local address for this recipe book.' })
    }

    const path = (req.url || '/').split('?')[0]
    if (path === '/api/book' && req.method === 'PUT') {
      if (req.headers.origin && req.headers.origin !== 'http://' + host) {
        return json(res, 403, { error: 'The recipe book only accepts changes from this app.' })
      }
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') {
        return json(res, 415, { error: 'Expected JSON.' })
      }
      const body = await readJson(req)
      if (body === undefined) return json(res, 413, { error: 'Book too large to save. Try removing a photo.' })
      const result = bookSchema.safeParse(body)
      if (!result.success) {
        const issue = result.error.issues[0]
        return json(res, 400, { error: issue.path.join(' ') + ' — ' + issue.message })
      }
      const next = store.save(result.data)
      if (!next) return json(res, 409, { error: 'The book changed in another tab. Reload before editing again.' })
      return json(res, 200, { revision: next.revision })
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return json(res, 405, { error: 'Unsupported method.' })
    }
    if (path === '/api/book') return json(res, 200, store.read())
    if (path === '/api/nutrition.csv') {
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="recipe-nutrition.csv"',
      })
      return res.end(nutritionCsv(store.read().recipes))
    }
    const file = path === '/' ? '/index.html' : path
    if (!/^\/(?:index\.html|(?:tomato|basket)\.svg|(?:assets|photos)\/[\w.-]+)$/.test(file) || !types.has(extname(file))) {
      return json(res, 404, { error: 'Not found.' })
    }
    try {
      const data = await readFile(join(assets, file))
      res.writeHead(200, { 'Content-Type': types.get(extname(file)) })
      res.end(data)
    } catch {
      json(res, 404, { error: 'Could not open the app file. Run npm start to rebuild.' })
    }
  }

  const server = createServer((req, res) => {
    handle(req, res).catch(error => {
      console.error(error)
      if (!res.headersSent) json(res, 500, { error: 'Could not read or save the recipe book.' })
      else res.end()
    })
  })
  server.on('close', () => store.close())
  return server
}
