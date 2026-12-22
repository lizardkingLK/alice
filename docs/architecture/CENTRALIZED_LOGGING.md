# Centralized cloud logging

Status: **Plan** — design for shipping **`apps/api`** and **`apps/worker`** logs
to Grafana Cloud Logs (Loki). `apps/web` follows in a later phase. Nothing
here is implemented yet.

| Field        | Value                                                            |
| ------------ | ---------------------------------------------------------------- |
| Status       | **Plan**                                                         |
| Last updated | 2026-12-22                                                       |
| Scope        | Log shipping, structured fields, redaction, ops for api + worker |
| Vercel plan  | **Hobby (non-Pro)** — log drains unavailable                     |
| Provider     | **Grafana Cloud Free** (Loki)                                    |

Related:

- [TRD.md](./TRD.md) — Vercel `web` / `api`; worker on OCI
- [WORKER_STREAMER_AND_READER.md](./WORKER_STREAMER_AND_READER.md) — queue plane
- [WORKER_HOST_RUNBOOK.md](../guides/WORKER_HOST_RUNBOOK.md) — systemd + `journalctl`
- [SUPABASE_LOG_INGEST.md](../guides/SUPABASE_LOG_INGEST.md) — Postgres / Supabase log quota (separate plane)
- [DEBUGGING.md](../guides/DEBUGGING.md) — local IDE debug

---

## 1. Goal

Today operators debug with two dashboards:

| Service       | Where logs live now                                | Retention / search       |
| ------------- | -------------------------------------------------- | ------------------------ |
| `apps/api`    | Vercel Runtime Logs                                | Hobby: about **1 hour**  |
| `apps/worker` | OCI systemd journal (`journalctl -u alice-worker`) | Local to the VM          |
| `apps/web`    | Vercel Runtime Logs + browser console              | Same as api; later phase |

The product goal is one place to answer:

1. Did the API accept this GitHub webhook (`deliveryId`)?
2. Did the worker enqueue / sync / skip it, and why?
3. Did a job fail (`job.failed`)?
4. Which API request failed, with which `requestId`?

Priority order: **api + worker first**, then web server logs, then optional
alerts.

---

## 2. Current logging (as-built)

No shared logger. Both apps write to `console.*`.

**API** (`apps/api`)

- Mixed human strings, e.g. `error. github webhook ingest failed:`
- Express error handler via `@repo/http-kit` `createErrorHandler`
  (`logLabel: 'api request failed'`)
- Env validation dumps Zod errors to stderr at boot
- No request-id middleware; Vercel supplies `x-vercel-id` on responses

**Worker** (`apps/worker`)

- GitHub / BullMQ paths already emit **one JSON object per line**, e.g.
  `{"msg":"github.webhook.ingest","deliveryId":"…","event":"ping"}`
- Boot / Prisma lines are still `info. …` strings
- systemd captures stdout/stderr into the journal

GitHub issues sync is already in the worker ingest path
(`github.sync.issue`); the same log contract covers it.

---

## 3. Locks

1. **Grafana Cloud Free.** Logs go to the stack’s Loki. Free tier (checked
   2026-12-22): **50 GB**/month ingest, **14-day** retention, **3** active
   Grafana users. Query with LogQL in Explore.
2. **Vercel Hobby.** Log drains require Pro or Enterprise. Alice ships API
   logs by **Loki HTTP push from the function**, after writing the same line
   to stdout.
3. **Stdout remains the source of truth.** Local `pnpm turbo run dev`, Vercel
   Runtime Logs, and `journalctl` keep working if Loki is down. Push failure
   never fails the HTTP request.
4. **`apps/api` never talks to Redis for logging.** Same rule as job enqueue:
   Vercel stays a short-lived HTTP process. The logger POSTs to
   `{LOKI_URL}/loki/api/v1/push` and **flushes before the invocation ends**.
5. **Worker logs leave the VM through Grafana Alloy**, reading journald for
   unit `alice-worker.service` only (`loki.source.journal`). The Node process
   does not need a Grafana SDK.
6. **Low-cardinality Loki labels only:** `service` (`api` \| `worker` \| later
   `web`), `env` (`production` \| `preview`). Put `deliveryId`, `requestId`,
   `jobId`, and `msg` in the JSON log line and query with `| json`.
7. **Secrets never leave the process.** Redact tokens, webhook secrets,
   `Authorization`, `DATABASE_URL`, private keys, and full GitHub payloads.
   Log identifiers (`deliveryId`, `installationId`, repo owner/name, HTTP
   status) only. Loki credentials are never logged.
8. **Supabase Logs Ingest stays separate.** Database platform logs are already
   quota-managed in [SUPABASE_LOG_INGEST.md](../guides/SUPABASE_LOG_INGEST.md).
9. **Phase 1 worker can ship existing stdout.** Phase 1 API needs a thin
   Loki push helper, because Hobby cannot drain Vercel stdout. Full
   structured JSON across every `console.*` call still lands in Phase 2.

---

## 4. Why Grafana Cloud Free

Chosen 2026-12-22. Alternatives considered the same day:

|                    | Grafana Cloud Free (locked)  | Axiom Personal  | Better Stack Free |
| ------------------ | ---------------------------- | --------------- | ----------------- |
| Cost to start      | $0, no card                  | $0, no card     | $0                |
| Log allowance      | **50 GB**/mo                 | 25 GB storage   | **3 GB**/mo       |
| Retention          | **14 days**                  | 30 days         | **3 days**        |
| Seats              | **3 active users**           | 1 user          | Small team OK     |
| API ingest (Hobby) | Loki push + Basic auth       | JSON ingest API | HTTP source       |
| OCI worker         | Alloy journald               | Vector          | Vector            |
| Query              | LogQL                        | APL             | SQL / live tail   |
| Later metrics      | Same free stack (Prometheus) | Paid            | Same product      |

Grafana fits Alice because up to three people can search logs on the free
plan, and metrics can land in the same stack later. The trade-off is
**14-day** retention: incidents older than two weeks need Vercel/journal
copies or a paid Grafana plan.

Auth for Loki write: HTTP Basic. Username is the numeric **Loki instance
ID**. Password is a Cloud Access Policy token with **`logs:write`**. Query
tokens use `logs:read` and stay in Grafana, not in app env.

Copy `LOKI_URL` from the stack’s Loki Details page (do not guess the
hostname).

---

## 5. Target architecture

```mermaid
flowchart LR
  github[GitHub_App]
  api[apps_api_Vercel_Hobby]
  worker[apps_worker_OCI]
  journal[journald]
  alloy[Grafana_Alloy]
  loki[Grafana_Cloud_Loki]

  github -->|webhook| api
  api -->|HTTP_enqueue| worker
  api -->|stdout| vercelLogs[Vercel_Runtime_Logs]
  api -->|Loki_push_flush| loki
  worker -->|stdout| journal
  journal --> alloy
  alloy -->|loki.write| loki
```

Phase 1 shipping:

| Source                            | Path                                                                                          | Code change                      |
| --------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------- |
| API `console.*` + request outcome | stdout (Vercel, ~1h) **and** batched Loki push with flush before the function freezes         | Thin ingest helper in `apps/api` |
| Worker JSON + `info.` lines       | Alloy `loki.source.journal`, match `_SYSTEMD_UNIT=alice-worker.service`, parse JSON `MESSAGE` | None on the Node app             |
| Alloy health                      | Same Loki stack, `service=collector`                                                          | Host config only                 |

Phase 2 adds `@repo/logger` (pino) in `packages/logger` so api and worker
share `service`, `level`, `msg`, `requestId`, `deliveryId`. The API transport
keeps stdout + Loki push. Worker JSON becomes the logger output instead of
hand-rolled `JSON.stringify`. Alloy continues to ship journald.

`packages/http-kit` stays HTTP/bootstrap helpers. Logging is its own package
so `apps/web` can adopt it later without pulling Express.

### API ingest rules (Hobby)

Env (sync chain per DevOps rule; empty token → stdout only for local and CI):

| App key      | Role                                   |
| ------------ | -------------------------------------- |
| `LOKI_URL`   | Cloud Loki base URL from stack Details |
| `LOKI_USER`  | Numeric Loki instance ID               |
| `LOKI_TOKEN` | Access policy token, `logs:write`      |
| `LOG_ENV`    | Label value: `production` or `preview` |

Push rules:

- Buffer lines for the current invocation; one POST per request (or per
  flush), not one POST per `console.log`.
- Body: Loki JSON push (`Content-Type: application/json`). Streams labeled
  `{service="api", env="production"}`. Each value is
  `[timestamp_ns_string, log_line]`. Timestamp **must be a string**.
- Auth: `Authorization: Basic base64(LOKI_USER:LOKI_TOKEN)`.
- Timeout the push (for example 1–2s). On failure, keep stdout and continue
  the response.
- Use `waitUntil` when the Vercel runtime exposes it; always flush before
  the handler returns so a freeze does not drop the batch.
- Do not ingest Vercel platform request logs (those stay in Runtime Logs).
  Ingest **application** lines the API itself emits.

Example push (no real credentials):

```bash
curl -sS -X POST "$LOKI_URL/loki/api/v1/push" \
  -u "$LOKI_USER:$LOKI_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"streams":[{"stream":{"service":"api","env":"production"},"values":[['"$TS_NS"',"{\"msg\":\"github.webhook.accepted\",\"deliveryId\":\"…\"}"]]}]}'
```

---

## 6. Log contract (Phase 2)

Every structured line is one JSON object:

```json
{
  "level": "info",
  "service": "worker",
  "msg": "github.sync.pull_request.linked",
  "deliveryId": "45145a96-ad36-467e-8862-4794738b6d2e",
  "event": "pull_request",
  "installationId": 123456,
  "repo": "owner/name",
  "projectKey": "THIS",
  "workItemId": "…",
  "requestId": null
}
```

Required fields: `level`, `service`, `msg`.  
Correlation fields when known: `requestId`, `deliveryId`, `jobId`, `userId`
(id only). `service` is duplicated as a Loki label for cheap stream
selection; the JSON field remains for `| json` queries.

API request middleware (Phase 2):

- Prefer incoming `x-request-id`; else `x-vercel-id`; else a new UUID
- Echo `x-request-id` on the response
- Pass `requestId` into the worker enqueue body later if we need a join
  beyond `deliveryId` (optional; `deliveryId` already covers GitHub)

Keep existing worker `msg` values (`github.webhook.ingest`,
`github.sync.*.linked` / `.skip`, `job.failed`). They are already the
runbook vocabulary.

Suggested LogQL (Explore):

| Question                | Query                                                   |
| ----------------------- | ------------------------------------------------------- |
| Worker handled delivery | `{service="worker"} \| json \| deliveryId="<id>"`       |
| Sync skipped            | `{service="worker"} \| json \| msg=~".+\\.skip"`        |
| Job crashed             | `{service="worker"} \| json \| msg="job.failed"`        |
| API errors              | `{service="api"} \| json \| level="error"`              |
| Webhook path            | `{service=~"api\|worker"} \| json \| deliveryId="<id>"` |

---

## 7. Redaction

Drop or hash before stdout and before Loki push:

| Never log                                             | OK to log                                    |
| ----------------------------------------------------- | -------------------------------------------- |
| `Authorization`, cookies, JWTs                        | `userId`                                     |
| `GITHUB_APP_WEBHOOK_SECRET`, `WORKER_ENQUEUE_SECRET`  | Whether the secret is set (boolean)          |
| `GITHUB_APP_PRIVATE_KEY`, integration encryption keys | `installationId`                             |
| `LOKI_TOKEN` and other Grafana credentials            | `LOKI_URL` host, `LOKI_USER` id              |
| Full webhook JSON (`payload`)                         | `deliveryId`, `event`, `action`, repo        |
| `DATABASE_URL`, Redis URL with password               | Host name only, as today (`prisma target …`) |
| Email bodies, attachment bytes                        | Template name / outbox id                    |

Alloy remap on the VM is a second net: drop fields named like `password`,
`secret`, `token`, `authorization` if they appear.

---

## 8. Phased delivery

### Phase 0 — Grafana Cloud stack

- Create a Grafana Cloud Free stack.
- From Loki Details: copy URL and instance ID (`LOKI_USER`).
- Create a write token (`logs:write`) for api + Alloy. Create a separate
  read token only if something besides the Grafana UI will query Loki.
- Store API credentials in Vercel project env (`API_LOKI_*` via the usual
  secret sync). Store Alloy credentials in `/etc/alice/alloy.env` on the VM,
  mode `600`, not in Git.

Done when: the curl push in §5 is searchable in Explore.

### Phase 1 — Ship logs (api + worker)

**API (Hobby)**

- Add a small Loki push helper used by the Express error handler and GitHub
  webhook path first (highest ops value), still writing stdout.
- Set `LOKI_URL`, `LOKI_USER`, `LOKI_TOKEN`, `LOG_ENV` on the `alice-api`
  Vercel project; redeploy.
- Leave remaining `console.*` call sites for Phase 2.

**Worker**

- Install Grafana Alloy on the OCI host (Oracle Linux / RHEL family).
- Add the `alloy` user to `adm` and `systemd-journal`.
- Config: `loki.source.journal` with
  `matches = "_SYSTEMD_UNIT=alice-worker.service"`, labels
  `service=worker` and `env=production`, `loki.write` to Cloud Loki.
- Token from `/etc/alice/alloy.env`.
- Enable `alloy.service`; document start/stop next to `alice-worker` in the
  runbook.

Done when: a GitHub `ping` shows **both** the API accept line and
`github.webhook.ingest` for the same `deliveryId` in Explore.

### Phase 2 — Shared structured logger

- Add `packages/logger` (pino, JSON stdout, redaction list, API Loki
  transport).
- Adopt in `apps/api` and `apps/worker` (boot, error handler, GitHub, jobs).
- API request-id middleware.
- `LOG_LEVEL` plus Loki keys in `sample.env` / `env.ts` / `turbo.json` /
  `deploy.yml` per the DevOps env-sync rule. Worker Node still does not need
  the Loki token; Alloy holds it.

Done when: the LogQL queries in §6 work without grepping unstructured
strings.

### Phase 3 — Web + alerts

- Same Loki push helper for `apps/web` **server** logs (RSC / route
  handlers), label `service=web`. Browser console stays out of scope. Hobby
  still has no drain.
- One Grafana alert: worker `job.failed` rate, or API 5xx spike, to email.

### Out of scope

- OpenTelemetry traces, RUM, session replay
- Shipping Supabase / Postgres logs into Loki
- Replacing `journalctl` on the VM
- Client-side browser log upload
- Upgrading Vercel solely to unlock drains
- Prometheus metrics (same Grafana stack later, separate plan)

---

## 9. Ops notes

- Alloy needs membership in `systemd-journal` (and `adm` per Grafana docs)
  and outbound HTTPS to the Loki URL. Keep Redis `6379` and worker `5001`
  closed as today.
- If Loki is down, Alloy buffers; the worker keeps serving. The API keeps
  serving and still writes Vercel Runtime Logs.
- Free-tier caps: 50 GB logs/month, 14-day retention, 3 active users. Skip
  noisy health checks in the API push helper.
- Rotate write tokens like other secrets (`gh-secrets-push.sh` /
  `vercel-env-sync.sh` for api; Alloy env file on the VM).
- After Phase 1 ships, extend
  [WORKER_HOST_RUNBOOK.md](../guides/WORKER_HOST_RUNBOOK.md) with Alloy
  install, unit match, and “logs missing in Grafana → `systemctl status alloy`”.

---

## 10. Implementation checklist (when approved)

- [x] Vercel plan confirmed: Hobby (non-Pro)
- [x] Provider confirmed: Grafana Cloud Free
- [ ] Phase 0 stack, Loki URL, instance ID, `logs:write` token
- [ ] Phase 1 API Loki push helper + Vercel env
- [ ] Phase 1 Alloy on OCI, `alice-worker` only
- [ ] End-to-end `ping` visible by `deliveryId`
- [ ] Phase 2 `packages/logger` + api/worker adoption
- [ ] Runbook + this doc marked Living / as-built
- [ ] Phase 3 web + one alert

No user-guide change: this is operator-only.
