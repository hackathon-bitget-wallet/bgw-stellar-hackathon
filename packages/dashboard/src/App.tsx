import { useDashboardData } from './hooks/useDashboardData'
import { BudgetOverview } from './components/BudgetOverview'
import { TransactionFeed } from './components/TransactionFeed'
import { ServerRevenue } from './components/ServerRevenue'
import { GuardRails } from './components/GuardRails'
import { ApprovalQueue } from './components/ApprovalQueue'
import { EmergencyControls } from './components/EmergencyControls'
import { DemoPanel } from './components/DemoPanel'
import { WalletView } from './components/WalletView'

export default function App() {
  const { spending, revenue, guardRails, approvals, loading, connected, refresh } =
    useDashboardData()

  return (
    <div className="min-h-screen bg-[#0a0a0f]">
      {/* Header */}
      <header className="border-b border-gray-800/60 bg-[#0a0a0f]/90 backdrop-blur-lg sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 rounded-lg bg-orange-500/15 flex items-center justify-center">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-orange-400">
                <path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>
              </svg>
            </div>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-gray-100">BGW DeFi Agent Dashboard</h1>
              <p className="text-[11px] text-gray-500 tracking-wide">
                x402 Payment Protocol · BGW · Stellar
              </p>
            </div>
          </div>
          <div className="flex items-center gap-5">
            <EmergencyControls
              frozen={spending?.frozen ?? false}
              onUpdate={refresh}
            />
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-gray-900/60 border border-gray-800/40">
              <div
                className={`w-1.5 h-1.5 rounded-full ${
                  connected ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.4)]' : 'bg-red-400'
                }`}
              />
              <span className="text-[11px] text-gray-400 font-medium">
                {connected ? 'Live' : 'Offline'}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Loading state */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="text-sm text-gray-600 animate-pulse">Loading...</div>
        </div>
      ) : (
        <main className="max-w-7xl mx-auto px-6 py-8 space-y-8">
          {/* Demo Control Panel */}
          <section className="p-6 rounded-xl bg-gray-900/40 border border-gray-800/50">
            <DemoPanel onDemoRun={refresh} />
          </section>

          {/* Top row: Wallet + Budget + Revenue */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <WalletView />
            <BudgetOverview data={spending} />
            <ServerRevenue data={revenue} />
          </div>

          {/* Middle row: Transactions + Guard Rails + Approvals */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2">
              <TransactionFeed transactions={spending?.transactions ?? []} />
            </div>
            <div className="space-y-5">
              <GuardRails config={guardRails} onUpdate={refresh} />
              <ApprovalQueue approvals={approvals} onUpdate={refresh} />
            </div>
          </div>

          {/* Footer */}
          <footer className="text-center text-[11px] text-gray-700 pt-6 border-t border-gray-900/60">
            <span className="text-gray-600">BGW DeFi Agent</span>
            <span className="mx-2 text-gray-800">·</span>
            <span>Bitget Wallet × Stellar</span>
            <span className="mx-2 text-gray-800">·</span>
            <span>Hackathon 2026</span>
          </footer>
        </main>
      )}
    </div>
  )
}
