export interface Transaction {
  id: string
  type: 'x402-charge' | 'cross-chain' | 'approval-pending'
  service: string
  amount: number
  method: string
  status: 'success' | 'pending' | 'rejected'
  receiptId?: string
  voucherCount?: number
  txHash?: string
  timestamp: number
  rail?: string
  settlementTxHash?: string
  payerIdentity?: string
  executionAddress?: string
  explorerUrl?: string
  currency?: string
}

export interface SpendingState {
  dailyLimit: number
  dailySpent: number
  remaining: number
  transactions: Transaction[]
  frozen: boolean
}

export interface RevenueState {
  totalRevenue: number
  totalCalls: number
  endpoints: Array<{ endpoint: string; calls: number; revenue: number }>
}

export interface GuardRailsConfig {
  dailyLimit: number
  perTxMax: number
  maxDeposit: number
  whitelistedServices: string[]
  expiresAt: number
  frozen: boolean
}

export interface PendingApproval {
  id: string
  service: string
  amount: number
  reason: string
  timestamp: number
  status: 'pending' | 'approved' | 'rejected'
}

export type WsEvent =
  | { type: 'new-transaction'; transaction: Transaction }
  | { type: 'revenue-update'; endpoint: string }
  | { type: 'verification-update'; txId: string; status: string }
  | { type: 'guard-rails-update'; config: GuardRailsConfig }
  | { type: 'new-approval'; approval: PendingApproval }
  | { type: 'approval-resolved'; id: string; action: string }
  | { type: 'emergency'; action: 'freeze' | 'unfreeze' }
