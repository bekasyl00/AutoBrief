INSERT INTO cases(id,owner_id,expert_id,language,vehicle,description,approved,state,
 review_id,review,reviewed_at,invoice_id,network,invoice)
SELECT 'case-demo-'||n,'demo-owner','demo-expert','ru',
 '{"make":"BMW","model":"320i","year":2015}', 'Смета','Пропадает тяга',
 CASE WHEN n='001' THEN 'UNLOCKED' ELSE 'PAYMENT_PENDING' END,
 'review-demo-'||n,'{"preview":"Вопросы","body":"Коды ошибок","priceZat":"1000000"}',
 now(),'invoice-demo-'||n,'mock',
 CASE WHEN n='001' THEN '{"invoiceId":"invoice-demo-001","reviewId":"review-demo-001",
 "caseId":"case-demo-001","network":"mock","recipientAddress":"mock-recipient-001",
 "amountZat":"1000000","status":"CONFIRMED","confirmations":1,"createdAt":"2026-12-19T07:00:00Z"}'::jsonb END
FROM (VALUES ('001'),('002')) AS legacy(n);
