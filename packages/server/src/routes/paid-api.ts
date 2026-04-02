/**
 * Paid API endpoints — MPP 402 protocol with Stellar settlement (AD-2)
 *
 * Uses ServerPaymentAdapter abstraction:
 * - Tempo→Stellar: swap adapter implementation
 * - x402 fallback: swap adapter + thin assembly layer
 *
 * Integration pattern: @stellar/mpp re-exports Mppx from mppx/server
 * (Request→Response), not mppx/hono (middleware). A thin charge()
 * helper bridges to Hono's middleware pattern.
 */
import { Hono } from 'hono'
import type { Context, Next } from 'hono'
import { Mppx } from '@stellar/mpp/charge/server'
import { Credential, Receipt } from 'mppx'
import { createStellarServerAdapter } from '../adapters/stellar-server'
import type { ServerPaymentAdapter } from '@mpp-demo/shared/types/payment'
import { store } from '../store'
import { bgw, verifyBgwOutput } from '../bgw-client'

const paidApi = new Hono()

// --- Fail fast on missing config (execution constraint #4) ---
const STELLAR_RECIPIENT = process.env.STELLAR_RECIPIENT
if (!STELLAR_RECIPIENT) {
  throw new Error('STELLAR_RECIPIENT not set. See .env.example for required Stellar config.')
}
const MPP_SECRET_KEY = process.env.MPP_SECRET_KEY
if (!MPP_SECRET_KEY) {
  throw new Error('MPP_SECRET_KEY not set.')
}

// --- Payment adapter (AD-2) ---
const serverAdapter: ServerPaymentAdapter = createStellarServerAdapter({
  recipient: STELLAR_RECIPIENT,
  network: (process.env.STELLAR_NETWORK as 'testnet' | 'public') || 'testnet',
  rpcUrl: process.env.SOROBAN_RPC_URL,
  horizonUrl: process.env.HORIZON_URL,
})

const mppx = Mppx.create({
  secretKey: MPP_SECRET_KEY,
  methods: serverAdapter.createMppxMethods(),
})

/**
 * Hono middleware adapter for mppx/server charge pattern.
 * mppx/server uses nested handlers: mppx.stellar.charge({...})
 */
function charge(opts: { amount: string; description?: string }) {
  return async (c: Context, next: Next) => {
    const handler = (mppx as any).stellar.charge(opts)
    const result = await handler(c.req.raw)
    if (result.status === 402) {
      return result.challenge
    }
    const applyReceipt = (res: Response) => result.withReceipt(res)
    c.set('withReceipt', applyReceipt)
    await next()
    const receiptRes = applyReceipt(c.res)
    c.res = receiptRes

    const receiptHeader = receiptRes.headers.get('Payment-Receipt')
    if (receiptHeader) {
      try {
        const receipt = Receipt.deserialize(receiptHeader)
        if (receipt.reference) {
          const txId = (c as any)._mppTxId as string | undefined
          if (txId) {
            const explorerUrl = serverAdapter.getExplorerUrl(receipt.reference)
            store.updateTransactionVerification(txId, 'confirmed')
            const tx = store.getSpendingState().transactions.find((t: any) => t.id === txId)
            if (tx) {
              tx.settlementTxHash = receipt.reference
              tx.explorerUrl = explorerUrl
            }
            verifySettlementAsync(txId, receipt.reference)
          }
        }
      } catch {}
    }
  }
}

function recordPayment(service: string, amount: number, path: string, payer?: string, settlementTxHash?: string) {
  const explorerUrl = settlementTxHash
    ? serverAdapter.getExplorerUrl(settlementTxHash)
    : serverAdapter.getExplorerUrl('')

  const tx = store.addTransaction({
    type: 'mpp-charge',
    service,
    amount,
    method: 'stellar',
    rail: 'stellar',
    status: settlementTxHash ? 'success' : 'pending',
    payerIdentity: payer,
    executionAddress: process.env.EVM_EXECUTOR_PRIVATE_KEY ? '(evm-executor)' : undefined,
    explorerUrl,
    settlementTxHash,
    currency: process.env.MPP_CURRENCY || 'USDC',
  })
  store.recordRevenue(path, amount)
  store.broadcast({ type: 'revenue-update', endpoint: path })

  if (settlementTxHash) {
    verifySettlementAsync(tx.id, settlementTxHash)
  }

  return tx.id
}

function recordPaymentCtx(c: Context, service: string, amount: number, path: string) {
  const payer = extractPayer(c)
  const txId = recordPayment(service, amount, path, payer)
  ;(c as any)._mppTxId = txId
  return payer
}

async function verifySettlementAsync(txId: string, hash: string) {
  try {
    const verified = await serverAdapter.verifySettlement(hash)
    store.updateTransactionVerification(txId, verified ? 'confirmed' : 'failed')
    store.broadcast({ type: 'verification-update', txId, status: verified ? 'confirmed' : 'failed' })
  } catch {
    store.updateTransactionVerification(txId, 'failed')
  }
}

function extractPayer(c: Context): string | undefined {
  try {
    const auth = c.req.header('Authorization')
    if (auth) {
      const credential = Credential.deserialize(auth)
      return credential.source
    }
  } catch {}
  return undefined
}

// ====== POST /api/paid/swap ($0.03) ======
paidApi.post(
  '/api/paid/swap',
  charge({ amount: '0.03' }),
  async (c) => {
    const payer = recordPaymentCtx(c, 'Swap Aggregation', 0.03, '/api/paid/swap')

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

      const quote = await bgw.swapQuote(swapParams)
      const quoteCheck = verifyBgwOutput(quote)
      if (!quoteCheck.valid) {
        return c.json({ error: 'BGW quote failed', details: quoteCheck.errors, mpp: { charged: 0.03, payer } }, 502)
      }

      if (mode === 'simulate') {
        return c.json({
          mode: 'simulate',
          status: 'quoted',
          note: '⚠️ Simulated — quote is real, execution is not. Switch to mode:"real" for full BGW execution.',
          quote: quote?.data || quote,
          mpp: { charged: 0.03, payer, rail: 'stellar' },
        })
      }

      const firstQuote = quote?.data?.quoteResults?.[0]
      const confirmResult = await bgw.swapConfirm({
        ...swapParams,
        toAddress: walletAddr,
        market: market || firstQuote?.market?.id || '',
        protocol: protocol || firstQuote?.market?.protocol || '',
        slippage: slippage || '0.01',
      })
      const confirmCheck = verifyBgwOutput(confirmResult, ['data.orderId'])
      if (!confirmCheck.valid) {
        return c.json({ error: 'BGW confirm failed', details: confirmCheck.errors, mpp: { charged: 0.03, payer } }, 502)
      }

      const orderId = confirmResult?.data?.orderId
      if (!orderId) {
        return c.json({
          mode, status: 'confirm_failed',
          error: 'Failed to get orderId from BGW confirm',
          confirmResult,
          mpp: { charged: 0.03, payer },
        }, 400)
      }

      const orderResult = await bgw.swapMakeOrder({
        ...swapParams,
        orderId,
        fromAddress: walletAddr,
        toAddress: walletAddr,
        slippage: slippage || '0.01',
      })
      const orderCheck = verifyBgwOutput(orderResult)
      if (!orderCheck.valid) {
        return c.json({ error: 'BGW order failed', details: orderCheck.errors, mpp: { charged: 0.03, payer } }, 502)
      }

      if (mode === 'real') {
        return c.json({
          mode: 'real',
          status: 'ready_to_sign',
          note: '✅ Real BGW order created. Transaction ready for signing. Use mode:"execute" with a funded wallet to broadcast.',
          orderId,
          quote: firstQuote,
          confirmResult: confirmResult?.data,
          unsignedTx: orderResult?.data,
          mpp: { charged: 0.03, payer, rail: 'stellar' },
        })
      }

      const privateKey = process.env.EVM_EXECUTOR_PRIVATE_KEY
      if (!privateKey) {
        return c.json({
          mode: 'execute',
          status: 'no_key',
          error: 'EVM_EXECUTOR_PRIVATE_KEY not set. Cannot sign transaction.',
          orderId,
          unsignedTx: orderResult?.data,
          mpp: { charged: 0.03, payer },
        }, 400)
      }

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
        mpp: { charged: 0.03, payer, rail: 'stellar' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.03 } }, 500)
    }
  }
)

// ====== POST /api/paid/bridge ($0.08) ======
paidApi.post(
  '/api/paid/bridge',
  charge({ amount: '0.08' }),
  async (c) => {
    const payer = recordPaymentCtx(c, 'Cross-chain Bridge', 0.08, '/api/paid/bridge')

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
      const bridgeQuoteCheck = verifyBgwOutput(quote)
      if (!bridgeQuoteCheck.valid) {
        return c.json({ error: 'BGW bridge quote failed', details: bridgeQuoteCheck.errors, mpp: { charged: 0.08, payer } }, 502)
      }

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
          mpp: { charged: 0.08, payer, rail: 'stellar' },
        })
      }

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
      const bridgeConfirmCheck = verifyBgwOutput(confirmResult, ['data.orderId'])
      if (!bridgeConfirmCheck.valid) {
        return c.json({ error: 'BGW bridge confirm failed', details: bridgeConfirmCheck.errors, mpp: { charged: 0.08, payer } }, 502)
      }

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
      const bridgeOrderCheck = verifyBgwOutput(orderResult)
      if (!bridgeOrderCheck.valid) {
        return c.json({ error: 'BGW bridge order failed', details: bridgeOrderCheck.errors, mpp: { charged: 0.08, payer } }, 502)
      }

      return c.json({
        mode: 'real',
        status: 'ready_to_sign',
        note: '✅ Real cross-chain order created. Transaction ready for signing.',
        orderId, confirmResult: confirmResult?.data, unsignedTx: orderResult?.data,
        mpp: { charged: 0.08, payer, rail: 'stellar' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.08 } }, 500)
    }
  }
)

// ====== POST /api/paid/limit-order ($0.01/check) — T-2: session→charge ======
paidApi.post(
  '/api/paid/limit-order',
  charge({ amount: '0.01' }),
  async (c) => {
    const payer = recordPaymentCtx(c, 'Limit Order Monitor', 0.01, '/api/paid/limit-order')

    try {
      const body = await c.req.json()
      const { chain, contract, targetPrice, direction } = body

      const ch = chain || 'eth'
      const ct = contract || '0xdac17f958d2ee523a2206206994597c13d831ec7'
      const priceData = await bgw.tokenPrice(ch, ct)
      const priceCheck = verifyBgwOutput(priceData)
      if (!priceCheck.valid) {
        return c.json({ error: 'BGW price query failed', details: priceCheck.errors, mpp: { charged: 0.01, payer } }, 502)
      }
      const priceValue = priceData?.price ? Number(priceData.price) : 0
      const target = targetPrice || (priceValue * 1.05)
      const triggered = direction === 'below' ? priceValue <= target : priceValue >= target

      return c.json({
        status: triggered ? 'triggered' : 'monitoring',
        currentPrice: priceValue, targetPrice: target,
        direction: direction || 'above', triggered,
        action: triggered ? 'Would execute swap at target price' : 'Continuing to monitor...',
        tokenInfo: { symbol: priceData?.symbol, name: priceData?.name },
        mpp: { charged: 0.01, payer, rail: 'stellar' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.01 } }, 500)
    }
  }
)

// ====== GET /api/paid/security-scan ($0.01) ======
paidApi.get(
  '/api/paid/security-scan',
  charge({ amount: '0.01' }),
  async (c) => {
    const payer = recordPaymentCtx(c, 'Security Scan', 0.01, '/api/paid/security-scan')

    try {
      const chain = c.req.query('chain') || 'eth'
      const contract = c.req.query('contract') || '0xdac17f958d2ee523a2206206994597c13d831ec7'
      const audit = await bgw.securityAudit(chain, contract)
      const auditCheck = verifyBgwOutput(audit)
      if (!auditCheck.valid) {
        return c.json({ error: 'BGW audit failed', details: auditCheck.errors, mpp: { charged: 0.01, payer } }, 502)
      }
      const riskScore = calculateRiskScore(audit)

      return c.json({
        chain, contract, audit, riskScore,
        riskLevel: riskScore > 70 ? 'SAFE' : riskScore > 40 ? 'CAUTION' : 'HIGH RISK',
        mpp: { charged: 0.01, payer, rail: 'stellar' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.01 } }, 500)
    }
  }
)

// ====== GET /api/paid/trade-signal ($0.02) ======
paidApi.get(
  '/api/paid/trade-signal',
  charge({ amount: '0.02' }),
  async (c) => {
    const payer = recordPaymentCtx(c, 'Trade Signal', 0.02, '/api/paid/trade-signal')

    try {
      const chain = c.req.query('chain') || 'eth'
      const contract = c.req.query('contract') || '0xdac17f958d2ee523a2206206994597c13d831ec7'
      const [price, txStats] = await Promise.all([
        bgw.tokenPrice(chain, contract),
        bgw.txStats(chain, contract),
      ])
      const priceV = verifyBgwOutput(price)
      if (!priceV.valid) {
        return c.json({ error: 'BGW price query failed', details: priceV.errors, mpp: { charged: 0.02, payer } }, 502)
      }
      const signal = generateSignal(price, txStats)
      return c.json({
        chain, contract, price, volumeAnalysis: txStats, signal,
        mpp: { charged: 0.02, payer, rail: 'stellar' },
      })
    } catch (e: any) {
      return c.json({ error: e.message, mpp: { charged: 0.02 } }, 500)
    }
  }
)

// ====== GET /api/paid/alpha-scanner ($0.05) ======
paidApi.get(
  '/api/paid/alpha-scanner',
  charge({ amount: '0.05' }),
  async (c) => {
    const payer = recordPaymentCtx(c, 'Alpha Scanner', 0.05, '/api/paid/alpha-scanner')

    try {
      const listType = c.req.query('type') || 'Hotpicks'
      const limit = Math.min(Number(c.req.query('limit') || '10'), 20)
      const minVolume = Number(c.req.query('minVolume') || '100000')

      const rankData = await bgw.rankings(listType)
      const rankCheck = verifyBgwOutput(rankData, ['data.list'])
      if (!rankCheck.valid) {
        return c.json({ error: 'BGW rankings failed', details: rankCheck.errors, mpp: { charged: 0.05, payer } }, 502)
      }
      const rawList = rankData?.data?.list || []

      const filtered = rawList
        .filter((t: any) => t.turnover_24h >= minVolume && t.price > 0 && t.symbol)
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
        const buyers = txInfo.buyers || 0
        const sellers = txInfo.sellers || 0
        const txns = txInfo.txns || 0

        let signal: 'strong_buy' | 'buy' | 'neutral' | 'sell' | 'avoid' = 'neutral'
        let confidence = 0.5
        const reasons: string[] = []

        if (safetyScore < 40) {
          signal = 'avoid'
          confidence = 0.8
          reasons.push(`High risk: ${riskChecks} critical issues`)
        } else {
          if (buyRatio > 0.65) { reasons.push('Strong buy pressure'); confidence += 0.15 }
          else if (buyRatio < 0.35) { reasons.push('Heavy sell pressure'); confidence -= 0.15 }

          if (token.change_24h > 50) { reasons.push(`+${token.change_24h.toFixed(1)}% 24h surge`) }
          if (token.change_24h < -30) { reasons.push(`${token.change_24h.toFixed(1)}% 24h dump`) }

          if (buyers > 100 && sellers > 50) { reasons.push('Healthy trader diversity'); confidence += 0.1 }
          if (txns > 1000) { reasons.push('High activity'); confidence += 0.05 }

          if (safetyScore >= 70 && buyRatio > 0.6 && token.change_24h > 10) signal = 'strong_buy'
          else if (buyRatio > 0.55 && token.change_24h > 0) signal = 'buy'
          else if (buyRatio < 0.4 || token.change_24h < -20) signal = 'sell'

          confidence = Math.min(0.95, Math.max(0.1, confidence))
        }

        return {
          chain: token.chain,
          contract: token.contract,
          symbol: token.symbol,
          name: token.name,
          icon: token.icon,
          price: token.price,
          change24h: token.change_24h,
          volume24h: token.volume_24h,
          turnover24h: token.turnover_24h,
          marketCap: token.market_cap,
          safety: {
            score: safetyScore,
            level: safetyScore >= 70 ? 'SAFE' : safetyScore >= 40 ? 'CAUTION' : 'DANGER',
            riskChecks, warnChecks,
          },
          volumeAnalysis: {
            buyRatio: +(buyRatio * 100).toFixed(1),
            buyers, sellers, txns,
            buyVolume: txInfo.buy_turnover || 0,
            sellVolume: txInfo.sell_turnover || 0,
          },
          signal: { direction: signal, confidence: +confidence.toFixed(2), reasons },
        }
      }))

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
        mpp: { charged: 0.05, payer, rail: 'stellar' },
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
