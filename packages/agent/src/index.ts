/**
 * MPP Agent — Stellar + EVM dual-wallet model (AD-1)
 *
 * Wallet 1: Stellar — MPP 402 payments (USDC on Stellar testnet)
 * Wallet 2: EVM — BGW execution (swap/bridge signing)
 * These two identities MUST NOT be mixed.
 *
 * Uses ClientPaymentAdapter abstraction (AD-2):
 * - Tempo→Stellar: swap adapter implementation
 * - x402 fallback: swap adapter + thin assembly layer
 */

import { privateKeyToAccount } from 'viem/accounts'
import { Mppx } from '@stellar/mpp/charge/client'
import { Receipt } from 'mppx'
import { createStellarClientAdapter } from './adapters/stellar-client'
import type { ClientPaymentAdapter } from '@mpp-demo/shared/types/payment'
import { GuardRailsEngine } from './guard-rails'

const SERVER = process.env.SERVER_URL || 'http://localhost:3001'

// --- Wallet 1: Stellar payer (MPP 402 payments) ---
const STELLAR_AGENT_SECRET = process.env.STELLAR_AGENT_SECRET
if (!STELLAR_AGENT_SECRET) {
  throw new Error('STELLAR_AGENT_SECRET not set. See .env.example for required Stellar config.')
}

const paymentAdapter: ClientPaymentAdapter = createStellarClientAdapter({
  secret: STELLAR_AGENT_SECRET,
  rpcUrl: process.env.SOROBAN_RPC_URL,
})

const mppx = Mppx.create({
  methods: paymentAdapter.createMppxMethods(),
})

console.log(`🔑 Stellar payer: ${paymentAdapter.getPayerIdentity()}`)

// --- Wallet 2: EVM executor (BGW operations) ---
const EVM_EXECUTOR_PRIVATE_KEY = process.env.EVM_EXECUTOR_PRIVATE_KEY as `0x${string}` | undefined
let evmAddress: string | undefined
if (EVM_EXECUTOR_PRIVATE_KEY) {
  const evmExecutor = privateKeyToAccount(EVM_EXECUTOR_PRIVATE_KEY)
  evmAddress = evmExecutor.address
  console.log(`🔑 EVM executor: ${evmAddress}`)
} else {
  console.log(`⚠️  EVM_EXECUTOR_PRIVATE_KEY not set — BGW execution disabled`)
}

const guardRails = new GuardRailsEngine({
  dailyLimit: 50,
  perTxMax: 20,
  maxDeposit: 5,
  whitelistedServices: [],
  expiresAt: Date.now() + 86400000,
  frozen: false,
})

function logSection(title: string) {
  console.log(`\n${'═'.repeat(60)}`)
  console.log(`  ${title}`)
  console.log(`${'═'.repeat(60)}\n`)
}

function logStep(emoji: string, msg: string) {
  console.log(`  ${emoji} ${msg}`)
}

function logResult(data: any) {
  const str = JSON.stringify(data, null, 2)
  if (str.length > 600) {
    console.log(`  ${str.slice(0, 600)}...\n  (truncated)`)
  } else {
    console.log(`  ${str}`)
  }
}

// =============================================
// Demo 1: Paid Swap (Real MPP 402 → Stellar pay → BGW execute)
// =============================================
async function demoSwap() {
  logSection('Demo 1: Paid Swap (Stellar MPP 402 Flow)')

  logStep('🆓', 'Step 1 — Free price query (no payment needed)')
  const priceRes = await fetch(`${SERVER}/api/free/token-price?chain=bnb`)
  const price = await priceRes.json()
  logStep('📊', `Price: ${price.symbol} = $${price.price}`)

  logStep('🛡️', 'Step 2 — Guard Rails check: $0.03')
  const check = guardRails.check(0.03, `${SERVER}/api/paid/swap`)
  if (!check.allowed) { logStep('❌', `Blocked: ${check.reason}`); return }
  logStep('✅', 'APPROVED')

  logStep('💰', 'Step 3 — Calling paid swap (mppx auto-handles 402 → Stellar payment → retry)')
  const swapRes = await mppx.fetch(`${SERVER}/api/paid/swap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fromChain: 'bnb',
      fromToken: '0x55d398326f99059fF775485246999027B3197955',
      fromSymbol: 'USDT',
      toChain: 'bnb',
      toToken: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
      toSymbol: 'USDC',
      amount: '10',
      address: evmAddress,
    }),
  })

  const swapData = await swapRes.json()
  logStep('✅', `Swap result (status ${swapRes.status}):`)
  logResult(swapData)

  guardRails.recordSpending(0.03, '/api/paid/swap')
  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

// =============================================
// Demo 2: Limit Order (charge per request)
// =============================================
async function demoLimitOrder() {
  logSection('Demo 2: Limit Order (Stellar charge per request)')

  logStep('🛡️', 'Guard Rails check: ~$0.03 (3 checks × $0.01)')
  const check = guardRails.check(0.03, `${SERVER}/api/paid/limit-order`)
  if (!check.allowed) { logStep('❌', `Blocked: ${check.reason}`); return }
  logStep('✅', 'APPROVED')

  logStep('📋', 'Target: ETH ≤ $2,800 → auto-buy')

  for (let i = 1; i <= 3; i++) {
    const start = performance.now()
    const res = await mppx.fetch(`${SERVER}/api/paid/limit-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chain: 'eth', targetPrice: 2800, direction: 'below',
      }),
    })
    const data = await res.json()
    const elapsed = Math.round(performance.now() - start)
    const status = data.triggered ? '🎯 TRIGGERED' : '👀 monitoring'
    logStep('📡', `[${i}/3] ${status} | price: $${data.currentPrice} | ${elapsed}ms`)
    guardRails.recordSpending(0.01, '/api/paid/limit-order')
  }

  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

// =============================================
// Demo 3: Cross-chain Bridge
// =============================================
async function demoBridge() {
  logSection('Demo 3: Gasless Cross-chain Bridge (Stellar MPP $0.08)')

  logStep('🛡️', 'Guard Rails check: $0.08')
  const check = guardRails.check(0.08, `${SERVER}/api/paid/bridge`)
  if (!check.allowed) { logStep('❌', `Blocked: ${check.reason}`); return }
  logStep('✅', 'APPROVED')

  logStep('🌉', 'Bridging Base USDC → BNB USDT (gasless)...')
  const res = await mppx.fetch(`${SERVER}/api/paid/bridge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fromChain: 'base', toChain: 'bnb', amount: '10',
      address: evmAddress,
    }),
  })
  const data = await res.json()
  logStep('✅', `Bridge result (status ${res.status}):`)
  logResult(data)

  guardRails.recordSpending(0.08, '/api/paid/bridge')
  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

// =============================================
// Demo 4: Security + Trade Signal
// =============================================
async function demoAnalytics() {
  logSection('Demo 4: Security Scan + Trade Signal')

  logStep('🛡️', 'Security Scan ($0.01)...')
  const scanRes = await mppx.fetch(`${SERVER}/api/paid/security-scan?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`)
  const scan = await scanRes.json()
  logStep('📊', `Risk Score: ${scan.riskScore}/100 — ${scan.riskLevel}`)
  guardRails.recordSpending(0.01, '/api/paid/security-scan')

  logStep('📈', 'Trade Signal ($0.02)...')
  const sigRes = await mppx.fetch(`${SERVER}/api/paid/trade-signal?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`)
  const sig = await sigRes.json()
  logStep('📊', `Signal: ${sig.signal?.direction} (confidence: ${sig.signal?.confidence})`)
  guardRails.recordSpending(0.02, '/api/paid/trade-signal')

  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

// =============================================
// Main
// =============================================
async function main() {
  console.log('\n🤖 MPP Agent — Stellar + BGW Dual Wallet\n')
  console.log(`  Server:         ${SERVER}`)
  console.log(`  Stellar payer:  ${paymentAdapter.getPayerIdentity()}`)
  console.log(`  EVM executor:   ${evmAddress || 'not set'}`)
  console.log(`  Guard Rails:    $${guardRails.getConfig().dailyLimit}/day limit`)

  const scenario = process.argv[2] || 'all'

  // Support --once flag for verify.sh (A-3b)
  const isOnce = process.argv.includes('--once')
  const jsonOutIdx = process.argv.indexOf('--json-out')
  const jsonOutPath = jsonOutIdx >= 0 ? process.argv[jsonOutIdx + 1] : undefined

  try {
    if (isOnce) {
      // Single paid flow for verification
      logSection('Agent:once — Single Paid Flow (verify.sh L4)')
      const actionIdx = process.argv.indexOf('--action')
      const action = actionIdx >= 0 ? process.argv[actionIdx + 1] : 'security-scan'

      logStep('🛡️', `Guard Rails check for ${action}`)
      const amount = action === 'swap' ? 0.03 : action === 'bridge' ? 0.08 : 0.01
      const check = guardRails.check(amount, `${SERVER}/api/paid/${action}`)
      if (!check.allowed) {
        logStep('❌', `Blocked: ${check.reason}`)
        process.exit(1)
      }

      logStep('💰', `Calling /api/paid/${action}...`)
      const url = action === 'security-scan' || action === 'trade-signal'
        ? `${SERVER}/api/paid/${action}?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`
        : `${SERVER}/api/paid/${action}`

      const method = action === 'security-scan' || action === 'trade-signal' ? 'GET' : 'POST'
      const fetchOpts: RequestInit = { method }
      if (method === 'POST') {
        fetchOpts.headers = { 'Content-Type': 'application/json' }
        fetchOpts.body = JSON.stringify({ chain: 'eth', amount: '10' })
      }

      const res = await mppx.fetch(url, fetchOpts)
      const data = await res.json()
      logStep('✅', `Result (status ${res.status}):`)
      logResult(data)

      if (jsonOutPath) {
        let settlementTxHash = data.mpp?.settlementTxHash || 'pending-verification'
        const receiptHeader = res.headers.get('Payment-Receipt')
        if (receiptHeader) {
          try {
            const receipt = Receipt.deserialize(receiptHeader)
            if (receipt.reference) settlementTxHash = receipt.reference
          } catch {}
        }

        const output = {
          settlementTxHash,
          rail: 'stellar',
          explorerUrl: settlementTxHash !== 'pending-verification'
            ? `https://stellar.expert/explorer/testnet/tx/${settlementTxHash}`
            : `https://stellar.expert/explorer/testnet`,
          executionAddress: evmAddress || '0x0000000000000000000000000000000000000000',
          payerIdentity: paymentAdapter.getPayerIdentity(),
          amount,
          currency: 'XLM',
          action,
        }
        const { writeFileSync } = await import('fs')
        writeFileSync(jsonOutPath, JSON.stringify(output, null, 2))
        logStep('📄', `JSON output written to ${jsonOutPath}`)
      }

      process.exit(0)
    }

    switch (scenario) {
      case 'swap': await demoSwap(); break
      case 'limit-order': await demoLimitOrder(); break
      case 'bridge': await demoBridge(); break
      case 'analytics': await demoAnalytics(); break
      case 'all':
        await demoSwap()
        await demoLimitOrder()
        await demoBridge()
        await demoAnalytics()
        break
      default:
        console.log('Usage: bun run src/index.ts [swap|limit-order|bridge|analytics|all]')
        console.log('       bun run src/index.ts --once --action security-scan --json-out result.json')
        return
    }
  } catch (e: any) {
    console.error(`\n❌ Error: ${e.message}`)
    process.exit(1)
  }

  console.log(`\n${'═'.repeat(60)}`)
  console.log('  ✅ All demos complete!')
  console.log(`  💰 Total spent: $${guardRails.getTodaySpent().toFixed(4)}`)
  console.log(`${'═'.repeat(60)}\n`)
}

main().catch(console.error)
