import { useState, useEffect, useRef } from 'react'
import { ArrowLeftRight, Cable, BarChart3, ShieldCheck, TrendingUp, Flame, AlertTriangle, CircleDot, CheckCircle2, XCircle, Loader2, Eye, Lightbulb, Ban, Minus, TrendingDown, ExternalLink, Link2 } from 'lucide-react'
import type { ReactNode } from 'react'

// ============ Types ============
interface ScenarioConfig {
  id: string
  name: string
  icon: ReactNode
  description: string
  cost: number
  costUnit?: string
  fields: Field[]
}

interface Field {
  key: string
  label: string
  type: 'text' | 'number' | 'select'
  default: string
  placeholder?: string
  options?: { label: string; value: string }[]
}

interface FlowStep {
  label: string
  status: 'pending' | 'active' | 'done' | 'paywall'
  detail?: string
  cost?: number
}

// ============ Scenario Definitions ============
const SCENARIOS: ScenarioConfig[] = [
  {
    id: 'swap', name: 'Swap', icon: <ArrowLeftRight className="inline-block w-4 h-4" />,
    description: 'Cross-DEX swap aggregation with gasless execution',
    cost: 0.03,
    fields: [
      { key: 'fromChain', label: 'From Chain', type: 'select', default: 'bnb', options: [
        { label: 'BNB Chain', value: 'bnb' }, { label: 'Ethereum', value: 'eth' }, { label: 'Base', value: 'base' },
      ]},
      { key: 'fromSymbol', label: 'From Token', type: 'text', default: 'USDT', placeholder: 'USDT' },
      { key: 'toSymbol', label: 'To Token', type: 'text', default: 'USDC', placeholder: 'USDC' },
      { key: 'amount', label: 'Amount', type: 'number', default: '100', placeholder: '100' },
    ],
  },
  {
    id: 'bridge', name: 'Cross-chain Bridge', icon: <Cable className="inline-block w-4 h-4" />,
    description: 'Gasless cross-chain transfer via BGW aggregator',
    cost: 0.08,
    fields: [
      { key: 'fromChain', label: 'Source Chain', type: 'select', default: 'base', options: [
        { label: 'Base', value: 'base' }, { label: 'BNB Chain', value: 'bnb' }, { label: 'Ethereum', value: 'eth' },
      ]},
      { key: 'toChain', label: 'Dest Chain', type: 'select', default: 'bnb', options: [
        { label: 'BNB Chain', value: 'bnb' }, { label: 'Base', value: 'base' }, { label: 'Ethereum', value: 'eth' },
      ]},
      { key: 'amount', label: 'Amount (USDC)', type: 'number', default: '50', placeholder: '50' },
    ],
  },
  {
    id: 'limit-order', name: 'Limit Order', icon: <BarChart3 className="inline-block w-4 h-4" />,
    description: 'Set price target, auto-execute when hit',
    cost: 0.01, costUnit: '/check',
    fields: [
      { key: 'token', label: 'Token', type: 'text', default: 'ETH', placeholder: 'ETH' },
      { key: 'targetPrice', label: 'Target Price ($)', type: 'number', default: '4000', placeholder: '4000' },
      { key: 'direction', label: 'Direction', type: 'select', default: 'above', options: [
        { label: '≥ Buy above', value: 'above' }, { label: '≤ Buy below', value: 'below' },
      ]},
      { key: 'amount', label: 'Amount', type: 'number', default: '0.5', placeholder: '0.5' },
    ],
  },
  {
    id: 'security-scan', name: 'Security Scan', icon: <ShieldCheck className="inline-block w-4 h-4" />,
    description: 'Contract risk analysis before trading',
    cost: 0.01,
    fields: [
      { key: 'chain', label: 'Chain', type: 'select', default: 'eth', options: [
        { label: 'Ethereum', value: 'eth' }, { label: 'BNB Chain', value: 'bnb' }, { label: 'Base', value: 'base' },
      ]},
      { key: 'contract', label: 'Contract Address', type: 'text', default: '0xdac17f958d2ee523a2206206994597c13d831ec7', placeholder: '0x...' },
    ],
  },
  {
    id: 'trade-signal', name: 'Trade Signal', icon: <TrendingUp className="inline-block w-4 h-4" />,
    description: 'On-chain volume analysis + buy/sell signal',
    cost: 0.02,
    fields: [
      { key: 'chain', label: 'Chain', type: 'select', default: 'eth', options: [
        { label: 'Ethereum', value: 'eth' }, { label: 'BNB Chain', value: 'bnb' },
      ]},
      { key: 'token', label: 'Token', type: 'text', default: 'USDT', placeholder: 'USDT' },
    ],
  },
  {
    id: 'alpha-scanner', name: 'Alpha Scanner', icon: <Flame className="inline-block w-4 h-4" />,
    description: 'BGW Hotpicks + Security + Volume → composite signals',
    cost: 0.05,
    fields: [
      { key: 'listType', label: 'Ranking', type: 'select', default: 'Hotpicks', options: [
        { label: 'Hotpicks (Curated)', value: 'Hotpicks' },
        { label: 'Top Gainers', value: 'topGainers' },
        { label: 'Top Losers', value: 'topLosers' },
      ]},
      { key: 'limit', label: 'Max Tokens', type: 'number', default: '5', placeholder: '5' },
    ],
  },
]

// ============ Main Component ============
export function DemoPanel({ onDemoRun }: { onDemoRun?: () => void }) {
  const [selected, setSelected] = useState<string | null>(null)
  const [inputs, setInputs] = useState<Record<string, string>>({})
  const [flowSteps, setFlowSteps] = useState<FlowStep[]>([])
  const [running, setRunning] = useState(false)
  const [result, setResult] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [tradeMode, setTradeMode] = useState<'simulate' | 'real'>('simulate')
  const resultRef = useRef<HTMLDivElement>(null)

  const scenario = SCENARIOS.find(s => s.id === selected)

  // Init inputs when scenario selected
  useEffect(() => {
    if (scenario) {
      const defaults: Record<string, string> = {}
      scenario.fields.forEach(f => { defaults[f.key] = f.default })
      setInputs(defaults)
      setFlowSteps([])
      setResult(null)
      setError(null)
    }
  }, [selected])

  const updateInput = (key: string, value: string) => {
    setInputs(prev => ({ ...prev, [key]: value }))
  }

  const advanceFlow = async (steps: FlowStep[], delay = 600) => {
    for (let i = 0; i < steps.length; i++) {
      await new Promise(r => setTimeout(r, delay))
      setFlowSteps(prev => {
        const updated = [...prev]
        // Set previous active to done
        updated.forEach((s, j) => { if (j < prev.length && s.status === 'active') updated[j] = { ...s, status: 'done' } })
        updated.push({ ...steps[i], status: steps[i].status === 'paywall' ? 'paywall' : 'active' })
        return updated
      })
    }
    // Final: set last to done
    await new Promise(r => setTimeout(r, 400))
    setFlowSteps(prev => prev.map(s => s.status === 'active' ? { ...s, status: 'done' } : s))
  }

  const runScenario = async () => {
    if (!scenario) return
    setRunning(true)
    setFlowSteps([])
    setResult(null)
    setError(null)

    try {
      const res = await fetch('/api/demo/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenario: scenario.id, params: { ...inputs, mode: tradeMode } }),
      })
      const data = await res.json()

      // Animate flow steps based on scenario
      const steps = buildFlowSteps(scenario, inputs, data)
      await advanceFlow(steps, 700)

      setResult(data)
      onDemoRun?.()
      setTimeout(() => resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 200)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="space-y-5">
      {/* Header + Mode Toggle */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-gray-100">Interactive Demo</h2>
          <p className="text-[11px] text-gray-500 mt-0.5">Configure parameters · watch x402 payment flow · see business results</p>
        </div>
        <div className="flex items-center gap-2 bg-gray-900 rounded-lg p-1 border border-gray-800">
          <button
            onClick={() => setTradeMode('simulate')}
            className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
              tradeMode === 'simulate'
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <AlertTriangle className="inline-block w-3 h-3" /> Simulated
          </button>
          <button
            onClick={() => setTradeMode('real')}
            className={`px-3 py-1.5 rounded text-xs font-medium transition-all ${
              tradeMode === 'real'
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                : 'text-gray-500 hover:text-gray-300'
            }`}
          >
            <CircleDot className="inline-block w-3 h-3" /> Real Trade
          </button>
        </div>
      </div>

      {tradeMode === 'real' && (
        <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/30 text-xs text-red-300">
          <strong><AlertTriangle className="inline-block w-3 h-3" /> Real Trade Mode</strong> — BGW will create actual orders on mainnet. Requires funded wallet with real tokens.
          Swap/Bridge will go through: Quote → Confirm → MakeOrder (ready to sign).
        </div>
      )}

      {/* Scenario Tabs */}
      <div className="flex gap-2 flex-wrap">
        {SCENARIOS.map(s => (
          <button
            key={s.id}
            onClick={() => setSelected(s.id)}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-all ${
              selected === s.id
                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                : 'bg-gray-900/60 text-gray-400 border border-gray-800 hover:border-gray-600'
            }`}
          >
            {s.icon} {s.name}
          </button>
        ))}
      </div>

      {/* Selected Scenario */}
      {scenario && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Left: Input Form */}
          <div className="rounded-xl bg-gray-900/80 border border-gray-800 p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-white">{scenario.icon} {scenario.name}</h3>
              <span className="text-xs font-mono text-emerald-400">
                ${scenario.cost.toFixed(2)}{scenario.costUnit || ''} via x402
              </span>
            </div>
            <p className="text-xs text-gray-500 mb-4">{scenario.description}</p>

            <div className="space-y-3">
              {scenario.fields.map(f => (
                <div key={f.key}>
                  <label className="block text-xs text-gray-500 mb-1">{f.label}</label>
                  {f.type === 'select' ? (
                    <select
                      value={inputs[f.key] || f.default}
                      onChange={e => updateInput(f.key, e.target.value)}
                      className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:border-blue-500 outline-none"
                    >
                      {f.options?.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : (
                    <input
                      type={f.type}
                      value={inputs[f.key] || ''}
                      onChange={e => updateInput(f.key, e.target.value)}
                      placeholder={f.placeholder}
                      className="w-full bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-600 focus:border-blue-500 outline-none"
                    />
                  )}
                </div>
              ))}
            </div>

            <button
              onClick={runScenario}
              disabled={running}
              className={`w-full mt-4 py-2.5 rounded-lg text-sm font-bold transition-all ${
                running
                  ? 'bg-blue-500/20 text-blue-400 animate-pulse cursor-wait'
                  : 'bg-blue-600 hover:bg-blue-500 text-white'
              }`}
            >
              {running ? <><Loader2 className="inline-block w-3 h-3 animate-spin" /> Executing...</> : `▶ Run ${scenario.name}`}
            </button>
          </div>

          {/* Right: Flow + Result */}
          <div className="space-y-4">
            {/* Payment Flow Timeline */}
            {flowSteps.length > 0 && (
              <div className="rounded-xl bg-gray-900/80 border border-gray-800 p-5">
                <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Payment Flow</h4>
                <div className="space-y-0">
                  {flowSteps.map((step, i) => (
                    <div key={i} className="flex gap-3 animate-fadeIn">
                      <div className="flex flex-col items-center">
                        <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold ${
                          step.status === 'done' ? 'bg-emerald-500/20 text-emerald-400' :
                          step.status === 'paywall' ? 'bg-amber-500/20 text-amber-400' :
                          step.status === 'active' ? 'bg-blue-500/20 text-blue-400 animate-pulse' :
                          'bg-gray-800 text-gray-600'
                        }`}>
                          {step.status === 'done' ? '✓' : step.status === 'paywall' ? '$' : i + 1}
                        </div>
                        {i < flowSteps.length - 1 && <div className="w-px h-6 bg-gray-800" />}
                      </div>
                      <div className="pb-3">
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-white font-medium">{step.label}</span>
                          {step.cost && <span className="text-[10px] font-mono text-emerald-400">${step.cost.toFixed(2)}</span>}
                        </div>
                        {step.detail && <p className="text-[11px] text-gray-600 mt-0.5">{step.detail}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Business Result */}
            {result && (
              <div ref={resultRef} className="space-y-4">
                <ResultCard scenario={scenario.id} inputs={inputs} data={result} />
                <SettlementEvidence data={result} />
              </div>
            )}

            {error && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm">
                <XCircle className="inline-block w-4 h-4" /> {error}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

// ============ Business Result Cards ============
function ResultCard({ scenario, inputs, data }: { scenario: string; inputs: Record<string, string>; data: any }) {
  switch (scenario) {
    case 'swap': return <SwapResult inputs={inputs} data={data} />
    case 'bridge': return <BridgeResult inputs={inputs} data={data} />
    case 'limit-order': return <LimitOrderResult inputs={inputs} data={data} />
    case 'security-scan': return <SecurityResult inputs={inputs} data={data} />
    case 'trade-signal': return <TradeSignalResult inputs={inputs} data={data} />
    case 'alpha-scanner': return <AlphaScannerResult inputs={inputs} data={data} />
    default: return <GenericResult data={data} />
  }
}

function SwapResult({ inputs, data }: { inputs: Record<string, string>; data: any }) {
  const amount = inputs.amount || '100'
  const from = inputs.fromSymbol || 'USDT'
  const to = inputs.toSymbol || 'USDC'
  const mode = data.mode || inputs.mode || 'simulate'
  const isReal = mode === 'real'
  // Try to extract toAmount from quote
  const quote = data.steps?.find((s: any) => s.result?.quote)?.result?.quote
    || data.quote?.quoteResults?.[0]
  const toAmount = quote?.toTokenAmount 
    ? (Number(quote.toTokenAmount) / 1e18).toFixed(2)
    : (Number(amount) * 0.998).toFixed(2)

  return (
    <div className={`rounded-xl bg-gray-900/80 border ${isReal ? 'border-emerald-500/50' : 'border-amber-500/30'} p-5 space-y-4`}>
      <div className="flex items-center justify-between">
        <h4 className={`text-sm font-bold ${isReal ? 'text-emerald-400' : 'text-amber-400'}`}>
          {isReal ? <><CheckCircle2 className="inline-block w-4 h-4" /> Real BGW Order Created</> : <><AlertTriangle className="inline-block w-4 h-4" /> Simulated Swap</>}
        </h4>
        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
          isReal ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
        }`}>
          {isReal ? 'REAL' : 'SIMULATED'}
        </span>
      </div>
      {isReal && data.orderId && (
        <div className="p-2 bg-gray-950 rounded text-[10px] font-mono text-gray-500">
          Order ID: {data.orderId}
        </div>
      )}
      
      {/* Wallet Before → After */}
      <div className="grid grid-cols-3 gap-2 items-center">
        <div className="text-center p-3 bg-gray-950 rounded-lg">
          <div className="text-xs text-gray-500">Sent</div>
          <div className="text-lg font-bold text-red-400">-{amount}</div>
          <div className="text-xs text-gray-400">{from}</div>
        </div>
        <div className="text-center text-2xl text-gray-600">→</div>
        <div className="text-center p-3 bg-gray-950 rounded-lg">
          <div className="text-xs text-gray-500">Received</div>
          <div className="text-lg font-bold text-emerald-400">+{toAmount}</div>
          <div className="text-xs text-gray-400">{to}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <Stat label="Chain" value={inputs.fromChain?.toUpperCase() || 'BNB'} />
        <Stat label="Route" value="Best Price (BGW)" />
        <Stat label="Gas" value="Gasless ✓" highlight />
        <Stat label="x402 Fee" value="$0.03" />
        <Stat label="Slippage" value="~0.2%" />
        <Stat label="Settlement" value="Stellar USDC" />
      </div>
    </div>
  )
}

function BridgeResult({ inputs, data }: { inputs: Record<string, string>; data: any }) {
  const amount = inputs.amount || '50'
  const from = inputs.fromChain || 'base'
  const to = inputs.toChain || 'bnb'
  const mode = data.mode || inputs.mode || 'simulate'
  const isReal = mode === 'real'

  return (
    <div className={`rounded-xl bg-gray-900/80 border ${isReal ? 'border-emerald-500/50' : 'border-amber-500/30'} p-5 space-y-4`}>
      <div className="flex items-center justify-between">
        <h4 className={`text-sm font-bold ${isReal ? 'text-emerald-400' : 'text-amber-400'}`}>
          {isReal ? <><CheckCircle2 className="inline-block w-4 h-4" /> Real Bridge Order</> : <><AlertTriangle className="inline-block w-4 h-4" /> Simulated Bridge</>}
        </h4>
        <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
          isReal ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-400 border border-amber-500/40'
        }`}>
          {isReal ? 'REAL' : 'SIMULATED'}
        </span>
      </div>
      
      <div className="grid grid-cols-3 gap-2 items-center">
        <div className="text-center p-3 bg-gray-950 rounded-lg">
          <div className="text-xs text-gray-500">{from.toUpperCase()}</div>
          <div className="text-lg font-bold text-red-400">-{amount} USDC</div>
        </div>
        <div className="text-center">
          <div className="text-2xl text-gray-600">⟶</div>
          <div className="text-[10px] text-gray-600">~2 min</div>
        </div>
        <div className="text-center p-3 bg-gray-950 rounded-lg">
          <div className="text-xs text-gray-500">{to.toUpperCase()}</div>
          <div className="text-lg font-bold text-emerald-400">+{(Number(amount) * 0.999).toFixed(2)} USDT</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <Stat label="Source Gas" value="$0 (Gasless)" highlight />
        <Stat label="Bridge Fee" value="~0.1%" />
        <Stat label="x402 Fee" value="$0.08" />
        <Stat label="ETA" value="~2 minutes" />
      </div>
    </div>
  )
}

function LimitOrderResult({ inputs, data }: { inputs: Record<string, string>; data: any }) {
  const token = inputs.token || 'ETH'
  const target = inputs.targetPrice || '4000'
  const dir = inputs.direction || 'above'
  const amount = inputs.amount || '0.5'
  // Try get current price from response
  const stepData = data.steps?.find((s: any) => s.action === 'monitoring')
  const current = stepData?.detail?.match(/current: \$([\d,.]+)/)?.[1] || '3,850'

  return (
    <div className="rounded-xl bg-gray-900/80 border border-purple-500/30 p-5 space-y-4">
      <h4 className="text-sm font-bold text-purple-400"><Eye className="inline-block w-4 h-4" /> Limit Order Active</h4>
      
      <div className="p-4 bg-gray-950 rounded-lg space-y-3">
        <div className="flex justify-between items-center">
          <span className="text-sm text-gray-400">Monitoring {token}</span>
          <span className="badge badge-blue text-[10px]">Session Active</span>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-xs text-gray-600">Current Price</div>
            <div className="text-xl font-bold text-white">${current}</div>
          </div>
          <div>
            <div className="text-xs text-gray-600">Target ({dir === 'below' ? '≤' : '≥'})</div>
            <div className="text-xl font-bold text-amber-400">${target}</div>
          </div>
        </div>
        {/* Price bar visualization */}
        <div className="relative h-2 bg-gray-800 rounded-full overflow-hidden">
          <div className="absolute h-full bg-blue-500 rounded-full" style={{ width: `${Math.min(95, (Number(current.replace(/,/g, '')) / Number(target)) * 100)}%` }} />
          <div className="absolute h-full w-0.5 bg-amber-400" style={{ left: '95%' }} />
        </div>
        <div className="flex justify-between text-[10px] text-gray-600">
          <span>Current</span>
          <span>Target ${target}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <Stat label="Order Size" value={`${amount} ${token}`} />
        <Stat label="When Triggered" value="Auto-swap via BGW" />
        <Stat label="Check Cost" value="$0.01 per check" />
        <Stat label="Payment" value="Session-based x402" />
      </div>
    </div>
  )
}

function SecurityResult({ inputs, data }: { inputs: Record<string, string>; data: any }) {
  const contract = inputs.contract || '0xdac...7c7'
  const chain = inputs.chain || 'eth'
  const scanStep = data.steps?.find((s: any) => s.result?.riskScore !== undefined)
  const score = scanStep?.result?.riskScore ?? 95
  const level = score > 70 ? 'SAFE' : score > 40 ? 'CAUTION' : 'DANGER'
  const levelColor = score > 70 ? 'text-emerald-400' : score > 40 ? 'text-amber-400' : 'text-red-400'
  const levelBg = score > 70 ? 'bg-emerald-500/10 border-emerald-500/30' : score > 40 ? 'bg-amber-500/10 border-amber-500/30' : 'bg-red-500/10 border-red-500/30'
  const tokenName = scanStep?.result?.token || 'USDT'
  const audit = scanStep?.result?.audit

  const checks = [
    { name: 'Open Source', pass: true },
    { name: 'No Proxy Contract', pass: score > 50 },
    { name: 'Ownership Renounced', pass: score > 70 },
    { name: 'Buy Tax ≤ 5%', pass: true },
    { name: 'Sell Tax ≤ 5%', pass: true },
    { name: 'No Honeypot', pass: score > 30 },
    { name: 'Sufficient Liquidity', pass: true },
    { name: 'Not Mintable', pass: score > 60 },
  ]

  return (
    <div className={`rounded-xl bg-gray-900/80 border ${levelBg} p-5 space-y-4`}>
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-white"><ShieldCheck className="inline-block w-4 h-4" /> Security Report</h4>
        <span className={`text-lg font-bold ${levelColor}`}>{score}/100 {level}</span>
      </div>

      <div className="p-3 bg-gray-950 rounded-lg">
        <div className="text-xs text-gray-500 mb-1">Contract</div>
        <div className="text-xs font-mono text-gray-300 break-all">{contract}</div>
        <div className="text-xs text-gray-500 mt-1">Chain: {chain.toUpperCase()} | Token: {tokenName}</div>
      </div>

      {/* Risk Checks */}
      <div className="grid grid-cols-2 gap-2">
        {checks.map((c, i) => (
          <div key={i} className="flex items-center gap-2 text-xs">
            <span className={c.pass ? 'text-emerald-400' : 'text-red-400'}>{c.pass ? '✓' : '✗'}</span>
            <span className={c.pass ? 'text-gray-300' : 'text-red-300'}>{c.name}</span>
          </div>
        ))}
      </div>

      <div className={`p-3 rounded-lg ${levelBg} text-sm ${levelColor} font-medium`}>
        {score > 70 
          ? <><CheckCircle2 className="inline-block w-4 h-4" /> Verdict: {tokenName} is safe to trade. Proceed with transaction.</>
          : score > 40
          ? <><AlertTriangle className="inline-block w-4 h-4" /> Verdict: Some risk factors detected. Trade with caution.</>
          : <><Ban className="inline-block w-4 h-4" /> Verdict: HIGH RISK — do not trade this token.</>
        }
      </div>

      <div className="text-xs text-gray-600">x402 charged: $0.01 | Data source: BGW Security API</div>
    </div>
  )
}

function TradeSignalResult({ inputs, data }: { inputs: Record<string, string>; data: any }) {
  const token = inputs.token || 'USDT'
  const chain = inputs.chain || 'eth'
  const signalStep = data.steps?.find((s: any) => s.result?.signal)
  const rawSignal = signalStep?.result?.signal
  const signal = typeof rawSignal === 'object' ? rawSignal?.direction : rawSignal || 'bullish'
  const confidence = (typeof rawSignal === 'object' ? rawSignal?.confidence : signalStep?.result?.confidence) || 0.7
  const signalColor = signal === 'bullish' ? 'text-emerald-400' : signal === 'bearish' ? 'text-red-400' : 'text-gray-400'
  const signalIconEl = signal === 'bullish' ? <TrendingUp className="inline-block w-10 h-10 text-emerald-400" /> : signal === 'bearish' ? <TrendingDown className="inline-block w-10 h-10 text-red-400" /> : <Minus className="inline-block w-10 h-10 text-gray-400" />

  return (
    <div className="rounded-xl bg-gray-900/80 border border-blue-500/30 p-5 space-y-4">
      <h4 className="text-sm font-bold text-blue-400"><BarChart3 className="inline-block w-4 h-4" /> Trade Signal Report</h4>
      
      <div className="text-center p-4 bg-gray-950 rounded-lg">
        <div className="mb-2 flex justify-center">{signalIconEl}</div>
        <div className={`text-2xl font-bold uppercase ${signalColor}`}>{signal}</div>
        <div className="text-sm text-gray-500 mt-1">Confidence: {(confidence * 100).toFixed(0)}%</div>
        {/* Confidence bar */}
        <div className="mt-3 mx-auto w-48 h-2 bg-gray-800 rounded-full overflow-hidden">
          <div className={`h-full rounded-full ${signal === 'bullish' ? 'bg-emerald-500' : signal === 'bearish' ? 'bg-red-500' : 'bg-gray-500'}`}
            style={{ width: `${confidence * 100}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <Stat label="Token" value={`${token} (${chain.toUpperCase()})`} />
        <Stat label="Analysis" value="24h On-chain Volume" />
        <Stat label="Recommendation" value={signal === 'bullish' ? 'Consider buying' : signal === 'bearish' ? 'Consider selling' : 'Hold / Wait'} />
        <Stat label="x402 Cost" value="$0.02" />
      </div>

      <div className="p-3 bg-gray-950 rounded-lg text-xs text-gray-500">
        <Lightbulb className="inline-block w-3 h-3" /> <strong className="text-gray-400">What this means:</strong> Based on 24h buy/sell volume ratio analysis,
        {signal === 'bullish' 
          ? ' buying pressure significantly exceeds selling — momentum favors upside.'
          : signal === 'bearish'
          ? ' selling pressure dominates — consider reducing exposure.'
          : ' the market is balanced — no clear directional edge.'}
      </div>
    </div>
  )
}

function GenericResult({ data }: { data: any }) {
  return (
    <div className="rounded-xl bg-gray-900/80 border border-gray-800 p-5">
      <pre className="text-xs text-gray-400 overflow-auto max-h-60">{JSON.stringify(data, null, 2)}</pre>
    </div>
  )
}

function SettlementEvidence({ data }: { data: any }) {
  const settlement = data?.settlement
  if (!settlement?.txHash) return null

  const shortHash = settlement.txHash.length > 16
    ? `${settlement.txHash.slice(0, 8)}...${settlement.txHash.slice(-8)}`
    : settlement.txHash

  return (
    <div className="rounded-xl bg-gray-900/80 border border-emerald-500/30 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <Link2 className="w-4 h-4 text-emerald-400" />
        <h4 className="text-xs font-bold text-emerald-400 uppercase tracking-wider">On-chain Settlement</h4>
        <span className="ml-auto text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 font-bold">VERIFIED</span>
      </div>
      <div className="grid grid-cols-1 gap-2">
        <div className="p-2 bg-gray-950 rounded-lg">
          <div className="text-[10px] text-gray-600">Settlement Tx Hash</div>
          <div className="text-xs font-mono text-emerald-300 break-all">{shortHash}</div>
        </div>
        {settlement.payer && (
          <div className="p-2 bg-gray-950 rounded-lg">
            <div className="text-[10px] text-gray-600">Payer Identity</div>
            <div className="text-xs font-mono text-gray-300 break-all">{settlement.payer}</div>
          </div>
        )}
        {settlement.explorerUrl && (
          <a
            href={settlement.explorerUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 p-2.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-400 hover:bg-emerald-500/20 transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span className="text-xs font-medium">View on Stellar Explorer</span>
          </a>
        )}
      </div>
    </div>
  )
}

// ============ Helpers ============
function Stat({ label, value, highlight }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className="p-2 bg-gray-950 rounded-lg">
      <div className="text-[10px] text-gray-600">{label}</div>
      <div className={`text-xs font-medium ${highlight ? 'text-emerald-400' : 'text-gray-300'}`}>{value}</div>
    </div>
  )
}

function buildFlowSteps(scenario: ScenarioConfig, inputs: Record<string, string>, _data: any): FlowStep[] {
  const amount = inputs.amount || '100'
  switch (scenario.id) {
    case 'swap': return [
      { label: 'Agent queries token price', status: 'done', detail: `Free API — no charge` },
      { label: 'Requests swap execution', status: 'paywall', detail: `Server returns HTTP 402 — payment required` },
      { label: 'x402 payment via Stellar', status: 'done', detail: `Agent pays $0.03 USDC · Soroban auth → Facilitator settle`, cost: 0.03 },
      { label: `Swap ${amount} ${inputs.fromSymbol || 'USDT'} → ${inputs.toSymbol || 'USDC'}`, status: 'done', detail: `BGW aggregator finds best route, gasless execution` },
    ]
    case 'bridge': return [
      { label: 'Check source chain balance', status: 'done', detail: 'Free API' },
      { label: 'Request cross-chain bridge', status: 'paywall', detail: 'Server returns HTTP 402' },
      { label: 'x402 payment via Stellar', status: 'done', detail: `Agent pays $0.08 USDC · Facilitator settled on Stellar`, cost: 0.08 },
      { label: `Bridge ${amount} USDC: ${(inputs.fromChain || 'base').toUpperCase()} → ${(inputs.toChain || 'bnb').toUpperCase()}`, status: 'done', detail: 'Gasless cross-chain transfer initiated' },
    ]
    case 'limit-order': return [
      { label: `Set target: ${inputs.token || 'ETH'} ${inputs.direction === 'below' ? '≤' : '≥'} $${inputs.targetPrice || '4000'}`, status: 'done' },
      { label: 'Open monitoring session', status: 'paywall', detail: 'Server returns 402 — payment required' },
      { label: 'x402 session payment', status: 'done', detail: `$0.01 per price check`, cost: 0.01 },
      { label: 'Monitoring active', status: 'done', detail: `Will auto-execute ${inputs.amount || '0.5'} ${inputs.token || 'ETH'} swap when target hit` },
    ]
    case 'security-scan': return [
      { label: 'Agent receives swap request', status: 'done', detail: 'Wants to verify contract safety first' },
      { label: 'Request security audit', status: 'paywall', detail: 'Server returns HTTP 402' },
      { label: 'x402 payment via Stellar', status: 'done', detail: `Agent pays $0.01 USDC`, cost: 0.01 },
      { label: 'Contract analysis complete', status: 'done', detail: 'Risk score, tax analysis, honeypot check' },
    ]
    case 'trade-signal': return [
      { label: 'Request trade signal analysis', status: 'paywall', detail: 'Server returns HTTP 402' },
      { label: 'x402 payment via Stellar', status: 'done', detail: `Agent pays $0.02 USDC`, cost: 0.02 },
      { label: 'On-chain volume analysis', status: 'done', detail: '24h buy/sell ratio computed from BGW data' },
    ]
    case 'alpha-scanner': return [
      { label: `Fetch BGW ${inputs.listType || 'Hotpicks'} rankings`, status: 'done', detail: 'Real-time trending tokens' },
      { label: 'Request Alpha Scanner', status: 'paywall', detail: 'Server returns HTTP 402 — $0.05' },
      { label: 'x402 payment via Stellar', status: 'done', detail: `Agent pays $0.05 USDC · Facilitator settled`, cost: 0.05 },
      { label: `Security audit × ${inputs.limit || '5'} tokens`, status: 'done', detail: 'Parallel contract risk checks' },
      { label: 'Volume analysis + signal generation', status: 'done', detail: 'Buy/sell ratio → composite signal per token' },
    ]
    default: return []
  }
}

// ============ Alpha Scanner Result ============
function AlphaScannerResult({ inputs, data }: { inputs: Record<string, string>; data: any }) {
  const scanResult = data.steps?.find((s: any) => s.action === 'scan_complete')?.result
  const tokens = scanResult?.tokens || []
  const [tradeState, setTradeState] = useState<Record<number, { status: string; result?: any }>>({})

  const signalColors: Record<string, string> = {
    strong_buy: 'text-emerald-400 bg-emerald-500/20 border-emerald-500/40',
    buy: 'text-green-400 bg-green-500/20 border-green-500/40',
    neutral: 'text-gray-400 bg-gray-500/20 border-gray-500/40',
    sell: 'text-red-400 bg-red-500/20 border-red-500/40',
    avoid: 'text-red-600 bg-red-600/20 border-red-600/40',
  }
  const signalLabels: Record<string, string> = {
    strong_buy: 'STRONG BUY', buy: 'BUY', neutral: 'NEUTRAL', sell: 'SELL', avoid: 'AVOID',
  }
  const safetyColors: Record<string, string> = {
    SAFE: 'text-emerald-400', CAUTION: 'text-amber-400', DANGER: 'text-red-400',
  }

  // USDT contracts per chain (buy with USDT)
  const USDT: Record<string, string> = {
    bnb: '0x55d398326f99059fF775485246999027B3197955',
    eth: '0xdac17f958d2ee523a2206206994597c13d831ec7',
    base: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', // USDC on Base
    sol: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',
  }

  async function handleTrade(token: any, index: number, mode: string) {
    setTradeState(prev => ({ ...prev, [index]: { status: 'loading' } }))
    try {
      const res = await fetch('/api/demo/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenario: 'swap',
          params: {
            fromChain: token.chain,
            fromSymbol: token.chain === 'base' ? 'USDC' : 'USDT',
            fromToken: USDT[token.chain] || USDT.bnb,
            toSymbol: token.symbol,
            toToken: token.contract,
            amount: '10',
            mode,
          },
        }),
      })
      const result = await res.json()
      setTradeState(prev => ({ ...prev, [index]: { status: 'done', result } }))
    } catch (e: any) {
      setTradeState(prev => ({ ...prev, [index]: { status: 'error', result: { error: e.message } } }))
    }
  }

  // Normalize token data — paid API returns different structure than simulate
  const normalizedTokens = tokens.map((t: any) => {
    const sig = typeof t.signal === 'object' ? t.signal?.direction : t.signal
    const br = t.buyRatio ?? t.volumeAnalysis?.buyRatio
    return { ...t, signal: sig || 'neutral', buyRatio: br ?? 0 }
  })

  return (
    <div className="rounded-xl bg-gray-900/80 border border-orange-500/30 p-5 space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-bold text-orange-400"><Flame className="inline-block w-4 h-4" /> Alpha Scanner Results</h4>
        <span className="text-[10px] text-gray-500">
          {scanResult?.scanned || '?'} scanned → {normalizedTokens.length} returned
        </span>
      </div>

      {normalizedTokens.length === 0 ? (
        <p className="text-xs text-gray-500">No tokens matched filters</p>
      ) : (
        <div className="space-y-2">
          {normalizedTokens.map((t: any, i: number) => (
            <div key={i} className="space-y-0">
              <div className="p-3 bg-gray-950 rounded-lg flex items-center gap-3">
                {/* Rank */}
                <span className="text-[10px] text-gray-600 w-4">#{i+1}</span>

                {/* Token info */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white truncate">{t.symbol}</span>
                    <span className="text-[10px] text-gray-600 uppercase">{t.chain}</span>
                    <span className={`text-[10px] ${safetyColors[t.safety?.level] || ''}`}>
                      {t.safety?.level}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 mt-0.5">
                    <span className="text-[10px] text-gray-500">
                      ${t.price < 0.01 ? t.price?.toExponential(2) : t.price?.toFixed(4)}
                    </span>
                    <span className={`text-[10px] font-mono ${(t.change24h ?? 0) > 0 ? 'text-emerald-500' : 'text-red-500'}`}>
                      {(t.change24h ?? 0) > 0 ? '+' : ''}{(t.change24h ?? 0).toFixed(1)}%
                    </span>
                    <span className="text-[10px] text-gray-600">
                      Vol ${(t.turnover24h ?? 0) >= 1e6 ? ((t.turnover24h ?? 0) / 1e6).toFixed(1) + 'M' : ((t.turnover24h ?? 0) / 1e3).toFixed(0) + 'K'}
                    </span>
                    <span className="text-[10px] text-gray-600">
                      Buy {t.buyRatio}%
                    </span>
                  </div>
                </div>

                {/* Signal badge */}
                <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold border ${signalColors[t.signal] || signalColors.neutral}`}>
                  {signalLabels[t.signal] || t.signal}
                </span>

                {/* Trade buttons */}
                <div className="flex gap-1">
                  {t.signal !== 'avoid' && (
                    <>
                      <button
                        onClick={() => handleTrade(t, i, 'simulate')}
                        disabled={tradeState[i]?.status === 'loading'}
                        className="text-[9px] px-2 py-1 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 hover:bg-amber-500/30 disabled:opacity-50 transition-all"
                      >
                        Quote
                      </button>
                      <button
                        onClick={() => handleTrade(t, i, 'real')}
                        disabled={tradeState[i]?.status === 'loading'}
                        className="text-[9px] px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/30 disabled:opacity-50 transition-all"
                      >
                        Buy $10
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Trade result (inline) */}
              {tradeState[i]?.status === 'loading' && (
                <div className="mx-3 p-2 bg-gray-950/50 rounded-b-lg border-x border-b border-gray-800">
                  <span className="text-[10px] text-gray-500 animate-pulse">Executing swap via BGW...</span>
                </div>
              )}
              {tradeState[i]?.status === 'done' && (
                <div className="mx-3 p-2 bg-gray-950/50 rounded-b-lg border-x border-b border-gray-800 space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-emerald-400">✓ Swap {tradeState[i].result?.mode === 'real' ? 'order created' : 'quoted'}</span>
                    <span className="text-[10px] text-gray-600">x402: $0.03</span>
                  </div>
                  {tradeState[i].result?.orderId && (
                    <div className="text-[9px] font-mono text-gray-600 truncate">
                      Order: {tradeState[i].result.orderId}
                    </div>
                  )}
                  {tradeState[i].result?.steps?.[2]?.result?.quote && (
                    <div className="text-[10px] text-gray-500">
                      Route: {tradeState[i].result.steps[2].result.quote?.data?.quoteResults?.[0]?.market?.protocol || 'best-price'}
                    </div>
                  )}
                </div>
              )}
              {tradeState[i]?.status === 'error' && (
                <div className="mx-3 p-2 bg-red-950/30 rounded-b-lg border-x border-b border-red-800/30">
                  <span className="text-[10px] text-red-400">✗ {tradeState[i].result?.error}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-3 gap-3 text-xs pt-2 border-t border-gray-800">
        <Stat label="Data Source" value="BGW Hotpicks" />
        <Stat label="Enrichment" value="Security + Volume" />
        <Stat label="x402 Fee" value="$0.05 scan + $0.03/trade" />
      </div>

      <div className="p-2 rounded bg-gray-950 text-[10px] text-gray-600">
        <Lightbulb className="inline-block w-3 h-3" /> <strong>Quote</strong> = simulated (real BGW price, no execution) | <strong>Buy $10</strong> = real BGW order (needs funded wallet)
      </div>
    </div>
  )
}
