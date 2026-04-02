/**
 * Wallet Module — 真实链上交互
 * 
 * 支持：
 * - 查询多链余额（ETH, BNB, Base）
 * - 查询 ERC20 token 余额
 * - 发送交易（swap 执行）
 */

import { createPublicClient, http, formatEther, formatUnits, parseUnits, type Address } from 'viem'
import { mainnet, bsc, base } from 'viem/chains'

const RPCS = {
  eth: createPublicClient({ chain: mainnet, transport: http('https://ethereum-rpc.publicnode.com') }),
  bnb: createPublicClient({ chain: bsc, transport: http('https://bsc-rpc.publicnode.com') }),
  base: createPublicClient({ chain: base, transport: http('https://base-rpc.publicnode.com') }),
} as Record<string, ReturnType<typeof createPublicClient>>

// 主要 token 合约地址
const TOKENS: Record<string, Record<string, { contract: Address; decimals: number; symbol: string }>> = {
  eth: {
    USDT: { contract: '0xdAC17F958D2ee523a2206206994597C13D831ec7', decimals: 6, symbol: 'USDT' },
    USDC: { contract: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', decimals: 6, symbol: 'USDC' },
    DAI:  { contract: '0x6B175474E89094C44Da98b954EedeAC495271d0F', decimals: 18, symbol: 'DAI' },
    WETH: { contract: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2', decimals: 18, symbol: 'WETH' },
  },
  bnb: {
    USDT: { contract: '0x55d398326f99059fF775485246999027B3197955', decimals: 18, symbol: 'USDT' },
    USDC: { contract: '0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d', decimals: 18, symbol: 'USDC' },
    WBNB: { contract: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c', decimals: 18, symbol: 'WBNB' },
  },
  base: {
    USDC: { contract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', decimals: 6, symbol: 'USDC' },
    WETH: { contract: '0x4200000000000000000000000000000000000006', decimals: 18, symbol: 'WETH' },
  },
}

// ERC20 balanceOf ABI
const ERC20_ABI = [
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
] as const

export interface TokenBalance {
  chain: string
  symbol: string
  balance: string
  balanceRaw: string
  contract: string | 'native'
  decimals: number
  usdValue?: number
}

export interface WalletPortfolio {
  address: string
  totalUsdValue: number
  chains: {
    chain: string
    nativeBalance: string
    nativeSymbol: string
    tokens: TokenBalance[]
  }[]
  updatedAt: number
}

/**
 * 查询一个地址在多链的完整余额
 */
export async function getPortfolio(address: string, chains: string[] = ['eth', 'bnb', 'base']): Promise<WalletPortfolio> {
  const portfolio: WalletPortfolio = {
    address,
    totalUsdValue: 0,
    chains: [],
    updatedAt: Date.now(),
  }

  const results = await Promise.allSettled(
    chains.map(async (chain) => {
      const client = RPCS[chain]
      if (!client) return null

      const nativeSymbol = chain === 'eth' ? 'ETH' : chain === 'bnb' ? 'BNB' : 'ETH'

      // Native balance
      let nativeBalance = '0'
      try {
        const bal = await client.getBalance({ address: address as Address })
        nativeBalance = formatEther(bal)
      } catch {}

      // Token balances
      const tokens: TokenBalance[] = []
      const chainTokens = TOKENS[chain] || {}

      const tokenResults = await Promise.allSettled(
        Object.entries(chainTokens).map(async ([, token]) => {
          try {
            const bal = await client.readContract({
              address: token.contract,
              abi: ERC20_ABI,
              functionName: 'balanceOf',
              args: [address as Address],
            })
            const formatted = formatUnits(bal, token.decimals)
            if (Number(formatted) > 0) {
              tokens.push({
                chain,
                symbol: token.symbol,
                balance: formatted,
                balanceRaw: bal.toString(),
                contract: token.contract,
                decimals: token.decimals,
              })
            }
          } catch {}
        })
      )

      if (Number(nativeBalance) > 0) {
        tokens.unshift({
          chain,
          symbol: nativeSymbol,
          balance: nativeBalance,
          balanceRaw: parseUnits(nativeBalance, 18).toString(),
          contract: 'native',
          decimals: 18,
        })
      }

      return { chain, nativeBalance, nativeSymbol, tokens }
    })
  )

  for (const result of results) {
    if (result.status === 'fulfilled' && result.value) {
      portfolio.chains.push(result.value)
    }
  }

  return portfolio
}

/**
 * 查询单链单 token 余额
 */
export async function getTokenBalance(chain: string, address: string, tokenSymbol: string): Promise<TokenBalance | null> {
  const client = RPCS[chain]
  if (!client) return null

  // Native token
  if (['ETH', 'BNB'].includes(tokenSymbol.toUpperCase())) {
    const bal = await client.getBalance({ address: address as Address })
    return {
      chain,
      symbol: tokenSymbol,
      balance: formatEther(bal),
      balanceRaw: bal.toString(),
      contract: 'native',
      decimals: 18,
    }
  }

  const token = TOKENS[chain]?.[tokenSymbol.toUpperCase()]
  if (!token) return null

  const bal = await client.readContract({
    address: token.contract,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: [address as Address],
  })

  return {
    chain,
    symbol: token.symbol,
    balance: formatUnits(bal, token.decimals),
    balanceRaw: bal.toString(),
    contract: token.contract,
    decimals: token.decimals,
  }
}

/**
 * Query Stellar account balances via Horizon API.
 * Returns XLM native balance and any trustline asset balances.
 */
export async function getStellarBalances(publicKey: string): Promise<TokenBalance[]> {
  const horizonUrl = process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org'
  const balances: TokenBalance[] = []

  try {
    const res = await fetch(`${horizonUrl}/accounts/${publicKey}`)
    if (!res.ok) return balances
    const data = await res.json()

    for (const bal of data.balances || []) {
      if (bal.asset_type === 'native') {
        balances.push({
          chain: 'stellar',
          symbol: 'XLM',
          balance: bal.balance,
          balanceRaw: (Number(bal.balance) * 1e7).toFixed(0),
          contract: 'native',
          decimals: 7,
        })
      } else if (bal.asset_code) {
        balances.push({
          chain: 'stellar',
          symbol: bal.asset_code,
          balance: bal.balance,
          balanceRaw: (Number(bal.balance) * 1e7).toFixed(0),
          contract: bal.asset_issuer || 'unknown',
          decimals: 7,
        })
      }
    }
  } catch {}

  return balances
}

export { TOKENS }
