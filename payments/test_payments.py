from concurrent.futures import ThreadPoolExecutor
from http.client import IncompleteRead
from pathlib import Path
import json
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import create_app
from store import InvoiceStore
from wallet import IncomingPayment, WalletUnavailable, ZalletWallet, _Rpc, _TESTNET_GENESIS


INVOICES = "/internal/v1/invoices"
BODY = {"caseId": "case-demo-001", "reviewId": "review-demo-001", "network": "mock", "amountZat": "1000000"}
TESTNET = {**BODY, "network": "testnet"}
ACCOUNT = "64b97cdf-617f-44ac-b6d0-cdf4f17fa092"
TIP = "a" * 64
TXID = "b" * 64
ADDRESS = "utest1invoice"
RECEIVER = "ztestsapling1receiver"
ORCHARD_RECEIVER = "utest1orchard"
FIELDS = {
    "invoiceId",
    "caseId",
    "reviewId",
    "network",
    "recipientAddress",
    "amountZat",
    "status",
    "confirmations",
    "createdAt",
}


class ReceivingWallet:
    def __init__(self):
        self.addresses = []
        self.payments = []
        self.available = True
        self.allocate_timeout = False
        self.observe_timeout = False

    def allocate_address(self, invoice_id):
        if self.allocate_timeout:
            raise TimeoutError("wallet timeout")
        if not self.available:
            raise WalletUnavailable("connection lost")
        address = f"{ADDRESS}-{invoice_id}"
        self.addresses.append(address)
        return address

    def observe_incoming(self, _address):
        if self.observe_timeout:
            raise TimeoutError("wallet timeout")
        if not self.available:
            raise WalletUnavailable("connection lost")
        return self.payments


class TestInvoices(unittest.TestCase):
    def setUp(self):
        workspace = tempfile.TemporaryDirectory()
        self.addCleanup(workspace.cleanup)
        self.path = str(Path(workspace.name) / "payments.sqlite3")

    def test_mock_requires_a_single_confirmed_sufficient_payment(self):
        store = InvoiceStore(self.path, "mock", 2)
        route = INVOICES + "/invoice-demo-001"
        with TestClient(create_app(store)) as client:
            response = client.put(route, json=BODY)
            self.assertEqual(response.status_code, 200)
            first = response.json()
            self.assertEqual(first["status"], "AWAITING_PAYMENT")
            for amount, confirmations, expected in (
                ("500000", 4, "UNDERPAID"),
                ("1000000", 1, "CONFIRMING"),
                ("1200000", 2, "CONFIRMED"),
            ):
                result = client.post(route + "/simulate", json={"receivedZat": amount, "confirmations": confirmations})
                self.assertEqual(result.status_code, 200)
                self.assertEqual(result.json()["status"], expected)
            self.assertEqual(client.put(route, json={**BODY, "amountZat": "999"}).status_code, 409)
        with TestClient(create_app(InvoiceStore(self.path, "mock", 2))) as client:
            current = client.put(route, json=BODY).json()
            self.assertEqual(current["status"], "CONFIRMED")
            for field in ("invoiceId", "createdAt", "recipientAddress"):
                self.assertEqual(first[field], current[field])

    def test_concurrent_retries_reserve_one_address(self):
        store = InvoiceStore(self.path, "mock", 1)
        with ThreadPoolExecutor(max_workers=8) as workers:
            results = list(workers.map(lambda _: store.put("id", "case", "review", "mock", "1"), range(16)))
        self.assertTrue(all(result == results[0] for result in results))

    def test_testnet_disables_simulator_and_does_not_sum_transfers(self):
        wallet = ReceivingWallet()
        wallet.payments = [IncomingPayment("p:0", 500_000, 5), IncomingPayment("p:1", 500_000, 5)]
        route = INVOICES + "/one"
        with TestClient(create_app(InvoiceStore(self.path, "testnet", 1, wallet))) as client:
            self.assertEqual(client.put(route, json=TESTNET).status_code, 200)
            self.assertEqual(client.post(route + "/simulate", json={"receivedZat": "1000000", "confirmations": 5}).status_code, 404)
            self.assertEqual(client.get(route).json()["status"], "UNDERPAID")
            wallet.available = False
            self.assertEqual(client.get(route).status_code, 502)
            wallet.available = True
            wallet.payments.append(IncomingPayment("p:2", 1_000_000, 2))
            self.assertEqual(client.get(route).json()["status"], "CONFIRMED")
            other = INVOICES + "/two"
            client.put(other, json={**TESTNET, "caseId": "other", "reviewId": "other"})
            self.assertEqual(client.get(other).json()["status"], "UNDERPAID")

    def test_http_contract_and_validation(self):
        store = InvoiceStore(self.path, "mock", 1)
        with TestClient(create_app(store)) as client:
            route = INVOICES + "/invoice-contract"
            first = client.put(route, json=BODY)
            self.assertEqual(first.status_code, 200)
            data = first.json()
            self.assertEqual(set(data), FIELDS)
            self.assertEqual(data["invoiceId"], "invoice-contract")
            self.assertEqual(data["network"], "mock")
            self.assertEqual(data["amountZat"], "1000000")
            self.assertEqual(data["status"], "AWAITING_PAYMENT")
            self.assertEqual(data["confirmations"], 0)
            self.assertTrue(data["createdAt"].endswith("Z"))
            self.assertEqual(client.put(route, json=BODY).json(), data)

            other = client.put(
                INVOICES + "/invoice-other",
                json={**BODY, "caseId": "case-other", "reviewId": "review-other"},
            )
            self.assertEqual(other.status_code, 200)
            self.assertNotEqual(other.json()["recipientAddress"], data["recipientAddress"])

            for changed in (
                {"amountZat": "2000000"}, {"caseId": "case-other"}, {"reviewId": "review-other"},
                {"caseId": f" {BODY['caseId']} "},
            ):
                response = client.put(route, json={**BODY, **changed})
                self.assertEqual(response.status_code, 409)
                self.assertEqual(response.json()["code"], "INVOICE_CONFLICT")
            response = client.put(route, json={**BODY, "network": "testnet"})
            self.assertEqual((response.status_code, response.json()["code"]), (409, "NETWORK_MISMATCH"))

            invalid_bodies = [
                {},
                {**BODY, "extra": True},
                {**BODY, "amountZat": "0"},
                {**BODY, "amountZat": "01"},
                {**BODY, "amountZat": "-1"},
                {**BODY, "amountZat": "abc"},
                {**BODY, "amountZat": 1000000},
                {**BODY, "amountZat": str(2**64)},
                {**BODY, "network": "mainnet"},
                {key: value for key, value in BODY.items() if key != "caseId"},
                {**BODY, "caseId": "  "},
                {**BODY, "caseId": "x" * 161},
            ]
            for body in invalid_bodies:
                response = client.put(INVOICES + "/invalid", json=body)
                self.assertEqual(response.status_code, 400, body)
                self.assertEqual(
                    response.json(), {"code": "INVALID_REQUEST", "message": "Invalid invoice request"}
                )
            self.assertEqual(
                client.put(
                    INVOICES + "/invalid", content=b"{", headers={"Content-Type": "application/json"}
                ).status_code,
                400,
            )
            self.assertEqual(client.put(INVOICES + "/invalid", content=b"{}").status_code, 400)
            self.assertEqual(client.put(INVOICES + "/%20bad%20", json=BODY).status_code, 400)

            simulate = route + "/simulate"
            for body in (
                {"receivedZat": "1000000"},
                {"receivedZat": "1000000", "confirmations": -1},
                {"receivedZat": "1000000", "confirmations": "1"},
                {"receivedZat": "01000000", "confirmations": 1},
                {"receivedZat": "1000000", "confirmations": 2**31},
                {"receivedZat": "1000000", "confirmations": 1, "extra": True},
            ):
                response = client.post(simulate, json=body)
                self.assertEqual(response.status_code, 400, body)
                self.assertEqual(response.json()["code"], "INVALID_REQUEST")

            self.assertEqual(client.get(INVOICES + "/absent").json()["code"], "INVOICE_NOT_FOUND")
            self.assertEqual(client.get("/absent").json()["code"], "NOT_FOUND")
            self.assertEqual(client.get("/health").json(), {"status": "ok"})
            response = client.put(
                INVOICES + "/big", content=b"x" * 8193, headers={"Content-Type": "application/json"}
            )
            self.assertEqual(response.status_code, 413)
            self.assertEqual(response.json()["code"], "INVALID_REQUEST")

    def test_states_and_confirmation_threshold(self):
        store = InvoiceStore(self.path, "mock", 2)
        route = INVOICES + "/states"
        with TestClient(create_app(store)) as client:
            created = client.put(route, json=BODY).json()
            self.assertEqual((created["status"], created["confirmations"]), ("AWAITING_PAYMENT", 0))
            empty = client.post(route + "/simulate", json={"receivedZat": "0", "confirmations": 5}).json()
            self.assertEqual((empty["status"], empty["confirmations"]), ("AWAITING_PAYMENT", 0))
            underpaid = client.post(route + "/simulate", json={"receivedZat": "500000", "confirmations": 5}).json()
            self.assertEqual((underpaid["status"], underpaid["confirmations"]), ("UNDERPAID", 5))
            confirming = client.post(route + "/simulate", json={"receivedZat": "1000000", "confirmations": 0}).json()
            self.assertEqual((confirming["status"], confirming["confirmations"]), ("CONFIRMING", 0))
            confirmed = client.post(route + "/simulate", json={"receivedZat": "1000000", "confirmations": 2}).json()
            self.assertEqual((confirmed["status"], confirmed["confirmations"]), ("CONFIRMED", 2))
            self.assertEqual(client.get(route).json(), confirmed)
            overpaid = client.post(route + "/simulate", json={"receivedZat": "1200000", "confirmations": 2}).json()
            self.assertEqual(overpaid["status"], "CONFIRMED")
            self.assertEqual(client.get(route).json()["confirmations"], 2)

    def test_testnet_wallet_timeouts_and_failures_are_502(self):
        wallet = ReceivingWallet()
        route = INVOICES + "/wallet-failure"
        with TestClient(create_app(InvoiceStore(self.path, "testnet", 1, wallet))) as client:
            wallet.allocate_timeout = True
            response = client.put(route, json=TESTNET)
            self.assertEqual((response.status_code, response.json()["code"]), (502, "WALLET_UNAVAILABLE"))
            wallet.allocate_timeout = False
            self.assertEqual(client.put(route, json=TESTNET).status_code, 200)
            wallet.observe_timeout = True
            response = client.get(route)
            self.assertEqual((response.status_code, response.json()["code"]), (502, "WALLET_UNAVAILABLE"))
            wallet.observe_timeout = False
            wallet.available = False
            self.assertEqual(client.get(route).status_code, 502)
            self.assertEqual(client.get("/health").json(), {"status": "ok"})
            response = client.post(route + "/simulate", json={"receivedZat": "1", "confirmations": 0})
            self.assertEqual((response.status_code, response.json()["code"]), (404, "NOT_FOUND"))

    def test_testnet_restart_preserves_invoice_address_and_claim(self):
        wallet = ReceivingWallet()
        wallet.payments = [IncomingPayment("p:confirmed", 1_000_000, 3)]
        route = INVOICES + "/restart"
        with TestClient(create_app(InvoiceStore(self.path, "testnet", 1, wallet))) as client:
            first = client.put(route, json=TESTNET).json()
            self.assertEqual(first["status"], "AWAITING_PAYMENT")
            self.assertEqual(client.get(route).json()["status"], "CONFIRMED")

        with TestClient(create_app(InvoiceStore(self.path, "testnet", 1, wallet))) as client:
            repeated = client.put(route, json=TESTNET).json()
            self.assertEqual(repeated["status"], "CONFIRMED")
            for field in ("invoiceId", "recipientAddress", "createdAt"):
                self.assertEqual(first[field], repeated[field])
            other_route = INVOICES + "/restart-other"
            other = client.put(
                other_route,
                json={**TESTNET, "caseId": "case-other", "reviewId": "review-other"},
            ).json()
            self.assertNotEqual(other["recipientAddress"], first["recipientAddress"])
            self.assertEqual(other["status"], "AWAITING_PAYMENT")
            self.assertEqual(client.get(other_route).json()["status"], "AWAITING_PAYMENT")

    def test_mock_supports_rust_invoice_amount_range(self):
        amount = str(2**64 - 1)
        store = InvoiceStore(self.path, "mock", 1)
        route = INVOICES + "/max-amount"
        with TestClient(create_app(store)) as client:
            self.assertEqual(client.put(route, json={**BODY, "amountZat": amount}).json()["amountZat"], amount)
            simulation = client.post(route + "/simulate", json={"receivedZat": amount, "confirmations": 1})
            self.assertEqual(simulation.json()["status"], "CONFIRMED")
        with TestClient(create_app(InvoiceStore(self.path, "testnet", 1, ReceivingWallet()))) as client:
            self.assertEqual(client.put(route, json={**TESTNET, "amountZat": amount}).status_code, 400)

    def test_wallet_address_reuse_is_rejected(self):
        class ReusingWallet:
            def allocate_address(self, invoice_id):
                return ADDRESS

            def observe_incoming(self, _address):
                return []

        store = InvoiceStore(self.path, "testnet", 1, ReusingWallet())
        with TestClient(create_app(store)) as client:
            self.assertEqual(client.put(INVOICES + "/one", json=TESTNET).status_code, 200)
            response = client.put(
                INVOICES + "/two",
                json={**TESTNET, "caseId": "case-other", "reviewId": "review-other"},
            )
            self.assertEqual((response.status_code, response.json()["code"]), (502, "WALLET_UNAVAILABLE"))

    def test_prefers_sufficient_over_underpaid_payment(self):
        wallet = ReceivingWallet()
        wallet.payments = [
            IncomingPayment("underpaid", 900_000, 8),
            IncomingPayment("sufficient", 1_000_000, 1),
            IncomingPayment("sufficient-deep", 1_000_000, 2),
        ]
        route = INVOICES + "/precedence"
        with TestClient(create_app(InvoiceStore(self.path, "testnet", 5, wallet))) as client:
            client.put(route, json=TESTNET)
            current = client.get(route).json()
            self.assertEqual((current["status"], current["confirmations"]), ("CONFIRMING", 2))

    def test_prefers_largest_underpaid_payment(self):
        wallet = ReceivingWallet()
        wallet.payments = [
            IncomingPayment("small", 500_000, 8),
            IncomingPayment("large", 900_000, 1),
        ]
        route = INVOICES + "/underpaid-priority"
        with TestClient(create_app(InvoiceStore(self.path, "testnet", 1, wallet))) as client:
            client.put(route, json=TESTNET)
            current = client.get(route).json()
            self.assertEqual((current["status"], current["confirmations"]), ("UNDERPAID", 1))


class StubRpc:
    def __init__(self, values):
        self.values = values
        self.calls = []

    def call(self, method, params, deadline):
        self.calls.append((method, params))
        return self.values[method]


class TestZalletWallet(unittest.TestCase):
    def setUp(self):
        tip = {"height": 750, "blockhash": TIP}
        transaction = {"txid": TXID, "confirmations": 1, "in_active_chain": True, "vin": [], "vout": [],
                       "vShieldedSpend": [{}], "vShieldedOutput": [{}], "orchard": {"actions": []}}
        external_note = {"account_uuid": ACCOUNT, "address": RECEIVER, "pool": "sapling", "walletInternal": False,
                         "txid": TXID, "outindex": 0, "valueZat": 1_000_000, "confirmations": 2}
        self.node = StubRpc({"getblockchaininfo": {
            "chain": "test", "blocks": 750, "estimatedheight": 750, "bestblockhash": TIP},
                             "getblockhash": _TESTNET_GENESIS, "getrawtransaction": transaction})
        self.wallet = StubRpc({
            "getwalletstatus": {"locked": False, "fully_synced_height": 750, "node_tip": tip, "wallet_tip": tip},
            "z_getaddressforaccount": {
                "address": ADDRESS,
                "account_uuid": ACCOUNT,
                "receiver_types": ["orchard"],
            },
            "z_listunifiedreceivers": {"sapling": RECEIVER, "orchard": ORCHARD_RECEIVER},
            "z_listunspent": [
                {**external_note, "address": "ztestsapling1other", "txid": "c" * 64},
                {**external_note, "pool": "transparent", "txid": "d" * 64},
                {**external_note, "walletInternal": True, "txid": "e" * 64},
                {**external_note, "is_watch_only": True, "txid": "f" * 64},
                external_note,
            ],
        })
        self.adapter = ZalletWallet("http://wallet:1", "", "", ACCOUNT, "http://node:2")
        self.adapter.node = self.node
        self.adapter.wallet = self.wallet

    def test_exact_receiving_note_and_conservative_confirmation_depth(self):
        self.assertEqual(self.adapter.observe_incoming(ADDRESS), [IncomingPayment(f"{TXID}:sapling:0", 1_000_000, 1)])
        requests = [params for method, params in self.node.calls if method == "getrawtransaction"]
        self.assertEqual(requests, [[TXID, 1]])

    def test_accepts_separate_orchard_and_ironwood_payments(self):
        for pool in ("orchard", "ironwood"):
            with self.subTest(pool=pool):
                self.wallet.values["z_listunspent"] = [
                    {"account_uuid": ACCOUNT, "address": ORCHARD_RECEIVER, "pool": pool,
                     "walletInternal": False, "txid": TXID, "outindex": 0, "valueZat": 700_000, "confirmations": 2},
                ]
                self.node.values["getrawtransaction"] = {
                    "txid": TXID, "confirmations": 1, "vin": [], "vout": [],
                    pool: {"actions": [{}], "flags": {"enableSpends": True, "enableOutputs": True}},
                }
                self.assertEqual(self.adapter.observe_incoming(ADDRESS), [IncomingPayment(f"{TXID}:{pool}:0", 700_000, 1)])

    def test_rejects_cross_pool_transfer(self):
        transaction = self.node.values["getrawtransaction"]
        transaction["orchard"] = {"actions": [{}]}
        self.assertEqual(self.adapter.observe_incoming(ADDRESS), [])

    def test_ignores_orchard_note_for_another_receiver(self):
        self.wallet.values["z_listunspent"] = [
            {"account_uuid": ACCOUNT, "address": "utest1another", "pool": "orchard",
             "walletInternal": False, "txid": TXID, "outindex": 0, "valueZat": 1_000_000, "confirmations": 2},
        ]
        transaction = self.node.values["getrawtransaction"]
        transaction["vShieldedSpend"] = []
        transaction["vShieldedOutput"] = []
        transaction["orchard"] = {"actions": [{}]}
        self.assertEqual(self.adapter.observe_incoming(ADDRESS), [])

    def test_rejects_missing_orchard_bundle_index(self):
        self.wallet.values["z_listunspent"] = [
            {"account_uuid": ACCOUNT, "address": ORCHARD_RECEIVER, "pool": "orchard",
             "walletInternal": False, "txid": TXID, "outindex": 0, "valueZat": 1_000_000, "confirmations": 2},
        ]
        with self.assertRaises(WalletUnavailable):
            self.adapter.observe_incoming(ADDRESS)

    def test_accepts_orchard_only_address(self):
        self.wallet.values["z_listunifiedreceivers"] = {"orchard": ORCHARD_RECEIVER}
        self.wallet.values["z_listunspent"] = []
        self.assertEqual(self.adapter.allocate_address("invoice"), ADDRESS)
        self.assertIn(("z_getaddressforaccount", [ACCOUNT, ["orchard"]]), self.wallet.calls)

    def test_real_regtest_ironwood_fixture(self):
        fixtures = Path(__file__).with_name("fixtures")
        tx = json.loads((fixtures / "zebra_tx_ironwood.json").read_text())
        note = json.loads((fixtures / "zallet_note_ironwood.json").read_text())
        self.assertEqual(
            self.adapter._check_transaction(tx, tx["txid"], note["pool"], note["outindex"]),
            tx["confirmations"],
        )

    def test_rejects_a_regtest_node_even_if_it_reports_the_test_chain_name(self):
        self.node.values["getblockhash"] = "f" * 64
        with self.assertRaises(WalletUnavailable):
            self.adapter.allocate_address("invoice")

    def test_rejects_stale_wallet_and_mixed_receiver_addresses(self):
        status = self.wallet.values["getwalletstatus"]
        status["fully_synced_height"] -= 1
        with self.assertRaises(WalletUnavailable):
            self.adapter.observe_incoming(ADDRESS)
        status["fully_synced_height"] += 1
        self.wallet.values["z_listunifiedreceivers"]["p2pkh"] = "transparent"
        with self.assertRaises(WalletUnavailable):
            self.adapter.observe_incoming(ADDRESS)

    def test_rejects_a_wallet_matching_a_stale_node(self):
        chain = self.node.values["getblockchaininfo"]
        chain["estimatedheight"] = 4_750_000
        with self.assertRaises(WalletUnavailable):
            self.adapter.allocate_address("invoice")
        self.assertNotIn("z_getaddressforaccount", [method for method, _params in self.wallet.calls])

    def test_ignores_v7_post_quantum_transparent_components(self):
        transaction = self.node.values["getrawtransaction"]
        for field in ("pqvin", "pqvout"):
            with self.subTest(field=field):
                transaction[field] = [{}]
                self.assertEqual(self.adapter.observe_incoming(ADDRESS), [])
                del transaction[field]

    def test_ignores_transparent_inputs_and_stale_chain_transactions(self):
        transaction = self.node.values["getrawtransaction"]
        transaction["vin"] = [{}]
        self.assertEqual(self.adapter.observe_incoming(ADDRESS), [])
        transaction["vin"] = []
        transaction["in_active_chain"] = False
        self.assertEqual(self.adapter.observe_incoming(ADDRESS), [])

    def test_truncated_rpc_response_is_wallet_unavailable(self):
        rpc = _Rpc("http://wallet:1", "", "", 8)
        with patch("wallet.monotonic", return_value=100), patch.object(rpc.opener, "open") as open_rpc:
            open_rpc.return_value.__enter__.return_value.read.side_effect = IncompleteRead(b"{}", 2)
            with self.assertRaises(WalletUnavailable):
                rpc.call("getwalletstatus", [], 107)
            self.assertEqual(open_rpc.call_args.kwargs["timeout"], 7)
            with self.assertRaises(WalletUnavailable):
                rpc.call("getwalletstatus", [], 99)
            self.assertEqual(open_rpc.call_count, 1)


if __name__ == "__main__":
    unittest.main()
