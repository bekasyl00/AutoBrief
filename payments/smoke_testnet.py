#!/usr/bin/env python3
"""Run a public-testnet smoke test through the running payments service.

Creates a fresh invoice, prints its Unified Address and amount, and polls until
the invoice reports CONFIRMED. It never sends funds and never reads wallet
credentials itself.
"""

import argparse
import hashlib
import json
from math import isfinite
import re
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen
from uuid import uuid4


def call(base_url, method, path, body=None, timeout=15):
    data = json.dumps(body).encode() if body is not None else None
    request = Request(
        base_url.rstrip("/") + path,
        data,
        {"Content-Type": "application/json"},
        method=method,
    )
    try:
        with urlopen(request, timeout=timeout) as response:
            return response.status, json.load(response)
    except HTTPError as error:
        try:
            payload = json.load(error)
        except (ValueError, OSError):
            payload = {"message": error.reason}
        return error.code, payload
    except (URLError, TimeoutError) as error:
        return None, {"message": str(error)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8002")
    parser.add_argument("--invoice-id", default=None)
    parser.add_argument("--amount-zat", default="1000000")
    parser.add_argument("--timeout", type=int, default=1800)
    parser.add_argument("--interval", type=float, default=10)
    args = parser.parse_args()
    if args.timeout <= 0 or not isfinite(args.interval) or args.interval <= 0:
        parser.error("--timeout and --interval must be positive")
    if not re.fullmatch(r"[1-9][0-9]{0,15}", args.amount_zat) or int(args.amount_zat) > 2_100_000_000_000_000:
        parser.error("--amount-zat must be a positive amount in the Zcash range without leading zeros")

    invoice_id = args.invoice_id or f"smoke-testnet-{uuid4()}"
    suffix = hashlib.sha256(invoice_id.encode()).hexdigest()[:24]
    body = {
        "caseId": f"smoke-case-{suffix}",
        "reviewId": f"smoke-review-{suffix}",
        "network": "testnet",
        "amountZat": args.amount_zat,
    }
    path = "/internal/v1/invoices/" + quote(invoice_id, safe="")
    status, invoice = call(args.base_url, "PUT", path, body)
    if status != 200:
        print(f"PUT failed with {status}: {invoice}", file=sys.stderr)
        return 1
    if not isinstance(invoice, dict) or (
        invoice.get("network"), invoice.get("invoiceId"), invoice.get("amountZat")
    ) != ("testnet", invoice_id, args.amount_zat):
        print("The service returned an unexpected invoice", file=sys.stderr)
        return 1
    address = invoice.get("recipientAddress")
    if not isinstance(address, str) or not address.startswith("utest1"):
        print("The service did not return a testnet Unified Address", file=sys.stderr)
        return 1
    if invoice.get("status") == "CONFIRMED":
        print(json.dumps(invoice, indent=2))
        return 0

    amount = int(invoice["amountZat"])
    whole, fraction = divmod(amount, 100_000_000)
    print(json.dumps(invoice, indent=2))
    print(
        "\nSend exactly "
        f"{invoice['amountZat']} zatoshis ({whole}.{fraction:08d} ZEC) "
        "from a separate public-testnet wallet to:\n"
        f"{address}\n"
        "Use a fully shielded transfer from the Ironwood pool to the Orchard receiver.",
        flush=True,
    )

    deadline = time.monotonic() + args.timeout
    previous = None
    while (remaining := deadline - time.monotonic()) > 0:
        status, current = call(args.base_url, "GET", path, timeout=min(15, remaining))
        if status == 200:
            if not isinstance(current, dict) or any(
                current.get(key) != invoice[key] for key in ("network", "invoiceId", "recipientAddress", "amountZat")
            ):
                print("The service returned a different invoice during polling", file=sys.stderr)
                return 1
            signature = (current.get("status"), current.get("confirmations"))
            if signature != previous:
                print(
                    f"{current['status']} confirmations={current['confirmations']}",
                    flush=True,
                )
                previous = signature
            if current.get("status") == "CONFIRMED":
                print(json.dumps(current, indent=2), flush=True)
                return 0
        else:
            print(f"poll failed with {status}: {current}", flush=True)
        time.sleep(max(0, min(args.interval, deadline - time.monotonic())))

    print("Timed out before CONFIRMED", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
