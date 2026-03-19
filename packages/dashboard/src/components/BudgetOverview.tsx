import { Wallet, Lock } from 'lucide-react'
import type { SpendingState } from '../types'

export function BudgetOverview({ data }: { data: SpendingState | null }) {
  if (!data) return <div className="card animate-pulse h-40" />

  const pct = Math.min(100, (data.dailySpent / data.dailyLimit) * 100)
  const barColor = data.frozen
    ? 'bg-red-500'
    : pct > 80
    ? 'bg-yellow-500'
    : 'bg-emerald-500'

  return (
    <div className="card">
      <div className="card-header flex items-center justify-between">
        <span><Wallet className="inline-block w-4 h-4" /> Budget Overview</span>
        {data.frozen && (
          <span className="badge badge-red"><Lock className="inline-block w-3 h-3" /> FROZEN</span>
        )}
      </div>

      {/* Main number */}
      <div className="flex items-baseline gap-2 mb-4">
        <span className="text-3xl font-bold text-white">
          ${data.dailySpent.toFixed(2)}
        </span>
        <span className="text-gray-500">
          / ${data.dailyLimit.toFixed(2)} daily limit
        </span>
      </div>

      {/* Progress bar */}
      <div className="w-full bg-gray-800 rounded-full h-3 mb-2">
        <div
          className={`h-3 rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="flex justify-between text-sm text-gray-500">
        <span>{pct.toFixed(1)}% used</span>
        <span>${data.remaining.toFixed(2)} remaining</span>
      </div>

      {/* Quick stats */}
      <div className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-gray-800">
        <div>
          <div className="text-xs text-gray-500">Transactions</div>
          <div className="text-lg font-semibold">{data.transactions.length}</div>
        </div>
        <div>
          <div className="text-xs text-gray-500">Avg per tx</div>
          <div className="text-lg font-semibold">
            ${data.transactions.length > 0
              ? (data.dailySpent / data.transactions.length).toFixed(3)
              : '0.000'}
          </div>
        </div>
      </div>
    </div>
  )
}
