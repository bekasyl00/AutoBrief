# AutoBrief · локальный сервер

## Способ 1. Docker Compose из корня

```sh
docker compose up --build
```

Запускаются API на 8080, PostgreSQL в отдельном томе и две заглушки. Порт 8002 доступен для симуляции с этого компьютера. Остановка через `docker compose down`. Счета в памяти заглушки исчезают при её остановке. После перезапуска заглушки для нового показа создай новую заявку. Перезапуск одного backend сохраняет доступ к тому же счёту.

## Способ 2. Локальный PostgreSQL на macOS

Выполняй команды из backend. При первом запуске создай отдельную базу командой `createdb autobrief`. Для PostgreSQL с нестандартным сокетом или паролем укажи свой DATABASE_URL в локальном .env. В первом терминале запусти заглушки.

```sh
python3 tests/stubs.py
```

Во втором запусти Rust API. Схема создаётся при старте.

```sh
source "$HOME/.cargo/env"
test -f .env || cp .env.example .env
set -a
source .env
set +a
cargo run --locked
```

## Проверка

В отдельном терминале проверь доступность процесса.

```sh
curl -i http://127.0.0.1:8080/api/v1/health
```

Ожидается HTTP 200 и `{"status":"ok"}`. Этот маршрут не проверяет AI и блокчейн. Сервер принимает запросы только с этого компьютера. Остановить его можно через Ctrl+C.

## Для Бекасыла

Если Vue запускается через Vite на том же компьютере, добавь прокси в существующий объект конфигурации Vite и перезапусти dev-сервер.

```ts
server: {
  proxy: { '/api': 'http://127.0.0.1:8080' }
}
```

Проверка из приложения

```ts
const response = await fetch('/api/v1/health')
if (!response.ok) throw new Error(`API вернул HTTP ${response.status}`)
console.log(await response.json())
```

## Проверки из папки backend

```sh
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets -- -D warnings
```

## Сценарий для команды

В [контракте](../api.md) есть тела запросов. Создай заявку BMW, вызови analysis и проверь approvedSummary перед submit. Эксперт получает все поля vehicle и утверждённый текст. Удали контакты вручную перед отправкой. Сервер проверяет сигнатуру файла и заявленный MIME, содержимое разбирает AI. Файл на диск сервер не пишет.

От имени эксперта создай review. От имени водителя проверь body=null и создай invoice. Для имитации платежа скопируй invoiceId из ответа в переменную ниже. Команда предназначена только для локального mock.

```sh
INVOICE_ID='замени-на-invoiceId'
curl -sS "http://127.0.0.1:8002/internal/v1/invoices/$INVOICE_ID/simulate" \
  -H 'Content-Type: application/json' -d '{"receivedZat":"1000000","confirmations":1}'
```

Вызови GET invoice и затем GET review. Для проверки недоплаты до подтверждения отправь 500000, для ожидания сети отправь 1000000 с confirmations равным 0.

Для интеграции с Алдияром останови заглушки, запусти его HTTP-сервисы, задай AI_BASE_URL и PAYMENTS_BASE_URL в .env, согласуй PAYMENT_NETWORK и MIN_CONFIRMATIONS и перезапусти API. Для testnet используй отдельную БД. Сервер доверяет адаптеру проверку реального поступления, сам сверяет параметры счёта и порог подтверждений. В текущей сборке поддерживается локальный HTTP без TLS. Демо-токены не подходят для публичного доступа.
