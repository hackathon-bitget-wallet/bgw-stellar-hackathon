/**
 * EVM transaction signing for BGW makeOrder txs[] format.
 *
 * Handles two signing modes from the BGW API:
 * 1. Regular EVM tx (kind: "transaction") — signTransaction
 * 2. gasPayMaster (has msgs[]) — sign each msg hash directly
 *
 * Security: L0-LOG-01 compliant — never logs key material.
 */

import { mnemonicToAccount, privateKeyToAccount, sign } from 'viem/accounts'
import { createWalletClient, http, parseEther, parseGwei, serializeSignature, type Account } from 'viem'
import { HDKey } from '@scure/bip32'
import { mnemonicToSeedSync } from '@scure/bip39'
import { bytesToHex } from 'viem'
import { base, bsc, mainnet } from 'viem/chains'

const CHAIN_MAP: Record<string, any> = { base, bnb: bsc, eth: mainnet }

let _cachedAccount: Account | null = null
let _cachedPrivateKey: `0x${string}` | null = null

export function getEvmAccount(): Account {
  if (_cachedAccount) return _cachedAccount

  const mnemonic = process.env.MNEMONIC?.trim()
  if (mnemonic) {
    const seed = mnemonicToSeedSync(mnemonic)
    const childKey = HDKey.fromMasterSeed(seed).derive("m/44'/60'/0'/0/0")
    _cachedPrivateKey = bytesToHex(childKey.privateKey!) as `0x${string}`
    _cachedAccount = privateKeyToAccount(_cachedPrivateKey)
    return _cachedAccount
  }

  const pk = process.env.EVM_EXECUTOR_PRIVATE_KEY as `0x${string}` | undefined
  if (pk) {
    _cachedPrivateKey = pk
    _cachedAccount = privateKeyToAccount(pk)
    return _cachedAccount
  }

  throw new Error('No MNEMONIC or EVM_EXECUTOR_PRIVATE_KEY configured')
}

/** Parse a value that might be a decimal (ETH) into Wei bigint */
function toEthWei(val: string): bigint {
  if (!val || val === '0') return 0n
  return val.includes('.') ? parseEther(val) : BigInt(val)
}

/** Parse a value that might be a decimal (Gwei) into Wei bigint */
function toGweiWei(val: string): bigint {
  if (!val || val === '0') return 0n
  return val.includes('.') ? parseGwei(val) : BigInt(val)
}

/** Parse value field — integer string or ETH-denominated decimal */
function toWei(val: string): bigint {
  if (!val || val === '0') return 0n
  if (val.includes('.')) {
    const f = parseFloat(val)
    if (f === 0) return 0n
    return parseEther(val)
  }
  return BigInt(val)
}

/**
 * Sign all txs from a BGW makeOrder response.
 * Fills tx.sig for each tx and returns the mutated txs array.
 */
export async function signBgwOrder(
  orderData: any,
  fromChain: string,
): Promise<any[]> {
  const account = getEvmAccount()
  const txs: any[] = orderData?.txs || []

  if (txs.length === 0) {
    throw new Error('makeOrder returned no txs to sign')
  }

  const chain = CHAIN_MAP[fromChain] || base
  const client = createWalletClient({
    account,
    chain,
    transport: http(),
  })

  for (const tx of txs) {
    if (tx.msgs && Array.isArray(tx.msgs)) {
      if (!_cachedPrivateKey) throw new Error('Private key not available for raw hash signing')
      for (const msg of tx.msgs) {
        if (msg.hash) {
          const hashHex = (msg.hash.startsWith('0x') ? msg.hash : `0x${msg.hash}`) as `0x${string}`
          const rawSig = await sign({ hash: hashHex, privateKey: _cachedPrivateKey })
          msg.sig = typeof rawSig === 'string' ? rawSig : serializeSignature(rawSig)
        }
      }
      tx.sig = JSON.stringify(tx.msgs)
    } else if (tx.to) {
      const fee = tx.fee || {}
      const gasLimit = BigInt(tx.gasLimit || tx.gas || fee.gasLimit || '500000')
      const value = toWei(tx.value || '0')

      let gasParams: Record<string, bigint> = {}
      if (fee.maxFeePerGas) {
        gasParams = {
          maxFeePerGas: toGweiWei(fee.maxFeePerGas),
          maxPriorityFeePerGas: toGweiWei(fee.maxPriorityFeePerGas || '0'),
        }
      } else if (tx.gasPrice) {
        gasParams = { gasPrice: toEthWei(tx.gasPrice) }
      }

      const signedTx = await client.signTransaction({
        chain,
        to: tx.to as `0x${string}`,
        data: (tx.data || tx.deriveTransaction?.data || '0x') as `0x${string}`,
        value,
        gas: gasLimit,
        ...gasParams,
        ...(tx.nonce !== undefined ? { nonce: Number(tx.nonce) } : {}),
      })
      tx.sig = signedTx
    } else {
      throw new Error(`Unknown tx format in makeOrder response: ${JSON.stringify(tx).slice(0, 200)}`)
    }
  }

  return txs
}
