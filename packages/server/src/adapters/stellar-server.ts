/**
 * Stellar Server Adapter (AD-2) — x402 protocol
 *
 * Configures x402ResourceServer with ExactStellarScheme via HTTPFacilitatorClient.
 * Exports utility functions for settlement verification and the settlementRecorder middleware.
 */
import { x402ResourceServer } from '@x402/hono'
import type { RoutesConfig } from '@x402/core/server'
import { ExactStellarScheme } from '@x402/stellar/exact/server'
import { HTTPFacilitatorClient } from '@x402/core/server'
import type { Context, Next } from 'hono'
import type { Network } from '@x402/core/types'
import { store } from '../store'

const X402_FACILITATOR_URL = process.env.X402_FACILITATOR_URL || 'https://www.x402.org/facilitator'
const X402_NETWORK = (process.env.X402_NETWORK || 'stellar:testnet') as Network
const HORIZON_URL = process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org'

const facilitator = new HTTPFacilitatorClient({ url: X402_FACILITATOR_URL })

export const resourceServer = new x402ResourceServer(facilitator)
  .register(X402_NETWORK, new ExactStellarScheme())

export async function verifySettlement(txHash: string): Promise<boolean> {
  try {
    const res = await fetch(`${HORIZON_URL}/transactions/${txHash}`)
    if (!res.ok) return false
    const tx = await res.json()
    return tx.successful === true
  } catch {
    return false
  }
}

export function getExplorerUrl(txHash: string): string {
  const net = X402_NETWORK.includes('testnet') ? 'testnet' : 'public'
  return `https://stellar.expert/explorer/${net}/tx/${txHash}`
}

export function buildPriceMap(routes: RoutesConfig): Map<string, number> {
  const map = new Map<string, number>()
  for (const [key, cfg] of Object.entries(routes)) {
    const path = key.split(' ')[1]
    if (path && cfg && typeof cfg === 'object' && 'accepts' in cfg) {
      const routeCfg = cfg as { accepts: any }
      const accepts = Array.isArray(routeCfg.accepts) ? routeCfg.accepts[0] : routeCfg.accepts
      const price = parseFloat(String(accepts.price).replace('$', ''))
      map.set(path, price)
    }
  }
  return map
}

/**
 * Settlement recorder — canonical write point for settlement → store/audit-log.
 * Registered after paymentMiddleware(), reads PAYMENT-RESPONSE header set by x402.
 *
 * PAYMENT-RESPONSE schema (confirmed by POC):
 * { success: boolean, payer: string, transaction: string, network: string }
 */
export function settlementRecorder(priceMap: Map<string, number>) {
  return async (c: Context, next: Next) => {
    await next()

    const paymentResponse = c.res.headers.get('payment-response')
    if (!paymentResponse) return

    try {
      const decoded = paymentResponse.startsWith('{') ? paymentResponse : atob(paymentResponse)
      const settlement = JSON.parse(decoded)
      const txHash = settlement.transaction || settlement.txHash || settlement.transactionHash
      const payer = settlement.payer
      const path = c.req.path
      const explorerUrl = txHash ? getExplorerUrl(txHash) : undefined
      const amount = priceMap.get(path) || 0

      if (txHash) {
        const transaction = store.addTransaction({
          type: 'x402-charge',
          service: path,
          amount,
          method: 'stellar',
          rail: 'x402-stellar',
          status: 'success',
          payerIdentity: payer,
          explorerUrl,
          settlementTxHash: txHash,
          currency: 'USDC',
        })

        store.recordRevenue(path, amount)
        store.broadcast({ type: 'revenue-update', endpoint: path })

        verifySettlement(txHash).then(verified => {
          store.updateTransactionVerification(transaction.id, verified ? 'confirmed' : 'failed')
          store.broadcast({ type: 'verification-update', txId: transaction.id, status: verified ? 'confirmed' : 'failed' })
        }).catch(() => {})
      }
    } catch {}
  }
}
