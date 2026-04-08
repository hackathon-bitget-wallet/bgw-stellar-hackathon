import { Lock, CircleCheck, CircleDot, AlertTriangle } from 'lucide-react'
import { emergencyFreeze, emergencyUnfreeze } from '../api'

export function EmergencyControls({
  frozen,
  onUpdate,
}: {
  frozen: boolean
  onUpdate: () => void
}) {
  const handleFreeze = async () => {
    if (!confirm('Freeze all agent spending? This will block all x402 payments.')) return
    await emergencyFreeze()
    onUpdate()
  }

  const handleUnfreeze = async () => {
    await emergencyUnfreeze()
    onUpdate()
  }

  return (
    <div className="flex items-center gap-3">
      {frozen ? (
        <>
          <span className="badge badge-red text-sm"><Lock className="inline-block w-3 h-3" /> FROZEN</span>
          <button
            onClick={handleUnfreeze}
            className="px-4 py-2 bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-medium rounded-lg transition-colors"
          >
            <CircleCheck className="inline-block w-3 h-3" /> Unfreeze
          </button>
        </>
      ) : (
        <button
          onClick={handleFreeze}
          className="px-4 py-2 bg-red-700 hover:bg-red-600 text-white text-sm font-medium rounded-lg transition-colors"
        >
          <CircleDot className="inline-block w-3 h-3" /> Emergency Freeze
        </button>
      )}
    </div>
  )
}
