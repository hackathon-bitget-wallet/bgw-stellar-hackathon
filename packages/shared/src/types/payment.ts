/**
 * Payment Abstraction Layer (AD-2)
 *
 * Provider-neutral interfaces for MPP payment processing.
 * Business code depends only on these types — never on
 * tempo* / stellar* provider-specific fields.
 *
 * Abstraction is coupled with mppx (createMppxMethods).
 * Within MPP: Tempo↔Stellar zero-change switch.
 * x402 fallback requires thin assembly layer (+4~8h).
 */

export type PaymentRail = 'stellar' | 'tempo' | 'x402-stellar'

export interface PaymentRecord {
  id: string
  rail: PaymentRail
  amount: number
  currency: string
  settlementTxHash: string
  verificationStatus: 'pending' | 'confirmed' | 'failed'
  payerIdentity: string
  recipientIdentity: string
  executionAddress: string
  timestamp: string
  explorerUrl: string
}

/**
 * Server-side adapter: creates mppx methods for the Hono server
 * and provides settlement verification.
 */
export interface ServerPaymentAdapter {
  rail: PaymentRail
  createMppxMethods(): unknown[]
  verifySettlement(txHash: string): Promise<boolean>
  getExplorerUrl(txHash: string): string
}

/**
 * Client-side adapter: creates mppx methods for the agent
 * and provides payer identity.
 */
export interface ClientPaymentAdapter {
  rail: PaymentRail
  createMppxMethods(): unknown[]
  getPayerIdentity(): string
}
