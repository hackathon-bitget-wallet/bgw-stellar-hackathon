import { appendFileSync } from 'fs'
import { resolve } from 'path'

export interface GuardRailsConfig {
  dailyLimit: number
  perTxMax: number
  maxDeposit: number
  whitelistedServices: string[]
  expiresAt: number
  frozen: boolean
}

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

export interface RevenueEntry {
  endpoint: string
  calls: number
  revenue: number
}

interface PendingApproval {
  id: string
  service: string
  amount: number
  reason: string
  timestamp: number
  status: 'pending' | 'approved' | 'rejected'
}

type WsClient = { send: (data: string) => void }

class Store {
  private guardRails: GuardRailsConfig = {
    dailyLimit: 50,
    perTxMax: 20,
    maxDeposit: 5,
    whitelistedServices: [],
    expiresAt: Date.now() + 24 * 60 * 60 * 1000,
    frozen: false,
  }

  private transactions: Transaction[] = []
  private revenueMap: Map<string, RevenueEntry> = new Map()
  private approvals: PendingApproval[] = []
  private wsClients: Set<WsClient> = new Set()

  // --- Guard Rails ---
  getGuardRails(): GuardRailsConfig { return { ...this.guardRails } }
  updateGuardRails(partial: Partial<GuardRailsConfig>) {
    Object.assign(this.guardRails, partial)
  }
  setFrozen(frozen: boolean) { this.guardRails.frozen = frozen }
  isFrozen(): boolean { return this.guardRails.frozen }

  // --- Spending ---
  getSpendingState() {
    const dailySpent = this.transactions
      .filter(t => t.status === 'success' && t.timestamp > Date.now() - 86400000)
      .reduce((sum, t) => sum + t.amount, 0)

    return {
      dailyLimit: this.guardRails.dailyLimit,
      dailySpent: Math.round(dailySpent * 100) / 100,
      remaining: Math.round((this.guardRails.dailyLimit - dailySpent) * 100) / 100,
      transactions: this.transactions.slice(-50),
      frozen: this.guardRails.frozen,
    }
  }

  addTransaction(tx: Omit<Transaction, 'id' | 'timestamp'>) {
    const transaction: Transaction = {
      ...tx,
      id: crypto.randomUUID(),
      timestamp: Date.now(),
    }
    this.transactions.push(transaction)
    this.broadcast({ type: 'new-transaction', transaction })
    this.appendAuditLog(transaction)
    return transaction
  }

  private appendAuditLog(transaction: Transaction) {
    try {
      const logPath = resolve(process.cwd(), '../../audit-log.ndjson')
      const line = JSON.stringify({
        ...transaction,
        _logged: new Date().toISOString(),
      }) + '\n'
      appendFileSync(logPath, line)
    } catch {}
  }

  updateTransactionVerification(txId: string, status: 'confirmed' | 'failed') {
    const tx = this.transactions.find(t => t.id === txId)
    if (tx) {
      (tx as any).verificationStatus = status
    }
  }

  // --- Revenue ---
  recordRevenue(endpoint: string, amount: number) {
    const existing = this.revenueMap.get(endpoint)
    if (existing) {
      existing.calls++
      existing.revenue = Math.round((existing.revenue + amount) * 1000) / 1000
    } else {
      this.revenueMap.set(endpoint, { endpoint, calls: 1, revenue: amount })
    }
  }

  getRevenueState() {
    const endpoints = Array.from(this.revenueMap.values())
    return {
      totalRevenue: Math.round(endpoints.reduce((s, e) => s + e.revenue, 0) * 1000) / 1000,
      totalCalls: endpoints.reduce((s, e) => s + e.calls, 0),
      endpoints,
    }
  }

  // --- Approvals ---
  addApproval(service: string, amount: number, reason: string): PendingApproval {
    const approval: PendingApproval = {
      id: crypto.randomUUID(), service, amount, reason,
      timestamp: Date.now(), status: 'pending',
    }
    this.approvals.push(approval)
    this.broadcast({ type: 'new-approval', approval })
    return approval
  }

  getPendingApprovals() { return this.approvals.filter(a => a.status === 'pending') }

  resolveApproval(id: string, action: 'approve' | 'reject') {
    const approval = this.approvals.find(a => a.id === id)
    if (!approval) return { success: false, error: 'Not found' }
    approval.status = action === 'approve' ? 'approved' : 'rejected'
    return { success: true, approval }
  }

  // --- Reset ---
  reset() {
    this.transactions = []
    this.revenueMap.clear()
    this.approvals = []
    this.guardRails.frozen = false
  }

  // --- WebSocket ---
  addWsClient(ws: WsClient) { this.wsClients.add(ws) }
  removeWsClient(ws: WsClient) { this.wsClients.delete(ws) }
  broadcast(data: unknown) {
    const msg = JSON.stringify(data)
    for (const ws of this.wsClients) {
      try { ws.send(msg) } catch { this.wsClients.delete(ws) }
    }
  }
}

export const store = new Store()
