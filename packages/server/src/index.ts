// MPP Agent Server 入口
import { Hono } from 'hono'
import { cors } from 'hono/cors'
// serveStatic removed — using Bun.file() directly for Railway compatibility
import freeApi from './routes/free-api'
import paidApi from './routes/paid-api'
import dashboard from './routes/dashboard'
import demoApi from './routes/demo-api'
import walletApi from './routes/wallet-api'
import { store } from './store'
import { existsSync } from 'fs'
import { resolve } from 'path'

const app = new Hono()

app.use('*', cors({ origin: '*' }))

// API 路由
app.route('/', freeApi)
app.route('/', paidApi)
app.route('/', dashboard)
app.route('/', demoApi)
app.route('/', walletApi)

app.get('/health', (c) => c.json({
  status: 'ok',
  timestamp: Date.now(),
  version: '0.3.0-stellar',
  rail: 'stellar',
  network: process.env.STELLAR_NETWORK || 'testnet',
  recipient: process.env.STELLAR_RECIPIENT?.slice(0, 8) + '...',
  endpoints: {
    free: ['/api/free/token-price', '/api/free/token-info', '/api/free/search'],
    paid: ['/api/paid/swap', '/api/paid/bridge', '/api/paid/limit-order', '/api/paid/security-scan', '/api/paid/trade-signal', '/api/paid/alpha-scanner'],
    dashboard: ['/api/dashboard/spending', '/api/dashboard/revenue', '/api/dashboard/guard-rails', '/api/dashboard/approvals'],
  }
}))

// Dashboard 静态文件 — 尝试多个路径
const candidates = [
  resolve(import.meta.dir, '../../dashboard/dist'),
  resolve(process.cwd(), 'packages/dashboard/dist'),
  resolve(process.cwd(), '../dashboard/dist'),
  resolve(process.cwd(), 'dist'),
]
const dashboardDir = candidates.find(d => existsSync(d)) || candidates[0]
const hasDashboard = existsSync(dashboardDir)
console.log(`  📂 Dashboard search paths:`)
candidates.forEach(c => console.log(`     ${existsSync(c) ? '✅' : '❌'} ${c}`))
console.log(`  📂 Selected: ${dashboardDir} (${hasDashboard ? 'found' : 'missing'})`)
console.log(`  📂 CWD: ${process.cwd()}`)
console.log(`  📂 import.meta.dir: ${import.meta.dir}`)

if (hasDashboard) {
  const indexHtml = resolve(dashboardDir, 'index.html')
  console.log(`  📂 index.html exists: ${existsSync(indexHtml)}, size: ${existsSync(indexHtml) ? Bun.file(indexHtml).size : 0}`)

  // MIME type 映射
  const mimeTypes: Record<string, string> = {
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.html': 'text/html',
    '.json': 'application/json',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
  }
  const getMime = (p: string) => {
    const ext = p.slice(p.lastIndexOf('.'))
    return mimeTypes[ext] || 'application/octet-stream'
  }

  // 静态资源
  app.get('/assets/*', async (c) => {
    const assetPath = resolve(dashboardDir, c.req.path.slice(1))
    if (existsSync(assetPath)) {
      return new Response(Bun.file(assetPath), {
        headers: { 'Content-Type': getMime(assetPath) },
      })
    }
    return c.notFound()
  })

  // SPA fallback — 所有非 API/ws 请求返回 index.html
  app.get('*', async (c) => {
    const path = c.req.path
    if (path.startsWith('/api/') || path === '/health' || path === '/ws') {
      return c.notFound()
    }
    const filePath = resolve(dashboardDir, path.slice(1))
    if (path !== '/' && existsSync(filePath)) {
      return new Response(Bun.file(filePath))
    }
    return new Response(Bun.file(indexHtml), {
      headers: { 'Content-Type': 'text/html' },
    })
  })
}

const port = Number(process.env.PORT || 3001)
const host = process.env.HOST || '127.0.0.1'

const server = Bun.serve({
  port,
  hostname: host,
  fetch(req, server) {
    if (req.url.endsWith('/ws') || req.headers.get('upgrade') === 'websocket') {
      const success = server.upgrade(req)
      if (success) return undefined
    }
    return app.fetch(req, { ip: server.requestIP(req) })
  },
  websocket: {
    open(ws) { store.addWsClient(ws as any) },
    close(ws) { store.removeWsClient(ws as any) },
    message() {},
  },
})

console.log(`
  🚀 MPP Agent Server v0.3.0-stellar
  ─────────────────────────────────────
  🌐 Server:     http://${host}:${port}
  🆓 Free API:   http://localhost:${port}/api/free/token-price?chain=eth
  💰 Paid API:   http://localhost:${port}/api/paid/swap
  📊 Dashboard:  http://localhost:${port}/ ${hasDashboard ? '✅' : '❌ (run: cd packages/dashboard && bun run build)'}
  🔌 WebSocket:  ws://localhost:${port}/ws
  ❤️  Health:     http://localhost:${port}/health
`)
