import errno
import fcntl
import hashlib
import sqlite3
import time
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Protocol

if __package__:
    from .wallet import IncomingPayment, WalletUnavailable
else:
    from wallet import IncomingPayment, WalletUnavailable


MAX_ZAT = 2_100_000_000_000_000
MAX_CONFIRMATIONS = 2**31 - 1
LOCK_TIMEOUT_SECONDS = 12.0
SQLITE_TIMEOUT_SECONDS = 4.0


class RecipientWallet(Protocol):
    def allocate_address(self, invoice_id: str) -> str: ...

    def observe_incoming(self, address: str) -> list[IncomingPayment]: ...


class PaymentError(Exception):
    def __init__(self, status_code: int, code: str, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


class InvoiceStore:
    def __init__(
        self, path: str, network: str, min_confirmations: int, wallet: RecipientWallet | None = None
    ):
        if network not in {"mock", "testnet"}:
            raise ValueError("Expected the mock or testnet payment network")
        if type(min_confirmations) is not int or not 1 <= min_confirmations <= MAX_CONFIRMATIONS:
            raise ValueError("Expected a positive confirmation threshold")
        if (network == "testnet") != (wallet is not None):
            raise ValueError("Only testnet requires a recipient wallet")
        if not path or str(path) == ":memory:":
            raise ValueError("A persistent SQLite file path is required")

        self.path = Path(path).resolve()
        self.network = network
        self.min_confirmations = min_confirmations
        self.wallet = wallet
        self.lock_directory = self.path.with_name(f".{self.path.name}.locks")
        self.lock_directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        with self._connect(write=True) as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS invoices (
                    invoice_id TEXT PRIMARY KEY,
                    case_id TEXT NOT NULL,
                    review_id TEXT NOT NULL,
                    network TEXT NOT NULL CHECK (network IN ('mock','testnet')),
                    amount_zat TEXT NOT NULL,
                    address TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    status TEXT NOT NULL DEFAULT 'AWAITING_PAYMENT',
                    confirmations INTEGER NOT NULL DEFAULT 0,
                    mock_amount TEXT NOT NULL DEFAULT '0',
                    mock_confirmations INTEGER NOT NULL DEFAULT 0,
                    UNIQUE(network, address)
                )
                """
            )
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS claimed_payments (
                    network TEXT NOT NULL,
                    payment_id TEXT NOT NULL,
                    invoice_id TEXT NOT NULL REFERENCES invoices(invoice_id),
                    PRIMARY KEY(network, payment_id)
                )
                """
            )

    @contextmanager
    def _connect(self, write: bool = False) -> Iterator[sqlite3.Connection]:
        try:
            connection = sqlite3.connect(self.path, timeout=SQLITE_TIMEOUT_SECONDS, isolation_level=None)
            connection.row_factory = sqlite3.Row
            try:
                connection.execute("PRAGMA foreign_keys = ON")
                if write:
                    connection.execute("BEGIN IMMEDIATE")
                yield connection
                if write:
                    connection.commit()
            finally:
                connection.close()
        except sqlite3.Error as error:
            raise PaymentError(503, "STORAGE_UNAVAILABLE", "Could not access invoice storage") from error

    @contextmanager
    def _invoice_lock(self, invoice_id: str) -> Iterator[None]:
        # Stable across process restarts and safe for invoice IDs containing path characters.
        lock_name = hashlib.sha256(invoice_id.encode("utf-8")).hexdigest()
        try:
            descriptor = (self.lock_directory / lock_name).open("ab")
        except OSError as error:
            raise PaymentError(503, "STORAGE_UNAVAILABLE", "Could not access invoice storage") from error

        deadline = time.monotonic() + LOCK_TIMEOUT_SECONDS
        with descriptor:
            while True:
                try:
                    fcntl.flock(descriptor, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    break
                except OSError as error:
                    if error.errno not in {errno.EACCES, errno.EAGAIN}:
                        raise PaymentError(503, "STORAGE_UNAVAILABLE", "Could not lock invoice storage") from error
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise PaymentError(503, "INVOICE_BUSY", "Invoice verification is still in progress") from error
                    time.sleep(min(0.02, remaining))
            yield

    def put(self, invoice_id: str, case_id: str, review_id: str, network: str, amount_zat: str) -> dict:
        if network != self.network:
            raise PaymentError(409, "NETWORK_MISMATCH", "Invoice network does not match service")
        with self._invoice_lock(invoice_id):
            with self._connect() as connection:
                row = self._find(connection, invoice_id)
            if row is not None:
                if (row["case_id"], row["review_id"], row["network"], row["amount_zat"]) != (
                    case_id, review_id, network, amount_zat
                ):
                    raise PaymentError(409, "INVOICE_CONFLICT", "Invoice parameters do not match")
                return self._refresh(row)

            address = self._allocate_address(invoice_id)
            created = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
            with self._connect(write=True) as connection:
                try:
                    connection.execute(
                        """
                        INSERT INTO invoices (invoice_id, case_id, review_id, network, amount_zat, address, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (invoice_id, case_id, review_id, network, amount_zat, address, created),
                    )
                except sqlite3.IntegrityError as error:
                    raise PaymentError(502, "WALLET_UNAVAILABLE", "Wallet attempted to reuse an address") from error
                return self._view(self._load(connection, invoice_id))

    def _allocate_address(self, invoice_id: str) -> str:
        if self.wallet is None:
            return f"mock-recipient-{invoice_id}"
        try:
            address = self.wallet.allocate_address(invoice_id)
            if not isinstance(address, str) or not address or address != address.strip():
                raise WalletUnavailable("Wallet returned an invalid address")
            return address
        except (WalletUnavailable, TimeoutError) as error:
            raise PaymentError(502, "WALLET_UNAVAILABLE", "Could not allocate an invoice address") from error

    def get(self, invoice_id: str) -> dict:
        with self._invoice_lock(invoice_id):
            with self._connect() as connection:
                row = self._load(connection, invoice_id)
            return self._refresh(row)

    def simulate(self, invoice_id: str, amount_zat: str, confirmations: int) -> dict:
        if self.network != "mock":
            raise PaymentError(404, "NOT_FOUND", "Simulation is disabled")
        with self._invoice_lock(invoice_id), self._connect(write=True) as connection:
            invoice = self._load(connection, invoice_id)
            connection.execute(
                "UPDATE invoices SET mock_amount = ?, mock_confirmations = ? WHERE invoice_id = ?",
                (amount_zat, confirmations, invoice_id),
            )
            incoming = self._mock_payment(invoice_id, amount_zat, confirmations)
            return self._save_observation(connection, invoice, incoming)

    @staticmethod
    def _find(connection: sqlite3.Connection, invoice_id: str) -> sqlite3.Row | None:
        return connection.execute("SELECT * FROM invoices WHERE invoice_id = ?", (invoice_id,)).fetchone()

    def _load(self, connection: sqlite3.Connection, invoice_id: str) -> sqlite3.Row:
        row = self._find(connection, invoice_id)
        if row is None:
            raise PaymentError(404, "INVOICE_NOT_FOUND", "Invoice not found")
        if row["network"] != self.network:
            raise PaymentError(409, "NETWORK_MISMATCH", "Invoice network does not match service")
        return row

    @staticmethod
    def _mock_payment(invoice_id: str, amount_zat: str, confirmations: int) -> list[IncomingPayment]:
        amount = int(amount_zat)
        return [IncomingPayment(f"mock:{invoice_id}", amount, confirmations)] if amount else []

    def _refresh(self, invoice: sqlite3.Row) -> dict:
        if self.wallet is None:
            incoming = self._mock_payment(invoice["invoice_id"], invoice["mock_amount"], invoice["mock_confirmations"])
        else:
            try:
                incoming = self._validate_observations(self.wallet.observe_incoming(invoice["address"]))
            except (WalletUnavailable, TimeoutError) as error:
                raise PaymentError(502, "WALLET_UNAVAILABLE", "Could not verify the recipient wallet") from error
        with self._connect(write=True) as connection:
            return self._save_observation(connection, invoice, incoming)

    @staticmethod
    def _validate_observations(snapshot: list[IncomingPayment]) -> list[IncomingPayment]:
        if not isinstance(snapshot, list):
            raise WalletUnavailable("Wallet did not return a complete observation")
        unique = {}
        for item in snapshot:
            if (
                not isinstance(item, IncomingPayment)
                or not isinstance(item.payment_id, str)
                or not item.payment_id.strip()
                or type(item.amount_zat) is not int
                or not 0 < item.amount_zat <= MAX_ZAT
                or type(item.confirmations) is not int
                or not 0 <= item.confirmations <= MAX_CONFIRMATIONS
            ):
                raise WalletUnavailable("Wallet returned an invalid incoming payment")
            previous = unique.setdefault(item.payment_id, item)
            if previous != item:
                raise WalletUnavailable("Wallet returned inconsistent data for the same incoming payment")
        return list(unique.values())

    def _save_observation(
        self, connection: sqlite3.Connection, invoice: sqlite3.Row, incoming: list[IncomingPayment]
    ) -> dict:
        invoice_id = invoice["invoice_id"]
        amount = int(invoice["amount_zat"])
        def priority(item: IncomingPayment):
            if item.amount_zat >= amount:
                return (0, -item.confirmations, 0, item.payment_id)
            return (1, -item.amount_zat, -item.confirmations, item.payment_id)

        status, confirmations = "AWAITING_PAYMENT", 0
        for candidate in sorted(incoming, key=priority):
            claim = connection.execute(
                "SELECT invoice_id FROM claimed_payments WHERE network = ? AND payment_id = ?",
                (self.network, candidate.payment_id),
            ).fetchone()
            if claim is not None and claim["invoice_id"] != invoice_id:
                continue

            confirmations = candidate.confirmations
            if candidate.amount_zat < amount:
                status = "UNDERPAID"
            elif confirmations < self.min_confirmations:
                status = "CONFIRMING"
            else:
                status = "CONFIRMED"
                if claim is None:
                    connection.execute(
                        "INSERT INTO claimed_payments (network, payment_id, invoice_id) VALUES (?, ?, ?)",
                        (self.network, candidate.payment_id, invoice_id),
                    )
            break

        if (status, confirmations) != (invoice["status"], invoice["confirmations"]):
            connection.execute(
                "UPDATE invoices SET status = ?, confirmations = ? WHERE invoice_id = ?",
                (status, confirmations, invoice_id),
            )
        view = self._view(invoice)
        view.update(status=status, confirmations=confirmations)
        return view

    @staticmethod
    def _view(row: sqlite3.Row) -> dict:
        return {
            "invoiceId": row["invoice_id"],
            "caseId": row["case_id"],
            "reviewId": row["review_id"],
            "network": row["network"],
            "recipientAddress": row["address"],
            "amountZat": row["amount_zat"],
            "status": row["status"],
            "confirmations": row["confirmations"],
            "createdAt": row["created_at"],
        }
