import { useState, useEffect } from 'react'

interface TokenBalance {
  chain: string
  symbol: string
  balance: string
  contract: string
  usdValue?: number
}

interface ChainData {
  chain: string
  nativeSymbol: string
  nativeBalance: string
  tokens: TokenBalance[]
}

interface Portfolio {
  address: string
  totalUsdValue: number
  chains: ChainData[]
  updatedAt: number
}

const CHAIN_INFO: Record<string, { name: string; color: string; icon: string }> = {
  tempo: { name: 'Tempo (Testnet)', color: 'text-purple-400', icon: '⏱' },
  eth: { name: 'Ethereum', color: 'text-blue-400', icon: '⟠' },
  bnb: { name: 'BNB Chain', color: 'text-yellow-400', icon: '⬡' },
  base: { name: 'Base', color: 'text-blue-300', icon: '🔵' },
}

export function WalletView() {
  const [portfolio, setPortfolio] = useState<Portfolio | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [walletAddress, setWalletAddress] = useState('')
  const [inputAddress, setInputAddress] = useState('')

  const fetchPortfolio = async (addr?: string) => {
    setLoading(true)
    setError(null)
    try {
      const url = addr
        ? `/api/wallet/portfolio?address=${addr}`
        : '/api/wallet/portfolio'
      const res = await fetch(url)
      const data = await res.json()
      if (data.error) throw new Error(data.error)
      setPortfolio(data)
      setWalletAddress(data.address)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { fetchPortfolio() }, [])

  const handleLookup = () => {
    if (inputAddress.startsWith('0x') && inputAddress.length === 42) {
      fetchPortfolio(inputAddress)
    }
  }

  const totalTokens = portfolio?.chains.reduce((sum, c) => sum + c.tokens.length, 0) || 0
  const hasAssets = totalTokens > 0

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="card-header mb-0">Wallet Portfolio</h3>
          <p className="text-[10px] text-gray-600 mt-0.5">Real on-chain balances via public RPCs</p>
        </div>
        <button
          onClick={() => fetchPortfolio(walletAddress)}
          className="text-xs text-blue-400 hover:text-blue-300"
          disabled={loading}
        >
          {loading ? '...' : '↻ Refresh'}
        </button>
      </div>

      {/* Address lookup */}
      <div className="flex gap-2 mb-2">
        <input
          type="text"
          value={inputAddress}
          onChange={e => setInputAddress(e.target.value)}
          placeholder={walletAddress || '0x... wallet address'}
          className="flex-1 bg-gray-950 border border-gray-700 rounded-lg px-3 py-1.5 text-xs text-white placeholder-gray-600 focus:border-blue-500 outline-none font-mono"
        />
        <button
          onClick={handleLookup}
          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white text-xs rounded-lg"
        >
          Lookup
        </button>
      </div>
      {/* Quick presets */}
      <div className="flex gap-1.5 mb-4 flex-wrap">
        {[
          { label: 'Demo Wallet', addr: '0x6Ca49e3b4085B865004606F5036317C8EA2d33e3' },
          { label: 'Vitalik.eth', addr: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045' },
          { label: 'Binance Hot', addr: '0x28C6c06298d514Db089934071355E5743bf21d60' },
        ].map(p => (
          <button
            key={p.label}
            onClick={() => { setInputAddress(p.addr); fetchPortfolio(p.addr) }}
            className="px-2 py-0.5 bg-gray-800 hover:bg-gray-700 text-gray-400 text-[10px] rounded border border-gray-700"
          >
            {p.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="text-xs text-red-400 mb-3">Error: {error}</div>
      )}

      {loading ? (
        <div className="text-center py-8 text-gray-600 text-sm">Querying chains...</div>
      ) : portfolio ? (
        <>
          {/* Total Value */}
          <div className="text-center py-3 mb-4 bg-gray-950 rounded-lg">
            <div className="text-xs text-gray-500">Total Value</div>
            <div className="text-2xl font-bold text-white">
              {portfolio.totalUsdValue > 0
                ? `$${portfolio.totalUsdValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : hasAssets ? 'Price data pending...' : '$0.00'
              }
            </div>
            <div className="text-[10px] text-gray-600 font-mono mt-1">
              {walletAddress.slice(0, 6)}...{walletAddress.slice(-4)}
            </div>
          </div>

          {/* Chain breakdown */}
          {!hasAssets ? (
            <div className="text-center py-6 text-gray-600 text-sm">
              <p>No assets found on this address</p>
              <p className="text-xs mt-1">Try looking up a different wallet, or fund this demo wallet</p>
            </div>
          ) : (
            <div className="space-y-3">
              {portfolio.chains.map(chain => {
                if (chain.tokens.length === 0) return null
                const info = CHAIN_INFO[chain.chain] || { name: chain.chain, color: 'text-gray-400', icon: '●' }
                return (
                  <div key={chain.chain} className="bg-gray-950 rounded-lg p-3">
                    <div className="flex items-center gap-2 mb-2">
                      <span>{info.icon}</span>
                      <span className={`text-xs font-bold ${info.color}`}>{info.name}</span>
                    </div>
                    <div className="space-y-1.5">
                      {chain.tokens.map((token, i) => (
                        <div key={i} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span className="text-gray-300 font-medium">{token.symbol}</span>
                            {token.contract !== 'native' && (
                              <span className="text-[9px] text-gray-700 font-mono">
                                {token.contract.slice(0, 6)}...{token.contract.slice(-4)}
                              </span>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="text-white font-mono">
                              {Number(token.balance).toLocaleString(undefined, { maximumFractionDigits: 4 })}
                            </span>
                            {token.usdValue !== undefined && token.usdValue > 0 && (
                              <span className="text-gray-500 ml-2">
                                ${token.usdValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          <div className="text-[10px] text-gray-700 mt-3 text-right">
            Updated {new Date(portfolio.updatedAt).toLocaleTimeString()}
          </div>
        </>
      ) : null}
    </div>
  )
}
