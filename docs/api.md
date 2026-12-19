# AutoBrief HTTP v1

База /api/v1. JSON в UTF-8. Заголовок Authorization со значением Bearer demo-owner или Bearer demo-expert. Для теста изоляции есть demo-owner-2. Идентификаторы строковые. GET /health доступен без токена.

|Метод и путь|Роль и ввод|Ответ|
|---|---|---|
|POST /cases|Водитель, пример ниже|201 CaseView, DRAFT|
|GET /cases|Обе|200 {"items":[...]} только свои или назначенные|
|GET /cases/{id}|Обе|200 CaseView|
|POST /cases/{id}/analysis|Владелец DRAFT, пустое тело или FormData с одним file PDF/PNG/JPEG до 5 МиБ|200 Analysis|
|POST /cases/{id}/submit|Владелец DRAFT, {"approvedSummary":"Пропадает тяга"}|200 CaseView, SUBMITTED. Анализ необязателен.|
|POST /cases/{id}/review|Назначенный эксперт, {"preview":"Что проверить","body":"Запросите коды ошибок","priceZat":"1000000"}|201 ReviewView, заявка REVIEW_READY|
|GET /cases/{id}/review|Обе|200 ReviewView|
|POST /cases/{id}/invoice|Владелец, пустое тело|200 Invoice, повтор возвращает тот же счёт|
|GET /cases/{id}/invoice|Владелец|200 Invoice, при CONFIRMED заявка UNLOCKED|

Создание (language принимает ru или kk)
```json
{"language":"ru","vehicle":{"make":"BMW","model":"320i","year":2015},"description":"Периодически пропадает тяга. СТО предложило заменить турбину."}
```
CaseView добавляет caseId, state, approvedSummary и analysis. Последние два изначально null. Эксперт никогда не получает description и analysis. ReviewView добавляет к полям заключения reviewId и caseId. До UNLOCKED у водителя body равен null. Суммы в затоши — строки с положительными целыми числами без ведущих нулей, максимум u64.

После 502 при создании счёта повторить POST. Пока адрес не получен, состояние остаётся REVIEW_READY, GET счёта возвращает 404. Для PAYMENT_PENDING опрашивать GET invoice раз в 5 секунд до CONFIRMED или ухода со страницы, затем перечитать заявку и заключение.

Ошибки вида `{"code":"INVALID_STATE","message":"Недопустимое состояние"}`. 400 INVALID_REQUEST, 401 UNAUTHORIZED, 403 FORBIDDEN, 404 NOT_FOUND, 409 INVALID_STATE, 413 FILE_TOO_LARGE, 415 UNSUPPORTED_MEDIA_TYPE, 502 UPSTREAM_UNAVAILABLE.

## Алдияр · внутренние HTTP-сервисы

POST /internal/v1/analyze на 8001 принимает multipart с payload (JSON-строка запроса создания плюс caseId) и необязательным file. Ответ 200 Analysis
```json
{"caseId":"case-demo-001","summary":"Пропадает тяга","estimateItems":[{"name":"Замена турбокомпрессора","amountKzt":650000,"source":"Документ, стр. 1"}],"missing":["Коды ошибок"],"questions":["Какие коды ошибок зафиксированы?"],"warnings":[]}
```
Без позиций вернуть [], неизвестная цена null. Для нечитаемого файла добавить DOCUMENT_UNREADABLE в warnings.

PUT /internal/v1/invoices/{invoiceId} на 8002 принимает caseId, reviewId, network (mock или testnet), amountZat из примера ниже. Для того же id вернуть тот же адрес и строку createdAt, при несовпадении параметров 409. GET того же URL возвращает актуальное состояние. Оба ответа 200 Invoice
```json
{"invoiceId":"invoice-demo-001","caseId":"case-demo-001","reviewId":"review-demo-001","network":"mock","recipientAddress":"mock-recipient-001","amountZat":"1000000","status":"AWAITING_PAYMENT","confirmations":0,"createdAt":"2026-12-19T07:00:00Z"}
```
Только в mock внутренний POST на тот же путь с /simulate принимает {"receivedZat":"1000000","confirmations":1}. Один перевод меньше цены даёт UNDERPAID, достаточный без нужных подтверждений CONFIRMING, достаточный с подтверждениями CONFIRMED. В браузере нет ключей и метода подтверждения.
