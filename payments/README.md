# AutoBrief Payments

The internal HTTP v1 adapter allocates an address per invoice and reports incoming testnet payments. SQLite stores invoices, reserved addresses and claimed payment outputs. The module handles incoming mock and public testnet payments. The application backend owns report access and any manual accounting for the paid pilot.

## Local mock

```sh
uv run --python 3.13 --with-requirements requirements.txt \
  uvicorn app:app --host 127.0.0.1 --port 8002 --no-access-log
```

`GET /health` returns `{"status":"ok"}`. Create an invoice with `PUT /internal/v1/invoices/{invoiceId}`. In mock mode the operator can make the simulated payment progress with `POST /internal/v1/invoices/{invoiceId}/simulate`. Keep this port out of the browser and off public interfaces.

The `payments/` directory is the complete Docker build context. `PAYMENTS_DB_PATH` defaults to `./data/payments.sqlite3` for local runs and to `/data/payments.sqlite3` in the image.

```sh
docker build -t autobrief-payments:local .
docker run --rm -p 127.0.0.1:8002:8002 \
  -v autobrief-payments:/data autobrief-payments:local
```

## Public testnet

Configure `PAYMENT_NETWORK=testnet`, `MIN_CONFIRMATIONS`, the Zallet RPC URL and account UUID, and the Zebra RPC URL. Use an initialized, dedicated Zallet testnet account with a synced Zebra node. Supply RPC credentials in the environment where required. Use a private network or HTTPS for a remote RPC endpoint. See the [Z3 setup](https://github.com/ZcashFoundation/z3) and the [Zallet RPC reference](https://zcash.github.io/zallet/rpc/index.html).

### Configuration

| Variable | Meaning |
|---|---|
| `PAYMENT_NETWORK` | `mock` (default) or `testnet` |
| `MIN_CONFIRMATIONS` | Integer at least 1, default 1 |
| `PAYMENTS_DB_PATH` | SQLite file path; defaults to `./data/payments.sqlite3` locally and `/data/payments.sqlite3` in the image |
| `ZALLET_RPC_URL` | Zallet JSON-RPC URL |
| `ZALLET_RPC_USER`, `ZALLET_RPC_PASSWORD` | Optional credential pair. For cookie auth, use `__cookie__` and the password from `<datadir>/.cookie` |
| `ZALLET_ACCOUNT` | UUID of the dedicated receiving account |
| `ZEBRA_RPC_URL` | Zebra JSON-RPC URL |
| `ZEBRA_RPC_USER`, `ZEBRA_RPC_PASSWORD` | Zebra RPC credentials, when its RPC requires them |
| `WALLET_RPC_TIMEOUT` | shared RPC time budget for one allocation or observation, in seconds; defaults to 8 |

### Zallet and Zebra

The checked configuration is Zallet 0.1.0-beta.5 with Zebra 8.0.0 (official images). Zallet's `zebra` backend reads the co-located Zebra state database and follows the non-finalized tip over Zebra's indexer gRPC. Use a Zebra build with the `indexer` feature (the official image has it) and set `rpc.indexer_listen_addr`. In the Zallet config:

- `[consensus] network = "test"` and `[features] as_of_version = "0.1.0-beta.5"`;
- `[indexer] validator_address` points at Zebra JSON-RPC, with `validator_cookie_path` or `validator_user`/`validator_password`;
- `[indexer.read_state_service] grpc_address` matches Zebra's `rpc.indexer_listen_addr`, and `zebra_state_path` points at the mounted Zebra state cache directory;
- `[rpc] bind` exposes the adapter's Zallet endpoint. Do not expose it publicly; use a private network or HTTPS tunnel;
- the minimal beta image has no shell and needs a writable `/tmp` (for example a tmpfs).

The account must be initialized and unlocked. On testnet Zallet normally requires mnemonic backup confirmation before deriving accounts. Set `keystore.require_backup = false` only for a disposable verification wallet.

The adapter checks the public-testnet genesis hash and requires Zebra to be within 20 blocks of its estimated network tip. It then requires Zallet's `getwalletstatus` to report `locked: false`, matching `wallet_tip` and `node_tip`, and `fully_synced_height` equal to the node height. Availability depends on both services, even if the wallet is caught up to a local node.

New invoices use a Unified Address with an Orchard receiver only. The current testnet credits that receiver in Ironwood. Previously allocated addresses can still be observed against their existing shielded receivers. Use a separate wallet funded in Ironwood for a fully shielded testnet payment. The receiving account keeps incoming notes unspent through invoice confirmation because Zallet reports unspent notes. Zallet supplies the recipient, amount and output index. Zebra checks confirmation depth and transaction shape, including the absence of transparent inputs, transparent outputs and other shielded pools. A single sufficient confirmed note closes the invoice. Separate underpayments are evaluated individually.

Every testnet invoice read checks both tips before and after observing incoming notes. An unavailable or unsynchronized wallet returns `502 WALLET_UNAVAILABLE`. The v1 invoice response exposes the address and amount. Set `PAYMENTS_BASE_URL=http://payments:8002` in Backend and use matching `PAYMENT_NETWORK` and `MIN_CONFIRMATIONS` values. In testnet, explicitly pass the `ZALLET_*`, `ZEBRA_*` and `WALLET_RPC_TIMEOUT` variables to the payments container. Set the Rust service's `UPSTREAM_TIMEOUT_SECONDS` to 25 with the default RPC budget. Use a fresh Compose project for the adapter so it gets its own SQLite volume. The older backend stub stores JSON invoices in a root-owned volume.

Mock prices use the Rust API's positive `u64` range. Testnet invoices are capped at the maximum ZEC supply in zat. Apply the same cap in the testnet review form and Backend validation so a review cannot be created with an unpayable price.

Validation, routing, wallet and storage failures use the contract's `{code,message}` JSON. Storage or lock contention returns `503 STORAGE_UNAVAILABLE` or `503 INVOICE_BUSY`; an oversized request returns `413 INVALID_REQUEST`; an unexpected failure returns `500 INTERNAL_ERROR`. Per-invoice reservation uses lock files under `.<database-name>.locks` next to the SQLite file, so the data volume must be writable.

### Testnet TAZ

Testnet TAZ has no monetary value. A community faucet can fund a testnet wallet or the fresh receiving address of a testnet invoice:

```sh
npx zcash-faucet <utest1...>
```

As documented in the [Zcash community forum](https://forum.zcashcommunity.com/t/zcash-faucet-testnet-taz-from-your-terminal-with-npx-zcash-faucet-address/58647) on 2026-12-19, the CLI needs Node.js 24.7+, mines a short proof-of-work locally (about 10–60 seconds), and requests 0.1 TAZ per address every 24 hours. It supports Unified (`utest1…`), Sapling and transparent testnet addresses. The same thread mentions the companion `npx zcash-testnet-wallet` for creating and funding a testnet wallet. These are community services, not part of AutoBrief; check the faucet status before a demo. Since NU8, Sapling receives no new value on the public testnet, so prefer the Unified Address (with its Orchard receiver) over a Sapling-only address. The faucet's advertised Sapling support may not be able to fund new Sapling notes.

## Verification

```sh
uv run --python 3.13 --with-requirements requirements.txt --with httpx2 \
  python -m unittest -v
```

The suite covers mock transitions, concurrent retries, persistence, HTTP validation, testnet RPC failures, stale nodes and wallets, payment precedence, and reused addresses. It includes a real Ironwood regtest transaction and note fixture under `fixtures/`.

Verification performed in this checkout:

- `python -m unittest` — 24 tests pass.
- Docker build from `./payments` — passes. The built image was exercised through the mock HTTP flow, including underpaid, confirming and confirmed states, an invoice conflict, an invalid simulator request, and a container restart that preserved the invoice and status.
- Rust backend at [`a07e0da`](https://github.com/bekasyl00/AutoBrief/commit/a07e0da) with the standalone adapter — the mock Compose run returned the same invoice after four concurrent creates and an adapter restart. The driver could read the full report after `CONFIRMED`. The report stayed locked during an adapter outage, underpayment and zero confirmations. A different driver received `404`.
- Local regtest with Zallet 0.1.0-beta.5 and Zebra 8.0.0 — a fresh invoice Unified Address, a fully shielded transfer from the sender account's Ironwood (Orchard-shaped) pool, a Zallet note with `pool: "ironwood"` and `outindex: 0`, and an invoice reaching `CONFIRMED` at one confirmation. The sender and receiver were two accounts in one Zallet instance, not two separate wallet processes.
- Public testnet — still pending. Zebra 8.0.0 stalled near height 46,000 during initial sync. The state snapshot and extracted database did not fit on the host. A previously accepted allocation at that height exposed the stale-node bug addressed by the `estimatedheight` check. Keep `PAYMENT_NETWORK=mock` for the demo until the live smoke passes on a synced testnet node.

### Public-testnet smoke script

Once the service runs with `PAYMENT_NETWORK=testnet` against a fully synced public-testnet node, the separate live smoke can be run as:

```sh
python smoke_testnet.py --base-url http://127.0.0.1:8002
```

It creates a fresh testnet invoice, prints the Unified Address and amount, and polls for `CONFIRMED` for up to 30 minutes by default. Send the printed amount from a separate public-testnet wallet using a fully shielded Ironwood transfer. If polling is interrupted, repeat the command with `--invoice-id` and the original amount to resume against the same invoice.

The earlier Sapling field mapping was checked against local regtest with Zallet 0.1.0-beta.1 and Zebra 6.2.3.
