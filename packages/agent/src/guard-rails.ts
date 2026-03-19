// Guard Rails 引擎 — Agent 端支出控制

export interface GuardRailsConfig {
  dailyLimit: number
  perTxMax: number
  maxDeposit: number
  whitelistedServices: string[]
  expiresAt: number
  frozen: boolean
}

interface SpendingRecord {
  amount: number
  service: string
  timestamp: number
}

export interface CheckResult {
  allowed: boolean
  reason?: string
  needsApproval?: boolean
}

export class GuardRailsEngine {
  private config: GuardRailsConfig
  private dailySpending: SpendingRecord[] = []

  constructor(config: GuardRailsConfig) {
    this.config = config
  }

  check(amount: number, serviceUrl: string): CheckResult {
    if (this.config.frozen) return { allowed: false, reason: 'Wallet is frozen' }
    if (Date.now() > this.config.expiresAt) return { allowed: false, reason: 'Authorization expired' }

    if (this.config.whitelistedServices.length > 0) {
      try {
        const domain = new URL(serviceUrl).hostname
        if (!this.config.whitelistedServices.includes(domain)) {
          return { allowed: false, reason: `Service ${domain} not whitelisted` }
        }
      } catch {}
    }

    if (amount > this.config.perTxMax) {
      return { allowed: false, needsApproval: true, reason: `$${amount} exceeds per-tx max $${this.config.perTxMax}` }
    }

    const todaySpent = this.getTodaySpent()
    if (todaySpent + amount > this.config.dailyLimit) {
      return { allowed: false, needsApproval: true, reason: `Would exceed daily limit: $${todaySpent} + $${amount} > $${this.config.dailyLimit}` }
    }

    return { allowed: true }
  }

  recordSpending(amount: number, service: string) {
    this.dailySpending.push({ amount, service, timestamp: Date.now() })
  }

  getTodaySpent(): number {
    const dayStart = Date.now() - 86400000
    return this.dailySpending
      .filter(r => r.timestamp > dayStart)
      .reduce((sum, r) => sum + r.amount, 0)
  }

  getConfig(): GuardRailsConfig { return { ...this.config } }
}
