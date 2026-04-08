# BGW DeFi Agent on Stellar

> AI Agent that autonomously purchases DeFi analysis and execution capabilities from [Bitget Wallet](https://web3.bitget.com/) via the [x402 payment protocol](https://www.x402.org/) on Stellar. The agent discovers on-chain opportunities, pays via HTTP 402, and receives Swap/Bridge/Security/Signal services — all settled instantly on Stellar testnet through the x402 Facilitator.

**Built for [Stellar Hacks: Agents](https://dorahacks.io/hackathon/stellar-agents-x402-stripe-mpp/detail)**

## Key Features

- **Real Stellar Payments** — Every API call settles USDC on Stellar testnet via x402 protocol + Facilitator. [Verify on Explorer →](https://stellar.expert/explorer/testnet)
- **Production DeFi Backend** — Not mock data. BGW provides real swap quotes, cross-chain bridge routing, security audits, and trade signals across 10+ EVM chains.
- **HTTP 402 Protocol (x402)** — Standards-based machine payment: Server returns 402 with `PAYMENT-REQUIRED` header → Agent signs Soroban auth → Facilitator settles on-chain → Server delivers data. No API keys needed.
- **Dual Wallet Model** — Stellar key pays for data; EVM key executes trades. Identities never cross.
- **Guard Rails** — $50/day limit, $20/tx cap, emergency freeze, human approval queue. Agent has autonomy but can't go rogue.
- **Real-time Dashboard** — WebSocket-powered React UI showing every transaction, Stellar Explorer links, and dual-wallet status.

## Architecture

```
┌──────────────────┐                                    ┌──────────────────────┐
│   Agent CLI      │         HTTP 402 Challenge          │    Hono Server       │
│                  │ ◄───────────────────────────────── │    (x402 Gateway)    │
│  ┌────────────┐  │                                    │                      │
│  │ Stellar    │  │   x402 Soroban Auth + Facilitator   │  ┌────────────────┐  │
│  │ Payer Key  │──│──────────────────────────────────► │  │ @x402/hono     │  │
│  │ (G...)     │  │                                    │  │ paymentMiddle  │  │
│  └────────────┘  │   API Response (200 + PAYMENT-     │  └────────────────┘  │
│                  │   RESPONSE header + tx hash)       │                      │
│  ┌────────────┐  │ ◄───────────────────────────────── │  ┌────────────────┐  │
│  │ EVM        │  │                                    │  │  BGW Client    │  │
│  │ Executor   │  │                                    │  │  (DeFi Hub)    │  │
│  │ (0x...)    │  │                                    │  └────────────────┘  │
│  └────────────┘  │                                    │                      │
│                  │                                    │  ┌────────────────┐  │
│  ┌────────────┐  │                                    │  │  Audit Log     │  │
│  │ Guard      │  │                                    │  │  (NDJSON)      │  │
│  │ Rails      │  │                                    │  └────────────────┘  │
│  └────────────┘  │                                    └──────────┬───────────┘
└──────────────────┘                                               │
        │                                    ┌──────────────┐      │
        │                                    │ x402         │      │
        │                                    │ Facilitator  │◄─────┘
┌───────▼──────────┐                         │ (x402.org)   │
│   Dashboard      │ ◄── WebSocket ───────── └──────┬───────┘
│   (React)        │                                │
│   Real-time TX   │                       ┌────────▼───────────┐
│   Explorer Links │                       │  Stellar Testnet   │
└──────────────────┘                       │  (USDC Settlement) │
                                           └────────────────────┘
```

## Dual Wallet Model (AD-1)

The agent operates with two strictly isolated identities:

| Identity | Env Variable | Format | Purpose |
|----------|-------------|--------|---------|
| **Stellar Payer** | `STELLAR_AGENT_SECRET` | `S[A-Z2-7]{55}` (secret) / `G[A-Z2-7]{55}` (public) | x402 payment identity — pays USDC for API access on Stellar |
| **EVM Executor** | `EVM_EXECUTOR_PRIVATE_KEY` | `0x[a-fA-F0-9]{64}` | BGW on-chain operations — signs swaps, bridges |

These two identities **never cross**: the Stellar key never touches EVM chains, the EVM key never signs Stellar transactions. This separation is enforced at the adapter layer (`ServerPaymentConfig` / `ClientPaymentAdapter`).

## Quick Start

### Prerequisites

- [Bun](https://bun.sh/) v1.3+
- A Stellar testnet account with USDC trustline (see setup below)

### Setup

```bash
# 1. Clone and install
git clone https://github.com/hackathon-bitget-wallet/bgw-tempo-hackathon.git
cd bgw-tempo-hackathon
bun install

# 2. Generate Stellar testnet keypairs and fund via Friendbot
bash scripts/setup-stellar.sh

# 3. Configure environment
cp .env.example .env
# Paste the keys from step 2 into .env
# Fund USDC via https://faucet.circle.com (select Stellar testnet)

# 4. Build all packages
bun run build

# 5. One-click start (all services + agent demo)
bash scripts/start.sh --agent
```

This single command starts TLS proxies, the server, waits for health, runs the agent demo, then keeps the server alive so you can view the Dashboard at http://localhost:3001.

> **TLS proxies:** The start script launches two local HTTP proxies (ports 8898/8899)
> that forward HTTPS via `curl -sk`, bypassing corporate TLS inspection.
> If your network has no TLS inspection, edit `.env` to use public endpoints directly:
> ```
> SOROBAN_RPC_URL=https://soroban-testnet.stellar.org
> HORIZON_URL=https://horizon-testnet.stellar.org
> X402_FACILITATOR_URL=https://www.x402.org/facilitator
> ```

### Verify the Full Stack

```bash
# Run automated verification (L0-L6)
bash scripts/verify.sh
```

This validates: build → typecheck → health → 402 challenge → paid flow → Stellar tx on-chain → dashboard.

## How It Works

### The Payment Flow (x402 Protocol)

1. **Agent requests a paid endpoint** (e.g., `/api/paid/security-scan`)
2. **Server returns HTTP 402** with a `PAYMENT-REQUIRED` header containing x402 payment requirements (scheme, price, network, payTo)
3. **Agent's `wrapFetchWithPayment()` automatically**:
   - Parses the x402 payment requirements
   - Signs a Soroban authorization via `ExactStellarScheme`
   - Sends the signed payment to the x402 Facilitator (`x402.org`)
   - Facilitator settles USDC on Stellar testnet
   - Retries the original request with `PAYMENT-SIGNATURE` header
4. **Server verifies settlement** via Facilitator, returns the API data with `PAYMENT-RESPONSE` header containing the settlement tx hash
5. **Transaction is recorded** in the audit log and broadcast to the dashboard via WebSocket

### Agent Guard Rails

Before every payment, the agent checks:
- Daily spending limit ($50/day default)
- Per-transaction maximum ($20/tx)
- Frozen state (human can emergency freeze)
- Stellar address format validation

## API Endpoints

### Free Endpoints (No Payment Required)

| Endpoint | Description |
|----------|-------------|
| `GET /api/free/token-price?chain=eth` | Token price query |
| `GET /api/free/token-info?chain=eth&contract=0x...` | Token metadata |
| `GET /api/free/search?q=bitcoin` | Token search |

### Paid Endpoints (HTTP 402 → x402 Stellar Payment)

| Endpoint | Price | Description |
|----------|-------|-------------|
| `POST /api/paid/swap` | $0.03 | Multi-chain swap aggregation via BGW |
| `POST /api/paid/bridge` | $0.08 | Cross-chain bridge routing |
| `POST /api/paid/limit-order` | $0.01 | Limit order price monitoring |
| `GET /api/paid/security-scan` | $0.01 | Smart contract security audit |
| `GET /api/paid/trade-signal` | $0.02 | Trade signal analysis (buy/sell/neutral) |
| `GET /api/paid/alpha-scanner` | $0.05 | Alpha opportunity scanner (top tokens + signals) |

### Dashboard & System

| Endpoint | Description |
|----------|-------------|
| `GET /health` | System health (rail, network, version) |
| `GET /` | React dashboard UI |
| `WS /ws` | WebSocket for real-time updates |
| `GET /api/dashboard/spending` | Transaction history |
| `GET /api/dashboard/revenue` | Revenue analytics |
| `GET /api/dashboard/identities` | Dual wallet info + Stellar balances |
| `POST /api/dashboard/emergency/freeze` | Emergency freeze |

## Project Structure

```
bgw-tempo-hackathon/
├── packages/
│   ├── shared/          # Payment abstraction types (AD-2)
│   │   └── src/types/payment.ts   # PaymentRecord, ServerPaymentConfig, ClientPaymentAdapter
│   ├── server/          # Hono API server + x402 gateway
│   │   ├── src/
│   │   │   ├── index.ts           # Server entry point (paymentMiddleware + settlementRecorder)
│   │   │   ├── routes/paid-api.ts # Paid endpoints with x402 RoutesConfig
│   │   │   ├── routes/demo-api.ts # Demo endpoints (@demo-only)
│   │   │   ├── routes/dashboard.ts# Dashboard REST API
│   │   │   ├── adapters/stellar-server.ts  # x402 ResourceServer + ExactStellarScheme
│   │   │   ├── store.ts           # In-memory state + audit log
│   │   │   ├── bgw-client.ts      # BGW API client + verifyBgwOutput()
│   │   │   └── wallet.ts          # Multi-chain + Stellar balance queries
│   │   └── package.json
│   ├── agent/           # Autonomous agent CLI
│   │   ├── src/
│   │   │   ├── index.ts           # Agent entry point (dual wallet, x402 paidFetch)
│   │   │   ├── adapters/stellar-client.ts  # ClientPaymentAdapter (wrapFetchWithPayment)
│   │   │   └── guard-rails.ts     # Spending limits, address validation
│   │   └── package.json
│   └── dashboard/       # React + Tailwind + WebSocket UI
│       ├── src/
│       │   ├── App.tsx
│       │   ├── components/
│       │   │   ├── TransactionFeed.tsx  # Live TX feed with Explorer links
│       │   │   ├── WalletView.tsx       # Dual wallet display
│       │   │   └── DemoPanel.tsx        # Interactive demo panel
│       │   └── hooks/useWebSocket.ts
│       └── package.json
├── scripts/
│   ├── start.sh                  # One-click start (proxies + server + optional agent)
│   ├── verify.sh                 # Executable verification harness (AD-3) — L0-L6
│   ├── diagnose.sh               # Component-level diagnostic
│   ├── setup-stellar.sh          # Stellar testnet account generator
│   ├── soroban-proxy.ts          # Soroban/Horizon TLS proxy (port 8899)
│   └── x402-facilitator-proxy.ts # x402 Facilitator TLS proxy (port 8898)
├── docs/
│   ├── STELLAR-HACKATHON-PLAN.md  # Full hackathon plan (v16)
│   ├── ARCHITECTURE.md            # Architecture deep-dive
│   └── ACCEPTANCE-REPORT.md       # Verification acceptance report
├── verification-evidence/         # Artifacts from verify.sh runs
├── AGENTS.md                      # Agent context map (AD-1~AD-4)
└── harness-progress.json          # Task progress tracker
```

## Architectural Decisions

| ID | Decision | Rationale |
|----|----------|-----------|
| AD-1 | Dual Wallet Model | Stellar pays, EVM executes. No identity cross-contamination. |
| AD-2 | Payment Abstraction Layer | `ServerPaymentConfig` / `ClientPaymentAdapter` interfaces decouple business code from protocol specifics. Enables future rail swaps. |
| AD-3 | Verification as Code | `scripts/verify.sh` with L0-L6 gates. Every claim has an artifact in `verification-evidence/`. |
| AD-4 | Demo/Formal Path Isolation | `demo-api.ts` marked `@demo-only`. `verify.sh` only validates the autonomous path. |

## Stellar Interaction Evidence

All Stellar interactions are real testnet transactions, verifiable on [Stellar Expert](https://stellar.expert/explorer/testnet):

- **Payment settlement**: Agent → x402 Facilitator → USDC transfer on Stellar via Soroban SAC
- **On-chain verification**: Server queries Horizon API to confirm `successful: true`
- **Explorer links**: Every dashboard transaction includes a clickable Stellar Explorer URL
- **PAYMENT-RESPONSE header**: Server returns x402 response with settlement tx hash

Example verification:
```bash
# Check a transaction on Horizon
curl https://horizon-testnet.stellar.org/transactions/<TX_HASH>
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | [Bun](https://bun.sh/) |
| Server | [Hono](https://hono.dev/) |
| Payment Protocol | [x402](https://www.x402.org/) (`@x402/hono` + `@x402/fetch` + `@x402/stellar`) |
| Blockchain (Payment) | [Stellar](https://stellar.org/) testnet (USDC via Soroban SAC) |
| Blockchain (Execution) | EVM chains via [Viem](https://viem.sh/) |
| DeFi Backend | [Bitget Wallet API](https://web3.bitget.com/) |
| Dashboard | [React](https://react.dev/) + [Tailwind CSS](https://tailwindcss.com/) |
| Real-time | WebSocket (native Bun) |

## Competition Alignment

This project targets multiple [Stellar Hacks: Agents](https://dorahacks.io/hackathon/stellar-agents-x402-stripe-mpp/detail) inspiration areas:

- **Financial market data** — Alpha Scanner, Trade Signal
- **Trading signals** — Automated buy/sell/neutral analysis
- **Security vulnerability scanning** — Smart contract audits
- **Paid agent services / APIs** — Complete x402 payment system with USDC on Stellar
- **Agent wallets & coordination** — Guard Rails + Dashboard
- **DeFi integrations** — BGW Swap/Bridge across 10+ chains
- **Agent-to-agent payments** — x402 protocol enables machine-to-machine payment

## License

MIT
