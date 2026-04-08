#!/bin/bash
set -e

echo "🔧 BGW x402 Agent Demo — Setup"
echo "================================="

BUN="/root/.bun/bin/bun"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

# Install root workspace deps
echo "📦 Installing workspace dependencies..."
cd "$ROOT"
BUN_CONFIG_REGISTRY=https://registry.npmjs.org/ $BUN install

# Install dashboard deps (separate workspace)
echo "📦 Installing dashboard dependencies..."
cd "$ROOT/packages/dashboard"
BUN_CONFIG_REGISTRY=https://registry.npmjs.org/ $BUN install

echo ""
echo "✅ Setup complete!"
echo ""
echo "  Start server:     cd packages/server && $BUN run dev"
echo "  Start dashboard:  cd packages/dashboard && $BUN run dev"
echo "  Run agent demo:   cd packages/agent && $BUN run demo"
echo "  Full demo:        ./scripts/demo.sh"
