# AutoBrief

AutoBrief helps drivers get a second opinion on a repair estimate before authorizing the work. A mechanic reviews the information the driver chooses to share. The app opens the full report after payment confirmation.

## Быстрый показ на хакатоне

Для автономного показа нужен Node.js 22.13+ и установленные зависимости.

```sh
cd frontend
npm ci
NEXT_PUBLIC_MOCK_MODE=true npm run dev
```

Открой [AutoBrief](http://127.0.0.1:3000), выбери «Смотреть пример» и пройди [сценарий водителя и механика](frontend/README.md#local-walkthrough). Покажи 3D-студию, разбор сметы, предпросмотр данных для механика и открытие отчёта после имитации подтверждения. Используй синтетические данные. В автономном режиме анализ опирается на введённый текст, история синтетическая и перевод ZEC не выполняется.

Для показа архитектуры используй [стенд на Rust и PostgreSQL](#локальный-стенд-с-платёжным-адаптером). [Бриф для видео](AUTOBRIEF_VIDEO_BRIEF.md) и [исходники ролика](car-commercial/README.md) находятся в этом репозитории.

## Frontend and API

The Next.js frontend includes a local demo with driver and mechanic roles and simulated payments. The frontend also supports the team's backend API. A real AI and Zcash testnet flow still requires the team services.

- [Run the frontend](frontend/README.md)
- [Product concept](team-docs/AutoBrief_Product_Concept.md)
- [Frontend contract](team-docs/AutoBrief_Frontend_Contract.md)
- [Backend API](docs/api.md)
- [Backend setup notes](backend/README.md)

`spike/` and `PLAN.md` capture the earlier ZCheck address-validation experiment.

## Интеграция команды

[12 идей развития AutoBrief и сценарий защиты](docs/AutoBrief-12-ideas.md)

Водитель проверяет текст заявки по смете, механик пишет второе мнение, водитель открывает заключение после подтверждения оплаты.

|Участник|За что отвечает|Что подключить|
|---|---|---|
|Алишер|Rust, Axum, PostgreSQL, сборка|[План](tasks/plan.md) и [запуск API](backend/README.md)|
|Бекасыл|Next.js, React и TypeScript|[Публичный API](docs/api.md)|
|Алдияр|AI и Zcash|[Внутренние API](docs/api.md#алдияр--внутренние-http-сервисы) на 8001 и 8002|

В этой папке есть сервер и локальные HTTP-заглушки. Демонстрационные токены общие, использовать только синтетические данные на закрытом стенде. Заглушка AI показывает фиксированный пример BMW, платёж имитируется.

## Локальный стенд с платёжным адаптером

```sh
docker compose -p autobrief-local -f compose.yaml -f compose.local.yaml -f compose.frontend.yaml up --build -d
```

Если Docker не хватает места для образа frontend, запустите серверные компоненты в Docker, а Next.js на хосте.

```sh
docker compose -p autobrief-local -f compose.yaml -f compose.local.yaml up --build -d
cd frontend
npm ci
NEXT_PUBLIC_MOCK_MODE=false NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8080 npm run dev
```

Откройте [AutoBrief](http://127.0.0.1:3000). Next.js работает через Rust API и PostgreSQL. Анализ использует демонстрационные данные, а сервис Payments работает в режиме mock. Порты API и симулятора доступны только через loopback.

После создания счёта получите его `invoiceId` из ответа `GET /api/v1/cases/{caseId}/invoice`. Для демонстрации подставьте этот идентификатор и `amountZat` из того же ответа.

```sh
curl -fsS -X POST "http://127.0.0.1:8002/internal/v1/invoices/${INVOICE_ID}/simulate" \
  -H 'Content-Type: application/json' \
  --data "{\"receivedZat\":\"${AMOUNT_ZAT}\",\"confirmations\":1}"
```

Страница оплаты обновится при следующем опросе API. Используйте тот же набор Compose-файлов и имя проекта с командой `down`, чтобы остановить стенд.

## Проверка за один запуск на Mac

Нужны запущенный PostgreSQL с правом создания базы, Rust stable, Python 3.10+ и свободные порты 28001, 28002, 18080.

```sh
cd backend
source "$HOME/.cargo/env"
sh tests/check.sh
```

Тест сам создаст временную БД, запустит заглушки, проведёт заявку от черновика до открытия отчёта, остановит процессы и удалит временную БД. Для работы из Next.js оставь сервер запущенным по [инструкции](backend/README.md).

## Показ с Docker Compose

Из корня проекта выполни `docker compose up --build -d`. Когда `curl http://127.0.0.1:8080/health` вернёт ok, запусти `python3 backend/tests/demo.py --compose`. Команда добавляет одну синтетическую заявку в локальную БД и проверяет три состояния оплаты, доступ к вложению эксперта и ответ чата. Для стенда с compose.local.yaml запусти тест с `PAYMENTS_SMOKE_URL=http://127.0.0.1:8002`. Для заглушки используется только заголовок PDF, распознавание документа в этот тест не входит. Остановить стенд можно командой `docker compose down`.

Контейнеры ai:8001 и payments:8002 доступны только внутри сети Compose. Для ручного показа в Next.js выполни в терминале из корня `docker compose exec -T payments python /stubs.py simulate INVOICE_ID 1000000 1`, заменив INVOICE_ID. Далее фронтенд вызывает GET invoice и GET review. База и mock-счета сохраняются в отдельных томах.

## Фронтенд Бекасыла и Rust API с серверными заглушками

Из корня проекта запусти `docker compose -f compose.yaml -f compose.frontend.yaml up --build -d`. Для остановки используй те же два файла и команду down. Эта конфигурация использует PostgreSQL и Rust API. Имитация оплаты выполняется из терминала, как описано выше.

## Общий стенд после объединения

В корне нужны frontend/, ai/ и payments/ с Dockerfile. В файле compose.team.yaml приняты следующие настройки до сверки с командой.

- Next.js собирается с NEXT_PUBLIC_MOCK_MODE=false и NEXT_PUBLIC_API_BASE_URL=http://127.0.0.1:8080. Приложение доступно на http://localhost:3000. Для альтернативного порта 5173 запусти с FRONTEND_PORT=5173.
- AI слушает 0.0.0.0:8001 и принимает AI_MODE. Ключ провайдера задаётся локально.
- Payments слушает 0.0.0.0:8002 и хранит состояние в /data. Если путь отличается, согласуйте его с Алдияром до запуска. Порог MIN_CONFIRMATIONS одинаков для двух сервисов.

Проверить итоговую конфигурацию без сборки можно командой `docker compose -f compose.yaml -f compose.team.yaml config -q`. Нужен Compose с поддержкой !override. Для запуска останови автономный стенд, чтобы освободить 8080. Используй отдельный проект Compose для каждой сети.

```sh
docker compose down
docker compose -p autobrief-team -f compose.yaml -f compose.team.yaml up --build -d
```

Сначала проведите заявку через Next.js с AI_MODE=mock и PAYMENT_NETWORK=mock. Затем проверьте AI_MODE=provider на синтетическом документе. Перед testnet остановите общий mock-стенд и согласуйте с Алдияром настройки тестового кошелька. Для testnet используйте PAYMENT_NETWORK=testnet и имя проекта autobrief-testnet. Команда demo.py --compose предназначена только для автономных заглушек.
