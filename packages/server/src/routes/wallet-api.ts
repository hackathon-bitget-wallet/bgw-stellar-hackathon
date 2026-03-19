/**
 * Wallet API — 真实链上数据
 */
import { Hono } from 'hono'
import { getPortfolio, getTokenBalance } from '../wallet'
import { bgw } from '../bgw-client'

const walletApi = new Hono()

// Demo 钱包地址 — 可通过环境变量覆盖
const DEMO_WALLET = process.env.DEMO_WALLET || '0x6Ca49e3b4085B865004606F5036317C8EA2d33e3'

// GET /api/wallet/portfolio — 获取钱包全景
walletApi.get('/api/wallet/portfolio', async (c) => {
  const address = c.req.query('address') || DEMO_WALLET
  const chains = c.req.query('chains')?.split(',') || ['tempo', 'eth', 'bnb', 'base']

  try {
    const portfolio = await getPortfolio(address, chains)

    // 用 BGW 获取 token 价格来计算 USD 价值
    let totalUsd = 0
    for (const chain of portfolio.chains) {
      for (const token of chain.tokens) {
        try {
          // Skip Tempo testnet native token (insane balance)
          if (chain.chain === 'tempo' && token.contract === 'native') {
            token.usdValue = 0
            continue
          }
          // Tempo stablecoins: $1 each (testnet)
          if (chain.chain === 'tempo') {
            token.usdValue = Number(token.balance) * 1.0
            totalUsd += token.usdValue
            continue
          }
          if (token.contract === 'native') {
            const wrapped = token.symbol === 'ETH'
              ? { chain: 'eth', contract: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2' }
              : { chain: 'bnb', contract: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c' }
            const price = await bgw.tokenPrice(wrapped.chain, wrapped.contract)
            token.usdValue = Number(token.balance) * Number(price?.price || 0)
          } else {
            const price = await bgw.tokenPrice(chain.chain, token.contract)
            token.usdValue = Number(token.balance) * Number(price?.price || 0)
          }
          totalUsd += token.usdValue || 0
        } catch {
          // 价格获取失败，跳过
        }
      }
    }
    portfolio.totalUsdValue = totalUsd

    return c.json(portfolio)
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

// GET /api/wallet/balance — 查单个 token 余额
walletApi.get('/api/wallet/balance', async (c) => {
  const address = c.req.query('address') || DEMO_WALLET
  const chain = c.req.query('chain') || 'eth'
  const token = c.req.query('token') || 'ETH'

  try {
    const balance = await getTokenBalance(chain, address, token)
    return c.json({ address, ...balance })
  } catch (e: any) {
    return c.json({ error: e.message }, 500)
  }
})

// GET /api/wallet/info — 获取钱包配置信息
walletApi.get('/api/wallet/info', (c) => {
  return c.json({
    demoWallet: DEMO_WALLET,
    supportedChains: ['tempo', 'eth', 'bnb', 'base'],
    note: 'This is a real on-chain wallet. Balances are fetched from public RPCs.',
    features: {
      portfolio: true,
      realSwap: false, // TODO: enable with private key
      realBridge: false,
      mppPayment: 'simulated', // Tempo testnet integration pending
    }
  })
})

export default walletApi
