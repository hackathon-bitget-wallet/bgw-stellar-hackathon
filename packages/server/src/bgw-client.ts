/**
 * BGW API Client — BKHmacAuth 签名（无需 API Key）
 * 
 * Base URL: https://copenapi.bgwapi.io
 * 所有请求都是 POST
 * 签名: SHA256(POST + Path + Body + Timestamp) → X-SIGN header
 */

import { createHash } from 'crypto'

const BGW_BASE = 'https://copenapi.bgwapi.io'

function makeSign(method: string, path: string, bodyStr: string, timestamp: string): string {
  const message = method + path + bodyStr + timestamp
  const digest = createHash('sha256').update(message, 'utf8').digest('hex')
  return '0x' + digest
}

async function bgwPost(path: string, body: Record<string, any>): Promise<any> {
  const url = BGW_BASE + path
  // 用与 Python SDK 一致的 JSON 序列化：无空格
  const bodyStr = JSON.stringify(body)
  const ts = String(Date.now())
  const sign = makeSign('POST', path, bodyStr, ts)

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'brand': 'IOS',
    'clientversion': '9.36.0',
    'language': 'en',
    'token': 'toc_agent',
    'X-SIGN': sign,
    'X-TIMESTAMP': ts,
  }

  try {
    const res = await fetch(url, { method: 'POST', headers, body: bodyStr })
    const text = await res.text()
    try { return JSON.parse(text) } catch { return { raw: text, status: res.status, error: 'Non-JSON response' } }
  } catch (e: any) {
    return { error: e.message }
  }
}

export interface BgwVerifyResult {
  valid: boolean
  errors: string[]
}

/**
 * Structured verification for BGW API responses (V-3).
 * Validates shape, required fields, and success status before business logic consumes the data.
 */
export function verifyBgwOutput(
  response: any,
  expectedFields: string[] = [],
): BgwVerifyResult {
  const errors: string[] = []

  if (!response || typeof response !== 'object') {
    return { valid: false, errors: ['BGW response is null or not an object'] }
  }

  if (response.error) {
    errors.push(`BGW returned error: ${response.error}`)
  }

  if (response.raw) {
    errors.push('BGW returned non-JSON response')
  }

  if (response.code !== undefined && response.code !== '00000' && response.code !== 0) {
    errors.push(`BGW error code: ${response.code} — ${response.msg || 'unknown'}`)
  }

  for (const field of expectedFields) {
    const parts = field.split('.')
    let current = response
    for (const part of parts) {
      current = current?.[part]
    }
    if (current === undefined || current === null) {
      errors.push(`Missing expected field: ${field}`)
    }
  }

  return { valid: errors.length === 0, errors }
}

// === 便捷方法 ===

export const bgw = {
  /** 查单个 token 价格+信息 */
  tokenInfo: (chain: string, contract: string) =>
    bgwPost('/market/v3/coin/batchGetBaseInfo', {
      list: [{ chain, contract }],
    }).then(r => {
      // 简化返回
      if (r?.data?.list?.[0]) {
        const d = r.data.list[0]
        return { data: d, status: r.status }
      }
      return r
    }),

  /** 查单个 token 价格（简化版）*/
  tokenPrice: (chain: string, contract: string) =>
    bgwPost('/market/v3/coin/batchGetBaseInfo', {
      list: [{ chain, contract }],
    }).then(r => {
      if (r?.data?.list?.[0]) {
        const d = r.data.list[0]
        return {
          symbol: d.symbol, name: d.name, price: d.price,
          chain, contract, priceChange24h: d.priceChange24h,
          volume24h: d.volume24h, marketCap: d.marketCap,
        }
      }
      return r
    }),

  /** 交易量统计 */
  txStats: (chain: string, contract: string) =>
    bgwPost('/market/v3/coin/getTxInfo', { chain, contract }),

  /** 安全审计 */
  securityAudit: (chain: string, contract: string) =>
    bgwPost('/market/v3/coin/security/audits', {
      list: [{ chain, contract }], source: 'bg',
    }),

  /** Swap 报价 */
  swapQuote: (params: {
    fromAddress: string; fromChain: string; fromSymbol: string;
    fromContract: string; fromAmount: string;
    toChain: string; toSymbol: string; toContract?: string;
    toAddress?: string;
  }) =>
    bgwPost('/swap-go/swapx/quote', {
      fromAddress: params.fromAddress,
      fromChain: params.fromChain,
      fromSymbol: params.fromSymbol,
      fromContract: params.fromContract,
      fromAmount: params.fromAmount,
      toChain: params.toChain,
      toSymbol: params.toSymbol,
      toContract: params.toContract || '',
      tab_type: 'swap',
      publicKey: '',
      slippage: '',
      toAddress: params.toAddress || params.fromAddress,
      requestId: String(Date.now()),
    }),

  /** 搜索 token */
  searchTokens: (keyword: string, chain?: string) => {
    const body: Record<string, any> = { keyword }
    if (chain) body.chain = chain
    return bgwPost('/market/v2/search/tokens', body)
  },

  /** 批量余额+价格 */
  batchBalance: (items: Array<{ chain: string; address: string; contract: string[] }>) =>
    bgwPost('/user/wallet/batchV2', {
      list: items, nocache: true, appointCurrency: 'usd', noreport: true,
    }),

  /** Swap Confirm — 锁定报价，获取 orderId */
  swapConfirm: (params: {
    fromAddress: string; fromChain: string; fromSymbol: string;
    fromContract: string; fromAmount: string;
    toChain: string; toSymbol: string; toContract?: string;
    toAddress?: string; market?: string; protocol?: string; slippage?: string;
    features?: string[]; lastOutAmount?: string;
  }) =>
    bgwPost('/swap-go/swapx/confirm', {
      fromAddress: params.fromAddress,
      fromChain: params.fromChain,
      fromSymbol: params.fromSymbol,
      fromContract: params.fromContract,
      fromAmount: params.fromAmount,
      toChain: params.toChain,
      toSymbol: params.toSymbol,
      toContract: params.toContract || '',
      toAddress: params.toAddress || params.fromAddress,
      market: params.market || '',
      protocol: params.protocol || '',
      slippage: params.slippage || '0.01',
      gasLevel: 'average',
      features: params.features || ['no_gas'],
      recommendSlippage: params.slippage || '0.01',
      lastOutAmount: params.lastOutAmount || '',
      mevProtection: {
        chain: params.fromChain,
        mevFee: '0',
        amountMin: params.fromAmount,
        mevTarget: true,
        mode: 'smart',
      },
    }),

  /** Swap MakeOrder — 生成未签名交易 */
  swapMakeOrder: (params: {
    orderId: string; fromAddress: string; fromChain: string;
    fromSymbol: string; fromContract: string; fromAmount: string;
    toChain: string; toSymbol: string; toContract?: string;
    toAddress?: string; slippage?: string;
  }) =>
    bgwPost('/swap-go/swapx/makeOrder', {
      orderId: params.orderId,
      fromAddress: params.fromAddress,
      fromChain: params.fromChain,
      fromSymbol: params.fromSymbol,
      fromContract: params.fromContract,
      fromAmount: params.fromAmount,
      toChain: params.toChain,
      toSymbol: params.toSymbol,
      toContract: params.toContract || '',
      toAddress: params.toAddress || params.fromAddress,
      slippage: params.slippage || '0.01',
      tab_type: 'swap',
    }),

  /** Swap Send — 提交已签名交易 */
  swapSend: (params: {
    orderId: string; fromChain: string; rawTransaction: string;
  }) =>
    bgwPost('/swap-go/swapx/send', {
      orderId: params.orderId,
      fromChain: params.fromChain,
      rawTransaction: params.rawTransaction,
    }),

  /** 查询订单状态 */
  orderDetails: (orderId: string) =>
    bgwPost('/swap-go/swapx/getOrderDetails', { orderId }),

  /** K线数据 */
  kline: (chain: string, contract: string, period: string = '1h', size: number = 24) =>
    bgwPost('/market/v3/coin/getKline', { chain, contract, period, size }),

  /** 排行榜 */
  rankings: (name: string) =>
    bgwPost('/market/v3/topRank/detail', { name }),
}
