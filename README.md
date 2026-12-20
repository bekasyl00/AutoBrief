# AutoBrief

**[Open the live demo](https://autobrief-nine.vercel.app/)** · **[Watch the demo on YouTube](https://youtube.com/shorts/B2ApS2jjRT0?feature=share)**

**Zcash Build Weekend category:** Payments, Finance & Commerce

## 1. Team

| Name | Role |
| --- | --- |
| Bekasyl Zhaksylyk | Frontend, 3D experience, product and demo |
| Alisher | Rust backend, PostgreSQL and integration |
| Aldiyar Zhaksylyk | Zcash payments and AI integration |

## 2. Project description

AutoBrief helps drivers get a second opinion on a repair estimate before approving the work. A mechanic reviews the information the driver chooses to share. The full report and the mechanic's attachment open after payment confirmation.

The prototype combines repair estimate checks, interactive vehicle visualization, optional vehicle history, selective disclosure, and payment-gated expert consultations. It builds on an earlier ZCheck address-validation experiment and uses existing open-source frameworks, adapted vehicle assets, and Zcash wallet/node software. The AutoBrief frontend, backend, payment adapter and demo are developed in this repository.

## 3. Zcash integration

- The expert sets a consultation fee in ZEC. The payment adapter creates an invoice with an amount in zatoshis and a receiving address. The UI presents the payment request and QR code.
- The Rust API checks invoice details, status and confirmations before unlocking the report. An underpayment or an unconfirmed transfer leaves the report and attachment locked.
- The wallet adapter supports Zallet and Zebra RPC for shielded Unified Address receipts. Local regtest verification with an Ironwood shielded transfer is documented in the [payment adapter guide](payments/README.md). The hosted and local hackathon demos use simulated payments.
- Shielded transactions protect payment details from public blockchain observers. Application-level role checks separately protect the driver's original files, VIN, and expert report. The driver explicitly chooses which sanitized history and text the expert receives.

## Hackathon walkthrough

1. Open the demo, select **EN** if needed, and click **See an example**. Explore the 3D studio and switch between body styles and powertrains.
2. Complete the example request and select **Analyse the estimate**. Review the line items and questions for the shop. To show vehicle history, use the synthetic VIN `1FA6P8CF9H5000202`.
3. Open **Text for mechanic** and **What will the mechanic see?**. Review the approved text and choose whether to share the sanitized vehicle history. Send the request.
4. Switch to the **Expert** role. Open the request, insert the sample conclusion, and select **Send and lock**.
5. Switch back to **Driver** and request an invoice. Use the simulator to show underpayment, pending confirmation, and confirmed payment. Open the unlocked report and its repair-shop checklist.

Use synthetic data. Demo analysis uses entered text or fixtures, vehicle history uses synthetic records, and the payment simulator moves no funds.

## 4. Installation and local frontend

Use Node.js 22.13+ and npm. This mode runs the full demo with browser session storage.

```sh
cd frontend
npm ci
NEXT_PUBLIC_MOCK_MODE=true npm run dev
```

Open [localhost:3000](http://127.0.0.1:3000). See the [frontend guide](frontend/README.md) for local behavior and asset credits.

## 5. Running the full-stack demo

The local Compose stack includes Next.js, Rust/Axum, PostgreSQL, demo analysis and history services, and the payment adapter in mock mode. Use Docker Compose with support for `!override`.

```sh
docker compose -p autobrief-local -f compose.yaml -f compose.local.yaml -f compose.frontend.yaml up --build --wait
```

Open [AutoBrief](http://127.0.0.1:3000) and check the [API health endpoint](http://127.0.0.1:8080/health). To run Next.js on the host, omit `-f compose.frontend.yaml` and start the frontend with:

```sh
cd frontend
npm ci
NEXT_PUBLIC_MOCK_MODE=false NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8080 npm run dev
```

To confirm a mock invoice manually, set `INVOICE_ID` and `AMOUNT_ZAT` to the values returned by `GET /api/v1/cases/{caseId}/invoice`. The payment page refreshes automatically.

```sh
curl -fsS -X POST "http://127.0.0.1:8002/internal/v1/invoices/${INVOICE_ID}/simulate" \
  -H 'Content-Type: application/json' \
  --data "{\"receivedZat\":\"${AMOUNT_ZAT}\",\"confirmations\":1}"
```

Run `down` with the same project name and Compose files to stop the stack. Database and invoice state persist in local Docker volumes. Shared demo credentials are intended for a closed demo environment. Live AI, commercial vehicle-history data, and Zcash testnet require separate provider or wallet configuration.

## 6. Testing and expected results

```sh
# Frontend, from frontend/
npm test
npm run typecheck
npm run build

# API smoke test, from the repository root with the full-stack demo running
PAYMENTS_SMOKE_URL=http://127.0.0.1:8002 python3 backend/tests/demo.py --compose
```

The API smoke test creates a synthetic request and checks the support response, attachment access, and all three payment states. For Rust integration and migration tests, run `sh tests/check.sh` from `backend/` with Rust stable, Python 3.10+, and PostgreSQL available.

Verified for the hackathon: 38 frontend tests, frontend TypeScript and production build, 24 payment adapter tests, the GitHub Actions Rust job, the full-stack mock payment flow, sanitized vehicle-history sharing, and the mobile browser walkthrough.

## 7. Project limitations

- The public demo uses shared synthetic roles, fixture-based analysis and simulated history and payments. Use synthetic documents and VINs.
- The public Zcash testnet flow still requires a synchronized node and wallet. The payment adapter has a separately documented local regtest result.
- Live AI extraction and commercial vehicle-history APIs require provider access. A mechanic's physical inspection remains necessary for a repair decision.
- The illustrative vehicle models require their stated attribution and noncommercial license terms. See the [asset credits](frontend/public/models/credits.txt).

## 8. Demo

- [Live AutoBrief application](https://autobrief-nine.vercel.app/)
- [Video demonstration on YouTube](https://youtube.com/shorts/B2ApS2jjRT0?feature=share)
- [English video walkthrough (90 seconds)](car-commercial/out/AutoBrief-EN.mp4)
- [Video source and storyboard](car-commercial/README.md)

## Project resources

- [Product concept](team-docs/AutoBrief_Product_Concept.md) and [frontend contract](team-docs/AutoBrief_Frontend_Contract.md)
- [API reference](docs/api.md), [backend setup](backend/README.md), and [payment adapter](payments/README.md)
- [Vehicle history integration](team-docs/vehicle-history-integration.md) and [3D asset credits](frontend/public/models/credits.txt)
- [Demo video source, storyboard, and subtitles](car-commercial/README.md)
- [Earlier ZCheck experiment](PLAN.md)
