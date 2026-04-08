#!/bin/bash
set -euo pipefail

# === Verification Harness (AD-3) — x402 protocol ===
# All verification gates bind to real commands and real artifacts.
# Back-pressure: success = silent exit 0; failure = only error output.

EVIDENCE_DIR="./verification-evidence"
mkdir -p "$EVIDENCE_DIR"

echo "=== L0: Build (root aggregate — bun run build) ==="
bun run build || { echo "FAIL: root build (runs all packages via --filter='*')"; exit 1; }

echo "=== L1: Type Check (bun run typecheck — A-3 command contract) ==="
bun run typecheck 2>&1 || { echo "FAIL: type check — confirm root package.json has typecheck script"; exit 1; }

echo "=== L2: Health Check ==="
HEALTH=$(curl -sf http://localhost:3001/health) || { echo "FAIL: health endpoint"; exit 1; }
echo "$HEALTH" > "$EVIDENCE_DIR/health.json"
RAIL=$(echo "$HEALTH" | jq -r '.rail')
if [ "$RAIL" != "x402-stellar" ]; then
  echo "FAIL: health rail expected 'x402-stellar', got '$RAIL'"; exit 1
fi
echo "EVIDENCE: health check passed (rail=$RAIL)"

echo "=== L3: 402 Challenge (x402 PAYMENT-REQUIRED header) ==="
CHALLENGE_HEADERS=$(curl -s -D - -o "$EVIDENCE_DIR/402-body.json" \
  http://localhost:3001/api/paid/security-scan)
HTTP_CODE=$(echo "$CHALLENGE_HEADERS" | head -1 | grep -o '[0-9]\{3\}')
if [ "$HTTP_CODE" != "402" ]; then
  echo "FAIL: expected 402, got $HTTP_CODE"; exit 1
fi
PAYMENT_REQUIRED=$(echo "$CHALLENGE_HEADERS" | grep -i '^payment-required:')
if [ -z "$PAYMENT_REQUIRED" ]; then
  echo "FAIL: 402 response missing PAYMENT-REQUIRED header"; exit 1
fi
echo "$CHALLENGE_HEADERS" > "$EVIDENCE_DIR/402-challenge-headers.txt"
echo "EVIDENCE: 402 challenge with PAYMENT-REQUIRED captured"

echo "=== L4: Autonomous Paid Flow (AD-4: no demo endpoint dependency) ==="
if [ "${SKIP_E2E:-0}" = "1" ]; then
  echo "FAIL: E2E cannot be skipped, must verify autonomous paid flow"; exit 1
fi

AGENT_JSON_OUT="$EVIDENCE_DIR/paid-response.json"
(cd packages/agent && \
  perl -e 'alarm 60; exec @ARGV' \
  bun run --env-file ../../.env src/index.ts --once --action security-scan \
  --json-out "../../$AGENT_JSON_OUT" 2>&1) || {
  echo "FAIL: agent autonomous paid flow failed (exit non-0)"
  exit 1
}
if [ ! -f "$AGENT_JSON_OUT" ]; then
  echo "FAIL: agent:once did not produce --json-out file"; exit 1
fi
for field in settlementTxHash rail explorerUrl executionAddress payerIdentity; do
  val=$(jq -r ".$field // empty" "$AGENT_JSON_OUT")
  if [ -z "$val" ]; then
    echo "FAIL: agent:once output missing required field: $field"; exit 1
  fi
done
AGENT_RAIL=$(jq -r '.rail' "$AGENT_JSON_OUT")
if [ "$AGENT_RAIL" != "x402-stellar" ]; then
  echo "FAIL: agent:once rail expected 'x402-stellar', got '$AGENT_RAIL'"; exit 1
fi
echo "EVIDENCE: autonomous paid flow completed (rail=$AGENT_RAIL)"

echo "=== L5: Stellar Tx Hash (must exist, otherwise FAIL) ==="
TX_HASH=$(jq -r '.settlementTxHash // empty' "$EVIDENCE_DIR/paid-response.json")
if [ -z "$TX_HASH" ]; then
  echo "FAIL: settlementTxHash missing from paid response"; exit 1
fi
HORIZON_URL="${HORIZON_URL:-https://horizon-testnet.stellar.org}"
HORIZON_STATUS=$(curl -sk -o "$EVIDENCE_DIR/horizon-tx.json" \
  -w "%{http_code}" \
  "${HORIZON_URL}/transactions/$TX_HASH")
if [ "$HORIZON_STATUS" != "200" ]; then
  echo "FAIL: Stellar tx $TX_HASH not found on Horizon (HTTP $HORIZON_STATUS)"; exit 1
fi
echo "EVIDENCE: Stellar tx hash = $TX_HASH (Horizon verified)"
echo "$TX_HASH" > "$EVIDENCE_DIR/stellar-tx-hash.txt"

echo "=== L6: Dashboard Transaction Row (must have tx records + Explorer link) ==="
DASH_STATUS=$(curl -sf -o /dev/null -w "%{http_code}" http://localhost:3001/) || true
if [ "$DASH_STATUS" != "200" ]; then
  echo "FAIL: dashboard not accessible (HTTP $DASH_STATUS)"; exit 1
fi
SPENDING=$(curl -sf http://localhost:3001/api/dashboard/spending) || {
  echo "FAIL: /api/dashboard/spending not accessible"; exit 1
}
TX_COUNT=$(echo "$SPENDING" | jq 'if type == "array" then length else (.transactions // []) | length end')
if [ "$TX_COUNT" = "0" ] || [ "$TX_COUNT" = "null" ]; then
  echo "FAIL: no transaction rows in dashboard spending"; exit 1
fi
HAS_EXPLORER=$(echo "$SPENDING" | jq 'if type == "array" then last | has("explorerUrl") else (.transactions // []) | last | has("explorerUrl") end')
if [ "$HAS_EXPLORER" != "true" ]; then
  echo "FAIL: latest transaction missing explorerUrl field"; exit 1
fi
echo "$SPENDING" > "$EVIDENCE_DIR/dashboard-spending.json"
echo "EVIDENCE: dashboard has $TX_COUNT transaction(s) with explorerUrl"

echo ""
echo "=== ALL CHECKS PASSED ==="
echo "Evidence directory: $EVIDENCE_DIR/"
ls -la "$EVIDENCE_DIR/"
