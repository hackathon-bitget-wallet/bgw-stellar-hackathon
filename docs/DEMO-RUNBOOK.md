# Demo Runbook — BGW DeFi Agent on Stellar

> 完整可执行的 Demo 操作手册。按顺序执行每一步即可完成全部演示 + 视频录制。

---

## 0. 环境确认

```bash
# 确认在项目根目录
cd ~/Documents/Work/007-opensource-pr/bgw-tempo-hackathon

# 确认 .env 存在且关键变量齐全
grep -c "STELLAR_SECRET\|STELLAR_RECIPIENT\|STELLAR_AGENT_SECRET\|MPP_SECRET_KEY" .env
# 预期输出: 4 (四个变量都存在)

# 确认依赖已安装
ls node_modules/@stellar/mpp/package.json && echo "✅ deps OK"

# 确认 build 正常
bun run build
# 预期: 4 packages 全部成功，dashboard dist 生成
```

---

## 1. 启动服务（3 个终端）

### 终端 A — Soroban 代理（仅企业网络需要）

```bash
cd ~/Documents/Work/007-opensource-pr/bgw-tempo-hackathon
bun run scripts/soroban-proxy.ts
```

预期输出：
```
Soroban/Horizon proxy: http://127.0.0.1:8899
  Soroban RPC: POST http://127.0.0.1:8899/
  Horizon:     GET  http://127.0.0.1:8899/horizon/...
```

> 保持此终端运行，不要关闭。

### 终端 B — API Server

```bash
cd ~/Documents/Work/007-opensource-pr/bgw-tempo-hackathon/packages/server
bun run --env-file ../../.env src/index.ts
```

预期输出（关键行）：
```
  🚀 MPP Agent Server v0.3.0-stellar
  ─────────────────────────────────────
  📡 http://127.0.0.1:3001
  💰 Rail: stellar | Network: testnet
  📂 Dashboard search paths:
     ✅ .../packages/dashboard/dist
```

> 确认看到 `✅` 标记的 Dashboard 路径。保持此终端运行。

### 终端 C — 操作终端（执行 Demo 命令）

```bash
cd ~/Documents/Work/007-opensource-pr/bgw-tempo-hackathon
```

---

## 2. 验证基础服务

在终端 C 中依次执行：

### 2.1 Health Check

```bash
curl -s http://localhost:3001/health | jq .
```

预期输出：
```json
{
  "status": "ok",
  "version": "0.3.0-stellar",
  "rail": "stellar",
  "network": "testnet",
  "recipient": "G..."
}
```

### 2.2 Dashboard 页面

浏览器打开 **http://localhost:3001/**

预期：看到 MPP Agent Dashboard 页面，包含：
- 顶部标题 "MPP Agent Dashboard"
- Wallet Portfolio 面板
- Demo Panel 面板
- Transaction Feed（暂时为空）

### 2.3 Dashboard API

```bash
curl -s http://localhost:3001/api/dashboard/identities | jq .
```

预期输出包含：
```json
{
  "stellarPayer": {
    "type": "stellar",
    "address": "G...",
    "network": "testnet",
    "role": "MPP payer (agent)",
    "balances": [...]
  },
  "evmExecutor": { ... },
  "rail": "stellar"
}
```

---

## 3. 演示 402 Payment Challenge（MPP 协议核心）

### 3.1 无支付凭证请求 — 触发 402

```bash
curl -i http://localhost:3001/api/paid/security-scan
```

预期：
```
HTTP/1.1 402 Payment Required
...
```

响应 body 包含 MPP 支付挑战信息（amount、currency、recipient 等）。

### 3.2 其他端点同样返回 402

```bash
curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/api/paid/swap
# 输出: 402

curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/api/paid/trade-signal
# 输出: 402

curl -s -o /dev/null -w "%{http_code}" http://localhost:3001/api/paid/bridge
# 输出: 402
```

---

## 4. Agent 自主支付流程（核心演示）

### 4.1 Security Scan（$0.01 XLM）

```bash
cd ~/Documents/Work/007-opensource-pr/bgw-tempo-hackathon/packages/agent
bun run --env-file ../../.env src/index.ts \
  --once --action security-scan \
  --json-out /tmp/demo-security-scan.json
```

预期输出流程：
1. Agent 启动，显示双钱包身份
2. Guard Rails 检查通过
3. 调用 `/api/paid/security-scan` → 收到 402
4. mppx 自动构建 Stellar 支付交易、签名、提交
5. 重试请求 → 收到 200 + 业务数据

查看结果：
```bash
cat /tmp/demo-security-scan.json | jq .
```

预期 JSON 包含：
```json
{
  "settlementTxHash": "3dbf35edd...",
  "rail": "stellar",
  "explorerUrl": "https://stellar.expert/explorer/testnet/tx/...",
  "executionAddress": "0x...",
  "payerIdentity": "G..."
}
```

### 4.2 Token Swap（$0.03 XLM）

```bash
bun run --env-file ../../.env src/index.ts \
  --once --action swap \
  --json-out /tmp/demo-swap.json

cat /tmp/demo-swap.json | jq .
```

### 4.3 Trade Signal（$0.02 XLM）

```bash
bun run --env-file ../../.env src/index.ts \
  --once --action trade-signal \
  --json-out /tmp/demo-trade-signal.json

cat /tmp/demo-trade-signal.json | jq .
```

### 4.4 Cross-chain Bridge（$0.08 XLM）

```bash
bun run --env-file ../../.env src/index.ts \
  --once --action bridge \
  --json-out /tmp/demo-bridge.json

cat /tmp/demo-bridge.json | jq .
```

### 4.5 Limit Order（$0.01 XLM）

```bash
bun run --env-file ../../.env src/index.ts \
  --once --action limit-order \
  --json-out /tmp/demo-limit-order.json

cat /tmp/demo-limit-order.json | jq .
```

### 4.6 Alpha Scanner（$0.05 XLM）

```bash
bun run --env-file ../../.env src/index.ts \
  --once --action alpha-scanner \
  --json-out /tmp/demo-alpha-scanner.json

cat /tmp/demo-alpha-scanner.json | jq .
```

---

## 5. 链上验证

### 5.1 查看某笔交易的 Stellar Explorer 链接

```bash
# 从任一 json-out 提取 explorerUrl
cat /tmp/demo-security-scan.json | jq -r '.explorerUrl'
```

复制输出的 URL，在浏览器中打开。

预期：Stellar Expert 页面显示：
- Transaction 状态: `successful`
- Source Account: 与 Agent 的 `payerIdentity` 一致
- Operations: Payment 操作

### 5.2 通过 Horizon API 验证

```bash
TX_HASH=$(cat /tmp/demo-security-scan.json | jq -r '.settlementTxHash')
curl -sk http://localhost:8899/horizon/transactions/$TX_HASH | jq '{hash, successful, source_account, created_at}'
```

预期输出：
```json
{
  "hash": "3dbf35edd...",
  "successful": true,
  "source_account": "G...",
  "created_at": "2026-..."
}
```

---

## 6. Dashboard 实时验证

回到浏览器 **http://localhost:3001/**

### 6.1 Transaction Feed

- 所有上述交易应出现在右侧的 Transaction Feed 中
- 每笔交易显示：service 名称、金额、`stellar` rail 标签、时间
- 有 Stellar Explorer 链接图标（点击可跳转）

### 6.2 Wallet View — Dual Wallet Model

- **Stellar Payer** 卡片：显示 G... 地址 + testnet 标签 + XLM 余额
- **EVM Executor** 卡片：显示 BGW 标签

### 6.3 Demo Panel 交互

在 Dashboard 页面的 Demo Panel 中：

1. 选择 "Security Scan" 场景
2. 选择模式 "simulate"
3. 点击 "Run Demo"
4. 观察流程动画 + 结果卡片

重复尝试其他场景（Swap、Bridge 等）。

### 6.4 Revenue Analytics

```bash
curl -s http://localhost:3001/api/dashboard/spending | jq '{totalSpent: .totalSpent, count: (.transactions | length)}'
```

---

## 7. 验证脚本（全自动 L0-L6）

回到项目根目录执行完整验证：

```bash
cd ~/Documents/Work/007-opensource-pr/bgw-tempo-hackathon
bash scripts/verify.sh
```

预期输出（6 个 ✅）：
```
[L0] ✅ Build passed
[L1] ✅ Typecheck passed
[L2] ✅ Health check passed
[L3] ✅ 402 challenge passed
[L4] ✅ Autonomous paid flow passed
[L5] ✅ Stellar TX verified
[L6] ✅ Dashboard verified
```

> 注意：L4-L6 需要 Server 和 Soroban Proxy 处于运行状态。

---

## 8. 视频录制指南

### 8.1 录制工具

- macOS: QuickTime Player → File → New Screen Recording
- 或使用 OBS Studio / Loom

### 8.2 屏幕布局

- 左侧：终端（字体 16pt+，深色背景）
- 右侧：浏览器（Dashboard，缩放 125%）

### 8.3 录制顺序（目标 2-3 分钟）

| 时间段 | 内容 | 操作 |
|--------|------|------|
| 0:00-0:15 | 开场介绍 | 展示 README 标题 + 架构图 |
| 0:15-0:35 | 402 Challenge | 执行步骤 3.1，展示 402 响应 |
| 0:35-1:15 | Agent 自主支付 | 执行步骤 4.1（security-scan），展示完整支付流程 |
| 1:15-1:45 | 链上验证 | 执行步骤 5.1，打开 Stellar Expert 展示交易 |
| 1:45-2:15 | Dashboard | 展示步骤 6 的全部面板 |
| 2:15-2:30 | 多端点演示 | 快速执行步骤 4.2（swap），展示第二笔支付 |
| 2:30-2:45 | 收尾 | Dashboard 显示多笔交易，说明技术栈 |

### 8.4 旁白要点

- **402**: "所有付费端点在没有支付凭证时返回 HTTP 402，这是 MPP 协议的核心机制"
- **Agent**: "Agent 自动检测 402，通过 Stellar 网络完成微支付，然后重新发起请求"
- **链上**: "每笔支付都是真实的 Stellar testnet 交易，可以在 Stellar Expert 上验证"
- **Dashboard**: "实时监控面板展示双钱包模型 — Stellar 用于支付，EVM 用于 DeFi 执行"

---

## 9. 录制完成后

1. 上传视频到 YouTube（Unlisted）或 Loom
2. 复制视频链接
3. 编辑 `docs/DORAHACKS-SUBMISSION.md`，将 `[TODO: VIDEO_URL]` 替换为实际链接
4. 编辑 `stellar-features.json`，将 `video-demo` 的 `passes` 改为 `true`
5. 提交到 DoraHacks BUIDL 平台

---

## 故障排查

| 问题 | 解决方案 |
|------|---------|
| `curl: connection refused` | 确认 Server 在终端 B 中运行 |
| Dashboard 白屏 | 确认访问的是 `http://localhost:3001/`（注意端口 3001，不是 3000） |
| `unknown certificate verification error` | 确认 Soroban 代理在终端 A 中运行 |
| `Account not found` | 运行 `bash scripts/setup-stellar.sh` 重新创建并充值账户 |
| Agent 报 `guard rails` 错误 | 检查 `.env` 中 `STELLAR_AGENT_SECRET` 是否正确 |
| L4 超时 | 增加 `verify.sh` 中 alarm 超时值，或确认网络通畅 |
