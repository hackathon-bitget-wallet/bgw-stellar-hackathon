import { ClipboardList } from 'lucide-react'
import type { PendingApproval } from '../types'
import { resolveApproval } from '../api'

function timeAgo(ts: number): string {
  const diff = Date.now() - ts
  if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`
  return `${Math.floor(diff / 3600000)}h ago`
}

export function ApprovalQueue({
  approvals,
  onUpdate,
}: {
  approvals: PendingApproval[]
  onUpdate: () => void
}) {
  const handleResolve = async (id: string, action: 'approve' | 'reject') => {
    await resolveApproval(id, action)
    onUpdate()
  }

  return (
    <div className="card">
      <div className="card-header flex items-center justify-between">
        <span><ClipboardList className="inline-block w-4 h-4" /> Approval Queue</span>
        {approvals.length > 0 && (
          <span className="badge badge-yellow">{approvals.length} pending</span>
        )}
      </div>

      {approvals.length === 0 ? (
        <div className="text-center text-gray-600 py-6 text-sm">
          No pending approvals
        </div>
      ) : (
        <div className="space-y-3">
          {approvals.map((a) => (
            <div
              key={a.id}
              className="p-3 rounded-lg bg-yellow-900/10 border border-yellow-900/30"
            >
              <div className="flex justify-between items-start mb-2">
                <div>
                  <div className="text-sm font-medium text-gray-200">{a.service}</div>
                  <div className="text-xs text-gray-500">{a.reason}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-mono text-yellow-400">${a.amount.toFixed(3)}</div>
                  <div className="text-xs text-gray-600">{timeAgo(a.timestamp)}</div>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => handleResolve(a.id, 'approve')}
                  className="flex-1 px-3 py-1.5 bg-emerald-800/50 text-emerald-400 text-xs rounded-lg hover:bg-emerald-800 transition-colors"
                >
                  ✓ Approve
                </button>
                <button
                  onClick={() => handleResolve(a.id, 'reject')}
                  className="flex-1 px-3 py-1.5 bg-red-800/50 text-red-400 text-xs rounded-lg hover:bg-red-800 transition-colors"
                >
                  ✕ Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
