# Развёртывание API заявок

1. Создать Cloudflare Worker и D1 database.
2. Выполнить SQL из `worker/schema.sql` в D1.
3. Подставить реальный database_id в `wrangler.toml`.
4. Задать секрет `BITRIX_WEBHOOK_URL` командой `wrangler secret put BITRIX_WEBHOOK_URL`. Значение — входящий webhook портала с правами CRM; не помещать его в Git.
5. Выполнить `wrangler deploy`.
6. Проверить POST /api/v1/configuration-leads с тестовым payload без персональных данных.
7. Только после проверки настроить отправку из frontend на URL Worker.

Worker проверяет источник, обязательные поля, размеры, HTTPS URL, согласие для контактных данных и ключ идемпотентности. Заявка сохраняется в D1. Если Bitrix webhook не настроен, заявка принимается с CRM status pending-portal-setup.

Важно: текущий обработчик создаёт сделку через crm.deal.add. Он не ищет и не объединяет контакты автоматически; для этого потребуется согласовать обязательные поля конкретного портала и отдельно настроить CRM custom fields. Перед production нужно настроить rate limiting, мониторинг и политику хранения/удаления персональных данных.
