/**
 * Local HTTP proxy for x402 Facilitator.
 * Bypasses corporate TLS inspection by forwarding requests via curl -sk.
 * Separate from soroban-proxy.ts per PLAN-v17 §T-X0.
 */
const FACILITATOR_TARGET = 'https://www.x402.org/facilitator'

const server = Bun.serve({
  port: 8898,
  hostname: '127.0.0.1',
  async fetch(req) {
    const url = new URL(req.url)
    const targetUrl = `${FACILITATOR_TARGET}${url.pathname}${url.search}`
    const method = req.method
    const body = ['POST', 'PUT', 'PATCH'].includes(method) ? await req.text() : undefined

    const headers: string[] = []
    for (const [k, v] of req.headers.entries()) {
      if (['host', 'connection', 'content-length', 'accept-encoding'].includes(k.toLowerCase())) continue
      headers.push('-H', `${k}: ${v}`)
    }

    const args = ['curl', '-sk', '--compressed', '-X', method, targetUrl, ...headers]
    if (body) args.push('-d', body)

    const proc = Bun.spawn(args, { stdout: 'pipe', stderr: 'pipe' })
    const output = await new Response(proc.stdout).text()
    const exitCode = await proc.exited

    if (exitCode !== 0) {
      const stderr = await new Response(proc.stderr).text()
      return new Response(JSON.stringify({ error: 'proxy_failed', stderr }), {
        status: 502,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    return new Response(output, {
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': '*',
      },
    })
  },
})

console.log(`x402 Facilitator proxy: http://127.0.0.1:${server.port}`)
console.log(`  Target: ${FACILITATOR_TARGET}`)
console.log(`  Supported: GET http://127.0.0.1:${server.port}/supported`)
console.log(`  Verify:    POST http://127.0.0.1:${server.port}/verify`)
console.log(`  Settle:    POST http://127.0.0.1:${server.port}/settle`)
