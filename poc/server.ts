/**
 * Phase 0B POC: Minimal Hono server with @stellar/mpp charge
 *
 * Tests: Can stellar.charge() method work with Hono via the mppx/server
 * Request→Response pattern?
 *
 * Run: bun run poc/server.ts
 */
import { Hono } from 'hono'
import { Mppx, stellar } from '@stellar/mpp/charge/server'
import { USDC_SAC_TESTNET } from '@stellar/mpp'

const STELLAR_RECIPIENT = process.env.STELLAR_RECIPIENT
if (!STELLAR_RECIPIENT) {
  throw new Error('STELLAR_RECIPIENT not set. Create a .env with your Stellar public key (G...)')
}

const MPP_SECRET_KEY = process.env.MPP_SECRET_KEY
if (!MPP_SECRET_KEY) {
  throw new Error('MPP_SECRET_KEY not set.')
}

const mppx = Mppx.create({
  secretKey: MPP_SECRET_KEY,
  methods: [
    stellar.charge({
      recipient: STELLAR_RECIPIENT,
      currency: USDC_SAC_TESTNET,
      network: 'testnet',
    }),
  ],
})

const app = new Hono()

app.get('/health', (c) => c.json({ status: 'ok', poc: true }))

app.get('/api/paid/test', async (c) => {
  const chargeHandler = mppx.charge({
    amount: '0.01',
    description: 'POC test endpoint',
  })

  const result = await chargeHandler(c.req.raw)

  if (result.status === 402) {
    return result.challenge
  }

  return result.withReceipt(
    Response.json({
      message: 'Payment successful!',
      poc: true,
      rail: 'stellar',
    })
  )
})

const port = 3002
const server = Bun.serve({
  port,
  hostname: '127.0.0.1',
  fetch: app.fetch,
})

console.log(`
  POC Server running on http://127.0.0.1:${port}
  Test: curl http://127.0.0.1:${port}/api/paid/test
  Expected: 402 with WWW-Authenticate header containing stellar challenge
`)
