#!/bin/bash
# Diagnostic script — tests each component of the x402 payment flow

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PASS=0
FAIL=0

check() {
  if [ $1 -eq 0 ]; then
    echo "  ✅ $2"
    PASS=$((PASS+1))
  else
    echo "  ❌ $2"
    [ -n "$3" ] && echo "     $3"
    FAIL=$((FAIL+1))
  fi
}

echo "🔍 BGW x402 Diagnostic"
echo "======================"
echo ""

# 1. Proxy checks
echo "1️⃣  TLS Proxies"
FACIL=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:8898/supported 2>/dev/null)
[ "$FACIL" = "200" ]; check $? "Facilitator proxy (port 8898) → HTTP $FACIL" "Run: bun run scripts/x402-facilitator-proxy.ts"

SOROBAN=$(curl -s -X POST http://127.0.0.1:8899 -H "Content-Type: application/json" -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' 2>/dev/null)
echo "$SOROBAN" | grep -q "healthy" 2>/dev/null; check $? "Soroban proxy (port 8899) → healthy" "Run: bun run scripts/soroban-proxy.ts"

echo ""

# 2. Server check
echo "2️⃣  Server"
HEALTH=$(curl -s http://localhost:3001/health 2>/dev/null)
echo "$HEALTH" | grep -q "x402-stellar" 2>/dev/null; check $? "Server health → rail: x402-stellar" "Run: bash scripts/start.sh"

echo ""

# 3. Facilitator supported kinds
echo "3️⃣  Facilitator Response"
SUPPORTED=$(curl -s http://127.0.0.1:8898/supported 2>/dev/null)
echo "$SUPPORTED" | grep -qi "stellar" 2>/dev/null; check $? "Facilitator supports Stellar" "Facilitator may not support Stellar testnet"
echo "  📋 Response: $(echo "$SUPPORTED" | head -c 200)"

echo ""

# 4. 402 challenge
echo "4️⃣  402 Challenge"
CHALLENGE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/api/paid/security-scan?chain=eth 2>/dev/null)
[ "$CHALLENGE" = "402" ]; check $? "Paid endpoint returns 402 → HTTP $CHALLENGE"

HEADERS=$(curl -sI http://localhost:3001/api/paid/security-scan?chain=eth 2>/dev/null)
echo "$HEADERS" | grep -qi "payment-required" 2>/dev/null; check $? "402 includes PAYMENT-REQUIRED header"
PR_VALUE=$(echo "$HEADERS" | grep -i "payment-required" | head -1)
echo "  📋 Header: $(echo "$PR_VALUE" | head -c 200)"

echo ""

# 5. Stellar account checks
echo "5️⃣  Stellar Accounts"
source "$ROOT/.env" 2>/dev/null

if [ -n "$STELLAR_AGENT_SECRET" ]; then
  # Derive public key from secret — use bun
  AGENT_PUB=$(cd "$ROOT" && bun -e "
    const { Keypair } = require('@stellar/stellar-sdk');
    console.log(Keypair.fromSecret('$STELLAR_AGENT_SECRET').publicKey());
  " 2>/dev/null || echo "")

  if [ -n "$AGENT_PUB" ]; then
    echo "  🔑 Agent public key: $AGENT_PUB"
    ACCT=$(curl -s "http://127.0.0.1:8899/horizon/accounts/$AGENT_PUB" 2>/dev/null)
    if echo "$ACCT" | grep -q "account_id" 2>/dev/null; then
      check 0 "Agent account exists on testnet"
      USDC_BALANCE=$(echo "$ACCT" | bun -e "
        const data = JSON.parse(await Bun.stdin.text());
        const usdc = data.balances?.find(b => b.asset_code === 'USDC');
        if (usdc) console.log(usdc.balance);
        else console.log('NO_TRUSTLINE');
      " 2>/dev/null || echo "PARSE_ERROR")

      if [ "$USDC_BALANCE" = "NO_TRUSTLINE" ]; then
        check 1 "Agent has USDC trustline" "Need to add USDC trustline + fund via https://faucet.circle.com"
      elif [ "$USDC_BALANCE" = "PARSE_ERROR" ]; then
        check 1 "Agent USDC balance check" "Could not parse account data"
      else
        [ "$(echo "$USDC_BALANCE > 0" | bc 2>/dev/null)" = "1" ] 2>/dev/null
        check $? "Agent USDC balance: $USDC_BALANCE" "Fund via https://faucet.circle.com (Stellar testnet)"
      fi
    else
      check 1 "Agent account exists on testnet" "Account not found — run setup-stellar.sh and update .env"
    fi
  else
    echo "  ⚠️  Could not derive public key from STELLAR_AGENT_SECRET"
  fi
else
  check 1 "STELLAR_AGENT_SECRET configured" "Missing from .env"
fi

echo ""

# Summary
echo "═══════════════════════════════════════════"
echo "  Results: $PASS passed, $FAIL failed"
echo "═══════════════════════════════════════════"
