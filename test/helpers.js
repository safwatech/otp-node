// Tiny HTTP-mock helper: spin up a localhost server, queue scripted responses
// per-method+path, capture every request. One server per test.

import http from 'node:http'
import { once } from 'node:events'

export async function startMockServer() {
  /** @type {Map<string, Array<{status: number, body: any, headers?: Record<string,string>}>>} */
  const queues = new Map()
  /** @type {Array<{ method: string, path: string, url: string, headers: any, body: string }>} */
  const calls = []

  const server = http.createServer((req, res) => {
    let chunks = []
    req.on('data', (c) => chunks.push(c))
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8')
      const url = new URL(req.url, 'http://localhost')
      const path = url.pathname
      calls.push({
        method: req.method,
        path,
        url: req.url,
        query: Object.fromEntries(url.searchParams),
        headers: req.headers,
        body,
      })
      const key = `${req.method} ${path}`
      const queue = queues.get(key)
      if (!queue || queue.length === 0) {
        res.writeHead(599, { 'Content-Type': 'application/json' })
        res.end(JSON.stringify({ detail: `unmocked ${key}` }))
        return
      }
      const next = queue.shift()
      res.writeHead(next.status, {
        'Content-Type': 'application/json',
        ...(next.headers || {}),
      })
      res.end(typeof next.body === 'string' ? next.body : JSON.stringify(next.body))
    })
  })
  server.listen(0)
  await once(server, 'listening')
  const { port } = server.address()

  return {
    baseUrl: `http://127.0.0.1:${port}`,
    calls,
    expect(method, path, responses) {
      const key = `${method} ${path}`
      const existing = queues.get(key) ?? []
      existing.push(...responses)
      queues.set(key, existing)
    },
    async close() {
      server.close()
      await once(server, 'close')
    },
  }
}

export const ok = (result) => ({ status: 200, body: { status: 'success', result } })
