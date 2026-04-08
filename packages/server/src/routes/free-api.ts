// 免费端点 — 引流层，不需要 x402 付费
import { Hono } from 'hono'
import { bgw } from '../bgw-client'

const freeApi = new Hono()

// ETH USDT contract as default for demo
const DEFAULT_CONTRACTS: Record<string, string> = {
  eth: '0xdac17f958d2ee523a2206206994597c13d831ec7',
  bnb: '0x55d398326f99059fF775485246999027B3197955',
  base: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  sol: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
}

freeApi.get('/api/free/token-price', async (c) => {
  const chain = c.req.query('chain') || 'eth'
  const contract = c.req.query('contract') || DEFAULT_CONTRACTS[chain] || ''
  const data = await bgw.tokenPrice(chain, contract)
  return c.json(data)
})

freeApi.get('/api/free/token-info', async (c) => {
  const chain = c.req.query('chain') || 'eth'
  const contract = c.req.query('contract') || DEFAULT_CONTRACTS[chain] || ''
  const data = await bgw.tokenInfo(chain, contract)
  return c.json(data)
})

freeApi.get('/api/free/search', async (c) => {
  const keyword = c.req.query('keyword') || 'ETH'
  const chain = c.req.query('chain')
  const data = await bgw.searchTokens(keyword, chain || undefined)
  return c.json(data)
})

export default freeApi
