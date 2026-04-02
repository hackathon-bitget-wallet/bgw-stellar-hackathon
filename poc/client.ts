/**
 * Phase 0B POC: Minimal client with @stellar/mpp charge
 *
 * Tests: Can stellar.charge() client auto-pay the server's 402 challenge?
 *
 * Run: STELLAR_AGENT_SECRET=S... bun run poc/client.ts
 */
import { Keypair } from '@stellar/stellar-sdk'
import { Mppx, stellar } from '@stellar/mpp/charge/client'

const STELLAR_AGENT_SECRET = process.env.STELLAR_AGENT_SECRET
if (!STELLAR_AGENT_SECRET) {
  throw new Error('STELLAR_AGENT_SECRET not set. Need a funded Stellar testnet secret key (S...)')
}

const keypair = Keypair.fromSecret(STELLAR_AGENT_SECRET)
console.log(`Agent payer: ${keypair.publicKey()}`)

const mppx = Mppx.create({
  methods: [
    stellar.charge({
      keypair,
    }),
  ],
})

const SERVER = process.env.SERVER_URL || 'http://127.0.0.1:3002'

async function main() {
  console.log('\n=== Phase 0B POC: Client → Server Paid Flow ===\n')

  // Step 1: Test health
  console.log('1. Testing health endpoint...')
  const healthRes = await fetch(`${SERVER}/health`)
  const health = await healthRes.json()
  console.log(`   Health: ${JSON.stringify(health)}`)

  // Step 2: Try paid endpoint (mppx auto-handles 402)
  console.log('\n2. Calling paid endpoint (mppx auto-handles 402 → pay → retry)...')
  const paidRes = await mppx.fetch(`${SERVER}/api/paid/test`)
  const paidData = await paidRes.json()
  console.log(`   Status: ${paidRes.status}`)
  console.log(`   Response: ${JSON.stringify(paidData, null, 2)}`)

  // Step 3: Check receipt header
  const receipt = paidRes.headers.get('payment-receipt')
  console.log(`\n3. Payment receipt header: ${receipt ? 'PRESENT' : 'MISSING'}`)
  if (receipt) {
    console.log(`   Receipt: ${receipt.slice(0, 80)}...`)
  }

  console.log('\n=== POC Result ===')
  if (paidRes.status === 200 && paidData.poc === true) {
    console.log('SUCCESS: @stellar/mpp + Hono paid flow works!')
    console.log('Phase 0B BLOCKER cleared.')
  } else {
    console.log(`FAIL: Unexpected status ${paidRes.status}`)
    console.log('Check the fallback decision tree (9.4).')
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(`\nPOC FAILED: ${e.message}`)
  console.error('Trigger 9.4 fallback decision tree.')
  process.exit(1)
})
