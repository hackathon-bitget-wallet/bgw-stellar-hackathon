# Demo Runbook — BGW DeFi Agent on Stellar (x402 Protocol)

> Dual-track demo runbook: **Formal Proof** (autonomous agent) + **Operator Demo** (Dashboard interactive).
> Follow sections in order for video recording. Total demo time: ~2.5 minutes.
>
> Last verified: 2026-04-07 — All 8 x402 payments settled on Stellar testnet, L0-L6 gates passed.

---

## 0. Environment Setup

```bash
cd bgw-tempo-hackathon

# Confirm .env has required variables
grep -c "STELLAR_RECIPIENT\|STELLAR_AGENT_SECRET\|X402_NETWORK\|X402_FACILITATOR_URL" .env
# Expected: 4

# Build all packages
bun run build
# Expected: 4 packages succeed (@bgw-demo/shared, agent, server, dashboard)
```

---

## 1. Start All Services (One Command)

```bash
bash scripts/start.sh
```

This starts:
- Soroban/Horizon TLS proxy (port 8899)
- x402 Facilitator TLS proxy (port 8898)
- API Server (port 3001)

Wait for:
```
✅ Server is ready!
═══════════════════════════════════════════
  All services running:
    🔌 Soroban proxy:     http://127.0.0.1:8899
    🔌 Facilitator proxy: http://127.0.0.1:8898
    🌐 Server:            http://localhost:3001
    📊 Dashboard:         http://localhost:3001
═══════════════════════════════════════════
```

Open **http://localhost:3001/** in browser — you should see "BGW DeFi Agent Dashboard" with "x402 Payment Protocol" subtitle.

---

## 2. Pre-flight Checks

Open a **new terminal** and run:

```bash
cd bgw-tempo-hackathon

# Health check
curl -s http://localhost:3001/health | python3 -m json.tool
# Expected: "rail": "x402-stellar", "network": "stellar:testnet"

# 402 challenge test
curl -s -o /dev/null -w "%{http_code}" 'http://localhost:3001/api/paid/security-scan?chain=eth'
# Expected: 402
```

---

## 3. FORMAL PROOF — Autonomous Agent Path

> This section demonstrates the **autonomous** payment path: no human clicks, no demo endpoints.
> The agent independently handles 402 → x402 sign → Facilitator settle → 200.

### 3.1 Single Paid Flow (Security Scan, $0.01 USDC)

```bash
cd packages/agent
bun run --env-file ../../.env src/index.ts \
  --once --action security-scan \
  --json-out /tmp/demo-security-scan.json
```

**What to narrate:**
1. Agent starts, displays dual wallet identities (Stellar `G...` + EVM `0x...`)
2. Guard Rails check passes ($50/day limit)
3. Calls `/api/paid/security-scan` → receives HTTP 402 + `PAYMENT-REQUIRED` header
4. x402 client auto-signs Soroban auth → Facilitator settles USDC on Stellar
5. Retries with `PAYMENT-SIGNATURE` → receives **200** + business data + `PAYMENT-RESPONSE`

Expected output:
```
  💰 Calling /api/paid/security-scan...
  ✅ Result (status 200):
  { "chain": "eth", "contract": "0x...", "audit": { ... } }
```

### 3.2 Verify On-chain Settlement

```bash
cat /tmp/demo-security-scan.json | python3 -m json.tool
```

Expected (real values from E2E test):
```json
{
  "settlementTxHash": "35d2b84b878d093511bcb029074ac6bb...",
  "rail": "x402-stellar",
  "explorerUrl": "https://stellar.expert/explorer/testnet/tx/35d2b84b...",
  "payerIdentity": "GCOAPVWQP5DUWF5ILQN72WMOXS6U3E5EJ4WEKQP5GK2YXT4VMNQ5PH32",
  "amount": 0.01,
  "currency": "USDC"
}
```

### 3.3 Horizon Verification

```bash
TX_HASH=$(python3 -c "import json; print(json.load(open('/tmp/demo-security-scan.json'))['settlementTxHash'])")
curl -s "http://127.0.0.1:8899/horizon/transactions/$TX_HASH" | python3 -c "
import json, sys
tx = json.load(sys.stdin)
print(f'Hash:       {tx[\"hash\"]}')
print(f'Successful: {tx[\"successful\"]}')
print(f'Created:    {tx[\"created_at\"]}')
"
```

Expected: `Successful: True`

### 3.4 Stellar Expert (Browser)

Open the `explorerUrl` from step 3.2 in browser. Show:
- Transaction status: `successful`
- USDC payment operation visible
- Source account matches facilitator signer

---

## 4. FULL DEMO — All Agent Scenarios

```bash
cd packages/agent
bun run --env-file ../../.env src/index.ts all
```

Expected output (~50s total, 8 transactions):
```
Demo 1: Paid Swap          → ✅ status 200, real BGW quote data
Demo 2: Limit Order (×3)   → ✅ 3 price checks, each $0.01
Demo 3: Cross-chain Bridge  → ✅ status 200, real BGW bridge quote
Demo 4: Security + Signal   → ✅ Risk Score: 100/100 — SAFE, Signal: bearish

  ✅ All demos complete!
  💰 Total spent: $0.1700
```

**Switch to browser** — Dashboard should show 8+ transactions in the Transaction Feed, all with:
- `x402-stellar` rail badge
- Clickable Explorer link icon
- `verificationStatus: confirmed`

---

## 5. OPERATOR DEMO — Dashboard Interactive Path

> These endpoints use the DemoPanel for visual demonstration, marked `@demo-only`.

### 5.1 Security Scan (real mode — actual x402 payment)

In Dashboard → Demo Panel:
1. Select "Security Scan" scenario
2. Mode: **"real"**
3. Click "▶ Run Security Scan"
4. Observe: flow animation → 402 paywall → x402 payment → result card + **Settlement Evidence** (tx hash + Explorer link)

### 5.2 Swap (real mode)

1. Select "Swap Aggregation" scenario
2. Mode: **"real"**
3. Click "▶ Run Swap Aggregation"
4. Observe: flow animation + **Settlement Evidence** card with:
   - Real Stellar tx hash
   - Explorer link (clickable)
   - Payer identity

### 5.3 Alpha Scanner (real mode)

1. Select "🔥 Alpha Scanner" scenario
2. Mode: **"real"**
3. Click "▶ Run Alpha Scanner"
4. Show the rich result card: multiple tokens, risk scores, signals + Settlement Evidence

---

## 6. Dashboard Tour (~30s)

### 6.1 Transaction Feed
- Right panel shows all transactions with `x402-stellar` rail badges
- Each has a clickable Stellar Explorer link icon

### 6.2 Wallet View — Dual Wallet Model
- **Stellar Payer**: `G...` address + USDC balance + `stellar:testnet`
- **EVM Executor**: `0x...` address + BGW role

### 6.3 Budget Overview
- Daily spend tracking (should show $0.17+ spent)
- Guard Rails status

### 6.4 Server Revenue
- Revenue by endpoint breakdown (swap $0.03, bridge $0.08, etc.)

---

## 7. Automated Verification (L0-L6)

```bash
cd bgw-tempo-hackathon
bash scripts/verify.sh
```

Expected: All gates pass:
```
=== L0: Build === PASS
=== L1: Type Check === PASS
=== L2: Health Check === rail=x402-stellar PASS
=== L3: 402 Challenge === PAYMENT-REQUIRED header PASS
=== L4: Autonomous Paid Flow === PASS
=== L5: Stellar Tx Hash === Horizon verified PASS
=== L6: Dashboard Transaction Row === PASS
=== ALL CHECKS PASSED ===
```

---

## 8. Video Recording Guide

### Screen Layout
- Left: Terminal (font 16pt+, dark background)
- Right: Browser (Dashboard at http://localhost:3001/, zoom 125%)

### Recording Timeline (~2:30)

| Time | Content | Source |
|------|---------|--------|
| 0:00-0:15 | Opening: problem statement + x402 solution | README title / architecture |
| 0:15-0:45 | **Formal Proof**: Agent autonomous payment (--once) | Section 3.1 |
| 0:45-1:05 | **Formal Proof**: On-chain verification (Horizon + Explorer) | Section 3.2-3.4 |
| 1:05-1:45 | **Full Demo**: All 4 scenarios running autonomously | Section 4 |
| 1:45-2:00 | **Dashboard**: DemoPanel real mode with settlement evidence | Section 5.2 |
| 2:00-2:20 | **Dashboard Tour**: TX feed, wallets, revenue, guard rails | Section 6 |
| 2:20-2:30 | Tech summary + close | x402 + Stellar + BGW |

### Narration Key Points

- **402**: "All paid endpoints return HTTP 402 with a PAYMENT-REQUIRED header — the x402 protocol standard"
- **x402**: "The agent automatically signs a Soroban authorization, the Facilitator settles USDC on Stellar"
- **On-chain**: "Every payment is a real Stellar testnet USDC transaction, verifiable on Horizon"
- **Dual wallet**: "Stellar key pays for data access, EVM key executes DeFi trades — identities never cross"
- **Guard Rails**: "The agent has $50/day spending limits, per-transaction caps, and emergency freeze"

---

## 9. Post-Recording

1. Upload video to YouTube (Unlisted) or Loom
2. Copy video link
3. Update `stellar-features.json`: set `video-demo` passes to `true`
4. Submit to DoraHacks BUIDL platform

---

## Troubleshooting

| Issue | Solution |
|-------|---------|
| `connection refused` on port 3001 | Run `bash scripts/start.sh` first |
| Dashboard blank page | Confirm URL is `http://localhost:3001/` (port 3001) |
| `unable to verify the first certificate` | TLS proxy not running — use `bash scripts/start.sh` |
| `Failed to create payment payload: ECONNREFUSED` | Soroban proxy not running — use `bash scripts/start.sh` |
| `Failed to initialize: no supported payment kinds` | Facilitator proxy not running — use `bash scripts/start.sh` |
| `Account not found` | Run `bash scripts/setup-stellar.sh` + update `.env` |
| Agent guard rails error | Check `.env` has correct `STELLAR_AGENT_SECRET` |
| All responses `status 402: {}` | Start services via `bash scripts/start.sh`, not manually |
| Dashboard shows 0 transactions | Run agent first: `bash scripts/start.sh --agent` |
