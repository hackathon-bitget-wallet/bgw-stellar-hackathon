/**
 * x402 POC Server — Phase 5A blocker gate verification
 * Minimal Hono server with @x402/hono paymentMiddleware.
 */
import { Hono } from 'hono'
import { paymentMiddleware, x402ResourceServer } from '@x402/hono'
import { HTTPFacilitatorClient } from '@x402/core/server'
import { ExactStellarScheme } from '@x402/stellar/exact/server'
import type { RoutesConfig } from '@x402/hono'

const FACILITATOR_URL = process.env.X402_FACILITATOR_URL || 'http://127.0.0.1:8898'
const NETWORK = process.env.X402_NETWORK || 'stellar:testnet'
const PAY_TO = process.env.STELLAR_RECIPIENT
if (!PAY_TO) throw new Error('STELLAR_RECIPIENT required')

const facilitator = new HTTPFacilitatorClient({ url: FACILITATOR_URL })
const resourceServer = new x402ResourceServer(facilitator)
  .register(NETWORK, new ExactStellarScheme())

const routes: RoutesConfig = {
  'GET /poc-paid': {
    accepts: {
      scheme: 'exact',
      price: '$0.01',
      network: NETWORK,
      payTo: PAY_TO,
    },
    description: 'POC paid endpoint',
  },
}

const app = new Hono()
app.use(async (c, next) => {
  console.log(`[REQ] ${c.req.method} ${c.req.path}`)
  console.log(`  Headers: ${JSON.stringify(Object.fromEntries(c.req.raw.headers))}`)
  await next()
  console.log(`[RES] ${c.res.status}`)
})
app.use(paymentMiddleware(routes, resourceServer))

app.get('/health', (c) => c.json({ status: 'ok', protocol: 'x402', network: NETWORK }))

app.get('/poc-paid', (c) => {
  const paymentResponse = c.res.headers.get('PAYMENT-RESPONSE')
  return c.json({
    message: 'Payment received!',
    paymentResponse: paymentResponse ? JSON.parse(paymentResponse) : null,
  })
})

const port = 3099
const server = Bun.serve({
  port,
  hostname: '127.0.0.1',
  fetch: app.fetch,
})

console.log(`x402 POC Server: http://127.0.0.1:${port}`)
console.log(`  Health: GET http://127.0.0.1:${port}/health`)
console.log(`  Paid:   GET http://127.0.0.1:${port}/poc-paid`)
console.log(`  PayTo:  ${PAY_TO}`)
console.log(`  Network: ${NETWORK}`)
console.log(`  Facilitator: ${FACILITATOR_URL}`)
