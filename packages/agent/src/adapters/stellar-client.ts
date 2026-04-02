/**
 * Stellar ClientPaymentAdapter (AD-2)
 *
 * Implements ClientPaymentAdapter using @stellar/mpp charge mode.
 * Business code never imports stellar-specific modules directly.
 */
import { Keypair } from '@stellar/stellar-sdk'
import { stellar } from '@stellar/mpp/charge/client'
import type { ClientPaymentAdapter } from '@mpp-demo/shared/types/payment'

interface StellarClientConfig {
  secret: string
  rpcUrl?: string
}

export function createStellarClientAdapter(config: StellarClientConfig): ClientPaymentAdapter {
  const keypair = Keypair.fromSecret(config.secret)

  return {
    rail: 'stellar',

    createMppxMethods() {
      return [
        stellar.charge({
          keypair,
          ...(config.rpcUrl ? { rpcUrl: config.rpcUrl } : {}),
        }),
      ]
    },

    getPayerIdentity(): string {
      return keypair.publicKey()
    },
  }
}
