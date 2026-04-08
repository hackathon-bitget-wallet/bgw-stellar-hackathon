#!/bin/bash
set -euo pipefail

# === Stellar Testnet Account Setup ===
# Creates two keypairs (server recipient + agent payer),
# funds them via Friendbot, and outputs .env values.

echo "=== Stellar Testnet Account Setup ==="
echo ""

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

KEYS=$(cd "$REPO_ROOT/packages/server" && bun -e '
import { Keypair } from "@stellar/stellar-sdk";
const server = Keypair.random();
const agent = Keypair.random();
console.log(JSON.stringify({
  server: { public: server.publicKey(), secret: server.secret() },
  agent: { public: agent.publicKey(), secret: agent.secret() },
}));
')

SERVER_PUBLIC=$(echo "$KEYS" | jq -r '.server.public')
SERVER_SECRET=$(echo "$KEYS" | jq -r '.server.secret')
AGENT_PUBLIC=$(echo "$KEYS" | jq -r '.agent.public')
AGENT_SECRET=$(echo "$KEYS" | jq -r '.agent.secret')

echo "SERVER_KEYPAIR:"
echo "  Public:  $SERVER_PUBLIC"
echo "  Secret:  $SERVER_SECRET"
echo ""
echo "AGENT_KEYPAIR:"
echo "  Public:  $AGENT_PUBLIC"
echo "  Secret:  $AGENT_SECRET"
echo ""

# Fund via Friendbot (using curl -k for environments with SSL interception)
echo "Funding accounts via Friendbot..."

FUND_SERVER=$(curl -sk -o /dev/null -w "%{http_code}" "https://friendbot.stellar.org?addr=$SERVER_PUBLIC")
if [ "$FUND_SERVER" = "200" ]; then
  echo "  ✅ Server funded: $SERVER_PUBLIC"
else
  echo "  ❌ Server funding failed (HTTP $FUND_SERVER)"
fi

FUND_AGENT=$(curl -sk -o /dev/null -w "%{http_code}" "https://friendbot.stellar.org?addr=$AGENT_PUBLIC")
if [ "$FUND_AGENT" = "200" ]; then
  echo "  ✅ Agent funded: $AGENT_PUBLIC"
else
  echo "  ❌ Agent funding failed (HTTP $FUND_AGENT)"
fi

echo ""
echo "=== Add to .env ==="
echo "STELLAR_SECRET=$SERVER_SECRET"
echo "STELLAR_RECIPIENT=$SERVER_PUBLIC"
echo "STELLAR_AGENT_SECRET=$AGENT_SECRET"
echo "X402_NETWORK=stellar:testnet"
echo "X402_FACILITATOR_URL=https://www.x402.org/facilitator"
echo ""
echo "=== Verify on Stellar Expert ==="
echo "Server: https://stellar.expert/explorer/testnet/account/$SERVER_PUBLIC"
echo "Agent:  https://stellar.expert/explorer/testnet/account/$AGENT_PUBLIC"
