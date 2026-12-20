import os
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, Path, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, StringConstraints, ValidationInfo, field_validator
from starlette.exceptions import HTTPException
from typing_extensions import Annotated

try:
    from .store import MAX_CONFIRMATIONS, MAX_ZAT, InvoiceStore, PaymentError
    from .wallet import ZalletWallet
except ImportError:
    from store import MAX_CONFIRMATIONS, MAX_ZAT, InvoiceStore, PaymentError
    from wallet import ZalletWallet


MOCK_MAX_ZAT = 2**64 - 1
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=160, pattern=r"\S")]
InvoiceId = Annotated[str, Path(min_length=1, max_length=160, pattern=r"^\S(?:.*\S)?$")]
Amount = Annotated[str, StringConstraints(pattern=r"^(?:0|[1-9][0-9]{0,19})$")]


class InvoiceBody(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    caseId: Identifier
    reviewId: Identifier
    network: Literal["mock", "testnet"]
    amountZat: Amount

    @field_validator("amountZat")
    @classmethod
    def positive_amount(cls, value: str, info: ValidationInfo):
        maximum = MAX_ZAT if info.data.get("network") == "testnet" else MOCK_MAX_ZAT
        if not 0 < int(value) <= maximum:
            raise ValueError("Amount outside supported range")
        return value


class MockReceipt(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    receivedZat: Amount
    confirmations: int = Field(ge=0, le=MAX_CONFIRMATIONS)

    @field_validator("receivedZat")
    @classmethod
    def valid_amount(cls, value):
        if int(value) > MOCK_MAX_ZAT:
            raise ValueError("Amount outside supported range")
        return value


def failure(status_code, code, message):
    return JSONResponse({"code": code, "message": message}, status_code=status_code)


class BodySizeMiddleware:
    def __init__(self, app, limit: int = 8192):
        self.app = app
        self.limit = limit

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        headers = {key.lower(): value for key, value in scope.get("headers", [])}
        declared = headers.get(b"content-length")
        if declared is not None:
            try:
                size = int(declared)
            except ValueError:
                response = failure(400, "INVALID_REQUEST", "Invalid invoice request")
                await response(scope, receive, send)
                return
            if size > self.limit:
                response = failure(413, "INVALID_REQUEST", "Invoice request is too large")
                await response(scope, receive, send)
                return

        received = 0

        async def limited_receive():
            nonlocal received
            message = await receive()
            if message["type"] == "http.request":
                received += len(message.get("body", b""))
                if received > self.limit:
                    raise HTTPException(413, "Invoice request is too large")
            return message

        await self.app(scope, limited_receive, send)


def create_app(store: InvoiceStore | None = None):
    network = store.network if store else os.getenv("PAYMENT_NETWORK", "mock")

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.store = store or InvoiceStore(
            os.getenv("PAYMENTS_DB_PATH", "./data/payments.sqlite3"),
            network,
            int(os.getenv("MIN_CONFIRMATIONS", "1")),
            ZalletWallet.from_env() if network == "testnet" else None,
        )
        yield

    app = FastAPI(
        lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None, max_body_size=None
    )
    app.add_middleware(BodySizeMiddleware)

    @app.exception_handler(PaymentError)
    async def invoice_error(_request: Request, error: PaymentError):
        return failure(error.status_code, error.code, error.message)

    @app.exception_handler(RequestValidationError)
    async def invalid(_request: Request, _error: RequestValidationError):
        return failure(400, "INVALID_REQUEST", "Invalid invoice request")

    @app.exception_handler(HTTPException)
    async def generic(_request: Request, error: HTTPException):
        if error.status_code == 404:
            return failure(404, "NOT_FOUND", "Route not found")
        return failure(error.status_code, "INVALID_REQUEST", "Invalid invoice request")

    @app.exception_handler(Exception)
    async def unexpected(_request: Request, _error: Exception):
        return failure(500, "INTERNAL_ERROR", "Unexpected server error")

    @app.get("/health")
    def health():
        return {"status": "ok"}

    @app.put("/internal/v1/invoices/{invoice_id}")
    def allocate(invoice_id: InvoiceId, body: InvoiceBody):
        return app.state.store.put(invoice_id, body.caseId, body.reviewId, body.network, body.amountZat)

    @app.get("/internal/v1/invoices/{invoice_id}")
    def refresh(invoice_id: InvoiceId):
        return app.state.store.get(invoice_id)

    if network == "mock":
        @app.post("/internal/v1/invoices/{invoice_id}/simulate")
        def simulate(invoice_id: InvoiceId, body: MockReceipt):
            return app.state.store.simulate(invoice_id, body.receivedZat, body.confirmations)

    return app


app = create_app()
