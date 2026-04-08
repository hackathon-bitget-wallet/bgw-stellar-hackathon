# Architecture — BGW DeFi Agent on Stellar

## Overview

The system consists of four packages in a Bun monorepo, connected by the x402 payment protocol over Stellar:

```
Agent CLI ──[HTTP 402 + x402 Stellar]──► Hono Server ──► BGW DeFi API
    │                                        │
    │                                        ├──► x402 Facilitator (x402.org)
    │                                        ├──► Stellar Testnet (USDC settlement)
    │                                        ├──► Audit Log (NDJSON)
    │                                        │
    └──[observes via WebSocket]──► Dashboard (React)
```

## Payment Flow (x402 Protocol)

The core innovation is using Stellar as the settlement layer for machine-to-machine micropayments via the x402 protocol:

```
1. Agent calls:  GET /api/paid/security-scan
2. Server:       Returns 402 + PAYMENT-REQUIRED header
                 Requirements include: scheme, price, network, payTo, asset
3. Agent (x402): Parses payment requirements
                 Signs Soroban authorization via ExactStellarScheme
                 Sends signed auth to x402 Facilitator
                 Facilitator settles USDC on Stellar testnet
4. Agent:        Retries request with PAYMENT-SIGNATURE header
5. Server:       Verifies settlement via Facilitator
                 Returns 200 + API data + PAYMENT-RESPONSE header (contains txHash)
6. Server:       Records settlement data to store and audit log
                 Updates dashboard via WebSocket
```

### Why Stellar?

- **Sub-second finality** — 5-second ledger close, suitable for synchronous API calls
- **Negligible fees** — ~0.00001 XLM per transaction, enabling true micropayments
- **Soroban Asset Contracts (SAC)** — Wrap classic Stellar assets as smart contracts, enabling programmable payments
- **x402 SDK** — `@x402/stellar` with `ExactStellarScheme` for both client and server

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
│  │  - x402 payment  │  │  - Swap signing │  │
│  │  - 402 auth      │  │  - Bridge exec  │  │
│  └──────────────────┘  └─────────────────┘  │
│                                             │
│  These keys NEVER interact with each        │
│  other's chains or sign each other's txs.   │
└─────────────────────────────────────────────┘
```

**Why?** Mixing payment identity with execution identity creates security risks. If the EVM executor key is compromised, the Stellar payment key remains safe (and vice versa).

## Payment Abstraction Layer (AD-2)

Business code never imports `@x402/*` or `@stellar/stellar-sdk` directly. Instead, it uses adapter interfaces:

```typescript
// packages/shared/src/types/payment.ts

interface ServerPaymentConfig {
  rail: PaymentRail
  verifySettlement(txHash: string): Promise<boolean>
  getExplorerUrl(txHash: string): string
}

interface ClientPaymentAdapter {
  rail: PaymentRail
  fetch(url: string, opts?: RequestInit): Promise<Response>
  getPayerIdentity(): string
}
```

**Implementations:**
- `packages/server/src/adapters/stellar-server.ts` — x402 ResourceServer + ExactStellarScheme (server)
- `packages/agent/src/adapters/stellar-client.ts` — x402 Client + wrapFetchWithPayment (client)

**Benefits:**
- Swap payment rails without changing business logic
- Testable in isolation
- Clear dependency boundaries

## TLS Proxy Architecture

In corporate networks with TLS inspection, the runtime cannot directly reach external HTTPS endpoints. Two local proxies forward requests via `curl -sk`:

```
Agent / Server  ──[HTTP]──► soroban-proxy.ts (8899) ──[curl -sk]──► soroban-testnet.stellar.org
                                                                     horizon-testnet.stellar.org

Server          ──[HTTP]──► x402-facilitator-proxy.ts (8898) ──[curl -sk]──► www.x402.org/facilitator
```

`scripts/start.sh` launches both proxies automatically before starting the server.

## Server Architecture

```
Hono App
├── Middleware: CORS
├── Middleware: settlementRecorder(priceMap)                     ← audit (outer — runs last on response)
├── Middleware: paymentMiddleware(routesConfig, resourceServer)  ← x402 (inner — sets PAYMENT-RESPONSE)
├── Routes
│   ├── /health                    → System status (rail, network, version)
│   ├── /api/free/*                → Free endpoints (no payment)
│   ├── /api/paid/*                → Paid endpoints (x402 RoutesConfig)
│   │   └── paymentMiddleware      → x402 402 challenge/verify cycle
│   │       ├── If no PAYMENT-SIGNATURE  → Return 402 + PAYMENT-REQUIRED
│   │       ├── If valid payment         → Proceed to handler
│   │       └── After handler            → Attach PAYMENT-RESPONSE header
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

### x402 Payment Middleware

The `paymentMiddleware()` from `@x402/hono` handles the 402 challenge/verify cycle declaratively:

```typescript
import { paymentMiddleware } from '@x402/hono'
import type { RoutesConfig } from '@x402/core/server'

const routes: RoutesConfig = {
  'GET /api/paid/security-scan': {
    accepts: { scheme: 'exact', network: 'stellar:testnet', price: '$0.01', resource: 'security-scan' }
  },
  // ...
}

app.use(paymentMiddleware(routes, resourceServer))
```

## Agent Architecture

```
Agent CLI
├── Initialization
│   ├── Stellar payer (ClientPaymentAdapter → wrapFetchWithPayment)
│   ├── EVM executor (viem)
│   └── Guard Rails engine
├── x402 paidFetch (wraps fetch with auto-pay via ExactStellarScheme)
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
| L2 | `/health` returns 200 with `rail: "x402-stellar"` |
| L3 | Unauthenticated request returns 402 + `PAYMENT-REQUIRED` header |
| L4 | Agent completes autonomous paid flow (402 → sign → settle → 200) |
| L5 | Stellar tx hash verified on Horizon (`successful: true`) |
| L6 | Dashboard shows transaction with `explorerUrl` |

Every gate produces an artifact in `verification-evidence/`:
- `health.json`, `402-challenge-headers.txt`, `paid-response.json`, `horizon-tx.json`, `dashboard-spending.json`

## Data Flow

### Transaction Lifecycle

```
1.  Agent → paidFetch(url)
2.    paidFetch → Server: GET /api/paid/... (no auth)
3.    Server → paidFetch: 402 + PAYMENT-REQUIRED
4.    paidFetch → x402 Facilitator: signed Soroban auth
5.    Facilitator → Stellar: submit USDC transfer
6.    paidFetch → Server: GET /api/paid/... (with PAYMENT-SIGNATURE)
7.    Server: verify via Facilitator → call BGW → build response
8.    Server → Store: addTransaction() → audit log append
9.    Server → WebSocket: broadcast update
10.   Server → paidFetch: 200 + data + PAYMENT-RESPONSE header
```

### Audit Log Format

```jsonl
{"id":"uuid","type":"x402-charge","service":"Security Scan","amount":0.01,"rail":"x402-stellar","timestamp":"..."}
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
- **Fail fast** — Server refuses to start without required Stellar and x402 config
- **Guard Rails** — Agent-side spending limits, per-tx caps, emergency freeze
- **Stellar address validation** — Regex validation for G.../S... format before use
- **Audit trail** — Every payment logged to append-only NDJSON file
- **Path isolation** — Demo endpoints marked `@demo-only`, verification only tests autonomous path
