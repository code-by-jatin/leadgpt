# Task assets (share with candidate)

| File | Purpose |
|---|---|
| `demo_prospects.csv` | Sample CSV import — **replace emails** with addresses you control |
| `demo_sequence_steps.json` | Example 3-step sequence templates |
| `sample_nylas_webhook_reply.json` | Illustrative inbound reply webhook for local testing |
| `sample_classify_replies.json` | Texts to test AI / rule-based classifier |
| `env.example` | Suggested environment variables (**includes RabbitMQ + cron**) |

## Mandatory architecture reminders

Your submission must include:

1. **RabbitMQ** — send/event job execution (Mongo-only polling is not enough)
2. **Prospect model** — status machine, current step, unique (campaignId, email)
3. **EmailConversation model** — store every outbound send + inbound reply; Inbox reads from it
4. **Cron job(s)** — due-job publisher and/or maintenance reconcile
5. Full flow: Nylas connect → campaign → CSV → activate → queue → send → webhook reply → **cancel remaining follow-ups**

## Before you submit (mandatory)

Do **not** submit until you have personally tested end-to-end with **real sending**:

1. Real outbound email received in prospect inbox  
2. Outbound `EmailConversation` row created  
3. Real reply via public webhook  
4. Inbound `EmailConversation` + classification  
5. Remaining follow-up `SendJob`s cancelled / worker does not send next step  

Include a short **E2E test results** note in your README.

## CSV note

Before importing `demo_prospects.csv`, replace every `REPLACE_WITH_YOUR_TEST_EMAIL_…` with real inboxes you can receive and reply from.
