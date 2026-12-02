# Deployment Guide: Netlify, AWS, Atlas, and Nylas

This guide deploys the Next.js frontend to Netlify, the API/worker/scheduler and RabbitMQ to one EC2 instance, MongoDB to an Atlas free cluster, and the backend at `https://quotedesk.in`.

## Deployment shape

```mermaid
flowchart LR
  Browser -->|HTTPS| Netlify[Next.js on Netlify]
  Netlify -->|HTTPS API| Caddy[Caddy on EC2]
  Caddy -->|127.0.0.1:4000| API[Backend API]
  API --> Atlas[(MongoDB Atlas)]
  API --> Rabbit[RabbitMQ on EC2]
  Rabbit --> Worker[Backend worker]
  Scheduler[Backend scheduler] --> Rabbit
  Worker --> Nylas[Nylas / Google mailbox]
  Nylas -->|HTTPS webhook| Caddy
```

The API hostname uses the domain you supplied: `quotedesk.in`. The frontend can use its Netlify `*.netlify.app` URL. If you later give the frontend a custom hostname, update `FRONTEND_URL` to that exact origin.

## 1. Create MongoDB Atlas

1. In Atlas, create a project and an **M0 Free** cluster in an AWS region close to the EC2 region. M0 is suitable for a demo or proof of concept and has shared-cluster limits; optional M0 backups are a paid feature. See [Atlas free-cluster setup](https://www.mongodb.com/docs/atlas/tutorial/deploy-free-tier-cluster/), [M0 limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/), and [M0 backups](https://www.mongodb.com/docs/atlas/backup/cloud-backup/free-cluster-backup/).
2. Create a **database user**. This is separate from your Atlas website login. Use a generated password and keep it private.
3. Copy the Atlas-provided **Node.js connection string**. Replace its password placeholder, URL-encoding any special characters, and add the database name `outreach` before the query string. The finished value goes in `MONGODB_URI`.
4. After reserving the EC2 Elastic IP in step 2, add that single IP with `/32` to the Atlas project's Network Access IP list. Do not allow `0.0.0.0/0`. Atlas requires both a database user and an allowed source IP. See [Atlas connection requirements](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/) and [network security guidance](https://www.mongodb.com/docs/atlas/architecture/current/network-security/).

## 2. Launch the EC2 host

The screenshot shows `t3.micro`, which has 1 GiB RAM. This app runs the API, worker, scheduler, RabbitMQ, and Caddy on the host, so that size is tight. `t3.small` has 2 GiB and is a safer starting point for this demo; check the AWS estimate and your account's Free Tier/credits before launching. AWS account eligibility and Free Tier terms depend on the account plan, and an Elastic IP can be billable even while associated. See [EC2 instance specifications](https://docs.aws.amazon.com/ec2/latest/instancetypes/gp.html), [AWS Free Tier FAQs](https://aws.amazon.com/free/free-tier-faqs/), and [Elastic IP pricing notes](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/working-with-eips.html).

1. Launch Ubuntu Server 24.04 LTS, choose the key pair you will use for SSH, and attach a security group with only these inbound rules:

   | Port | Source | Purpose |
   | --- | --- | --- |
   | TCP 22 | Your current public IP (`/32`) | SSH administration |
   | TCP 80 | `0.0.0.0/0` and, if enabled, `::/0` | HTTP redirect / certificate challenge |
   | TCP 443 | `0.0.0.0/0` and, if enabled, `::/0` | HTTPS app and Nylas webhook |

   Do **not** open 3000, 4000, 5672, 15672, or 27017 to the internet. The backend binds to EC2 loopback; RabbitMQ is reachable only inside the Docker network. AWS describes security groups as the instance firewall; see [security-group examples](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html).

2. Allocate and associate an Elastic IP so the backend address stays stable. Put this IP in Atlas's `/32` list and in the domain's DNS record. AWS notes that Elastic IP addresses can incur a charge; see [allocate and associate an Elastic IP](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/working-with-eips.html).
3. Install Docker Engine and the Docker Compose plugin using Docker's [Ubuntu installation instructions](https://docs.docker.com/engine/install/ubuntu/). Then SSH into the instance.

## 3. Point `quotedesk.in` to EC2 and enable HTTPS

At the DNS provider for `quotedesk.in`, add an **A record** for the root (`@`) pointing to the Elastic IP. If an AAAA record exists, make sure it points to this host too or remove the stale record. Allow DNS time to update.

Install Caddy on Ubuntu using its [official package instructions](https://caddyserver.com/docs/install), then copy [`deployment/Caddyfile`](../deployment/Caddyfile) to `/etc/caddy/Caddyfile`. It proxies `quotedesk.in` to the API on `127.0.0.1:4000`. Reload Caddy:

```sh
sudo systemctl reload caddy
```

Caddy obtains and renews HTTPS certificates automatically when public DNS points to the host and inbound ports 80 and 443 reach Caddy. See [Caddy Automatic HTTPS](https://caddyserver.com/docs/automatic-https) and its [reverse-proxy guide](https://caddyserver.com/docs/quick-starts/reverse-proxy).

## 4. Prepare the backend environment on EC2

Clone this repository onto the instance. Never commit production `.env` files. Create the backend environment file and root Compose environment file on EC2; the root `.env` is used only to configure RabbitMQ's first-start credentials.

```sh
cp backend/.env.example backend/.env
openssl rand -hex 32
```

Use the generated hex value for `RABBITMQ_DEFAULT_PASS` in the repository-root `.env`, and use the **same value** in the backend's `RABBITMQ_URL`. Hex avoids URI-encoding problems:

```dotenv
# Repository root: .env (Compose interpolation only)
RABBITMQ_DEFAULT_USER=outreach
RABBITMQ_DEFAULT_PASS=<generated-hex-value>
```

Set these values in `backend/.env`:

```dotenv
NODE_ENV=production
PORT=4000
MONGODB_URI=mongodb+srv://<db-user>:<url-encoded-db-password>@<atlas-host>/outreach?retryWrites=true&w=majority
RABBITMQ_URL=amqp://outreach:<same-generated-hex-value>@rabbitmq:5672
JWT_SECRET=<a-different-long-random-secret>
ADMIN_EMAIL=<your-operator-email>
ADMIN_PASSWORD=<a-unique-strong-password>
FRONTEND_URL=https://<your-netlify-site>.netlify.app
NYLAS_API_KEY=
NYLAS_CLIENT_ID=
NYLAS_API_URI=https://api.us.nylas.com
NYLAS_REDIRECT_URI=https://quotedesk.in/api/mailboxes/nylas/callback
NYLAS_WEBHOOK_SECRET=
DRY_RUN=true
```

Keep the other queue and scheduling settings from `backend/.env.example`. Set `FRONTEND_URL` to the exact Netlify production origin (no trailing slash). It controls both CORS and the post-OAuth redirect. If you later use a custom frontend hostname, update this value and recreate the backend containers.

Protect the files and keep them out of Git:

```sh
chmod 600 .env backend/.env
```

`MONGODB_URI`, the Nylas keys, RabbitMQ password, JWT secret, and operator password belong only on EC2. The Netlify variable in the next step is a public API URL, not a secret.

## 5. Start the EC2 backend and RabbitMQ

[`docker-compose.aws.yml`](../docker-compose.aws.yml) runs RabbitMQ and the three backend processes. It deliberately does not start a local MongoDB container because the app uses Atlas. RabbitMQ has persistent storage and no public host port; only the API's `127.0.0.1:4000` is exposed to the EC2 host for Caddy.

From the repository root on EC2:

```sh
docker compose --env-file .env -f docker-compose.aws.yml up -d --build
docker compose --env-file .env -f docker-compose.aws.yml ps
docker compose --env-file .env -f docker-compose.aws.yml logs -f backend-api
```

Check `https://quotedesk.in/health`; it should return `{"status":"ok"}`. If containers restart, inspect the API/worker logs and confirm the Atlas IP list, Atlas password encoding, and matching RabbitMQ password. To deploy code updates, pull the new commit and repeat `up -d --build`.

## 6. Deploy the frontend to Netlify

1. Push the repository to GitHub/GitLab and import it into Netlify.
2. Set the site's **base directory** to `frontend` because this repository contains separate frontend and backend directories. Set the build command to `npm run build`. Let Netlify detect Next.js and keep its Next.js runtime/output settings. Netlify supports the App Router through its maintained Next.js adapter; see [Next.js on Netlify](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/) and [monorepo settings](https://docs.netlify.com/build/configure-builds/monorepos/).
3. Add this variable in Netlify's site environment-variable settings, with **Builds** enabled:

   ```text
   NEXT_PUBLIC_API_URL=https://quotedesk.in/api
   ```

4. Trigger a new production deploy after saving the variable. Netlify builds do not read your local `.env` file; set variables in the Netlify UI and rebuild. See [Netlify build environment variables](https://docs.netlify.com/build/configure-builds/environment-variables/).
5. Open the published `https://<your-netlify-site>.netlify.app` URL, sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`, and confirm the dashboard loads.

Do not put `NYLAS_API_KEY`, `NYLAS_WEBHOOK_SECRET`, MongoDB credentials, RabbitMQ credentials, or `JWT_SECRET` in Netlify. The `NEXT_PUBLIC_` prefix makes the API URL available to frontend code.

## 7. Connect Nylas and the sender mailbox

This code currently hard-codes the Google provider and Gmail send/read scopes. Use a Gmail or Google Workspace mailbox; Microsoft/Outlook needs a code change before it can connect.

1. Create a Nylas application and configure its Google connector/Hosted OAuth settings.
2. In Nylas Hosted Authentication > Callback URIs, register this exact URI:

   ```text
   https://quotedesk.in/api/mailboxes/nylas/callback
   ```

   It must match `NYLAS_REDIRECT_URI` exactly. This project exchanges the OAuth code on the backend using the Nylas API key as `client_secret`; see [Nylas Hosted OAuth with an API key](https://developer.nylas.com/docs/v3/auth/hosted-oauth-apikey/).

3. Put the Nylas application `client_id` and API key in `backend/.env` as `NYLAS_CLIENT_ID` and `NYLAS_API_KEY`, then recreate the API/worker/scheduler services.
4. In the Nylas dashboard, create a webhook for:

   ```text
   https://quotedesk.in/api/webhooks/nylas
   ```

   Subscribe to `message.created`. Nylas verifies the endpoint by sending a GET challenge; this app echoes the challenge. Copy the webhook secret Nylas returns into `NYLAS_WEBHOOK_SECRET` on EC2 and recreate the API/worker/scheduler containers. Nylas requires HTTPS and signatures over the raw request body; see its [webhook setup](https://developer.nylas.com/docs/v3/notifications/) and [signature verification](https://developer.nylas.com/docs/cookbook/use-cases/build/verify-webhook-signatures/).
5. From the deployed app, open **Mailboxes** and connect the intended Google mailbox. For a `@quotedesk.in` sender, first provision that mailbox with Google Workspace and configure the mail provider's MX, SPF, DKIM, and DMARC records. Those email-authentication records are separate from the website's A record for `quotedesk.in`.

## 8. Verify safely

1. Check API health: `curl -i https://quotedesk.in/health`.
2. Check the Nylas challenge endpoint: `curl -i 'https://quotedesk.in/api/webhooks/nylas?challenge=deploy-check'`. The response body should be exactly `deploy-check`.
3. Sign in from the Netlify URL and connect the mailbox.
4. Keep `DRY_RUN=true` for the first campaign and inspect the worker logs. Only set `DRY_RUN=false` after confirming the sender, daily limit, and test recipients. Use inboxes you control for the first real send/reply test.
5. Confirm the webhook receives a reply and the prospect's queued follow-ups stop. The project README has the full live end-to-end evidence checklist.

## Common deployment errors

| Symptom | Check |
| --- | --- |
| Netlify login says backend unavailable | `NEXT_PUBLIC_API_URL` is exactly `https://quotedesk.in/api`; the EC2 API container is healthy; Caddy routes `/` to port 4000. Rebuild Netlify after changing the variable. |
| Browser reports CORS | `FRONTEND_URL` exactly matches the deployed Netlify origin (`https://...netlify.app`), with no trailing slash; recreate backend containers. |
| API cannot connect to Atlas | Atlas access list contains the EC2 Elastic IP `/32`; URI has the right database user, password-encoding, cluster host, and `outreach` database. |
| Worker cannot connect to RabbitMQ | In `backend/.env`, use host `rabbitmq`, port 5672, and the same password as root `.env`. Do not use `localhost` inside a container. |
| Nylas says redirect mismatch | Registered callback, `NYLAS_REDIRECT_URI`, and OAuth request must all be `https://quotedesk.in/api/mailboxes/nylas/callback`. |
| Nylas webhook fails verification | `https://quotedesk.in/api/webhooks/nylas` is public; port 443 is open; the challenge route returns the exact challenge; the latest webhook secret is in `NYLAS_WEBHOOK_SECRET`. |

## Reference links

- [AWS EC2 security-group rules](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/security-group-rules-reference.html)
- [AWS Elastic IP guide](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/working-with-eips.html)
- [MongoDB Atlas free cluster limits](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/)
- [Netlify Next.js support](https://docs.netlify.com/build/frameworks/framework-setup-guides/nextjs/overview/)
- [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https)
