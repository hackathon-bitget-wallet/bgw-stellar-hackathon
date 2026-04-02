/**
 * Stellar ServerPaymentAdapter (AD-2)
 *
 * Implements ServerPaymentAdapter using @stellar/mpp charge mode.
 * Business code never imports stellar-specific modules directly.
 */
import { stellar } from '@stellar/mpp/charge/server'
import { XLM_SAC_TESTNET, USDC_SAC_TESTNET } from '@stellar/mpp'
import type { ServerPaymentAdapter } from '@mpp-demo/shared/types/payment'

interface StellarServerConfig {
  recipient: string
  network: 'testnet' | 'public'
  rpcUrl?: string
  horizonUrl?: string
}

export function createStellarServerAdapter(config: StellarServerConfig): ServerPaymentAdapter {
  const currency = process.env.MPP_CURRENCY === 'XLM'
    ? XLM_SAC_TESTNET
    : (config.network === 'testnet' ? USDC_SAC_TESTNET : USDC_SAC_TESTNET)

  return {
    rail: 'stellar',

    createMppxMethods() {
      return [
              stellar.charge({
                    recipient: config.recipient,
                    currency,
                    network: config.network,
                    ...(config.rpcUrl ? { rpcUrl: config.rpcUrl } : {}),
                  }),
      ]
    },

              async verifySettlement(txHash: string): Promise<boolean> {
                try {
                  const horizonBase = config.horizonUrl
                    || (config.network === 'testnet'
                      ? 'https://horizon-testnet.stellar.org'
                      : 'https://horizon.stellar.org')
        const res = await fetch(`${horizonBase}/transactions/${txHash}`)
        if (!res.ok) return false
        const tx = await res.json()
        return tx.successful === true
      } catch {
        return false
      }
    },

    getExplorerUrl(txHash: string): string {
      const net = config.network === 'testnet' ? 'testnet' : 'public'
      return `https://stellar.expert/explorer/${net}/tx/${txHash}`
    },
  }
}
