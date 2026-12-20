# AutoBrief v1

Бекасыл вызывает /api/v1 через Vite. JSON в UTF-8, идентификаторы строковые. Заголовок Authorization со значением Bearer demo-owner либо Bearer demo-expert. Второй водитель для тестов — demo-owner-2. Все токены только для закрытого демо. GET /health доступен без токена.

|Метод и путь|Роль и ввод|Ответ|
|---|---|---|
|POST /cases|Водитель, пример ниже|201 CaseView, DRAFT|
|GET /cases|Обе|200 {"items":[...]} только свои или назначенные|
|GET /cases/{id}|Обе|200 CaseView|
|POST /cases/{id}/analysis|Владелец DRAFT, пустое тело или FormData с одним file PDF/PNG/JPEG до 5 МиБ|200 Analysis (включая необязательный historyFindings)|
|POST /cases/{id}/history|Владелец DRAFT, {"vin":"..."} или FormData с одним file PDF/PNG/JPEG до 5 МиБ|200 VehicleHistory (VIN замаскирован; повтор заменяет прошлую историю)|
|GET /cases/{id}/history|Владелец|200 VehicleHistory или 404|
|DELETE /cases/{id}/history|Владелец DRAFT|204 (удаляет историю и фото)|
|GET /cases/{id}/history/photos/{photoId}|Владелец; назначенный эксперт только при shareHistory=true|200 image/* через прокси (403 если нет согласия)|
|POST /cases/{id}/submit|Владелец DRAFT, {"approvedSummary":"Пропадает тяга","shareHistory":false}|200 CaseView, SUBMITTED|
|POST /cases/{id}/review|Назначенный эксперт, {"preview":"Что проверить","body":"Запросите коды ошибок","priceZat":"1000000"}|201 ReviewView, заявка REVIEW_READY|
|GET /cases/{id}/review|Обе|200 ReviewView (включая hasAttachment, attachmentName, attachmentMime)|
|POST /cases/{id}/review/attachment|Назначенный эксперт, FormData с одним file PDF/PNG/JPEG до 5 МиБ|200 {"name","mime","size"}|
|GET /cases/{id}/review/attachment|Назначенный эксперт всегда; владелец только при UNLOCKED (иначе 403)|200 image/* или application/pdf|
|POST /cases/{id}/invoice|Владелец, пустое тело|200 Invoice, PAYMENT_PENDING, повтор возвращает тот же счёт|
|GET /cases/{id}/invoice|Владелец|200 Invoice, при CONFIRMED заявка UNLOCKED|
|POST /support/chat|Публично, {"message":"...","language":"ru\|kk\|en","role":"owner\|expert","screen":"...","history":[...]}|200 {"reply":"...","suggestions":[...]}|

Создание (language принимает ru или kk)
```json
{"language":"ru","vehicle":{"make":"BMW","model":"320i","year":2015},"description":"Периодически пропадает тяга. СТО предложило заменить турбину."}
```
CaseView добавляет caseId, state, approvedSummary и analysis. Последние два изначально null. У владельца также возвращается history (VehicleHistory | null). Эксперт никогда не получает description, analysis и vinMasked; при shareHistory=true эксперт получает sharedHistory (без vinMasked и cost, с очищенным от контактов/номеров description), иначе sharedHistory равен null. ReviewView добавляет к полям заключения reviewId и caseId. До UNLOCKED у водителя body равен null. Опрашивать GET invoice раз в 5 секунд до CONFIRMED или ухода со страницы, затем перечитать заявку и заключение.

Ошибки вида `{"code":"INVALID_STATE","message":"Недопустимое состояние"}`. 400 ввод (включая INVALID_VIN), 401 токен, 403 роль или отсутствие согласия, 404 нет доступа или ресурса, 409 состояние, 413 размер, 415 формат, 429 HISTORY_RATE_LIMIT, 502 повторить запрос к зависимости (включая HISTORY_UNAVAILABLE).

## Алдияр · внутренние HTTP-сервисы

POST :8001/internal/v1/analyze принимает multipart с payload (JSON-строка запроса создания плюс caseId и необязательный history.events без VIN) и необязательным file. Ответ 200 Analysis
```json
{"caseId":"c","summary":"Пропадает тяга","estimateItems":[{"name":"Замена турбокомпрессора","amountKzt":650000,"source":"Документ, стр. 1"}],"missing":["Коды ошибок"],"questions":["Какие коды ошибок зафиксированы?"],"warnings":[],"historyFindings":[]}
```
Без позиций вернуть [], неизвестная цена null. Для нечитаемого файла добавить DOCUMENT_UNREADABLE в warnings.

POST :8003/internal/v1/history принимает JSON `{"caseId":"c","vin":"...","language":"ru"}` или multipart (`payload` + `file`). Возвращает 200 VehicleHistory (с внутренним `vinHash`, который Rust API не отдаёт клиентам). GET `:8003/internal/v1/history/photos/{photoId}` отдаёт `image/*`.

PUT :8002/internal/v1/invoices/{invoiceId} принимает caseId, reviewId, network (mock или testnet), amountZat из примера ниже. Для того же id вернуть тот же адрес, при несовпадении параметров 409. GET того же URL возвращает актуальное состояние. Оба ответа 200 Invoice
```json
{"invoiceId":"i","caseId":"c","reviewId":"r","network":"mock","recipientAddress":"mock-recipient-i","amountZat":"1000000","status":"AWAITING_PAYMENT","confirmations":0,"createdAt":"2026-12-19T07:00:00Z"}
```
Только в mock POST на тот же путь с /simulate принимает {"receivedZat":"1000000","confirmations":1}. Один перевод меньше цены даёт UNDERPAID, достаточный без нужных подтверждений CONFIRMING, достаточный с подтверждениями CONFIRMED. Алдияр проверяет сумму и источник по кошельку, сервер сверяет реквизиты, статус и число подтверждений. В браузере нет ключей и метода подтверждения.
