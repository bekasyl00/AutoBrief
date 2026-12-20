# AutoBrief frontend

Next.js 16, React 19, TypeScript. Tested locally with Node 25.4. Run from this directory.

```sh
npm ci
npm run dev
```

Visit http://127.0.0.1:3000. Check /health, npm run typecheck and npm run build.

## Local walkthrough

Use synthetic data in one browser tab. Click «Смотреть пример», complete the three intake steps, then choose «Разобрать смету». Verify the 650 000 ₸ turbocharger line and edit the text the mechanic receives. Click «Отправить механику», then «Перейти к роли эксперта». Open the BMW, insert the sample, and submit the review. Switch via «Водитель», open the case and request the invoice. Try an underpayment, pending confirmation, then a confirmed payment. The full report opens and can be printed. Reload and open «Мои заявки» to resume.

Mock mode uses sessionStorage, fixture data and a simulated invoice. Files are validated locally and never read by the mock analyzer: an attached file returns the DOCUMENT_UNREADABLE warning, and estimate lines come only from prices written in the description (source «Описание водителя»). The role and payment gates in this mode only demonstrate UI behavior. Anyone with local browser access can inspect the data. Close the tab to end the demo session.

## Container

Build and run from this directory.

```sh
docker build -t autobrief-frontend .
docker run --rm -p 3000:3000 autobrief-frontend
```

For API mode, set the build arguments `NEXT_PUBLIC_MOCK_MODE=false` and `NEXT_PUBLIC_API_BASE_URL=http://localhost:8080`. Use an API origin that the browser can reach.

## Team integration

Copy .env.example to .env.local, set NEXT_PUBLIC_MOCK_MODE=false and point NEXT_PUBLIC_API_BASE_URL at the backend origin (default http://localhost:8080). Restart dev or rebuild. Allow the frontend origin, Authorization, Content-Type, GET, POST and OPTIONS in backend CORS. The browser calls /api/v1/cases with demo-owner or demo-expert bearer tokens. Use only on a closed demo stand. The backend must enforce access and withhold the report body until unlock. The payment page polls every five seconds. The local simulator is only available with mock mode enabled. For an API demo attach a synthetic estimate separately.

## Vehicle assets

See [credits and source links](public/models/credits.txt). The three vehicle models are illustrative, licensed under CC BY-NC-SA 4.0. Replace them or obtain separate rights before commercial use. The sedan uses runtime badge masking. The other two assets ship with separate meshes for the diagnostic view. The WebGL fallback uses a silhouette for the selected body.

The prepared GLBs are bundled. To regenerate the two adaptations from the original Sketchfab downloads, run these commands from the frontend directory.

```sh
npm ci --prefix scripts/vehicles
node scripts/vehicles/convert.mjs /path/to/2019_bmw_x5_xdrive30d.glb /path/to/2022_hyundai_custo_380t.glb
```

Three.js is MIT. Manrope and Sofia Sans Extra Condensed (OFL-1.1) are bundled via Fontsource. Icons are from Lucide. The frontend was developed with AI assistance.
