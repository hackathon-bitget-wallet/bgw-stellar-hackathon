import { useState, useEffect, useCallback } from 'react'
import { fetchSpending, fetchRevenue, fetchGuardRails, fetchApprovals } from '../api'
import { useWebSocket } from './useWebSocket'
import type { SpendingState, RevenueState, GuardRailsConfig, PendingApproval } from '../types'

export function useDashboardData() {
  const { connected, lastEvent } = useWebSocket()
  const [spending, setSpending] = useState<SpendingState | null>(null)
  const [revenue, setRevenue] = useState<RevenueState | null>(null)
  const [guardRails, setGuardRails] = useState<GuardRailsConfig | null>(null)
  const [approvals, setApprovals] = useState<PendingApproval[]>([])
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(async () => {
    try {
      const [s, r, g, a] = await Promise.all([
        fetchSpending(),
        fetchRevenue(),
        fetchGuardRails(),
        fetchApprovals(),
      ])
      setSpending(s)
      setRevenue(r)
      setGuardRails(g)
      setApprovals(a)
    } catch (e) {
      console.error('Failed to fetch dashboard data:', e)
    } finally {
      setLoading(false)
    }
  }, [])

  // Initial load
  useEffect(() => { refresh() }, [refresh])

  // React to WebSocket events
  useEffect(() => {
    if (!lastEvent) return
    // Refresh all data on any event (simple approach for demo)
    refresh()
  }, [lastEvent, refresh])

  return {
    spending,
    revenue,
    guardRails,
    approvals,
    loading,
    connected,
    lastEvent,
    refresh,
  }
}
