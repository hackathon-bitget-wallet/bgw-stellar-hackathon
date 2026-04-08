/**
 * Local HTTP proxy for Soroban RPC.
 * Bypasses Bun's BoringSSL TLS verification issue with corporate proxy
 * by forwarding requests via child_process curl (which supports -k).
 */
const SOROBAN_TARGET = 'https://soroban-testnet.stellar.org'
const HORIZON_TARGET = 'https://horizon-testnet.stellar.org'

const server = Bun.serve({
  port: 8899,
  hostname: '127.0.0.1',
  async fetch(req) {
    const url = new URL(req.url)

    const isHorizon = url.pathname.startsWith('/horizon')
    const target = isHorizon ? HORIZON_TARGET : SOROBAN_TARGET
    const targetPath = isHorizon ? url.pathname.replace('/horizon', '') : url.pathname

    const targetUrl = `${target}${targetPath}${url.search}`
    const method = req.method
    const body = method === 'POST' ? await req.text() : undefined

    const contentType = req.headers.get('content-type') || 'application/json'
    const args = ['curl', '-sk', '-X', method, targetUrl, '-H', `Content-Type: ${contentType}`]
    if (body) args.push('-d', body)

    const proc = Bun.spawn(args, { stdout: 'pipe', stderr: 'pipe' })
    const output = await new Response(proc.stdout).text()
    await proc.exited

    return new Response(output, {
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    })
  },
})

console.log(`Soroban/Horizon proxy: http://127.0.0.1:${server.port}`)
console.log(`  Soroban RPC: POST http://127.0.0.1:${server.port}/`)
console.log(`  Horizon:     GET  http://127.0.0.1:${server.port}/horizon/...`)
