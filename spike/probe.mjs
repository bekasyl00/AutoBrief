// Encoding fixtures only. Never send funds to these addresses.
// https://github.com/zcash/librustzcash/blob/main/components/zcash_address/src/encoding.rs
import assert from 'node:assert/strict'
import vectors from './vectors.json' with { type: 'json' }
import { is_valid_zcash_address as valid, get_zcash_address_type as type } from './node_modules/@elemental-zcash/zaddr_wasm_parser/zaddr_wasm_parser.js'

function diagnose(address, expectedNetwork) {
  if (!valid(address)) return 'invalid'
  // Only classify supported, validated encodings. The WASM API has no network getter.
  const network = /^(u1|zs1)/.test(address) ? 'mainnet'
    : /^(utest1|ztestsapling1)/.test(address) ? 'testnet' : null
  if (!network) return 'unsupported'
  return network === expectedNetwork ? 'match' : 'wrong-network'
}

assert.equal(vectors.length, 4)
for (const [index, address] of vectors.entries()) {
  const expected = index % 2 ? 'testnet' : 'mainnet'
  const other = index % 2 ? 'mainnet' : 'testnet'
  const kind = index < 2 ? 'sapling' : 'unified'
  assert.equal(type(address), kind)
  assert.equal(diagnose(address, expected), 'match')
  assert.equal(diagnose(address, other), 'wrong-network')
  const damaged = address.slice(0,-1) + (address.endsWith('a') ? 'b' : 'a')
  assert.equal(diagnose(damaged, expected), 'invalid')
  console.log(kind, expected, 'PASS: match, wrong-network, invalid')
}
