#!/bin/bash
set -e

BUN="/root/.bun/bin/bun"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "🚀 BGW x402 Agent Demo — Full Run"
echo "===================================="
echo ""

# Kill any existing server on port 3001
lsof -ti:3001 | xargs -r kill 2>/dev/null || true
sleep 0.5

# Start server in background
echo "🔧 Starting x402 Server on port 3001..."
cd "$ROOT/packages/server"
$BUN run src/index.ts &
SERVER_PID=$!

# Wait for server to be ready
echo "⏳ Waiting for server..."
for i in $(seq 1 20); do
  if curl -s http://localhost:3001/health > /dev/null 2>&1; then
    echo "✅ Server is ready!"
    break
  fi
  sleep 0.5
done

# Run agent demo
echo ""
echo "🤖 Running Agent Demo (all scenarios)..."
echo ""
cd "$ROOT/packages/agent"
$BUN run src/index.ts all

# Print final stats
echo ""
echo "📊 Final Dashboard State:"
echo "--- Spending ---"
curl -s http://localhost:3001/api/dashboard/spending | $BUN -e "
  const data = JSON.parse(await Bun.stdin.text());
  console.log('  Daily Spent: \$' + data.dailySpent.toFixed(2) + ' / \$' + data.dailyLimit);
  console.log('  Transactions: ' + data.transactions.length);
  console.log('  Frozen: ' + data.frozen);
"

echo "--- Revenue ---"
curl -s http://localhost:3001/api/dashboard/revenue | $BUN -e "
  const data = JSON.parse(await Bun.stdin.text());
  console.log('  Total Revenue: \$' + data.totalRevenue.toFixed(3));
  console.log('  Total Calls: ' + data.totalCalls);
  data.endpoints.forEach(e => console.log('    ' + e.endpoint + ': \$' + e.revenue.toFixed(3) + ' (' + e.calls + ' calls)'));
"

# Cleanup
echo ""
echo "🛑 Stopping server (PID $SERVER_PID)..."
kill $SERVER_PID 2>/dev/null || true

echo ""
echo "✅ Demo complete!"
echo ""
echo "💡 To run with dashboard:"
echo "   1. cd packages/server && $BUN run dev"
echo "   2. cd packages/dashboard && $BUN run dev"
echo "   3. Open http://localhost:5173"
echo "   4. cd packages/agent && $BUN run demo"
