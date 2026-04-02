# Demo Video Script — BGW DeFi Agent on Stellar

> Target: 2-3 minutes. Show the complete flow from payment challenge to Stellar settlement.

## Pre-recording Checklist

- [ ] Server running: `cd packages/server && bun run --env-file ../../.env src/index.ts`
- [ ] Soroban proxy running (if needed): `bun run scripts/soroban-proxy.ts`
- [ ] Dashboard open: `http://localhost:3001/`
- [ ] Stellar Expert open: `https://stellar.expert/explorer/testnet`
- [ ] Terminal ready for agent

## Script

### Scene 1: Introduction (15s)

> "BGW DeFi Agent on Stellar — an AI agent that autonomously purchases DeFi services using Stellar micropayments."

**Show**: README.md in IDE, architecture diagram

### Scene 2: The 402 Challenge (20s)

> "Every paid endpoint requires a Stellar payment. Watch what happens without one."

**Terminal**:
```bash
curl -i http://localhost:3001/api/paid/security-scan
```

**Show**: 402 status code, WWW-Authenticate header with Stellar challenge

### Scene 3: Agent Auto-Payment (40s)

> "The agent uses mppx to automatically handle the payment. It detects the 402, builds a Stellar transaction, signs it, submits to testnet, and retries."

**Terminal**:
```bash
cd packages/agent
bun run --env-file ../../.env src/index.ts --once --action security-scan --json-out result.json
```

**Show**:
- Agent startup (dual wallet identities)
- Guard Rails check
- "Calling /api/paid/security-scan..."
- Result with status 200, payer identity

### Scene 4: Stellar Verification (30s)

> "Every payment is a real Stellar testnet transaction."

**Show**:
- `cat result.json` — settlementTxHash, explorerUrl
- Open Stellar Expert URL — show successful transaction
- Source account matches agent's Stellar public key

### Scene 5: Dashboard (30s)

> "The dashboard shows every transaction in real-time, with Stellar Explorer links."

**Show**:
- Transaction feed with rail=stellar
- Click Explorer link → opens Stellar Expert
- Wallet View showing dual identities (Stellar payer + EVM executor)
- Revenue analytics

### Scene 6: Full Agent Run (20s)

> "Let's run the full agent demo — swap, bridge, limit orders, security scan, trade signals."

**Terminal**:
```bash
bun run --env-file ../../.env src/index.ts all
```

**Show**: Quick montage of all demos running, payments settling

### Scene 7: Closing (15s)

> "BGW DeFi Agent on Stellar — real DeFi data, real Stellar payments, real-time monitoring. Built with MPP, Hono, and Bun."

**Show**: Dashboard with multiple transactions, GitHub repo URL

## Recording Tips

1. Use a clean terminal with large font (14-16pt)
2. Use split screen: terminal left, dashboard right
3. Pre-fund the Stellar accounts so there's no waiting
4. If network is slow, pre-record the agent run and use voice-over
5. Target 1080p or higher
