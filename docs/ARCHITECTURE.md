# Architecture — BGW DeFi Agent on Stellar

## Overview

The system consists of four packages in a Bun monorepo, connected by the MPP (Machine Payment Protocol) over Stellar:

```
Agent CLI ──[HTTP 402 + Stellar]──► Hono Server ──► BGW DeFi API
    │                                    │
    │                                    ├──► Stellar Testnet (settlement)
    │                                    ├──► Audit Log (NDJSON)
    │                                    │
    └──[observes via WebSocket]──► Dashboard (React)
```

## Payment Flow (MPP Charge Mode)

The core innovation is using Stellar as the settlement layer for machine-to-machine micropayments via the MPP protocol:

```
1. Agent calls:  GET /api/paid/security-scan
2. Server:       Returns 402 + WWW-Authenticate challenge
                 Challenge includes: recipient, currency (XLM SAC), amount, nonce
3. Agent (mppx): Parses challenge
                 Builds Soroban SAC transfer(agent → server, amount)
                 Signs with Stellar keypair
                 Submits to Stellar testnet (or sends signed XDR to server)
4. Agent:        Retries request with Authorization: Payment <credential>
5. Server:       Verifies credential → verifies on-chain settlement
                 Returns 200 + API data + Payment-Receipt header
6. Server:       Asynchronously verifies tx via Horizon API
                 Updates dashboard via WebSocket
```

### Why Stellar?

- **Sub-second finality** — 5-second ledger close, suitable for synchronous API calls
- **Negligible fees** — ~0.00001 XLM per transaction, enabling true micropayments
- **Soroban Asset Contracts (SAC)** — Wrap classic Stellar assets as smart contracts, enabling programmable payments
- **`@stellar/mpp` SDK** — First-party Stellar MPP implementation with charge mode

## Dual Wallet Model (AD-1)

The agent maintains two completely isolated cryptographic identities:

```
┌─────────────────────────────────────────────┐
│                  Agent CLI                   │
│                                             │
│  ┌──────────────────┐  ┌─────────────────┐  │
│  │  Stellar Payer   │  │  EVM Executor   │  │
│  │                  │  │                 │  │
│  │  Secret: S...    │  │  Key: 0x...     │  │
│  │  Public: G...    │  │  Addr: 0x...    │  │
│  │                  │  │                 │  │
│  │  Used for:       │  │  Used for:      │  │
│  │  - MPP payments  │  │  - Swap signing │  │
│  │  - 402 auth      │  │  - Bridge exec  │  │
│  └──────────────────┘  └─────────────────┘  │
│                                             │
│  These keys NEVER interact with each        │
│  other's chains or sign each other's txs.   │
└─────────────────────────────────────────────┘
```

**Why?** Mixing payment identity with execution identity creates security risks. If the EVM executor key is compromised, the Stellar payment key remains safe (and vice versa).

## Payment Abstraction Layer (AD-2)

Business code never imports `@stellar/mpp` or `@stellar/stellar-sdk` directly. Instead, it uses adapter interfaces:

```typescript
// packages/shared/src/types/payment.ts

interface ServerPaymentAdapter {
  rail: string
  createMppxMethods(): any[]
  verifySettlement(txHash: string): Promise<boolean>
  getExplorerUrl(txHash: string): string
}

interface ClientPaymentAdapter {
  rail: string
  createMppxMethods(): any[]
  getPayerIdentity(): string
}
```

**Implementations:**
- `packages/server/src/adapters/stellar-server.ts` — Server-side Stellar adapter
- `packages/agent/src/adapters/stellar-client.ts` — Client-side Stellar adapter

**Benefits:**
- Swap payment rails without changing business logic (e.g., Stellar → x402 → custom)
- Testable in isolation
- Clear dependency boundaries

## Server Architecture

```
Hono App
├── Middleware: CORS
├── Routes
│   ├── /health                    → System status (rail, network, version)
│   ├── /api/free/*                → Free endpoints (no payment)
│   ├── /api/paid/*                → Paid endpoints
│   │   └── charge() middleware    → MPP 402 challenge/verify cycle
│   │       ├── If no credential   → Return 402 + WWW-Authenticate
│   │       ├── If valid payment   → Proceed to handler
│   │       └── After handler      → Attach Payment-Receipt header
│   ├── /api/demo/*                → Demo endpoints (@demo-only)
│   └── /api/dashboard/*           → Dashboard REST API
├── WebSocket: /ws                 → Real-time event broadcast
├── Static: /                      → Dashboard SPA (React build)
└── Store
    ├── Transactions (in-memory)
    ├── Revenue tracking
    ├── Guard Rails state
    └── Audit log (NDJSON append-only file)
```

### Charge Middleware

The `charge()` function bridges `@stellar/mpp`'s Request→Response pattern to Hono's middleware pattern:

```typescript
function charge(opts: { amount: string }) {
  return async (c: Context, next: Next) => {
    const handler = mppx.stellar.charge(opts)
    const result = await handler(c.req.raw)
    if (result.status === 402) return result.challenge
    await next()
    c.res = result.withReceipt(c.res)  // Attach Payment-Receipt
  }
}
```

## Agent Architecture

```
Agent CLI
├── Initialization
│   ├── Stellar payer (ClientPaymentAdapter)
│   ├── EVM executor (viem)
│   └── Guard Rails engine
├── mppx client (wraps fetch with auto-pay)
├── Demo scenarios
│   ├── Swap        → POST /api/paid/swap ($0.03)
│   ├── Limit Order → POST /api/paid/limit-order ($0.01)
│   ├── Bridge      → POST /api/paid/bridge ($0.08)
│   └── Analytics   → GET /api/paid/security-scan + trade-signal
└── Verification mode (--once)
    └── Single paid call → JSON output → verify.sh L4
```

## Verification Harness (AD-3)

`scripts/verify.sh` defines six verification gates:

| Gate | What It Verifies |
|------|-----------------|
| L0 | `bun run build` — all 4 packages compile |
| L1 | `bun run typecheck` — all 4 packages type-check |
| L2 | `/health` returns 200 with `rail: "stellar"` |
| L3 | Unauthenticated request returns 402 + `WWW-Authenticate` header |
| L4 | Agent completes autonomous paid flow (402 → pay → 200) |
| L5 | Stellar tx hash verified on Horizon (`successful: true`) |
| L6 | Dashboard shows transaction with `explorerUrl` |

Every gate produces an artifact in `verification-evidence/`:
- `health.json`, `402-challenge-headers.txt`, `paid-response.json`, `horizon-tx.json`, `dashboard-spending.json`

## Data Flow

### Transaction Lifecycle

```
1. Agent → mppx.fetch(url)
2.   mppx → Server: GET /api/paid/... (no auth)
3.   Server → mppx: 402 + challenge
4.   mppx → Stellar: submit transfer tx
5.   mppx → Server: GET /api/paid/... (with credential)
6.   Server: verify credential → call BGW → build response
7.   Server → Store: addTransaction() → audit log append
8.   Server → WebSocket: broadcast update
9.   Server → mppx: 200 + data + Payment-Receipt header
10.  Server → (async) Horizon: verify tx → update status
```

### Audit Log Format

```jsonl
{"id":"uuid","type":"mpp-charge","service":"Security Scan","amount":0.01,"rail":"stellar","timestamp":"..."}
```

Append-only NDJSON file (`audit-log.ndjson`). Never modified, only appended.

## BGW Integration

The server uses BGW (Bitget Wallet) API as its DeFi backend:

| BGW API | Used In |
|---------|---------|
| `batchGetBaseInfo` | Token price, token info |
| `swapQuote` | Swap aggregation |
| `swapConfirm` + `swapMakeOrder` | Swap execution |
| `securityAudit` | Contract security scan |
| `txStats` | Volume analysis |
| `rankings` | Alpha scanner (Hotpicks) |

All BGW responses are validated via `verifyBgwOutput()` before consumption.

## Security Considerations

- **No hardcoded secrets** — All sensitive values from environment variables
- **Fail fast** — Server refuses to start without `STELLAR_RECIPIENT` and `MPP_SECRET_KEY`
- **Guard Rails** — Agent-side spending limits, per-tx caps, emergency freeze
- **Stellar address validation** — Regex validation for G.../S... format before use
- **Audit trail** — Every payment logged to append-only NDJSON file
- **Path isolation** — Demo endpoints marked `@demo-only`, verification only tests autonomous path
