"""Read incoming testnet payments through Zallet and its Zebra validator."""

import base64
from dataclasses import dataclass
from http.client import HTTPException
import json
import math
import os
import re
from time import monotonic
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
from uuid import UUID


_TXID = re.compile(r"[0-9a-f]{64}")
_MAX_RPC_BYTES = 8 * 1024 * 1024
_TESTNET_GENESIS = "05a60a92d99d85997cce3b87616c089f6124d7342af37106edc76126334a2c38"
_MAX_ESTIMATED_TIP_LAG = 20
_SHIELDED_RECEIVERS = {"orchard", "sapling"}
_SHIELDED_POOLS = {"sapling", "orchard", "ironwood"}


class WalletUnavailable(Exception):
    """The recipient wallet cannot provide a reliable observation."""


@dataclass(frozen=True)
class IncomingPayment:
    payment_id: str
    amount_zat: int
    confirmations: int


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class _Rpc:
    def __init__(self, url: str, user: str, password: str, timeout: float):
        parsed = urlsplit(url)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username is not None:
            raise ValueError("Configure an HTTP(S) RPC URL without embedded credentials")
        if bool(user) != bool(password):
            raise ValueError("Configure both RPC username and password or leave both empty")
        self.url = url
        self.timeout = timeout
        self.headers = {"Content-Type": "application/json"}
        if user:
            token = base64.b64encode(f"{user}:{password}".encode()).decode("ascii")
            self.headers["Authorization"] = f"Basic {token}"
        self.opener = build_opener(ProxyHandler({}), _NoRedirect())

    def call(self, method: str, params: list, deadline: float):
        remaining = deadline - monotonic()
        if remaining <= 0:
            raise WalletUnavailable("Wallet verification timed out")
        body = json.dumps({"jsonrpc": "2.0", "id": "autobrief", "method": method, "params": params})
        request = Request(self.url, data=body.encode(), headers=self.headers)
        try:
            with self.opener.open(request, timeout=min(self.timeout, remaining)) as response:
                data = response.read(_MAX_RPC_BYTES + 1)
            if len(data) > _MAX_RPC_BYTES:
                raise WalletUnavailable("RPC response is too large")
            envelope = json.loads(data)
        except (OSError, HTTPException, ValueError) as error:
            raise WalletUnavailable(f"{method} RPC unavailable") from error
        if monotonic() >= deadline:
            raise WalletUnavailable("Wallet verification timed out")
        if (
            not isinstance(envelope, dict)
            or envelope.get("id") != "autobrief"
            or envelope.get("error") is not None
            or "result" not in envelope
        ):
            raise WalletUnavailable(f"{method} RPC did not return a result")
        return envelope["result"]


class ZalletWallet:
    """One shielded unified address per invoice in a dedicated receiving account."""

    def __init__(
        self,
        rpc_url: str,
        rpc_user: str,
        rpc_password: str,
        account: str,
        node_rpc_url: str,
        node_rpc_user: str = "",
        node_rpc_password: str = "",
        timeout: float = 8,
    ):
        self.account = str(UUID(account))
        if not math.isfinite(timeout) or timeout <= 0:
            raise ValueError("WALLET_RPC_TIMEOUT must be positive and finite")
        self.timeout = timeout
        self.wallet = _Rpc(rpc_url, rpc_user, rpc_password, timeout)
        self.node = _Rpc(node_rpc_url, node_rpc_user, node_rpc_password, timeout)

    @classmethod
    def from_env(cls):
        return cls(
            rpc_url=os.environ["ZALLET_RPC_URL"],
            rpc_user=os.getenv("ZALLET_RPC_USER", ""),
            rpc_password=os.getenv("ZALLET_RPC_PASSWORD", ""),
            account=os.environ["ZALLET_ACCOUNT"],
            node_rpc_url=os.environ["ZEBRA_RPC_URL"],
            node_rpc_user=os.getenv("ZEBRA_RPC_USER", ""),
            node_rpc_password=os.getenv("ZEBRA_RPC_PASSWORD", ""),
            timeout=float(os.getenv("WALLET_RPC_TIMEOUT", "8")),
        )

    def _check_chain(self, deadline: float) -> str:
        chain = self.node.call("getblockchaininfo", [], deadline)
        if not isinstance(chain, dict) or chain.get("chain") != "test":
            raise WalletUnavailable("Zebra must be on Zcash public testnet")
        # Zebra can also report the chain name "test" in local regtest.
        if self.node.call("getblockhash", [0], deadline) != _TESTNET_GENESIS:
            raise WalletUnavailable("Zebra did not report the public testnet genesis block")
        if chain.get("initialblockdownload") is True:
            raise WalletUnavailable("Zebra is still synchronizing with testnet")
        block_hash = chain.get("bestblockhash")
        height = chain.get("blocks")
        estimated_height = chain.get("estimatedheight")
        if (not isinstance(block_hash, str) or not _TXID.fullmatch(block_hash)
                or type(height) is not int or height <= 0 or type(estimated_height) is not int
                or estimated_height <= 0):
            raise WalletUnavailable("Zebra did not report its testnet tip")
        if (chain.get("initial_block_download_complete", True) is not True
                or estimated_height - height > _MAX_ESTIMATED_TIP_LAG):
            raise WalletUnavailable("Zebra is still synchronizing with testnet")

        status = self.wallet.call("getwalletstatus", [], deadline)
        expected_tip = {"height": height, "blockhash": block_hash}
        if (
            not isinstance(status, dict)
            or status.get("locked") is not False
            or status.get("fully_synced_height") != height
            or status.get("wallet_tip") != expected_tip
            or status.get("node_tip") != expected_tip
        ):
            raise WalletUnavailable("Zallet is still synchronizing with Zebra")
        return block_hash

    def _shielded_receivers(self, address: str, deadline: float) -> dict[str, str]:
        if not isinstance(address, str) or not address.startswith("utest1"):
            raise WalletUnavailable("Zallet did not provide a unified testnet address")
        receivers = self.wallet.call("z_listunifiedreceivers", [address], deadline)
        if (
            not isinstance(receivers, dict)
            or not receivers
            or set(receivers) - _SHIELDED_RECEIVERS
        ):
            raise WalletUnavailable("The testnet address must have only shielded receivers")
        if "sapling" in receivers:
            sapling = receivers["sapling"]
            if not isinstance(sapling, str) or not sapling.startswith("ztestsapling1"):
                raise WalletUnavailable("Invalid Sapling testnet receiver")
        if "orchard" in receivers:
            orchard = receivers["orchard"]
            if not isinstance(orchard, str) or not orchard.startswith("utest1"):
                raise WalletUnavailable("Invalid Orchard testnet receiver")
        return receivers

    def allocate_address(self, invoice_id: str) -> str:
        # The service persists address ownership before returning an invoice.
        deadline = monotonic() + self.timeout
        self._check_chain(deadline)
        result = self.wallet.call(
            "z_getaddressforaccount", [self.account, ["orchard"]], deadline
        )
        if not isinstance(result, dict) or result.get("account_uuid") != self.account:
            raise WalletUnavailable("Zallet did not allocate an address in the configured account")
        address = result.get("address")
        if self._shielded_receivers(address, deadline).keys() != {"orchard"}:
            raise WalletUnavailable("Zallet did not allocate an Orchard-only invoice address")
        return address

    def observe_incoming(self, address: str) -> list[IncomingPayment]:
        deadline = monotonic() + self.timeout
        tip = self._check_chain(deadline)
        receivers = self._shielded_receivers(address, deadline)
        notes = self.wallet.call("z_listunspent", [0, 2_147_483_647, False, [address]], deadline)
        if not isinstance(notes, list):
            raise WalletUnavailable("Zallet did not return a list of notes")

        matches = []
        transactions = {}
        for note in notes:
            if not isinstance(note, dict):
                raise WalletUnavailable("Zallet returned an invalid note")
            pool = note.get("pool")
            if (
                pool not in _SHIELDED_POOLS
                or note.get("account_uuid") != self.account
                or note.get("walletInternal") is not False
                or note.get("is_watch_only") is True
            ):
                continue

            receiver = receivers.get("sapling" if pool == "sapling" else "orchard")
            if receiver is None or note.get("address") not in {address, receiver}:
                continue

            txid = note.get("txid")
            index = note.get("outindex")
            amount = note.get("valueZat")
            confirmations = note.get("confirmations")
            if (
                not isinstance(txid, str)
                or not _TXID.fullmatch(txid)
                or type(index) is not int
                or index < 0
                or type(amount) is not int
                or amount <= 0
                or type(confirmations) is not int
                or confirmations < 0
            ):
                raise WalletUnavailable("Zallet returned invalid values for an incoming note")

            if txid not in transactions:
                transactions[txid] = self.node.call("getrawtransaction", [txid, 1], deadline)
            checked = self._check_transaction(transactions[txid], txid, pool, index)
            if checked is not None:
                matches.append(
                    IncomingPayment(f"{txid}:{pool}:{index}", amount, min(confirmations, checked))
                )

        if self._check_chain(deadline) != tip:
            raise WalletUnavailable("The testnet tip changed during payment verification")
        return matches

    @staticmethod
    def _check_transaction(tx, txid: str, pool: str, index: int):
        if not isinstance(tx, dict) or tx.get("txid") != txid:
            raise WalletUnavailable("Zebra did not return the requested transaction")
        if pool not in _SHIELDED_POOLS:
            raise WalletUnavailable("The wallet note is not in a shielded pool")

        public_io = (
            tx.get("vin"), tx.get("vout"), tx.get("pqvin", []), tx.get("pqvout", []), tx.get("vjoinsplit", []),
        )
        if not all(isinstance(entries, list) for entries in public_io):
            raise WalletUnavailable("Zebra did not return the full transaction shape")
        if any(public_io) or tx.get("coinbase") is not None:
            return None

        sapling_outputs = tx.get("vShieldedOutput")
        if sapling_outputs is not None and not isinstance(sapling_outputs, list):
            raise WalletUnavailable("Zebra did not return the full transaction shape")
        sapling_spends = tx.get("vShieldedSpend")
        if sapling_spends is not None and not isinstance(sapling_spends, list):
            raise WalletUnavailable("Zebra did not return the full transaction shape")
        actions = {}
        for name in ("orchard", "ironwood"):
            bundle = tx.get(name)
            if bundle is not None and (
                not isinstance(bundle, dict) or not isinstance(bundle.get("actions"), list)
            ):
                raise WalletUnavailable("Zebra returned an unrecognized shielded bundle")
            if bundle is not None and bundle["actions"]:
                actions[name] = bundle

        if pool == "sapling":
            if sapling_outputs is None or index >= len(sapling_outputs):
                raise WalletUnavailable("The wallet note does not match a Zebra transaction output")
            if not sapling_spends or actions:
                return None
        else:
            bundle = actions.get(pool)
            if bundle is None or index >= len(bundle["actions"]):
                raise WalletUnavailable("The wallet note does not match a Zebra transaction action")
            flags = bundle.get("flags")
            if not isinstance(flags, dict) or any(
                type(flags.get(key)) is not bool for key in ("enableSpends", "enableOutputs")
            ):
                raise WalletUnavailable("Zebra did not report whether the shielded bundle has spends and outputs")
            if sapling_spends or sapling_outputs or len(actions) > 1 or not all(
                flags[key] for key in ("enableSpends", "enableOutputs")
            ):
                return None

        confirmations = tx.get("confirmations", 0)
        if type(confirmations) is not int or confirmations < 0:
            raise WalletUnavailable("Zebra returned an invalid confirmation depth")
        if confirmations > 0 and tx.get("in_active_chain") is False:
            return None
        return confirmations
