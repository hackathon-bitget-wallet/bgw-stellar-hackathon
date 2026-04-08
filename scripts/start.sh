#!/bin/bash
set -e

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ENV_FILE="$ROOT/.env"
LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR"
PIDS=()

cleanup() {
  echo ""
  echo "🛑 Shutting down all processes..."
  for pid in "${PIDS[@]}"; do
    kill "$pid" 2>/dev/null || true
  done
  wait 2>/dev/null
  echo "✅ All processes stopped."
  echo "📋 Server log: $LOG_DIR/server.log"
}
trap cleanup EXIT INT TERM

echo "🚀 BGW x402 Agent Demo — One-Click Start"
echo "=========================================="
echo ""

lsof -ti:8898 -ti:8899 -ti:3001 2>/dev/null | xargs kill 2>/dev/null || true
sleep 0.3

# 1. Soroban/Horizon TLS proxy (port 8899)
echo "🔧 Starting Soroban/Horizon proxy (port 8899)..."
cd "$ROOT"
bun run scripts/soroban-proxy.ts > "$LOG_DIR/soroban-proxy.log" 2>&1 &
PIDS+=($!)

# 2. x402 Facilitator TLS proxy (port 8898)
echo "🔧 Starting x402 Facilitator proxy (port 8898)..."
bun run scripts/x402-facilitator-proxy.ts > "$LOG_DIR/facilitator-proxy.log" 2>&1 &
PIDS+=($!)

sleep 1

# 3. Verify proxies are up
echo "🔍 Checking proxies..."
if curl -s http://127.0.0.1:8898/supported > /dev/null 2>&1; then
  echo "  ✅ Facilitator proxy OK"
else
  echo "  ❌ Facilitator proxy FAILED — check $LOG_DIR/facilitator-proxy.log"
  exit 1
fi

if curl -s -X POST http://127.0.0.1:8899 -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' > /dev/null 2>&1; then
  echo "  ✅ Soroban proxy OK"
else
  echo "  ⚠️  Soroban proxy may not be ready (non-critical for server start)"
fi

# 4. Server (port 3001)
echo "🔧 Starting server (port 3001)..."
cd "$ROOT/packages/server"
bun run --env-file "$ENV_FILE" src/index.ts > "$LOG_DIR/server.log" 2>&1 &
PIDS+=($!)

echo "⏳ Waiting for server..."
for i in $(seq 1 30); do
  if curl -s http://localhost:3001/health > /dev/null 2>&1; then
    echo "✅ Server is ready!"
    break
  fi
  if [ "$i" -eq 30 ]; then
    echo "❌ Server failed to start — check $LOG_DIR/server.log"
    cat "$LOG_DIR/server.log"
    exit 1
  fi
  sleep 0.5
done

# 5. Quick health check
echo ""
HEALTH=$(curl -s http://localhost:3001/health)
echo "❤️  Health: $HEALTH"

echo ""
echo "═══════════════════════════════════════════"
echo "  All services running:"
echo "    🔌 Soroban proxy:     http://127.0.0.1:8899"
echo "    🔌 Facilitator proxy: http://127.0.0.1:8898"
echo "    🌐 Server:            http://localhost:3001"
echo "    📊 Dashboard:         http://localhost:3001"
echo "    ❤️  Health:            http://localhost:3001/health"
echo ""
echo "  📋 Logs: $LOG_DIR/"
echo "═══════════════════════════════════════════"
echo ""

if [ "$1" = "--agent" ]; then
  echo "🤖 Running agent..."
  echo ""
  cd "$ROOT/packages/agent"
  bun run --env-file "$ENV_FILE" src/index.ts 2>&1
  echo ""
  echo "📊 Agent finished."
  echo ""
  # Show server errors if any
  if grep -qi "error\|fail\|reject" "$LOG_DIR/server.log" 2>/dev/null; then
    echo "⚠️  Server had errors during agent run:"
    grep -i "error\|fail\|reject" "$LOG_DIR/server.log" | tail -20
    echo ""
  fi
  echo "🌐 Server + Dashboard still running at http://localhost:3001"
  echo "Press Ctrl+C to stop all services."
  wait
else
  echo "💡 To run the agent, open a new terminal:"
  echo "   cd packages/agent && bun run --env-file ../../.env src/index.ts"
  echo ""
  echo "Press Ctrl+C to stop all services."
  wait
fi
