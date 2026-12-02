# LeadGPT Mini Bulk Outreach

This repository builds a single-operator outreach app with a separate Next.js frontend and Node.js backend. MongoDB is the durable source of truth; RabbitMQ carries send and webhook-event work. The API, worker, and cron scheduler run as separate Docker services.

## Run the stack

1. Install Docker Desktop or Docker Engine with the Compose plugin.
2. Copy `backend/.env.example` to `backend/.env` and change `JWT_SECRET` and `ADMIN_PASSWORD`. Keep Nylas values empty until your Nylas account is ready. `DRY_RUN=true` is the safe local default.
3. Start the services from the repository root:

   ```sh
   docker compose up --build
   ```

4. Open `http://localhost:3000`. API health is available at `http://localhost:4000/health`; RabbitMQ management is at `http://localhost:15672` (`outreach` / the local password in `backend/.env.example`).
5. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD` from `backend/.env`.

For a non-local frontend deployment, set `NEXT_PUBLIC_API_URL` as a Docker build argument to the public API base URL (for local Docker Compose it defaults to `http://localhost:4000/api`). For running Next.js outside Docker, copy `frontend/.env.example` to `frontend/.env.local`.

To stop the services, run `docker compose down`. Add `-v` only if you intend to delete the local Mongo volume and its data.

## Deploy to Netlify and AWS

For the Netlify frontend, EC2 backend/RabbitMQ, MongoDB Atlas, `quotedesk.in`, and Nylas setup, follow the [deployment guide](docs/DEPLOYMENT_GUIDE.md). The AWS-specific Compose file is [`docker-compose.aws.yml`](docker-compose.aws.yml); unlike the local stack, it does not start a MongoDB container because it connects to Atlas.

## Services and structure

- `frontend/`: Next.js JavaScript and Tailwind CSS app; one React component per `.jsx` file.
- `backend/`: JavaScript API, modules, Mongo repositories/models, integrations, worker, and scheduler.
- `mongo`: durable mailbox, campaign, prospect, job, conversation, and webhook-event state.
- `rabbitmq`: durable SEND and EVENTS queues.
- `backend-worker`: consumes RabbitMQ jobs.
- `backend-scheduler`: publishes due Mongo jobs on `CRON_DUE_JOBS` (default every minute); on `CRON_MAINTENANCE` (default every five minutes) it resets daily quota counters and recovers stale jobs/events.

The backend reads and validates environment variables in `src/config/env.config.js`. Shared domain behavior is called from API routes, workers, and cron. Functions should stay under 50 lines; avoid adding layers or abstractions without a concrete use.

## Queue behavior

- Exchange: `outreach.execution` (direct, durable).
- SEND queue/routing key: `outreach.send` / `send`; payload `{ "sendJobId": "..." }`.
- EVENTS queue/routing key: `outreach.events` / `event`; payload `{ "webhookEventId": "..." }`.
- Queue messages are persistent; publishers use broker confirms. Workers use manual acknowledgement and bounded prefetch from `RABBITMQ_PREFETCH` (default 5).
- Mongo job claims are atomic. Redelivery cannot claim a job already processing, sent, or cancelled. Provider failures retry with increasing minute delays up to `MAX_SEND_ATTEMPTS`; stale processing claims are returned to queued by maintenance. Database failures are negatively acknowledged for broker redelivery.
- Nylas sends use the SendJob idempotency key. A durable `sending` conversation is created before the provider call; [Nylas idempotent sends](https://developer.nylas.com/docs/v3/email/idempotent-send/) protect retries when the provider accepted a send but the worker did not save its response.

## Nylas setup

1. Create a Nylas application and configure a hosted OAuth connector for the provider mailbox.
2. Set `NYLAS_API_KEY`, `NYLAS_CLIENT_ID`, `NYLAS_API_URI`, and `NYLAS_REDIRECT_URI` in `backend/.env`. Register `http://localhost:4000/api/mailboxes/nylas/callback` as an allowed redirect URI. For hosted OAuth, the backend uses the API key as the token exchange `client_secret`, as described in the [Nylas hosted OAuth guide](https://developer.nylas.com/docs/v3/auth/hosted-oauth-apikey/).
3. Set a public HTTPS webhook URL ending in `/api/webhooks/nylas`, then save its generated webhook secret as `NYLAS_WEBHOOK_SECRET`. Subscribe to `message.created` notifications.
4. Restart the backend services after environment changes. Sign in, open Mailboxes, and connect the test mailbox through Nylas. The disconnect action deletes/revokes the Nylas grant permanently; reconnecting creates a fresh grant.
5. Set `DRY_RUN=false` for live sending, restart the worker, and import only email addresses you control. For the live test, send to at least 2–3 controlled inboxes and reply from one of them.

The webhook endpoint echoes Nylas’s `challenge` on GET and checks `X-Nylas-Signature` against the raw POST bytes using HMAC-SHA256 before parsing or persisting the unique event. Gzip payloads are verified before decompression. See Nylas’s [signature verification guide](https://developer.nylas.com/docs/cookbook/use-cases/build/verify-webhook-signatures/). Expose the API through a public HTTPS endpoint for live replies; Nylas currently cautions that ngrok is not compatible with its webhook throughput requirements, so use a deployment or another supported webhook forwarding service.

## Required end-to-end evidence

For a submission, include evidence for the live path. The results below record what was tested and what was not separately exercised:

- Nylas mailbox connected; campaign with at least two steps; CSV import with at least five unique controlled addresses.
- Step-one SendJob published and processed; real email received; outbound `EmailConversation` includes provider message/thread IDs and `status=sent`.
- A real reply reaches the public webhook; inbound conversation has `status=replied` and a classification; prospect status is replied; remaining SendJobs are cancelled.
- Replaying the same provider event does not create another inbound conversation or send another follow-up.
- At least one retry, quota, or `DRY_RUN` behavior is visible in logs. DRY_RUN evidence does not replace the required real send/reply proof.

### E2E test results

Tested on **2 December 2026** using a Nylas-connected Gmail mailbox and recipient addresses controlled by the operator.

- Imported five prospects and activated a campaign with multiple sequence steps.
- Sent real emails through Nylas; the test recipients received them. Follow-up jobs were scheduled and sent by the worker after their delay.
- Replied from test inboxes. The public HTTPS Nylas webhook delivered the replies, which appeared in the Inbox. The corresponding prospects were marked replied and their remaining follow-up jobs were cancelled.
- One positive reply was classified as `OTHER`. Reply capture and follow-up cancellation still worked.
- The scheduler and RabbitMQ worker were running during the test. `DRY_RUN=false` was used for the real send.
- **Not separately tested:** replaying the same webhook event and restarting the worker during an in-flight send to check duplicate-send recovery.

Screenshots and test evidence: [Google Drive folder](https://drive.google.com/drive/folders/1QTWD93M2orJzGejFFVa8D76ZS3kc7tbF?usp=sharing).

## API overview

Protected APIs use `Authorization: Bearer <JWT>` after `POST /api/auth/login`.

- Mailboxes: `GET /api/mailboxes`, `GET /api/mailboxes/nylas/connect`, `GET /api/mailboxes/nylas/callback`.
- Campaigns: `GET/POST /api/campaigns`, `POST /api/campaigns/:id/activate`, `POST /api/campaigns/:id/pause`.
- Prospects: `POST /api/campaigns/:id/prospects/import`, `GET /api/campaigns/:id/prospects`, `GET /api/prospects/:id`.
- Dashboard/Inbox/Jobs: `GET /api/dashboard`, `GET /api/inbox`, `GET /api/jobs`.
- Nylas webhook: `GET/POST /api/webhooks/nylas`.

## Known implementation boundary

The Nylas API call and Mongo write cannot be one distributed transaction. This backend sends with a stable idempotency key and stores an outbound intent before sending, then persists the provider result. If the provider's idempotency retention expires before a stale job is retried, duplicate delivery risk depends on provider behavior; investigate the provider message/thread state before manually forcing ambiguous retries.
