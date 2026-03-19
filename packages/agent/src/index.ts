/**
 * MPP Agent Demo — 使用真正的 mppx SDK
 * 
 * Agent 使用 mppx/client 自动处理 402 支付流程:
 * 1. fetch() 遇到 402 → mppx 自动读取 challenge
 * 2. 用 Tempo 钱包签名支付
 * 3. 带 credential 重新请求 → 获取结果
 */

import { privateKeyToAccount } from 'viem/accounts'
import { Mppx, tempo } from 'mppx/client'
import { GuardRailsEngine } from './guard-rails'

const SERVER = process.env.SERVER_URL || 'http://localhost:3001'

// Agent 的 Tempo 钱包 — 用于支付 MPP 费用
const AGENT_PRIVATE_KEY = process.env.AGENT_PRIVATE_KEY as `0x${string}`
if (!AGENT_PRIVATE_KEY) throw new Error('AGENT_PRIVATE_KEY not set. Create a .env file from .env.example.')
const account = privateKeyToAccount(AGENT_PRIVATE_KEY)

// 初始化 mppx — polyfill global fetch
const mppx = Mppx.create({
  methods: [tempo({ account, deposit: '0.5', maxDeposit: '2' })],
})

console.log(`🔑 Agent wallet: ${account.address}`)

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
// Demo 1: Paid Swap (真实 MPP 402 → 付款 → 执行)
// =============================================
async function demoSwap() {
  logSection('Demo 1: Paid Swap (Real MPP 402 Flow)')
  
  // Step 1: Free price check
  logStep('🆓', 'Step 1 — Free price query (no payment needed)')
  const priceRes = await fetch(`${SERVER}/api/free/token-price?chain=bnb`)
  const price = await priceRes.json()
  logStep('📊', `Price: ${price.symbol} = $${price.price}`)

  // Step 2: Guard Rails
  logStep('🛡️', 'Step 2 — Guard Rails check: $0.03')
  const check = guardRails.check(0.03, `${SERVER}/api/paid/swap`)
  if (!check.allowed) { logStep('❌', `Blocked: ${check.reason}`); return }
  logStep('✅', 'APPROVED')

  // Step 3: Call paid endpoint — mppx auto-handles 402
  logStep('💰', 'Step 3 — Calling paid swap (mppx auto-handles 402 → payment → retry)')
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
      address: account.address,
    }),
  })
  
  const swapData = await swapRes.json()
  logStep('✅', `Swap result (status ${swapRes.status}):`)
  logResult(swapData)

  guardRails.recordSpending(0.03, '/api/paid/swap')
  logStep('📊', `Today spent: $${guardRails.getTodaySpent().toFixed(4)}`)
}

// =============================================
// Demo 2: Limit Order Session
// =============================================
async function demoLimitOrder() {
  logSection('Demo 2: Limit Order (MPP Session)')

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
  logSection('Demo 3: Gasless Cross-chain Bridge (MPP $0.08)')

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
      address: account.address,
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

  // Security scan
  logStep('🛡️', 'Security Scan ($0.01)...')
  const scanRes = await mppx.fetch(`${SERVER}/api/paid/security-scan?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`)
  const scan = await scanRes.json()
  logStep('📊', `Risk Score: ${scan.riskScore}/100 — ${scan.riskLevel}`)
  guardRails.recordSpending(0.01, '/api/paid/security-scan')

  // Trade signal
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
  console.log('\n🤖 MPP Agent Demo — Real mppx SDK + BGW + Tempo\n')
  console.log(`  Server: ${SERVER}`)
  console.log(`  Wallet: ${account.address}`)
  console.log(`  Guard Rails: $${guardRails.getConfig().dailyLimit}/day limit`)
  
  const scenario = process.argv[2] || 'all'

  try {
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
