/**
 * Payment Abstraction Layer (AD-2)
 *
 * Protocol-neutral interfaces for x402 payment processing.
 * Business code depends only on these types — never on
 * @x402/* protocol-specific fields directly.
 *
 * Server side uses @x402/hono paymentMiddleware() declarative config.
 * Client side uses ClientPaymentAdapter.fetch() which wraps x402HTTPClient.
 */

export type PaymentRail = 'x402-stellar' | 'stellar' | 'tempo'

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

export interface ServerPaymentConfig {
  rail: PaymentRail
  payTo: string
  network: string
  facilitatorUrl: string
}

export interface ClientPaymentAdapter {
  rail: PaymentRail
  fetch(url: string, opts?: RequestInit): Promise<Response>
  getPayerIdentity(): string
}
