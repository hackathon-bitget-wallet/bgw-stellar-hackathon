# BGW DeFi Agent on Stellar

AI Agent that autonomously purchases DeFi analysis and execution capabilities from BGW via Stellar USDC micropayments (MPP protocol). The agent discovers on-chain opportunities, pays via HTTP 402, and receives Swap/Bridge/Security/Signal services — all settled instantly on Stellar.

## Architecture

```
┌──────────────┐     HTTP 402 + Stellar USDC     ┌──────────────────┐
│  Agent CLI   │ ──────────────────────────────►  │   Hono Server    │
│              │     mppx.charge() auto-pay       │   (MPP Gateway)  │
│ Stellar Key  │ ◄────────────────────────────── │                  │
│ (G... payer) │        API Response              │  ┌────────────┐ │
│              │                                  │  │  BGW Client │ │
│ EVM Key      │                                  │  │  (DeFi Hub) │ │
│ (0x... exec) │                                  │  └────────────┘ │
└──────┬───────┘                                  └────────┬────────┘
       │                                                   │
       │  Guard Rails: $50/day, $20/tx, freeze, approval   │
       │                                                   │
┌──────▼───────┐                                  ┌────────▼────────┐
│  Dashboard   │ ◄── WebSocket live updates ────  │   Stellar       │
│  (React)     │                                  │   Testnet       │
│  Real-time   │                                  │   USDC SAC      │
└──────────────┘                                  └─────────────────┘
```

## Dual Wallet Model

| Identity | Env Variable | Format | Purpose |
|----------|-------------|--------|---------|
| **Stellar Payer** | `STELLAR_AGENT_SECRET` | `G[A-Z2-7]{55}` | MPP 402 payments, USDC settlement |
| **EVM Executor** | `EVM_EXECUTOR_PRIVATE_KEY` | `0x[a-fA-F0-9]{40}` | BGW on-chain operations, swap signing |

These two identities are isolated by design. See `AGENTS.md` for details.

## Quick Start

```bash
# 1. Install dependencies
bun install

# 2. Set up Stellar testnet accounts
./scripts/setup-stellar.sh

# 3. Configure environment
cp .env.example .env
# Fill in STELLAR_SECRET, STELLAR_AGENT_SECRET, EVM_EXECUTOR_PRIVATE_KEY

# 4. Build and start server
bun run build
bun run --filter=@mpp-demo/server dev

# 5. Run agent
bun run --filter=@mpp-demo/agent start
```

## API Endpoints

| Endpoint | Price | Description |
|----------|-------|-------------|
| `/api/free/token-price` | Free | Token price query |
| `/api/free/token-info` | Free | Token metadata |
| `/api/free/search` | Free | Token search |
| `/api/paid/swap` | $0.03 | Swap aggregation (BGW) |
| `/api/paid/bridge` | $0.08 | Cross-chain bridge |
| `/api/paid/limit-order` | $0.01 | Limit order monitor |
| `/api/paid/security-scan` | $0.01 | Security audit |
| `/api/paid/trade-signal` | $0.02 | Trade signal analysis |
| `/api/paid/alpha-scanner` | $0.05 | Alpha opportunity scanner |

## Tech Stack

- **Runtime**: Bun
- **Server**: Hono
- **Payment**: MPP Protocol (`mppx`) on Stellar
- **DeFi**: BGW API (swap, bridge, security, signals)
- **Dashboard**: React + Tailwind + WebSocket
- **Blockchain**: Stellar (USDC SAC), EVM (BGW execution)

## License

MIT
