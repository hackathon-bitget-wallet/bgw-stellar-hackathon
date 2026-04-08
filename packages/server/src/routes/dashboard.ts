// Dashboard REST API — 人类监管控制台
import { Hono } from 'hono'
import { store } from '../store'
import { getStellarBalances } from '../wallet'

const dashboard = new Hono()

dashboard.get('/api/dashboard/spending', (c) => c.json(store.getSpendingState()))
dashboard.get('/api/dashboard/revenue', (c) => c.json(store.getRevenueState()))

dashboard.get('/api/dashboard/guard-rails', (c) => c.json(store.getGuardRails()))
dashboard.put('/api/dashboard/guard-rails', async (c) => {
  const config = await c.req.json()
  store.updateGuardRails(config)
  store.broadcast({ type: 'guard-rails-update', config })
  return c.json({ success: true, config: store.getGuardRails() })
})

dashboard.get('/api/dashboard/approvals', (c) => c.json(store.getPendingApprovals()))
dashboard.post('/api/dashboard/approvals/:id/resolve', async (c) => {
  const id = c.req.param('id')
  const { action } = await c.req.json()
  const result = store.resolveApproval(id, action)
  store.broadcast({ type: 'approval-resolved', id, action })
  return c.json(result)
})

dashboard.get('/api/dashboard/identities', async (c) => {
  const stellarAddress = process.env.STELLAR_RECIPIENT
  let stellarBalances: Awaited<ReturnType<typeof getStellarBalances>> = []
  if (stellarAddress) {
    try { stellarBalances = await getStellarBalances(stellarAddress) } catch {}
  }

  return c.json({
    stellarPayer: stellarAddress
      ? { type: 'stellar', address: stellarAddress, network: process.env.X402_NETWORK || 'stellar:testnet', role: 'x402 payment recipient', balances: stellarBalances }
      : null,
    evmExecutor: process.env.EVM_EXECUTOR_PRIVATE_KEY
      ? { type: 'evm', address: '(configured)', role: 'BGW on-chain execution' }
      : null,
    rail: 'x402-stellar',
  })
})

dashboard.post('/api/dashboard/emergency/freeze', (c) => {
  store.setFrozen(true)
  store.broadcast({ type: 'emergency', action: 'freeze' })
  return c.json({ success: true, frozen: true })
})

dashboard.post('/api/dashboard/emergency/unfreeze', (c) => {
  store.setFrozen(false)
  store.broadcast({ type: 'emergency', action: 'unfreeze' })
  return c.json({ success: true, frozen: false })
})

export default dashboard
