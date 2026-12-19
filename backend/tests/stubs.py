"""Local fixtures for the BMW demo. No wallet, OCR or model."""
import json
import os
import sys
from pathlib import Path
from urllib.request import urlopen
import threading
import time
from datetime import datetime, timezone
from email.parser import BytesParser
from email.policy import default
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

store = Path(os.environ["MOCK_STORE"]) if os.getenv("MOCK_STORE") else None
invoices = json.loads(store.read_text()) if store and store.exists() else {}
failed_once = {}
lock = threading.Lock()


class Stub(BaseHTTPRequestHandler):
    def reply(self, obj, code=200):
        data = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        try:
            self.wfile.write(data)
        except BrokenPipeError:
            pass

    def do_GET(self):
        if self.path == "/health":
            return self.reply({"status": "ok"})
        data = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        if self.server.ai and self.path == "/internal/v1/analyze":
            prefix = f"Content-Type: {self.headers['Content-Type']}\r\n\r\n".encode()
            parts = BytesParser(policy=default).parsebytes(prefix + data)
            fields = {p.get_param("name", header="content-disposition"): p.get_payload(decode=True)
                      for p in parts.iter_parts()}
            case = json.loads(fields["payload"])
            if case["description"] == "timeout":
                time.sleep(2)
            if case["description"] == "delayed":
                time.sleep(.55)
            if case["description"] == "invalid":
                return self.reply({"summary": "missing fields"})
            # Match only the two agreed text fixtures. Do not infer a price from symptoms.
            names = ("Замена турбокомпрессора", "Турбокомпрессорды ауыстыру")
            text = " ".join(case["description"].split())
            match = next((n for n in names if n + " — 650 000 ₸" in text), None)
            items = []
            if match:
                items.append(dict(name=match, amountKzt=650000, source="Описание водителя"))
            elif fields.get("file") and not fields["file"].endswith(b"broken"):
                items.append(dict(name=names[0], amountKzt=650000, source="Документ, стр. 1"))
            return self.reply(dict(caseId=case["caseId"], summary="Периодически пропадает тяга.",
                                   estimateItems=items,
                                   missing=["Коды ошибок", "Результаты проверки давления наддува"],
                                   questions=["Какие коды ошибок зафиксированы?"], warnings=["DOCUMENT_UNREADABLE"] if fields.get("file",b"").endswith(b"broken") else []))
        if self.server.ai or not self.path.startswith("/internal/v1/invoices/"):
            return self.reply({}, 404)
        key = self.path.split("/")[4]
        params = json.loads(data or b'{}')
        with lock:
            if self.command == "PUT":
                if params["network"] != "mock":
                    return self.reply({}, 409)
                current = invoices.setdefault(key, dict(**params, invoiceId=key,
                    recipientAddress="mock-recipient-" + key, status="AWAITING_PAYMENT",
                    confirmations=0, createdAt=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")))
                if os.getenv("TEST_PAYMENT_RETRY") and params["amountZat"] == "999":
                    review = params["reviewId"]
                    if review not in failed_once:
                        failed_once[review] = key
                        time.sleep(1.4)
                        return self.reply(current)
                    if key != failed_once[review]:
                        return self.reply({}, 409)
                if any(current[k] != v for k, v in params.items()):
                    return self.reply({}, 409)
            if key not in invoices:
                return self.reply({}, 404)
            inv = invoices[key]
            if self.path.endswith("/test-dto") and os.getenv("TEST_PAYMENT_RETRY"):
                inv.update(params)
                return self.reply(inv)
            if self.command == "POST" and self.path.endswith("/simulate"):
                count = params["confirmations"]
                status = ("UNDERPAID" if int(params["receivedZat"]) < int(inv["amountZat"])
                          else "CONFIRMING" if count < int(os.getenv("MIN_CONFIRMATIONS", "1"))
                          else "CONFIRMED")
                inv.update(status=status, confirmations=count)
            if store and self.command in ("PUT","POST"):
                temp = store.with_suffix(".tmp")
                temp.write_text(json.dumps(invoices))
                temp.replace(store)
            self.reply(inv)

    do_POST = do_PUT = do_GET


if __name__ == "__main__":
    if len(sys.argv)==5 and sys.argv[1]=="simulate":
        _, _, key, amount, count = sys.argv
        data = json.dumps(dict(receivedZat=amount, confirmations=int(count))).encode()
        with urlopen(f"http://127.0.0.1:8002/internal/v1/invoices/{key}/simulate", data) as reply:
            print(reply.read().decode())
        sys.exit(0)
    bind = os.getenv("MOCK_BIND", "127.0.0.1")
    for service, default_port in (("ai", "8001"), ("payments", "8002")):
        if os.getenv("MOCK_SERVICE", service) != service:
            continue
        port = int(os.getenv(service.upper() + "_PORT", default_port))
        server = ThreadingHTTPServer((bind, port), Stub)
        server.ai = service == "ai"
        threading.Thread(target=server.serve_forever, daemon=True).start()
    threading.Event().wait()
