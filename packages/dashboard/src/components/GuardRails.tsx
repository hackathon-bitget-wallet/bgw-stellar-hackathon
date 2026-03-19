import { useState } from 'react'
import { ShieldCheck } from 'lucide-react'
import type { GuardRailsConfig } from '../types'
import { updateGuardRails } from '../api'

export function GuardRails({
  config,
  onUpdate,
}: {
  config: GuardRailsConfig | null
  onUpdate: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<Partial<GuardRailsConfig>>({})

  if (!config) return <div className="card animate-pulse h-48" />

  const startEdit = () => {
    setForm({
      dailyLimit: config.dailyLimit,
      perTxMax: config.perTxMax,
      maxDeposit: config.maxDeposit,
    })
    setEditing(true)
  }

  const save = async () => {
    await updateGuardRails(form)
    setEditing(false)
    onUpdate()
  }

  const expiresIn = Math.max(0, Math.floor((config.expiresAt - Date.now()) / 3600000))

  return (
    <div className="card">
      <div className="card-header flex items-center justify-between">
        <span><ShieldCheck className="inline-block w-4 h-4" /> Guard Rails</span>
        {!editing && (
          <button
            onClick={startEdit}
            className="text-xs text-brand-400 hover:text-brand-300 transition-colors"
          >
            Edit
          </button>
        )}
      </div>

      {editing ? (
        <div className="space-y-3">
          {[
            { key: 'dailyLimit', label: 'Daily Limit ($)' },
            { key: 'perTxMax', label: 'Per-TX Max ($)' },
            { key: 'maxDeposit', label: 'Max Deposit ($)' },
          ].map(({ key, label }) => (
            <div key={key}>
              <label className="text-xs text-gray-500">{label}</label>
              <input
                type="number"
                className="w-full mt-1 px-3 py-1.5 bg-gray-800 border border-gray-700 rounded-lg text-white text-sm focus:outline-none focus:border-brand-500"
                value={(form as any)[key] ?? ''}
                onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}
              />
            </div>
          ))}
          <div className="flex gap-2">
            <button
              onClick={save}
              className="px-3 py-1.5 bg-brand-600 text-white text-sm rounded-lg hover:bg-brand-700 transition-colors"
            >
              Save
            </button>
            <button
              onClick={() => setEditing(false)}
              className="px-3 py-1.5 bg-gray-800 text-gray-400 text-sm rounded-lg hover:bg-gray-700 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {[
            { label: 'Daily Limit', value: `$${config.dailyLimit}` },
            { label: 'Per-TX Max', value: `$${config.perTxMax}` },
            { label: 'Max Deposit', value: `$${config.maxDeposit}` },
            { label: 'Expires In', value: `${expiresIn}h` },
            { label: 'Whitelist', value: config.whitelistedServices.length > 0 ? config.whitelistedServices.join(', ') : 'All services' },
          ].map(({ label, value }) => (
            <div key={label} className="flex justify-between items-center">
              <span className="text-sm text-gray-500">{label}</span>
              <span className="text-sm font-mono text-gray-200">{value}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
