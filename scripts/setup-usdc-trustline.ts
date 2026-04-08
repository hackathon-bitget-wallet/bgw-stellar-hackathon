/**
 * Create USDC trustline for Stellar testnet accounts.
 * USDC issuer on testnet: GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5
 * Run via: bun run scripts/setup-usdc-trustline.ts
 */
import {
  Keypair,
  TransactionBuilder,
  Networks,
  Operation,
  Asset,
  Account,
} from '@stellar/stellar-sdk'

const USDC_ISSUER = 'GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5'
const USDC = new Asset('USDC', USDC_ISSUER)
const HORIZON_URL = process.env.HORIZON_URL || 'http://127.0.0.1:8899/horizon'

async function addTrustline(secretKey: string, label: string) {
  const keypair = Keypair.fromSecret(secretKey)
  const pubKey = keypair.publicKey()
  console.log(`\n${label}: ${pubKey}`)

  const accountRes = await fetch(`${HORIZON_URL}/accounts/${pubKey}`)
  if (!accountRes.ok) {
    console.log(`  ❌ Account not found`)
    return false
  }
  const accountData = await accountRes.json() as any

  const hasUSDC = accountData.balances.some(
    (b: any) => b.asset_code === 'USDC' && b.asset_issuer === USDC_ISSUER
  )
  if (hasUSDC) {
    console.log(`  ✅ USDC trustline already exists`)
    return true
  }

  const account = new Account(pubKey, accountData.sequence)
  const tx = new TransactionBuilder(account, {
    fee: '100',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.changeTrust({ asset: USDC }))
    .setTimeout(30)
    .build()

  tx.sign(keypair)
  const xdr = tx.toXDR()

  const submitRes = await fetch(`${HORIZON_URL}/transactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `tx=${encodeURIComponent(xdr)}`,
  })
  const result = await submitRes.json() as any

  if (result.successful) {
    console.log(`  ✅ USDC trustline created (tx: ${result.hash})`)
    return true
  } else {
    console.log(`  ❌ Failed: ${JSON.stringify(result.extras?.result_codes || result.title)}`)
    return false
  }
}

async function main() {
  console.log('=== USDC Trustline Setup ===')
  console.log(`USDC Issuer: ${USDC_ISSUER}`)
  console.log(`Horizon: ${HORIZON_URL}`)

  const { STELLAR_SECRET, STELLAR_AGENT_SECRET } = process.env
  if (!STELLAR_SECRET || !STELLAR_AGENT_SECRET) {
    console.error('Missing STELLAR_SECRET or STELLAR_AGENT_SECRET in env')
    process.exit(1)
  }

  const r1 = await addTrustline(STELLAR_SECRET, 'Server (Recipient)')
  const r2 = await addTrustline(STELLAR_AGENT_SECRET, 'Agent (Payer)')

  console.log('\n=== Next Steps ===')
  if (r1 && r2) {
    console.log('Both trustlines ready. Fund USDC via Circle faucet:')
    console.log('  1. Visit https://faucet.circle.com/')
    console.log('  2. Select "Stellar Testnet"')
    console.log('  3. Paste each public key to receive 10 USDC')
  }
}

main().catch(e => { console.error(e); process.exit(1) })
