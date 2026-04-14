/**
 * BGW DeFi Agent — Stellar + EVM dual-wallet model (AD-1)
 *
 * Wallet 1: Stellar — x402 payments (USDC on Stellar testnet)
 * Wallet 2: EVM — BGW execution (swap/bridge signing)
 * These two identities MUST NOT be mixed.
 *
 * Uses ClientPaymentAdapter abstraction (AD-2):
 * paymentAdapter.fetch() wraps x402HTTPClient for automatic 402→sign→settle→200.
 */

import { mnemonicToAccount, privateKeyToAccount } from 'viem/accounts'
import { createStellarClientAdapter } from './adapters/stellar-client'
import type { ClientPaymentAdapter } from '@bgw-demo/shared/types/payment'
import { GuardRailsEngine } from './guard-rails'

const SERVER = process.env.SERVER_URL || 'http://localhost:3001'

// --- Wallet 1: Stellar payer (x402 payments) ---
const STELLAR_AGENT_SECRET = process.env.STELLAR_AGENT_SECRET
if (!STELLAR_AGENT_SECRET) {
  throw new Error('STELLAR_AGENT_SECRET not set. See .env.example for required Stellar config.')
}

const paymentAdapter: ClientPaymentAdapter = createStellarClientAdapter({
  secret: STELLAR_AGENT_SECRET,
  rpcUrl: process.env.SOROBAN_RPC_URL,
})

console.log(`🔑 Stellar payer: ${paymentAdapter.getPayerIdentity()}`)

// --- Wallet 2: EVM executor (BGW operations) ---
let evmAddress: string | undefined
const mnemonic = process.env.MNEMONIC?.trim()
if (mnemonic) {
  const evmAccount = mnemonicToAccount(mnemonic)
  evmAddress = evmAccount.address
  console.log(`🔑 EVM executor: ${evmAddress} (from mnemonic)`)
} else {
  const pk = process.env.EVM_EXECUTOR_PRIVATE_KEY as `0x${string}` | undefined
  if (pk) {
    evmAddress = privateKeyToAccount(pk).address
    console.log(`🔑 EVM executor: ${evmAddress}`)
  } else {
    console.log(`⚠️  No MNEMONIC or EVM_EXECUTOR_PRIVATE_KEY — BGW execution disabled`)
  }
}

const guardRails = new GuardRailsEngine({
  dailyLimit: 50, perTxMax: 20, maxDeposit: 5,
  whitelistedServices: [], expiresAt: Date.now() + 86400000, frozen: false,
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

async function demoSwap() {
  logSection('Demo 1: Real Swap — Base USDC → USDT (x402 + BGW)')

  logStep('🆓', 'Step 1 — Free price query (no payment needed)')
  const priceRes = await fetch(`${SERVER}/api/free/token-price?chain=base`)
  const price = await priceRes.json()
  logStep('📊', `Price: ${price.symbol} = $${price.price}`)

  logStep('🛡️', 'Step 2 — Guard Rails check: $0.03')
  const check = guardRails.check(0.03, `${SERVER}/api/paid/swap`)
  if (!check.allowed) { logStep('❌', `Blocked: ${check.reason}`); return }
  logStep('✅', 'APPROVED')

  logStep('💰', 'Step 3 — Real swap: 0.1 USDC → USDT on Base (x402 payment → BGW execute)')
  const swapRes = await paymentAdapter.fetch(`${SERVER}/api/paid/swap`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fromChain: 'base',
      fromToken: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
      fromSymbol: 'USDC',
      toChain: 'base',
      toToken: '0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2',
      toSymbol: 'USDT',
      amount: '0.1',
      address: evmAddress,
      mode: 'execute',
    }),
  })

  const swapData = await swapRes.json()
  logStep('✅', `Swap result (status ${swapRes.status}):`)
  logResult(swapData)
  if ((swapData as any).txHash) {
    logStep('🔗', `BaseScan: https://basescan.org/tx/${(swapData as any).txHash}`)
  }
  guardRails.recordSpending(0.03, '/api/paid/swap')
  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

async function demoLimitOrder() {
  logSection('Demo 2: Limit Order (x402 charge per request)')

  logStep('🛡️', 'Guard Rails check: ~$0.03 (3 checks × $0.01)')
  const check = guardRails.check(0.03, `${SERVER}/api/paid/limit-order`)
  if (!check.allowed) { logStep('❌', `Blocked: ${check.reason}`); return }
  logStep('✅', 'APPROVED')
  logStep('📋', 'Target: ETH ≤ $2,800 → auto-buy')

  for (let i = 1; i <= 3; i++) {
    const start = performance.now()
    const res = await paymentAdapter.fetch(`${SERVER}/api/paid/limit-order`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chain: 'eth', targetPrice: 2800, direction: 'below' }),
    })
    const data = await res.json()
    const elapsed = Math.round(performance.now() - start)
    const status = (data as any).triggered ? '🎯 TRIGGERED' : '👀 monitoring'
    logStep('📡', `[${i}/3] ${status} | price: $${(data as any).currentPrice} | ${elapsed}ms`)
    guardRails.recordSpending(0.01, '/api/paid/limit-order')
  }
  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

async function demoBridge() {
  logSection('Demo 3: Real Cross-chain Bridge — Base USDC → BNB USDC (x402 + BGW)')

  logStep('🛡️', 'Guard Rails check: $0.08')
  const check = guardRails.check(0.08, `${SERVER}/api/paid/bridge`)
  if (!check.allowed) { logStep('❌', `Blocked: ${check.reason}`); return }
  logStep('✅', 'APPROVED')

  logStep('🌉', 'Real bridge: $10 USDC Base → BNB (x402 payment → BGW execute)...')
  const res = await paymentAdapter.fetch(`${SERVER}/api/paid/bridge`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fromChain: 'base',
      fromToken: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
      fromSymbol: 'USDC',
      toChain: 'bnb',
      toToken: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
      toSymbol: 'USDC',
      amount: '10',
      address: evmAddress,
      mode: 'execute',
    }),
  })
  const data = await res.json()
  logStep('✅', `Bridge result (status ${res.status}):`)
  logResult(data)
  if ((data as any).txHash) {
    logStep('🔗', `BaseScan: https://basescan.org/tx/${(data as any).txHash}`)
  }
  guardRails.recordSpending(0.08, '/api/paid/bridge')
  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

async function demoAnalytics() {
  logSection('Demo 4: Security Scan + Trade Signal')

  logStep('🛡️', 'Security Scan ($0.01)...')
  const scanRes = await paymentAdapter.fetch(`${SERVER}/api/paid/security-scan?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`)
  const scan = await scanRes.json()
  logStep('📊', `Risk Score: ${(scan as any).riskScore}/100 — ${(scan as any).riskLevel}`)
  guardRails.recordSpending(0.01, '/api/paid/security-scan')

  logStep('📈', 'Trade Signal ($0.02)...')
  const sigRes = await paymentAdapter.fetch(`${SERVER}/api/paid/trade-signal?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`)
  const sig = await sigRes.json()
  logStep('📊', `Signal: ${(sig as any).signal?.direction} (confidence: ${(sig as any).signal?.confidence})`)
  guardRails.recordSpending(0.02, '/api/paid/trade-signal')
  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

async function main() {
  console.log('\n🤖 BGW DeFi Agent — x402 + Stellar Dual Wallet\n')
  console.log(`  Server:         ${SERVER}`)
  console.log(`  Stellar payer:  ${paymentAdapter.getPayerIdentity()}`)
  console.log(`  EVM executor:   ${evmAddress || 'not set'}`)
  console.log(`  Guard Rails:    $${guardRails.getConfig().dailyLimit}/day limit`)

  const scenario = process.argv[2] || 'all'
  const isOnce = process.argv.includes('--once')
  const jsonOutIdx = process.argv.indexOf('--json-out')
  const jsonOutPath = jsonOutIdx >= 0 ? process.argv[jsonOutIdx + 1] : undefined

  try {
    if (isOnce) {
      logSection('Agent:once — Single Paid Flow (verify.sh L4)')
      const actionIdx = process.argv.indexOf('--action')
      const action = actionIdx >= 0 ? process.argv[actionIdx + 1] : 'security-scan'

      logStep('🛡️', `Guard Rails check for ${action}`)
      const amount = action === 'swap' ? 0.03 : action === 'bridge' ? 0.08 : action === 'alpha-scanner' ? 0.05 : action === 'trade-signal' ? 0.02 : 0.01
      const check = guardRails.check(amount, `${SERVER}/api/paid/${action}`)
      if (!check.allowed) { logStep('❌', `Blocked: ${check.reason}`); process.exit(1) }

      logStep('💰', `Calling /api/paid/${action}...`)
      const url = action === 'security-scan' || action === 'trade-signal' || action === 'alpha-scanner'
        ? `${SERVER}/api/paid/${action}?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`
        : `${SERVER}/api/paid/${action}`

      const method = action === 'security-scan' || action === 'trade-signal' || action === 'alpha-scanner' ? 'GET' : 'POST'
      const fetchOpts: RequestInit = { method }
      if (method === 'POST') {
        fetchOpts.headers = { 'Content-Type': 'application/json' }
        fetchOpts.body = JSON.stringify({ chain: 'eth', amount: '10' })
      }

      const res = await paymentAdapter.fetch(url, fetchOpts)
      const data = await res.json()
      logStep('✅', `Result (status ${res.status}):`)
      logResult(data)

      if (jsonOutPath) {
        let settlementTxHash = 'pending-verification'

        const rawHeader = res.headers.get('payment-response')
        if (rawHeader) {
          try {
            const decoded = rawHeader.startsWith('{') ? rawHeader : atob(rawHeader)
            const settlement = JSON.parse(decoded)
            const hash = settlement.transaction || settlement.txHash || settlement.transactionHash
            if (hash) settlementTxHash = hash
          } catch {}
        }

        const output = {
          settlementTxHash,
          rail: 'x402-stellar',
          explorerUrl: settlementTxHash !== 'pending-verification'
            ? `https://stellar.expert/explorer/testnet/tx/${settlementTxHash}`
            : `https://stellar.expert/explorer/testnet`,
          executionAddress: evmAddress || '0x0000000000000000000000000000000000000000',
          payerIdentity: paymentAdapter.getPayerIdentity(),
          amount,
          currency: 'USDC',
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
