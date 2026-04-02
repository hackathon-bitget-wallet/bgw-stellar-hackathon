/**
 * 付费端点 — 使用真正的 mppx SDK (HTTP 402 协议)
 * 
 * mppx/hono middleware 自动处理:
 * 1. 无付款 → 返回 402 + WWW-Authenticate challenge
 * 2. 有付款凭证 → 验证 → 放行 + Payment-Receipt
 */
import { Hono } from 'hono'
import { Mppx, tempo } from 'mppx/hono'
import { Credential } from 'mppx'
import { store } from '../store'
import { bgw } from '../bgw-client'

const paidApi = new Hono()

// Demo 钱包地址 — 接收 MPP 付款
const RECIPIENT = process.env.MPP_RECIPIENT || '0x6Ca49e3b4085B865004606F5036317C8EA2d33e3'

// USDC.e on Tempo mainnet
const USDC_E = '0x20C000000000000000000000b9537d11c60E8b50' as `0x${string}`

// Secret key for HMAC challenge signing
const MPP_SECRET_KEY = process.env.MPP_SECRET_KEY || '70048cef234435aa064ea9c3688ee8de81d2c46de0f6054d5075b3f11d498aee'

// 创建 mppx 实例 — Tempo 支付方式
const mppx = Mppx.create({
  secretKey: MPP_SECRET_KEY,
  methods: [tempo({
    currency: USDC_E,
    recipient: RECIPIENT as `0x${string}`,
  })],
})

// 记录付款到 store 的辅助函数
function recordPayment(service: string, amount: number, path: string, payer?: string) {
  store.addTransaction({
    type: 'mpp-charge',
    service,
    amount,
    method: 'tempo',
    status: 'success',
    ...(payer ? { payer } : {}),
  })
  store.recordRevenue(path, amount)
  store.broadcast({ type: 'revenue-update', endpoint: path })
}

// 提取 payer 身份
function extractPayer(c: any): string | undefined {
  try {
    const auth = c.req.header('Authorization')
    if (auth) {
      const credential = Credential.deserialize(auth)
      return credential.source // "did:pkh:eip155:1:0x..."
    }
  } catch {}
  return undefined
}

// ====== POST /api/paid/swap ($0.03) ======
// mode: "simulate" (default) — quote only
// mode: "real" — full BGW execution (quote → confirm → makeOrder)
// mode: "execute" — full execution + signing + send (requires private key)
paidApi.post(
  '/api/paid/swap',
  mppx.charge({ amount: '0.03' }),
  async (c) => {
    const payer = extractPayer(c)
    recordPayment('Swap Aggregation', 0.03, '/api/paid/swap', payer)

    try {
      const body = await c.req.json()
      const {
        fromChain, fromToken, fromSymbol, toChain, toToken, toSymbol,
        amount, address, mode = 'simulate', slippage, market, protocol,
      } = body

      const walletAddr = address || process.env.DEMO_WALLET || '0x6Ca49e3b4085B865004606F5036317C8EA2d33e3'
      const swapParams = {
        fromAddress: walletAddr,
        fromChain: fromChain || 'bnb',
        fromSymbol: fromSymbol || 'USDT',
        fromContract: fromToken || '0x55d398326f99059fF775485246999027B3197955',
        fromAmount: amount || '10',
        toChain: toChain || 'bnb',
        toSymbol: toSymbol || 'USDC',
        toContract: toToken || '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d',
      }

      // Step 1: Quote (all modes)
      const quote = await bgw.swapQuote(swapParams)

      if (mode === 'simulate') {
        return c.json({
          mode: 'simulate',
          status: 'quoted',
          note: '⚠️ Simulated — quote is real, execution is not. Switch to mode:"real" for full BGW execution.',
          quote: quote?.data || quote,
          mpp: { charged: 0.03, payer, method: 'tempo', currency: 'pathUSD' },
        })
      }

      // Step 2: Confirm (real + execute modes)
      const firstQuote = quote?.data?.quoteResults?.[0]
      const confirmResult = await bgw.swapConfirm({
        ...swapParams,
        toAddress: walletAddr,
        market: market || firstQuote?.market?.id || '',
        protocol: protocol || firstQuote?.market?.protocol || '',
        slippage: slippage || '0.01',
      })

      const orderId = confirmResult?.data?.orderId
      if (!orderId) {
        return c.json({
          mode, status: 'confirm_failed',
          error: 'Failed to get orderId from BGW confirm',
          confirmResult,
          mpp: { charged: 0.03, payer },
        }, 400)
      }

      // Step 3: MakeOrder — get unsigned transaction
      const orderResult = await bgw.swapMakeOrder({
        ...swapParams,
        orderId,
        fromAddress: walletAddr,
        toAddress: walletAddr,
        slippage: slippage || '0.01',
      })

      if (mode === 'real') {
        // Return unsigned tx for client-side signing
        return c.json({
          mode: 'real',
          status: 'ready_to_sign',
          note: '✅ Real BGW order created. Transaction ready for signing. Use mode:"execute" with a funded wallet to broadcast.',
          orderId,
          quote: firstQuote,
          confirmResult: confirmResult?.data,
          unsignedTx: orderResult?.data,
          mpp: { charged: 0.03, payer, method: 'tempo', currency: 'pathUSD' },
        })
      }

      // mode === 'execute': sign + send (needs AGENT_PRIVATE_KEY env)
      const privateKey = process.env.AGENT_PRIVATE_KEY
      if (!privateKey) {
        return c.json({
          mode: 'execute',
          status: 'no_key',
          error: 'AGENT_PRIVATE_KEY not set. Cannot sign transaction.',
          orderId,
          unsignedTx: orderResult?.data,
          mpp: { charged: 0.03, payer },
        }, 400)
      }

      // Sign with viem
      const { createWalletClient, http: viemHttp } = await import('viem')
      const { privateKeyToAccount } = await import('viem/accounts')
      const { bsc, mainnet, base: baseChain } = await import('viem/chains')

      const chainMap: Record<string, any> = { bnb: bsc, eth: mainnet, base: baseChain }
      const chain = chainMap[swapParams.fromChain] || bsc
      const acct = privateKeyToAccount(privateKey as `0x${string}`)
      const client = createWalletClient({
        account: acct,
        chain,
        transport: viemHttp(),
      })

      // Sign the transaction from makeOrder
      const txData = orderResult?.data
      if (!txData?.to) {
        return c.json({ mode: 'execute', status: 'no_tx', error: 'No transaction data from makeOrder', mpp: { charged: 0.03 } }, 400)
      }

      const signedTx = await client.signTransaction({
        chain,
        to: txData.to as `0x${string}`,
        data: txData.data as `0x${string}`,
        value: BigInt(txData.value || '0'),
        gas: BigInt(txData.gasLimit || txData.gas || '500000'),
        ...(txData.gasPrice ? { gasPrice: BigInt(txData.gasPrice) } : {}),
      })

      // Send via BGW
      const sendResult = await bgw.swapSend({
        orderId,
        fromChain: swapParams.fromChain,
        rawTransaction: signedTx,
      })

      return c.json({
        mode: 'execute',
        status: 'submitted',
        note: '🚀 Real transaction submitted via BGW!',
        orderId,
        txHash: sendResult?.data?.hash || sendResult?.data?.txHash,
        sendResult: sendResult?.data,
        mpp: { charged: 0.03, payer, method: 'tempo', currency: 'pathUSD' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.03 } }, 500)
    }
  }
)

// ====== POST /api/paid/bridge ($0.08) ======
// Same mode system as swap: simulate / real / execute
paidApi.post(
  '/api/paid/bridge',
  mppx.charge({ amount: '0.08' }),
  async (c) => {
    const payer = extractPayer(c)
    recordPayment('Cross-chain Bridge', 0.08, '/api/paid/bridge', payer)

    try {
      const body = await c.req.json()
      const { fromChain, fromToken, toChain, toToken, amount, address, mode = 'simulate' } = body

      const walletAddr = address || process.env.DEMO_WALLET || '0x6Ca49e3b4085B865004606F5036317C8EA2d33e3'
      const quote = await bgw.swapQuote({
        fromAddress: walletAddr,
        fromChain: fromChain || 'base',
        fromSymbol: 'USDC',
        fromContract: fromToken || '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        fromAmount: amount || '10',
        toChain: toChain || 'bnb',
        toSymbol: 'USDT',
        toContract: toToken || '0x55d398326f99059fF775485246999027B3197955',
      })

      if (mode === 'simulate') {
        return c.json({
          mode: 'simulate',
          status: 'quoted',
          note: '⚠️ Simulated bridge — quote is real, execution is not.',
          quote: quote?.data || quote, gasless: true,
          bridgeDetails: {
            sourceChain: fromChain || 'base', destChain: toChain || 'bnb',
            estimatedTime: '~2min', gasOnSource: '0 (gasless)',
          },
          mpp: { charged: 0.08, payer, method: 'tempo', currency: 'pathUSD' },
        })
      }

      // Real mode: confirm + makeOrder
      const firstQuote = quote?.data?.quoteResults?.[0]
      const confirmResult = await bgw.swapConfirm({
        fromAddress: walletAddr,
        fromChain: fromChain || 'base',
        fromSymbol: 'USDC',
        fromContract: fromToken || '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        fromAmount: amount || '10',
        toChain: toChain || 'bnb',
        toSymbol: 'USDT',
        toContract: toToken || '0x55d398326f99059fF775485246999027B3197955',
        toAddress: walletAddr,
        market: firstQuote?.market?.id || '',
        protocol: firstQuote?.market?.protocol || '',
      })

      const orderId = confirmResult?.data?.orderId
      if (!orderId) {
        return c.json({ mode, status: 'confirm_failed', confirmResult, mpp: { charged: 0.08 } }, 400)
      }

      const orderResult = await bgw.swapMakeOrder({
        orderId, fromAddress: walletAddr,
        fromChain: fromChain || 'base', fromSymbol: 'USDC',
        fromContract: fromToken || '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
        fromAmount: amount || '10',
        toChain: toChain || 'bnb', toSymbol: 'USDT',
        toContract: toToken || '0x55d398326f99059fF775485246999027B3197955',
        toAddress: walletAddr,
      })

      return c.json({
        mode: 'real',
        status: 'ready_to_sign',
        note: '✅ Real cross-chain order created. Transaction ready for signing.',
        orderId, confirmResult: confirmResult?.data, unsignedTx: orderResult?.data,
        mpp: { charged: 0.08, payer, method: 'tempo', currency: 'pathUSD' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.08 } }, 500)
    }
  }
)

// ====== POST /api/paid/limit-order (session, $0.01/check) ======
paidApi.post(
  '/api/paid/limit-order',
  mppx.session({ amount: '0.01', unitType: 'request' }),
  async (c) => {
    const payer = extractPayer(c)
    recordPayment('Limit Order Monitor', 0.01, '/api/paid/limit-order', payer)

    try {
      const body = await c.req.json()
      const { chain, contract, targetPrice, direction } = body

      const ch = chain || 'eth'
      const ct = contract || '0xdac17f958d2ee523a2206206994597c13d831ec7'
      const priceData = await bgw.tokenPrice(ch, ct)
      const priceValue = priceData?.price ? Number(priceData.price) : 0
      const target = targetPrice || (priceValue * 1.05)
      const triggered = direction === 'below' ? priceValue <= target : priceValue >= target

      return c.json({
        status: triggered ? 'triggered' : 'monitoring',
        currentPrice: priceValue, targetPrice: target,
        direction: direction || 'above', triggered,
        action: triggered ? 'Would execute swap at target price' : 'Continuing to monitor...',
        tokenInfo: { symbol: priceData?.symbol, name: priceData?.name },
        mpp: { charged: 0.01, payer, method: 'tempo', intent: 'session' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.01 } }, 500)
    }
  }
)

// ====== GET /api/paid/security-scan ($0.01) ======
paidApi.get(
  '/api/paid/security-scan',
  mppx.charge({ amount: '0.01' }),
  async (c) => {
    const payer = extractPayer(c)
    recordPayment('Security Scan', 0.01, '/api/paid/security-scan', payer)

    try {
      const chain = c.req.query('chain') || 'eth'
      const contract = c.req.query('contract') || '0xdac17f958d2ee523a2206206994597c13d831ec7'
      const audit = await bgw.securityAudit(chain, contract)
      const riskScore = calculateRiskScore(audit)

      return c.json({
        chain, contract, audit, riskScore,
        riskLevel: riskScore > 70 ? 'SAFE' : riskScore > 40 ? 'CAUTION' : 'HIGH RISK',
        mpp: { charged: 0.01, payer, method: 'tempo' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.01 } }, 500)
    }
  }
)

// ====== GET /api/paid/trade-signal ($0.02) — 单 token 信号 ======
paidApi.get(
  '/api/paid/trade-signal',
  mppx.charge({ amount: '0.02' }),
  async (c) => {
    const payer = extractPayer(c)
    recordPayment('Trade Signal', 0.02, '/api/paid/trade-signal', payer)

    try {
      const chain = c.req.query('chain') || 'eth'
      const contract = c.req.query('contract') || '0xdac17f958d2ee523a2206206994597c13d831ec7'
      const [price, txStats] = await Promise.all([
        bgw.tokenPrice(chain, contract),
        bgw.txStats(chain, contract),
      ])
      const signal = generateSignal(price, txStats)
      return c.json({
        chain, contract, price, volumeAnalysis: txStats, signal,
        mpp: { charged: 0.02, payer, method: 'tempo' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.02 } }, 500)
    }
  }
)

// ====== GET /api/paid/alpha-scanner ($0.05) — Hotpicks 复合信号 ======
// Rankings + Security + Volume 三合一扫描
// 返回经过风控过滤的 alpha 机会列表
paidApi.get(
  '/api/paid/alpha-scanner',
  mppx.charge({ amount: '0.05' }),
  async (c) => {
    const payer = extractPayer(c)
    recordPayment('Alpha Scanner', 0.05, '/api/paid/alpha-scanner', payer)

    try {
      const listType = c.req.query('type') || 'Hotpicks' // Hotpicks | topGainers | topLosers
      const limit = Math.min(Number(c.req.query('limit') || '10'), 20)
      const minVolume = Number(c.req.query('minVolume') || '100000') // 最低 24h 成交额 USD

      // Step 1: 获取榜单
      const rankData = await bgw.rankings(listType)
      const rawList = rankData?.data?.list || []

      // Step 2: 过滤 — 最低成交额 + 基本数据完整
      const filtered = rawList
        .filter((t: any) => t.turnover_24h >= minVolume && t.price > 0 && t.symbol)
        .slice(0, limit)

      // Step 3: 并行查安全审计 + 交易量 (每个 token)
      const enriched = await Promise.all(filtered.map(async (token: any) => {
        const [secResult, txResult] = await Promise.all([
          bgw.securityAudit(token.chain, token.contract).catch(() => null),
          bgw.txStats(token.chain, token.contract).catch(() => null),
        ])

        // 安全评分
        const secData = secResult?.data?.[0] || secResult?.data || null
        const riskChecks = secData?.riskChecks?.length || 0
        const warnChecks = secData?.warnChecks?.length || 0
        const safetyScore = Math.max(0, 100 - riskChecks * 30 - warnChecks * 10)

        // 买卖比
        const txInfo = txResult?.data?.txn_info?.['24h'] || {}
        const buyVol = txInfo.buy_volume || 0
        const sellVol = txInfo.sell_volume || 0
        const buyRatio = buyVol / (buyVol + sellVol || 1)
        const buyers = txInfo.buyers || 0
        const sellers = txInfo.sellers || 0
        const txns = txInfo.txns || 0

        // 综合信号
        let signal: 'strong_buy' | 'buy' | 'neutral' | 'sell' | 'avoid' = 'neutral'
        let confidence = 0.5
        const reasons: string[] = []

        // 安全过滤
        if (safetyScore < 40) {
          signal = 'avoid'
          confidence = 0.8
          reasons.push(`High risk: ${riskChecks} critical issues`)
        } else {
          // 买卖动量
          if (buyRatio > 0.65) { reasons.push('Strong buy pressure'); confidence += 0.15 }
          else if (buyRatio < 0.35) { reasons.push('Heavy sell pressure'); confidence -= 0.15 }

          // 价格趋势
          if (token.change_24h > 50) { reasons.push(`+${token.change_24h.toFixed(1)}% 24h surge`) }
          if (token.change_24h < -30) { reasons.push(`${token.change_24h.toFixed(1)}% 24h dump`) }

          // 参与者多样性
          if (buyers > 100 && sellers > 50) { reasons.push('Healthy trader diversity'); confidence += 0.1 }
          if (txns > 1000) { reasons.push('High activity'); confidence += 0.05 }

          // 判定
          if (safetyScore >= 70 && buyRatio > 0.6 && token.change_24h > 10) signal = 'strong_buy'
          else if (buyRatio > 0.55 && token.change_24h > 0) signal = 'buy'
          else if (buyRatio < 0.4 || token.change_24h < -20) signal = 'sell'

          confidence = Math.min(0.95, Math.max(0.1, confidence))
        }

        return {
          // 基本信息
          chain: token.chain,
          contract: token.contract,
          symbol: token.symbol,
          name: token.name,
          icon: token.icon,
          // 价格
          price: token.price,
          change24h: token.change_24h,
          volume24h: token.volume_24h,
          turnover24h: token.turnover_24h,
          marketCap: token.market_cap,
          // 安全
          safety: {
            score: safetyScore,
            level: safetyScore >= 70 ? 'SAFE' : safetyScore >= 40 ? 'CAUTION' : 'DANGER',
            riskChecks, warnChecks,
          },
          // 交易量分析
          volumeAnalysis: {
            buyRatio: +(buyRatio * 100).toFixed(1),
            buyers, sellers, txns,
            buyVolume: txInfo.buy_turnover || 0,
            sellVolume: txInfo.sell_turnover || 0,
          },
          // 综合信号
          signal: { direction: signal, confidence: +confidence.toFixed(2), reasons },
        }
      }))

      // 按信号强度排序
      const signalOrder = { strong_buy: 0, buy: 1, neutral: 2, sell: 3, avoid: 4 }
      enriched.sort((a: any, b: any) =>
        (signalOrder[a.signal.direction as keyof typeof signalOrder] || 2) -
        (signalOrder[b.signal.direction as keyof typeof signalOrder] || 2)
      )

      return c.json({
        type: listType,
        scanned: rawList.length,
        filtered: filtered.length,
        returned: enriched.length,
        tokens: enriched,
        mpp: { charged: 0.05, payer, method: 'tempo', currency: 'pathUSD' },
        note: 'Alpha Scanner combines BGW Hotpicks + Security Audit + Volume Analysis into actionable signals.',
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.05 } }, 500)
    }
  }
)

function calculateRiskScore(audit: any): number {
  let score = 100
  const items = audit?.data?.list || []
  if (items.length > 0) {
    const item = items[0]
    if (item?.highRisk) score -= 40
    if (item?.riskCount > 0) score -= item.riskCount * 10
    if (Number(item?.buyTax) > 5) score -= 20
    if (Number(item?.sellTax) > 5) score -= 20
  }
  if (audit?.error || audit?.raw) score -= 5
  return Math.max(0, Math.min(100, score))
}

function generateSignal(price: any, txStats: any) {
  const data = txStats?.data || {}
  const buyVol = Number(data.buyVolume24h || data.buyVol || 0)
  const sellVol = Number(data.sellVolume24h || data.sellVol || 0)
  const ratio = buyVol / (sellVol || 1)
  if (ratio > 1.5) return { direction: 'bullish', confidence: 0.7, reason: 'Buy volume dominant' }
  if (ratio < 0.67) return { direction: 'bearish', confidence: 0.7, reason: 'Sell pressure dominant' }
  return { direction: 'neutral', confidence: 0.5, reason: 'Balanced activity' }
}

export default paidApi
