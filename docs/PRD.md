# Product Requirements: Mini Bulk Outreach Platform

## Goal

Build a single-operator outreach app that connects a mailbox through Nylas, imports prospects, sends a multi-step sequence through RabbitMQ workers, records every message, and stops follow-ups when a prospect replies.

## Users and scope

- One authenticated operator manages mailboxes, campaigns, prospects, conversations, and jobs.
- Use recipient email addresses controlled by the operator for live tests. This is a take-home demo, not a general-purpose marketing platform.
- OpenAI classification is optional; deterministic rules are sufficient.

## User flow

1. Sign in.
2. Connect a Nylas mailbox and see its email and connection status.
3. Create a campaign with at least two ordered steps. Subjects and bodies support `{{firstName}}` and `{{company}}`; step delays are measured from the previous successful send.
4. Import a CSV with `firstName,lastName,email,company,title`. Reject malformed rows, report duplicates, and enforce unique `(campaignId,email)`.
5. Activate the campaign. Create durable step-one `SendJob` records and publish eligible work to RabbitMQ.
6. Worker reloads current Mongo state, checks eligibility and quota, sends through Nylas, records an `EmailConversation`, updates the prospect and schedules the next step.
7. A cron publisher finds due queued jobs and publishes them. Maintenance may reset daily quotas or recover stale processing jobs.
8. Nylas webhook events are authenticated and stored idempotently. A matched reply is recorded as an inbound conversation, classified, and stops all remaining sends for that prospect.
9. Dashboard, Inbox, prospect detail, and Jobs views display persisted data.

## Functional requirements

### Authentication and mailbox

- Protect application APIs with a single-operator JWT or admin API key; never expose secrets to the browser.
- Support Nylas OAuth connect, callback, connection status, and disconnect.
- Persist grant/account identifiers and the connected email in `Mailbox`.

### Campaigns and prospects

- Create, view, edit draft, activate, pause, and complete campaigns.
- Require two or more valid steps; order by `stepNumber` and validate nonnegative `delayMinutes`.
- Import CSV with row-level success, duplicate, and validation results.
- Allow one prospect email per campaign, case-insensitively normalized.
- Show prospect status, current step, and a conversation timeline sourced from `EmailConversation`.

### Sending and stop behavior

- MongoDB is the durable source of truth; RabbitMQ is the execution transport.
- Every send has a durable `SendJob`, a stable idempotency key, bounded retries, and recorded errors.
- Before each external send, reload the job, prospect, campaign, and mailbox. Do not send when the prospect replied/stopped/cancelled, campaign is paused, or quota is exhausted.
- On successful send, persist provider references, update the prospect, increment mailbox usage, and schedule the next step from the successful send time.
- A matched inbound reply must persist as `EmailConversation.direction=inbound,status=replied`, mark the prospect replied, and cancel every remaining queued/published job. This must remain true if classification fails.
- Duplicate webhook delivery must not create duplicate events or conversations or repeat harmful state changes.

### Interface

- Dashboard: prospects, sent, replies, interested, failed, active campaigns.
- Mailboxes: email, connection status, connect/disconnect.
- Campaigns: create/configure/activate/view.
- Prospects: CSV import, status/step list, detail timeline.
- Inbox: matched replies, sender, campaign, snippet, classification.
- Jobs: queued, published, processing, sent, failed, cancelled (or equivalent persisted activity view).

## Nonfunctional requirements

- Use a modular monolith with separate API, worker, and scheduler entry points. Keep domain decisions in reusable functions, not route-specific copies.
- Use atomic Mongo updates/claims and indexes for uniqueness, due-job lookup, and conversation timelines.
- Acknowledge RabbitMQ messages only after durable Mongo state is written; retry transient failures and dead-letter exhausted messages.
- Support `DRY_RUN=true` for local flow checks, but do not count dry-run as the required live E2E evidence.
- Docker Compose must run frontend, API, worker, scheduler, MongoDB, and RabbitMQ from documented configuration.
- Do not commit credentials or real recipient addresses.

## Acceptance criteria

The submission is complete only when the assignment's live checklist is demonstrated: authenticated app; real Nylas OAuth; CSV import; RabbitMQ execution and cron publishing; real outbound email with outbound conversation/provider IDs; real reply delivered to public HTTPS webhook; inbound conversation and classification; remaining jobs cancelled; duplicate webhook replay safe; and README evidence with timestamps/screenshots or Loom. Also document the unavoidable send boundary: if Nylas accepts a message and the worker dies before Mongo records success, a retry can potentially duplicate delivery unless the provider offers a usable idempotency mechanism.

## Explicitly deferred

Multi-tenant accounts, billing, advanced sequence branching, team permissions, AI dependency, analytics beyond required totals, and production-scale campaign throughput.
