# DoraHacks BUIDL Submission — BGW DeFi Agent on Stellar

> For: [Stellar Hacks: Agents](https://dorahacks.io/hackathon/stellar-agents-x402-stripe-mpp/detail)
> Deadline: 2026-04-13 17:00 UTC

## Submission Fields

### Project Name
BGW DeFi Agent on Stellar

### Short Description
AI Agent that autonomously purchases DeFi analysis and execution capabilities from Bitget Wallet via Stellar micropayments (MPP protocol). Complete payment-to-execution loop: HTTP 402 → Stellar settlement → DeFi data delivery.

### Long Description
Our agent discovers on-chain trading opportunities, pays for premium DeFi services via HTTP 402 micropayments on Stellar, and receives real swap quotes, cross-chain bridge routing, security audits, and trade signals from Bitget Wallet's production API.

Key innovations:
- **Real Stellar settlements** — Every API call results in a verifiable Stellar testnet transaction
- **Dual Wallet Model** — Stellar key (payment) and EVM key (execution) are strictly isolated
- **Production DeFi backend** — Not mock data; real swap aggregation across 10+ EVM chains
- **Guard Rails** — Agent autonomy with safety: daily spending limits, emergency freeze, human approval queue
- **Payment Abstraction** — Swappable payment rails via adapter pattern; not hardcoded to any provider

### Categories
- Paid agent services / APIs
- DeFi integrations
- Agent wallets & coordination
- Financial market data
- Trading signals
- Security vulnerability scanning

### GitHub Repository
https://github.com/hackathon-bitget-wallet/bgw-tempo-hackathon

### Demo Video
[TODO: Upload and paste URL]

### Tech Stack
- Bun, Hono, TypeScript
- @stellar/mpp (charge mode), mppx
- Stellar testnet (XLM via Soroban SAC)
- React, Tailwind CSS, WebSocket
- Bitget Wallet API (DeFi backend)

### Team
[TODO: Add team members]

## Pre-submission Checklist

- [x] Open source repository with README
- [x] Real Stellar testnet interaction (tx verified on Horizon)
- [x] `bun run build` and `bun run typecheck` pass
- [x] `scripts/verify.sh` L0-L6 all pass
- [ ] 2-3 minute demo video recorded and uploaded
- [ ] DoraHacks BUIDL form submitted
