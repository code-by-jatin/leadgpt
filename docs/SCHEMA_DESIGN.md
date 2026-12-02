# MongoDB Schema Design

MongoDB is the source of truth. Store references as ObjectIds and use UTC dates. Normalize email addresses with trim + lowercase before validation and persistence. Add timestamps to all collections.

## Collections

### `users`

- `email` (unique, normalized), `passwordHash` or API-key verifier, `createdAt`, `updatedAt`.
- Single-operator scope; never return credential hashes.

### `mailboxes`

- `email`, `provider: "nylas"`, `nylasGrantId`, `nylasAccountId`, `status: connected|disconnected|error`.
- `dailyLimit` (default 20), `sentToday`, `dayKey` (`YYYY-MM-DD`, UTC), `lastError`.
- Store credentials/secrets only in protected server-side configuration or encrypted storage; never in API responses.
- Index: `{ email: 1 }` unique; `{ status: 1 }` as needed.

### `campaigns`

- `name`, `status: draft|active|paused|completed`, `mailboxId`.
- `steps: [{ stepNumber, subject, body, delayMinutes }]`; step 1 has delay 0 or is treated as immediate.
- `createdAt`, `updatedAt`, optional `activatedAt`.
- Index: `{ status: 1, updatedAt: -1 }`; `{ mailboxId: 1, status: 1 }` for mailbox/campaign views.

### `prospects`

- Identity: `campaignId`, `firstName`, `lastName`, `email`, `company`, `title`.
- State: `status: pending|scheduled|contacted|replied|bounced|failed|stopped|cancelled`, `currentStep` (0 before send), `lastOutboundAt`, `lastInboundAt`, `repliedAt`, `stoppedReason`.
- Linkage: `mailboxId`, `lastEmailConversationId`, `lastProviderThreadId`.
- `createdAt`, `updatedAt`.
- Indexes: unique `{ campaignId: 1, email: 1 }`; `{ campaignId: 1, status: 1, createdAt: -1 }`; `{ mailboxId: 1, email: 1, lastOutboundAt: -1 }` for reply matching; `{ status: 1, repliedAt: 1 }` only if operational queries require it.
- Enforce uniqueness on normalized lowercase email; Mongo collation can provide case-insensitive uniqueness if consistently configured, but storing normalized values simplifies queries.

### `sendJobs`

- `campaignId`, `prospectId`, `stepNumber`, `dueAt`.
- `status: queued|published|processing|sent|failed|cancelled`, `attempts`, `maxAttempts`, `lastError`, `idempotencyKey`, `publishedToQueueAt`.
- `claimedAt`, `workerId`, optional `providerMessageId`, `createdAt`, `updatedAt`.
- `providerThreadId` is stored on successful send alongside `providerMessageId` for recovery and support inspection.
- One job per prospect step: unique `{ prospectId: 1, stepNumber: 1 }`. If manual retries need a new job identity, represent retries as attempts on that same job.
- Due publisher: `{ status: 1, dueAt: 1 }`.
- Recovery: `{ status: 1, claimedAt: 1 }` for stale processing jobs.
- Campaign/prospect lookup: `{ campaignId: 1, prospectId: 1, status: 1 }`.

### `emailConversations`

- Links: `campaignId`, `prospectId`, `mailboxId`, optional outbound `sendJobId`, optional inbound `webhookEventId`.
- `direction: outbound|inbound`; `stepNumber` for outbound.
- `subject`, `bodyHtml`, `bodyText`, `snippet`.
- Provider refs: `providerMessageId`, `threadId`, `inReplyTo`, `providerAccountId`.
- `status`: outbound `queued|sending|sent|failed|cancelled`; inbound `replied|bounced|failed`.
- Inbound classification: `classification: INTERESTED|NOT_INTERESTED|OOO_AUTOMATED|OTHER`, `classificationConfidence`, `classificationMethod: ai|rules`, optional `classificationError`.
- `sentAt`, `receivedAt`, `repliedAt`, `createdAt`, `updatedAt`.
- Indexes: unique sparse `{ providerMessageId: 1 }`; `{ prospectId: 1, createdAt: 1, _id: 1 }`; `{ campaignId: 1, direction: 1, createdAt: -1 }`; `{ threadId: 1, direction: 1, providerAccountId: 1 }`; `{ webhookEventId: 1 }` sparse unique where present.
- Create outbound row in `sending` state before provider call, then finalize as sent/failed. This makes intent visible during recovery. Reconcile stale `sending` rows with provider state where possible.

### `webhookEvents`

- `providerEventId` (unique), `type`, raw/normalized `payload`, `processingStatus: received|processing|processed|failed`, `attempts`, `maxAttempts`, `processedAt`, `lastError`, timestamps.
- Index: unique `{ providerEventId: 1 }`; `{ processingStatus: 1, createdAt: 1 }` for recovery.
- Verify webhook authenticity before accepting events. Keep payload retention limited to what debugging/processing requires.

## State transition rules

- A send worker atomically claims a due job (`queued|published` → `processing`) before external I/O. A competing worker must fail the claim.
- After a successful send: job → `sent`; outbound conversation → `sent`; prospect → `contacted` or `scheduled` according to whether a next step exists; increment mailbox quota atomically; create next step due at `sentAt + delayMinutes`.
- If quota is exhausted, defer `dueAt` to the next quota window and return job to `queued`; do not burn an attempt for a quota deferral.
- On reply: persist event idempotently, locate prospect, create one inbound conversation, update prospect to `replied`, and atomically cancel outstanding jobs. Reply stop behavior is independent of classification success.
- Never transition a replied prospect back to scheduled/contacted due to a late worker. Re-check state immediately before send and use conditional updates after send.

## Query and write efficiency

- Project only fields required by each view; paginate list endpoints with stable `{ createdAt, _id }` ordering.
- Load campaign step templates once per worker message and avoid per-row lookups during CSV import; use bulk writes with duplicate-key handling.
- Use indexed due-job scans with a bounded batch size. Publish jobs individually or in bounded batches; mark `published` only after broker confirmation, and leave recoverable state on publish uncertainty.
- Prefer conditional `findOneAndUpdate` for job claims and quota increments; avoid read-then-write races for state transitions.
- Do not add indexes without a query that uses them; validate actual query plans during implementation if data size warrants it.
