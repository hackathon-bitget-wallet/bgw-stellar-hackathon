import { DollarSign } from 'lucide-react'
import type { RevenueState } from '../types'

export function ServerRevenue({ data }: { data: RevenueState | null }) {
  if (!data) return <div className="card animate-pulse h-32" />

  return (
    <div className="card">
      <div className="card-header"><DollarSign className="inline-block w-4 h-4" /> Server Revenue (x402 Income)</div>

      <div className="flex items-baseline gap-3 mb-4">
        <span className="text-3xl font-bold text-emerald-400">
          ${data.totalRevenue.toFixed(3)}
        </span>
        <span className="text-gray-500">
          from {data.totalCalls} calls
        </span>
      </div>

      {data.endpoints.length === 0 ? (
        <div className="text-sm text-gray-600">
          No revenue yet. Other agents haven't called paid endpoints.
        </div>
      ) : (
        <div className="space-y-2">
          {data.endpoints.map((ep) => (
            <div
              key={ep.endpoint}
              className="flex items-center justify-between py-2 px-3 rounded-lg bg-gray-800/50"
            >
              <div className="min-w-0">
                <div className="text-sm font-mono text-gray-300 truncate">
                  {ep.endpoint}
                </div>
                <div className="text-xs text-gray-600">
                  {ep.calls} calls
                </div>
              </div>
              <div className="text-emerald-400 font-mono font-semibold text-sm shrink-0 ml-4">
                +${ep.revenue.toFixed(3)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
