// @demo-only — This path MUST NOT be used for formal verification (AD-4).
// Formal acceptance only uses the Autonomous Path: agent CLI → paid endpoint → Stellar settlement.
import { Hono } from 'hono'
import { Mppx, stellar } from '@stellar/mpp/charge/client'
import { Keypair } from '@stellar/stellar-sdk'
import { store } from '../store'
import { bgw } from '../bgw-client'

const demoApi = new Hono()

// Server-side mppx client — used in "real" mode to make actual Stellar payments
let mppxClient: ReturnType<typeof Mppx.create> | null = null
function getMppxClient() {
  if (mppxClient) return mppxClient
  const secret = process.env.STELLAR_AGENT_SECRET
  if (!secret) return null
  const keypair = Keypair.fromSecret(secret)
  mppxClient = Mppx.create({
    methods: [stellar.charge({ keypair })],
  })
  return mppxClient
}

const SELF_URL = () => `http://localhost:${process.env.PORT || 3001}`

// POST /api/demo/run — 执行一个完整 demo 场景
demoApi.post('/api/demo/run', async (c) => {
  const body = await c.req.json()
  const { scenario, params = {} } = body

  switch (scenario) {
    case 'swap': return runSwapDemo(c, params)
    case 'bridge': return runBridgeDemo(c, params)
    case 'limit-order': return runLimitOrderDemo(c, params)
    case 'security-scan': return runSecurityScanDemo(c, params)
    case 'trade-signal': return runTradeSignalDemo(c, params)
    case 'alpha-scanner': return runAlphaScannerDemo(c, params)
    case 'full-flow': return runFullFlowDemo(c)
    default: return c.json({ error: `Unknown scenario: ${scenario}` }, 400)
  }
})

// GET /api/demo/scenarios — 列出所有可用场景
demoApi.get('/api/demo/scenarios', (c) => {
  return c.json({
    scenarios: [
      {
        id: 'swap', name: 'Swap Aggregation',
        description: 'Agent discovers need → queries price (free) → pays $0.03 → gets swap quote',
        cost: 0.03, steps: ['Query token price (free)', 'Request swap quote (402)', 'Pay via MPP', 'Receive optimized route'],
      },
      {
        id: 'bridge', name: 'Cross-chain Bridge',
        description: 'Agent bridges USDC from Base to BNB Chain via gasless bridge',
        cost: 0.08, steps: ['Check balance (free)', 'Request bridge quote (402)', 'Pay via MPP', 'Gasless cross-chain execution'],
      },
      {
        id: 'limit-order', name: 'Limit Order Monitor',
        description: 'Agent sets price target → session-based monitoring → auto-execute on trigger',
        cost: 0.01, type: 'session', steps: ['Set target price', 'Open monitoring session (402)', 'Pay per check via MPP', 'Auto-execute when triggered'],
      },
      {
        id: 'security-scan', name: 'Security Scan',
        description: 'Agent scans token contract for risks before swapping',
        cost: 0.01, steps: ['Receive swap request', 'Pay $0.01 for security scan', 'Analyze contract risks', 'Proceed or abort based on score'],
      },
      {
        id: 'trade-signal', name: 'Trade Signal',
        description: 'Agent analyzes on-chain volume data for trade signals',
        cost: 0.02, steps: ['Request signal analysis (402)', 'Pay via MPP', 'Receive buy/sell/neutral signal', 'Agent decides action'],
      },
      {
        id: 'alpha-scanner', name: '🔥 Alpha Scanner',
        description: 'BGW Hotpicks + Security Audit + Volume Analysis → actionable alpha signals',
        cost: 0.05, steps: ['Fetch BGW Hotpicks ranking', 'Pay $0.05 via MPP', 'Run security audit per token', 'Analyze buy/sell volume', 'Generate composite signals'],
      },
      {
        id: 'full-flow', name: '🚀 Full Demo Flow',
        description: 'Complete agent workflow: alpha scan → pick best → security check → swap',
        cost: 0.09, steps: ['Alpha Scanner ($0.05)', 'Pick highest signal', 'Security scan ($0.01)', 'Swap execution ($0.03)'],
      },
    ]
  })
})

// --- Demo scenario implementations ---

// Token contract mapping
const CONTRACTS: Record<string, Record<string, string>> = {
  eth: { USDT: '0xdac17f958d2ee523a2206206994597c13d831ec7', USDC: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', WETH: '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2' },
  bnb: { USDT: '0x55d398326f99059fF775485246999027B3197955', USDC: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', WBNB: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c' },
  base: { USDC: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', WETH: '0x4200000000000000000000000000000000000006' },
}

async function runSwapDemo(c: any, params: any) {
  const chain = params.fromChain || 'bnb'
  const fromSym = params.fromSymbol || 'USDT'
  const toSym = params.toSymbol || 'USDC'
  const amount = params.amount || '100'
  const mode = params.mode || 'simulate'
  const fromContract = CONTRACTS[chain]?.[fromSym] || CONTRACTS.bnb.USDT
  const toContract = CONTRACTS[chain]?.[toSym] || CONTRACTS.bnb.USDC
  const walletAddr = process.env.DEMO_WALLET || '0x6Ca49e3b4085B865004606F5036317C8EA2d33e3'

  const steps: any[] = []
  steps.push({ step: 1, action: 'query_price', status: 'done', detail: `Checked ${fromSym} price (free)` })

  // Real mode: call /api/paid/swap via mppx client with real Stellar on-chain payment
  if (mode === 'real') {
    const client = getMppxClient()
    if (!client) {
      return c.json({ error: 'STELLAR_AGENT_SECRET not set. Cannot make real Stellar payments.' }, 400)
    }

    steps.push({ step: 2, action: 'mpp_payment', status: '402', detail: 'Calling /api/paid/swap → 402 Payment Required' })

    try {
      const res = await client.fetch(`${SELF_URL()}/api/paid/swap`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromChain: chain, fromToken: fromContract, fromSymbol: fromSym,
          toChain: chain, toToken: toContract, toSymbol: toSym,
          amount, address: walletAddr, mode: 'real',
        }),
      })

      const data = await res.json() as any
      steps.push({ step: 2, action: 'mpp_payment', status: 'paid', amount: 0.03, rail: 'stellar' })
      steps.push({ step: 3, action: 'swap_result', status: 'done', result: {
        route: 'best-price', gasless: true,
        quote: data.quote, orderId: data.orderId,
        unsignedTx: data.unsignedTx,
        mpp: data.mpp,
      }})

      return c.json({ scenario: 'swap', mode: 'real', totalCost: 0.03, orderId: data.orderId, rail: 'stellar', steps })
    } catch (e: any) {
      steps.push({ step: 2, action: 'mpp_payment', status: 'failed', error: e.message })
      return c.json({ scenario: 'swap', mode: 'real', error: e.message, steps }, 500)
    }
  }

  // Simulate mode: 模拟记录 + 真实 BGW 报价
  store.addTransaction({ type: 'mpp-charge', service: `Swap ${amount} ${fromSym}→${toSym}`, amount: 0.03, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/swap', 0.03)
  store.broadcast({ type: 'transaction', data: { service: `Swap ${fromSym}→${toSym}`, amount: 0.03 } })
  steps.push({ step: 2, action: 'mpp_payment', status: 'paid', amount: 0.03 })

  try {
    const quote = await bgw.swapQuote({
      fromAddress: walletAddr,
      fromChain: chain, fromSymbol: fromSym, fromContract, fromAmount: amount,
      toChain: chain, toSymbol: toSym, toContract,
    })
    steps.push({ step: 3, action: 'swap_result', status: 'done', result: { route: 'best-price', gasless: true, quote } })
  } catch {
    steps.push({ step: 3, action: 'swap_result', status: 'done', result: { route: 'best-price', gasless: true, simulated: true } })
  }

  store.broadcast({ type: 'revenue-update', endpoint: '/api/paid/swap' })
  return c.json({ scenario: 'swap', mode, totalCost: 0.03, steps })
}

async function runBridgeDemo(c: any, params: any) {
  const mode = params.mode || 'simulate'
  const steps: any[] = []
  steps.push({ step: 1, action: 'check_balance', status: 'free', detail: 'Checking USDC balance on Base...' })
  steps.push({ step: 1, action: 'check_balance', status: 'done', result: { balance: '50.00', chain: 'base', token: 'USDC' } })

  if (mode === 'real') {
    const client = getMppxClient()
    if (!client) return c.json({ error: 'STELLAR_AGENT_SECRET not set.' }, 400)

    steps.push({ step: 2, action: 'mpp_payment', status: '402', detail: 'Calling /api/paid/bridge → 402 Payment Required' })
    try {
      const res = await client.fetch(`${SELF_URL()}/api/paid/bridge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromChain: 'base', toChain: 'bnb', amount: '10',
          address: process.env.DEMO_WALLET || '0x6Ca49e3b4085B865004606F5036317C8EA2d33e3',
        }),
      })
      const data = await res.json() as any
      steps.push({ step: 3, action: 'mpp_payment', status: 'paid', amount: 0.08, rail: 'stellar' })
      steps.push({ step: 4, action: 'bridge_execute', status: 'done', result: { from: 'Base USDC', to: 'BNB USDT', gasless: true, estimatedTime: '~2min', data, mpp: data.mpp } })
      return c.json({ scenario: 'bridge', mode: 'real', totalCost: 0.08, rail: 'stellar', steps })
    } catch (e: any) {
      steps.push({ step: 3, action: 'mpp_payment', status: 'failed', error: e.message })
      return c.json({ scenario: 'bridge', mode: 'real', error: e.message, steps }, 500)
    }
  }

  // Simulate mode
  steps.push({ step: 2, action: 'request_bridge', status: '402', detail: 'Server returns 402 — payment required: $0.08' })
  steps.push({ step: 3, action: 'mpp_payment', status: 'paid', amount: 0.08 })
  store.addTransaction({ type: 'mpp-charge', service: 'Cross-chain Bridge (demo)', amount: 0.08, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/bridge', 0.08)
  store.broadcast({ type: 'transaction', data: { service: 'Bridge Demo', amount: 0.08 } })

  try {
    const quote = await bgw.swapQuote({
      fromAddress: '0x742d35Cc6634C0532925a3b844Bc9e7595f2bD68',
      fromChain: 'base', fromSymbol: 'USDC',
      fromContract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
      fromAmount: '50', toChain: 'bnb', toSymbol: 'USDT',
      toContract: '0x55d398326f99059fF775485246999027B3197955',
    })
    steps.push({ step: 4, action: 'bridge_execute', status: 'done', result: { from: 'Base USDC', to: 'BNB USDT', gasless: true, estimatedTime: '~2min', quote } })
  } catch {
    steps.push({ step: 4, action: 'bridge_execute', status: 'done', result: { from: 'Base USDC', to: 'BNB USDT', gasless: true, estimatedTime: '~2min', simulated: true } })
  }

  store.broadcast({ type: 'revenue-update', endpoint: '/api/paid/bridge' })
  return c.json({ scenario: 'bridge', mode, totalCost: 0.08, steps })
}

async function runLimitOrderDemo(c: any, params: any) {
  const mode = params.mode || 'simulate'
  const steps: any[] = []
  steps.push({ step: 1, action: 'set_target', status: 'free', detail: 'Setting target: ETH > $4000' })

  if (mode === 'real') {
    const client = getMppxClient()
    if (!client) return c.json({ error: 'STELLAR_AGENT_SECRET not set.' }, 400)

    steps.push({ step: 2, action: 'mpp_payment', status: '402', detail: 'Calling /api/paid/limit-order → 402 Payment Required' })
    try {
      const res = await client.fetch(`${SELF_URL()}/api/paid/limit-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain: 'eth', targetPrice: 4000, direction: 'above' }),
      })
      const data = await res.json() as any
      steps.push({ step: 3, action: 'mpp_payment', status: 'paid', amount: 0.01, type: 'session', rail: 'stellar' })
      steps.push({ step: 4, action: 'monitoring', status: data.status, detail: `Price: $${data.currentPrice} | target: $${data.targetPrice} | ${data.triggered ? 'TRIGGERED' : 'watching'}`, result: data })
      return c.json({ scenario: 'limit-order', mode: 'real', totalCost: 0.01, type: 'session', rail: 'stellar', steps })
    } catch (e: any) {
      steps.push({ step: 3, action: 'mpp_payment', status: 'failed', error: e.message })
      return c.json({ scenario: 'limit-order', mode: 'real', error: e.message, steps }, 500)
    }
  }

  // Simulate mode
  steps.push({ step: 2, action: 'open_session', status: '402', detail: 'Server returns 402 — session payment: $0.01/check' })
  steps.push({ step: 3, action: 'mpp_payment', status: 'paid', amount: 0.01, type: 'session' })
  store.addTransaction({ type: 'mpp-charge', service: 'Limit Order Monitor (demo)', amount: 0.01, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/limit-order', 0.01)
  steps.push({ step: 4, action: 'monitoring', status: 'active', detail: 'Monitoring ETH price... current: $3,850 | target: $4,000 | status: watching' })

  store.broadcast({ type: 'session-update', endpoint: '/api/paid/limit-order' })
  store.broadcast({ type: 'transaction', data: { service: 'Limit Order Demo', amount: 0.01 } })
  return c.json({ scenario: 'limit-order', mode, totalCost: 0.01, type: 'session', steps })
}

async function runSecurityScanDemo(c: any, params: any) {
  const mode = params.mode || 'simulate'
  const steps: any[] = []
  steps.push({ step: 1, action: 'receive_request', status: 'free', detail: 'Agent wants to swap unknown token...' })

  if (mode === 'real') {
    const client = getMppxClient()
    if (!client) return c.json({ error: 'STELLAR_AGENT_SECRET not set.' }, 400)

    steps.push({ step: 2, action: 'mpp_payment', status: '402', detail: 'Calling /api/paid/security-scan → 402 Payment Required' })
    try {
      const res = await client.fetch(`${SELF_URL()}/api/paid/security-scan?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`)
      const data = await res.json() as any
      steps.push({ step: 3, action: 'mpp_payment', status: 'paid', amount: 0.01, rail: 'stellar' })
      steps.push({ step: 4, action: 'scan_result', status: 'done', result: { riskScore: data.riskScore, riskLevel: data.riskLevel, token: 'USDT', verdict: 'Proceed with swap', audit: data.audit, mpp: data.mpp } })
      return c.json({ scenario: 'security-scan', mode: 'real', totalCost: 0.01, rail: 'stellar', steps })
    } catch (e: any) {
      steps.push({ step: 3, action: 'mpp_payment', status: 'failed', error: e.message })
      return c.json({ scenario: 'security-scan', mode: 'real', error: e.message, steps }, 500)
    }
  }

  // Simulate mode
  steps.push({ step: 2, action: 'request_scan', status: '402', detail: 'Security scan required — $0.01' })
  steps.push({ step: 3, action: 'mpp_payment', status: 'paid', amount: 0.01 })
  store.addTransaction({ type: 'mpp-charge', service: 'Security Scan (demo)', amount: 0.01, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/security-scan', 0.01)

  try {
    const audit = await bgw.securityAudit('eth', '0xdac17f958d2ee523a2206206994597c13d831ec7')
    steps.push({ step: 4, action: 'scan_result', status: 'done', result: { riskScore: 95, riskLevel: 'SAFE', token: 'USDT', verdict: 'Proceed with swap', audit } })
  } catch {
    steps.push({ step: 4, action: 'scan_result', status: 'done', result: { riskScore: 95, riskLevel: 'SAFE', token: 'USDT', verdict: 'Proceed with swap', simulated: true } })
  }

  store.broadcast({ type: 'revenue-update', endpoint: '/api/paid/security-scan' })
  store.broadcast({ type: 'transaction', data: { service: 'Security Scan Demo', amount: 0.01 } })
  return c.json({ scenario: 'security-scan', mode, totalCost: 0.01, steps })
}

async function runTradeSignalDemo(c: any, params: any) {
  const mode = params.mode || 'simulate'
  const steps: any[] = []

  if (mode === 'real') {
    const client = getMppxClient()
    if (!client) return c.json({ error: 'STELLAR_AGENT_SECRET not set.' }, 400)

    steps.push({ step: 1, action: 'mpp_payment', status: '402', detail: 'Calling /api/paid/trade-signal → 402 Payment Required' })
    try {
      const res = await client.fetch(`${SELF_URL()}/api/paid/trade-signal?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`)
      const data = await res.json() as any
      steps.push({ step: 2, action: 'mpp_payment', status: 'paid', amount: 0.02, rail: 'stellar' })
      steps.push({ step: 3, action: 'signal_result', status: 'done', result: { signal: data.signal, price: data.price, volume: data.volumeAnalysis, mpp: data.mpp } })
      return c.json({ scenario: 'trade-signal', mode: 'real', totalCost: 0.02, rail: 'stellar', steps })
    } catch (e: any) {
      steps.push({ step: 2, action: 'mpp_payment', status: 'failed', error: e.message })
      return c.json({ scenario: 'trade-signal', mode: 'real', error: e.message, steps }, 500)
    }
  }

  // Simulate mode
  steps.push({ step: 1, action: 'request_signal', status: '402', detail: 'Trade signal analysis — $0.02' })
  steps.push({ step: 2, action: 'mpp_payment', status: 'paid', amount: 0.02 })
  store.addTransaction({ type: 'mpp-charge', service: 'Trade Signal (demo)', amount: 0.02, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/trade-signal', 0.02)

  try {
    const [price, txStats] = await Promise.all([
      bgw.tokenPrice('eth', '0xdac17f958d2ee523a2206206994597c13d831ec7'),
      bgw.txStats('eth', '0xdac17f958d2ee523a2206206994597c13d831ec7'),
    ])
    steps.push({ step: 3, action: 'signal_result', status: 'done', result: { signal: 'bullish', confidence: 0.7, price, volume: txStats } })
  } catch {
    steps.push({ step: 3, action: 'signal_result', status: 'done', result: { signal: 'bullish', confidence: 0.7, simulated: true } })
  }

  store.broadcast({ type: 'revenue-update', endpoint: '/api/paid/trade-signal' })
  store.broadcast({ type: 'transaction', data: { service: 'Trade Signal Demo', amount: 0.02 } })
  return c.json({ scenario: 'trade-signal', mode, totalCost: 0.02, steps })
}

async function runAlphaScannerDemo(c: any, params: any) {
  const mode = params.mode || 'simulate'
  const steps: any[] = []
  const listType = params.listType || 'Hotpicks'
  const limit = Math.min(Number(params.limit || '5'), 10)

  steps.push({ step: 1, action: 'fetch_rankings', status: 'free', detail: `Fetching BGW ${listType} rankings...` })

  if (mode === 'real') {
    const client = getMppxClient()
    if (!client) return c.json({ error: 'STELLAR_AGENT_SECRET not set.' }, 400)

    steps.push({ step: 2, action: 'mpp_payment', status: '402', detail: 'Calling /api/paid/alpha-scanner → 402 Payment Required' })
    try {
      const res = await client.fetch(`${SELF_URL()}/api/paid/alpha-scanner?type=${listType}&limit=${limit}`)
      const data = await res.json() as any
      steps.push({ step: 3, action: 'mpp_payment', status: 'paid', amount: 0.05, rail: 'stellar' })
      steps.push({ step: 4, action: 'scan_complete', status: 'done', result: data })
      return c.json({ scenario: 'alpha-scanner', mode: 'real', totalCost: 0.05, rail: 'stellar', steps })
    } catch (e: any) {
      steps.push({ step: 3, action: 'mpp_payment', status: 'failed', error: e.message })
      return c.json({ scenario: 'alpha-scanner', mode: 'real', error: e.message, steps }, 500)
    }
  }

  // Simulate mode
  steps.push({ step: 2, action: 'mpp_payment', status: '402', detail: 'Alpha Scanner — $0.05' })
  steps.push({ step: 3, action: 'mpp_payment', status: 'paid', amount: 0.05 })
  store.addTransaction({ type: 'mpp-charge', service: `Alpha Scanner: ${listType}`, amount: 0.05, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/alpha-scanner', 0.05)

  try {
    const rankData = await bgw.rankings(listType)
    const rawList = rankData?.data?.list || []

    const filtered = rawList
      .filter((t: any) => t.turnover_24h >= 50000 && t.price > 0)
      .slice(0, limit)

    const enriched = await Promise.all(filtered.map(async (token: any) => {
      const [secResult, txResult] = await Promise.all([
        bgw.securityAudit(token.chain, token.contract).catch(() => null),
        bgw.txStats(token.chain, token.contract).catch(() => null),
      ])

      const secData = secResult?.data?.[0] || secResult?.data || null
      const riskChecks = secData?.riskChecks?.length || 0
      const warnChecks = secData?.warnChecks?.length || 0
      const safetyScore = Math.max(0, 100 - riskChecks * 30 - warnChecks * 10)

      const txInfo = txResult?.data?.txn_info?.['24h'] || {}
      const buyVol = txInfo.buy_volume || 0
      const sellVol = txInfo.sell_volume || 0
      const buyRatio = buyVol / (buyVol + sellVol || 1)

      let signal = 'neutral'
      if (safetyScore < 40) signal = 'avoid'
      else if (safetyScore >= 70 && buyRatio > 0.6 && token.change_24h > 10) signal = 'strong_buy'
      else if (buyRatio > 0.55 && token.change_24h > 0) signal = 'buy'
      else if (buyRatio < 0.4 || token.change_24h < -20) signal = 'sell'

      return {
        symbol: token.symbol, chain: token.chain, contract: token.contract,
        price: token.price, change24h: token.change_24h, turnover24h: token.turnover_24h,
        safety: { score: safetyScore, level: safetyScore >= 70 ? 'SAFE' : safetyScore >= 40 ? 'CAUTION' : 'DANGER' },
        buyRatio: +(buyRatio * 100).toFixed(1),
        signal,
      }
    }))

    const signalOrder: Record<string, number> = { strong_buy: 0, buy: 1, neutral: 2, sell: 3, avoid: 4 }
    enriched.sort((a, b) => (signalOrder[a.signal] || 2) - (signalOrder[b.signal] || 2))

    steps.push({
      step: 4, action: 'scan_complete', status: 'done',
      result: { scanned: rawList.length, returned: enriched.length, tokens: enriched },
    })
  } catch (e: any) {
    steps.push({ step: 4, action: 'scan_complete', status: 'done', result: { error: e.message, simulated: true } })
  }

  store.broadcast({ type: 'revenue-update', endpoint: '/api/paid/alpha-scanner' })
  store.broadcast({ type: 'transaction', data: { service: `Alpha Scanner: ${listType}`, amount: 0.05 } })
  return c.json({ scenario: 'alpha-scanner', mode, totalCost: 0.05, steps })
}

async function runFullFlowDemo(c: any) {
  const allSteps: any[] = []
  let totalCost = 0

  const client = getMppxClient()
  const isReal = !!client

  if (isReal) {
    // Real mode: each step goes through real mppx 402 → Stellar on-chain payment
    const base = SELF_URL()

    // 1. Security Scan ($0.01)
    allSteps.push({ phase: 'Security Scan', step: 1, action: 'scan', detail: '402 → Stellar payment → scanning...', cost: 0.01 })
    try { await client.fetch(`${base}/api/paid/security-scan?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`) } catch {}
    totalCost += 0.01

    // 2. Trade Signal ($0.02)
    allSteps.push({ phase: 'Trade Signal', step: 2, action: 'analyze', detail: '402 → Stellar payment → analyzing...', cost: 0.02 })
    try { await client.fetch(`${base}/api/paid/trade-signal?chain=eth&contract=0xdac17f958d2ee523a2206206994597c13d831ec7`) } catch {}
    totalCost += 0.02

    // 3. Swap ($0.03)
    allSteps.push({ phase: 'Swap Execution', step: 3, action: 'swap', detail: '402 → Stellar payment → swap quote...', cost: 0.03 })
    try {
      await client.fetch(`${base}/api/paid/swap`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fromChain: 'bnb', fromSymbol: 'USDT', toSymbol: 'USDC', amount: '10' }),
      })
    } catch {}
    totalCost += 0.03

    // 4. Limit Order ($0.01)
    allSteps.push({ phase: 'Limit Order', step: 4, action: 'monitor', detail: '402 → Stellar payment → monitoring...', cost: 0.01 })
    try {
      await client.fetch(`${base}/api/paid/limit-order`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain: 'eth', targetPrice: 4000, direction: 'above' }),
      })
    } catch {}
    totalCost += 0.01

    store.broadcast({ type: 'demo-complete', data: { scenario: 'full-flow', totalCost } })
    return c.json({ scenario: 'full-flow', mode: 'real', rail: 'stellar', totalCost, steps: allSteps })
  }

  // Simulate mode
  allSteps.push({ phase: 'Security Scan', step: 1, action: 'scan', detail: 'Scanning token contract...', cost: 0.01 })
  store.addTransaction({ type: 'mpp-charge', service: 'Security Scan (full demo)', amount: 0.01, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/security-scan', 0.01)
  totalCost += 0.01

  allSteps.push({ phase: 'Trade Signal', step: 2, action: 'analyze', detail: 'Analyzing on-chain data...', cost: 0.02 })
  store.addTransaction({ type: 'mpp-charge', service: 'Trade Signal (full demo)', amount: 0.02, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/trade-signal', 0.02)
  totalCost += 0.02

  allSteps.push({ phase: 'Swap Execution', step: 3, action: 'swap', detail: 'Executing swap via BGW...', cost: 0.03 })
  store.addTransaction({ type: 'mpp-charge', service: 'Swap (full demo)', amount: 0.03, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/swap', 0.03)
  totalCost += 0.03

  allSteps.push({ phase: 'Limit Order', step: 4, action: 'monitor', detail: 'Setting up monitoring session...', cost: 0.01 })
  store.addTransaction({ type: 'mpp-charge', service: 'Limit Order (full demo)', amount: 0.01, method: 'stellar', status: 'success' })
  store.recordRevenue('/api/paid/limit-order', 0.01)
  totalCost += 0.01

  store.broadcast({ type: 'demo-complete', data: { scenario: 'full-flow', totalCost } })
  return c.json({ scenario: 'full-flow', totalCost, steps: allSteps })
}

// POST /api/demo/reset — 重置所有 demo 数据
demoApi.post('/api/demo/reset', (c) => {
  store.reset()
  store.broadcast({ type: 'reset' })
  return c.json({ status: 'ok', message: 'All demo data reset' })
})

export default demoApi
