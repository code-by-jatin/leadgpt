# API Design

Base path: `/api`. JSON requests/responses except CSV import. Protected routes require the configured operator authentication. Never return Nylas secrets or password hashes.

## Authentication

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/login` | Verify operator credentials; return short-lived JWT (or establish configured admin-key auth). |
| GET | `/auth/me` | Return the authenticated operator. |

Use shared response helpers for a consistent envelope:

```json
{ "success": true, "message": "Campaign fetched", "data": {} }
```

Errors use `{ "success": false, "message": "Campaign not found", "code": "CAMPAIGN_NOT_FOUND" }`. Paginated endpoints return `data` plus `pagination` metadata (`page`, `limit`, `total`, `totalPages`) consistently. Validate body, query, path, webhook payloads, and relevant provider responses with Zod at boundaries; domain functions receive validated values. Central error middleware maps application errors to HTTP status/code and logs unexpected failures without returning stack traces in production.

## Mailboxes

| Method | Path | Purpose |
|---|---|---|
| GET | `/mailboxes` | List connected/disconnected mailbox metadata. |
| GET | `/mailboxes/nylas/connect` | Start OAuth and return/redirect to provider authorization URL. |
| GET | `/mailboxes/nylas/callback` | Validate OAuth state, exchange code, persist grant/account/email, redirect to UI. |
| POST | `/mailboxes/:mailboxId/disconnect` | Disconnect/revoke where supported and update status. |

## Campaigns and prospects

| Method | Path | Purpose |
|---|---|---|
| GET | `/campaigns` | Paginated campaigns and summary state. |
| POST | `/campaigns` | Create draft with validated ordered steps. |
| GET | `/campaigns/:campaignId` | Campaign details and step configuration. |
| PATCH | `/campaigns/:campaignId` | Update draft or pause/resume according to allowed transitions. |
| POST | `/campaigns/:campaignId/activate` | Validate mailbox/steps; create step-one jobs idempotently; publish eligible work. |
| POST | `/campaigns/:campaignId/pause` | Pause campaign; workers re-check before sending. |
| POST | `/campaigns/:campaignId/resume` | Resume a paused campaign; cron publishes deferred due jobs. |
| POST | `/campaigns/:campaignId/prospects/import` | Multipart CSV; return imported, duplicate, invalid counts and row errors. |
| GET | `/campaigns/:campaignId/prospects` | Paginated prospect list with status/current step. |
| GET | `/prospects/:prospectId` | Prospect detail and conversation timeline from `EmailConversation`. |
| GET | `/prospects/:prospectId/conversations` | Paginated ordered conversation timeline. |

Activation and import must be safe to retry. Use unique indexes and deterministic job keys rather than relying on client retries not occurring.

## Inbox, dashboard, jobs

| Method | Path | Purpose |
|---|---|---|
| GET | `/dashboard` | Totals: prospects, sent, replies, interested, failed, active campaigns. |
| GET | `/inbox` | Paginated inbound conversations with prospect, campaign, sender, snippet, classification. |
| GET | `/jobs` | Paginated jobs filtered by status/campaign/prospect. |

Dashboard counts should use indexed aggregations and be computed from source records with documented counting definitions. Inbox and timelines must read persisted `EmailConversation` records, never hardcoded message arrays. Use field projections and pagination to avoid over-fetching, with stable sort keys and indexes matching the query filters.

## Nylas webhook

| Method | Path | Purpose |
|---|---|---|
| GET | `/webhooks/nylas` | Provider-required challenge/handshake response, as dictated by the configured Nylas webhook version. |
| POST | `/webhooks/nylas` | Validate signature; persist unique event; publish event id to RabbitMQ EVENTS queue; return promptly after durable acceptance. |

The event worker loads the stored event, normalizes provider payload, matches by thread / `In-Reply-To` / mailbox plus sender, then applies the reply transaction or idempotent conditional writes. Unmatched mail is recorded as processed/unmatched and must not mutate a prospect. Confirm exact challenge and signature rules against the selected Nylas API version during integration.

## Internal queue payloads

- SEND: `{ sendJobId }` (Mongo is authoritative; other IDs may be included for routing/observability but are reloaded).
- EVENTS: `{ webhookEventId }`.
- Use persistent durable queues/exchange, publisher confirms, manual acknowledgements, bounded prefetch, retry with backoff, and a dead-letter route after max attempts. Document exact names/config in README and environment sample.

## Shared domain functions

Routes should orchestrate validation and HTTP response mapping. Reuse domain functions across route, worker, and cron entry points, for example:

- `createCampaign(input)`, `importProspects(campaignId, rows)`
- `activateCampaign(campaignId)`, `pauseCampaign(campaignId)`
- `claimSendJob(sendJobId)`, `evaluateSendEligibility(snapshot, now)`
- `renderStep(step, prospect)`, `recordSendSuccess(...)`, `recordSendFailure(...)`, `scheduleNextStep(...)`
- `ingestWebhook(payload)`, `matchInboundToProspect(...)`, `processReply(eventId)`, `cancelRemainingJobs(prospectId)`
- `publishDueJobs(now, limit)`, `reconcileStuckJobs(now)`

These are application/domain functions with injected persistence/provider/queue dependencies where useful; keep provider SDK and Mongo calls at infrastructure boundaries. This keeps business rules centralized and makes behavior consistent without introducing a large framework.
