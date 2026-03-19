import type { ReactNode } from 'react'
import { Zap, ArrowLeftRight, Cable, Loader2, ClipboardList } from 'lucide-react'
import type { Transaction } from '../types'

const typeIcons: Record<string, ReactNode> = {
  'mpp-charge': <Zap className="w-5 h-5" />,
  'mpp-session': <ArrowLeftRight className="w-5 h-5" />,
  'cross-chain': <Cable className="w-5 h-5" />,
  'approval-pending': <Loader2 className="w-5 h-5 animate-spin" />,
}

const statusColors: Record<string, string> = {
  success: 'text-emerald-400',
  pending: 'text-yellow-400',
  rejected: 'text-red-400',
}

function timeAgo(ts: number): string {
  const diff = Date.now() - ts
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
  return `${Math.floor(diff / 3600000)}h ago`
}

export function TransactionFeed({ transactions }: { transactions: Transaction[] }) {
  const sorted = [...transactions].sort((a, b) => b.timestamp - a.timestamp)

  return (
    <div className="card">
      <div className="card-header flex items-center justify-between">
        <span><ClipboardList className="inline-block w-4 h-4" /> Transaction Feed</span>
        <span className="text-xs text-gray-600">{sorted.length} txns</span>
      </div>

      {sorted.length === 0 ? (
        <div className="text-center text-gray-600 py-8">
          No transactions yet. Run the agent demo to see them appear here.
        </div>
      ) : (
        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
          {sorted.map((tx) => (
            <div
              key={tx.id}
              className="flex items-center gap-3 py-2 px-3 rounded-lg bg-gray-800/50 hover:bg-gray-800 transition-colors animate-slide-in"
            >
              <span className="text-lg flex items-center">{typeIcons[tx.type] || <Zap className="w-5 h-5" />}</span>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-200 truncate">
                  {tx.service}
                </div>
                <div className="text-xs text-gray-500">
                  {tx.type} · {tx.method}
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className={`text-sm font-mono font-semibold ${statusColors[tx.status]}`}>
                  -${tx.amount.toFixed(3)}
                </div>
                <div className="text-xs text-gray-600">{timeAgo(tx.timestamp)}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
