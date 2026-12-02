# Architecture and Module Structure

## Shape

Use JavaScript for both the frontend and backend, with Zod for boundary validation. Keep the frontend and backend as separate top-level applications. The frontend is independently runnable and communicates with the backend only through the HTTP API. The backend is a modular monolith with separately runnable API, worker, and scheduler processes. All backend processes import the same domain/application functions and persistence adapters. Keep the number of packages modest for the take-home.

```text
Browser (React/Next.js)
        │ HTTP / JWT
        ▼
      API ─────────────── MongoDB (durable source of truth)
        │                         ▲
        ├─ publish SEND/EVENTS ─ RabbitMQ ─ Worker
        │                                      │
        └─ Nylas OAuth                         ├─ Nylas send
                                               └─ Mongo state transitions
Nylas webhook → API → durable WebhookEvent → RabbitMQ EVENTS → event worker
Scheduler cron → query due SendJobs → RabbitMQ SEND
```

## Proposed repository layout

```text
frontend/                      # Standalone Next.js JavaScript app, Tailwind CSS, and API client
  app/                           # App Router pages/layouts; compose feature components
  src/
    features/                    # campaigns/, prospects/, inbox/, dashboard/, mailboxes/
      campaigns/
        components/              # One focused React component per file
        hooks/                   # Feature hooks where state/behavior is reused
        api/                     # Feature API calls and response handling
    components/                  # Shared UI components only when used across features
    lib/                         # API client, auth helpers, formatting utilities
  .env.example
backend/                       # Standalone Node.js JavaScript app
  src/
    modules/                   # Feature-first modules (auth, campaigns, prospects, mailboxes, ...)
      campaigns/               # controller, service/use cases, repository, routes, Zod schema, constants
      prospects/
      sending/
      conversations/
      webhooks/
    workers/                   # RabbitMQ SEND and EVENTS consumer entry points
    scheduler/                 # Cron entry point (due publisher + maintenance)
    common/                    # errors, middleware, response helpers, shared Zod schemas
    domain/                    # Pure rules/state transitions reused across modules
    infrastructure/
      persistence/mongo/       # Models, indexes, repositories, transactions where supported
      integrations/            # Nylas adapter, RabbitMQ adapter, CSV parsing
    config/
      env.config.js            # Parse/validate environment once; export runtime config
    constants/                 # Cross-module fixed values; feature constants stay with modules
    routes/                    # Root router mounting feature routes
    app.js                     # Compose middleware and routes
    server.js                  # Start HTTP server and lifecycle hooks
docs/
  PRD.md
  SCHEMA_DESIGN.md
  API_DESIGN.md
  ARCHITECTURE.md
task_assets/                   # Supplied fixtures (replace placeholder emails for real demo)
docker-compose.yml             # Builds frontend and backend separately, plus Mongo/RabbitMQ
README.md
```

Keep separate `frontend/.env.example` and `backend/.env.example` files if their configuration differs. Only the backend receives database, RabbitMQ, Nylas, and signing secrets; the frontend receives public API URL/configuration only. Keep all frontend endpoint functions and shared HTTP behavior in the single `frontend/src/lib/api.js` module. Do not import backend source files into the frontend; document API response shapes consistently.

`config/env.config.js` is the single backend environment boundary: read `process.env` there, validate required values at startup with Zod, apply defaults, and export configuration to the rest of the backend. Keep actual database repositories, Nylas/RabbitMQ clients, and CSV parsing in `infrastructure/`; configuration describes how those adapters connect, while infrastructure contains their implementation.

## Backend module ownership

- `auth`: operator authentication and route guards.
- `mailboxes`: Nylas OAuth lifecycle and mailbox state.
- `campaigns`: campaign/step validation and activation/pause use cases.
- `prospects`: CSV validation/import and prospect queries.
- `sequences`: rendering, eligibility, step scheduling.
- `sending`: SendJob claims, quota checks, Nylas send orchestration, retry policy.
- `conversations`: canonical outbound/inbound persistence and timeline queries.
- `webhooks`: signature verification, event idempotency, reply matching and stop action.
- `jobs`: RabbitMQ topology and publish/consume adapters.
- `scheduler`: due-job publishing and maintenance cron.
- `dashboard` / `inbox`: read-only query use cases.

Within `backend/src/modules/<feature>/`, organize by feature first and responsibility second: routes declare endpoints/middleware; controllers map HTTP input/output; services/use cases coordinate business behavior; repositories handle persistence; Zod schemas validate inputs; meaningful constants stay feature-local. Keep controllers free of database queries and business rules. Workers and cron entry points call shared module use cases instead of duplicating transitions.

## Frontend component organization

Use Next.js App Router for route-level pages/layouts and keep feature UI under `frontend/src/features/<feature>/`. **Use `.jsx` and define exactly one React component per `.jsx` file.** Put every page, layout, and meaningful child component in its own file; compose them by importing them. Do not declare a second component inside the same file, even as a helper component. A page should compose feature components rather than contain a full screen's worth of implementation. Keep non-component helpers in separate utility/hook files when reusable. Keep API access in a feature API module or shared API client, not scattered through components. Do not import backend implementation code into the frontend.

## Functional style and no duplicated logic

- Make domain calculations pure where possible: `canSend`, `nextStatus`, `nextDueAt`, template rendering, classification, and transition validation take inputs and return values without network/database side effects.
- Keep IO in small adapters: Mongo repositories, Nylas client, RabbitMQ publisher, clock, logger.
- Use application functions to coordinate those ports. API handlers, workers, and cron call the same functions instead of each implementing their own status rules.
- Inject clock/config and dependencies into use cases; avoid hidden global state and giant service classes.
- Use Zod schemas to validate HTTP bodies, query/path params, webhook payloads, environment variables, and important provider responses. Share schemas only where the same contract is genuinely used across modules.
- Use shared response helpers, one structured application error format, and centralized HTTP error middleware. Centralize meaningful statuses, limits, and retry/time values; avoid constants for trivial strings.

## Process responsibilities

### API

Authenticate operator requests, manage OAuth, validate inputs, serve read/write use cases, and accept authenticated webhooks. Webhook acceptance means the event is durably stored and queue publication is confirmed (or a recoverable outbox record exists) before success response.

### Worker

Consume durable SEND and EVENTS queues with manual acknowledgements. For SEND, atomically claim a Mongo job, reload all current state, enforce eligibility/quota, call Nylas, and persist outcomes before ack. For EVENTS, process the durable event idempotently and stop follow-ups before classification-dependent work.

### Scheduler

Run real cron jobs with structured logs. The due publisher selects `{status: queued,dueAt <= now}`, publishes with broker confirmation, and records publication. A maintenance run recovers stale claims conservatively and rolls mailbox day counters forward using UTC day keys. Do not keep scheduling state only in process memory.

## Reliability decisions

- Job claim uses a conditional atomic Mongo update; only the winner calls the provider.
- Queue message is a wake-up signal, not the authoritative job state. Redelivery reloads the same job and sees sent/cancelled/processing state.
- Publisher confirms and durable queues reduce message loss. If publish outcome is uncertain, allow a duplicate queue message; atomic job claim makes it harmless.
- Webhook unique event id and unique provider message id prevent duplicate inbound records. Stop status and job cancellation updates are idempotent.
- Nylas call and Mongo commit cannot be one atomic transaction. Record an outbound `sending` intent and provider references as soon as available; reconcile ambiguous stale sends. Be explicit that exactly-once external email delivery cannot be guaranteed if the provider accepts and the process crashes before the result is durably recorded, absent a provider-supported idempotency key/reconciliation API.
- If Mongo transactions are available in the selected deployment, group related Mongo writes (conversation/job/prospect) where it improves consistency. Do not hold a transaction open during Nylas or RabbitMQ network calls.
- Mongo multi-document transactions require a replica set. Configure local Mongo accordingly if the implementation depends on transactions; otherwise use atomic conditional writes and document consistency boundaries.

## Configuration and deployment

Compose services: `frontend`, `backend-api`, `backend-worker`, `backend-scheduler`, `mongo`, `rabbitmq`. Frontend and backend have separate build contexts and dependency manifests; backend process variants use the same backend image with different entry points. Use health checks and service dependencies, but make each process retry transient connection failures. Environment examples contain names/placeholders only. `DRY_RUN` defaults true for local safety and must be explicitly disabled for live sending. README documents setup, queue/exchange/routing names, prefetch, cron schedule, OAuth callback, public webhook URL, and recovery limits.

## Build order

1. Config, Docker services, Mongo models/indexes, auth, API shell.
2. Campaigns, CSV import, prospects, conversation and jobs views.
3. RabbitMQ topology, publisher, atomic send worker, quota and sequence scheduling.
4. Cron due publisher and maintenance recovery.
5. Nylas OAuth/send and verified webhook handshake/signature handling.
6. Reply match/classification/stop flow and UI.
7. Run full live checklist, collect timestamped evidence, update README with observed results and limitations.
