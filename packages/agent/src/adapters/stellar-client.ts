/**
 * Stellar ClientPaymentAdapter (AD-2) — x402 protocol
 *
 * Wraps @x402/fetch wrapFetchWithPayment for automatic 402→sign→settle→200 handling.
 * Business code never imports @x402/* directly.
 */
import { wrapFetchWithPayment, x402Client } from '@x402/fetch'
import { createEd25519Signer } from '@x402/stellar'
import { ExactStellarScheme } from '@x402/stellar/exact/client'
import type { ClientPaymentAdapter } from '@bgw-demo/shared/types/payment'
import type { Network } from '@x402/core/types'

interface StellarClientConfig {
  secret: string
  network?: string
  rpcUrl?: string
}

export function createStellarClientAdapter(config: StellarClientConfig): ClientPaymentAdapter {
  const network = (config.network || process.env.X402_NETWORK || 'stellar:testnet') as Network
  const signer = createEd25519Signer(config.secret, network)
  const rpcConfig = config.rpcUrl ? { url: config.rpcUrl } : undefined

  const client = new x402Client().register(
    'stellar:*',
    new ExactStellarScheme(signer, rpcConfig),
  )
  const paidFetch = wrapFetchWithPayment(globalThis.fetch, client)

  return {
    rail: 'x402-stellar',

    async fetch(url: string, opts?: RequestInit): Promise<Response> {
      return paidFetch(url, opts)
    },

    getPayerIdentity(): string {
      return signer.address
    },
  }
}
