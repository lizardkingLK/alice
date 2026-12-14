# Hosted notification email rollout

GI-656 uses an expand-first rollout. Provider validation is complete except
for confirming the single-delivery count for the idempotency retry. Hosted
delivery remains disabled pending the controlled deployment and
application-level test below.

## Delivery contracts

- Payloads without `_delivery` are historical records. They use the current
  `FRONTEND_URL` and `TRANSACTIONAL_EMAIL_FROM` when processed.
- Payloads with `_delivery.version = 1` are immutable delivery contracts. The
  stored recipient, sender, frontend URL, profile, provider request fields and
  idempotency key must be reused on every retry.
- Payloads with `_delivery.version = 2` use `resend_hosted_v2`. Their stored
  alias, raw and HTML variables, sender, frontend URL, and idempotency key are
  immutable and must be reused without reconstruction on every retry.
- `legacy_html_v1` and `resend_hosted_v1` are rendering contracts. Do not
  change their meaning or alter a published hosted template incompatibly.
  Introduce a new profile/alias for an incompatible rendering change.
- While any metadata-free rows are pending, processing, or retrying, do not
  change `FRONTEND_URL` or `TRANSACTIONAL_EMAIL_FROM`. Those records do not
  contain snapshots of those settings.

## Required deployment configuration

GitHub-to-Vercel synchronization requires both rollout secrets to be present
and exactly `true` or `false`; empty values fail before any environment value
is changed:

- `API_NOTIFICATION_EMAIL_DELIVERY_METADATA_WRITES_ENABLED`
- `API_RESEND_HOSTED_NOTIFICATION_TEMPLATES_ENABLED`

The runtime names omit the `API_` prefix. Hosted delivery cannot be enabled
unless metadata writes are enabled. `TRANSACTIONAL_EMAIL_FROM` must be a valid
email address, optionally with a display name, before metadata writes are
enabled. If it becomes invalid or unavailable, notification events remain
reconcilable and no unusable metadata-backed row is inserted.

## Confirmed provider evidence

On December 10, 2026, the `work-item-reassignment-v2` proof of concept
confirmed the raw subject/custom plain-text and escaped `*_HTML` separation.
It preserved Unicode, angle brackets including `List<T>`, quotes, ampersands,
inert markup, and the decoded action URL. Omitting `WORK_ITEM_TITLE_HTML` was
rejected with HTTP 422.

On December 14, 2026, all four V2 aliases were published and manually
validated:

- `work-item-assignment-v2`, `work-item-reassignment-v2`, and
  `work-item-status-change-v2` passed HTML, raw subject, custom plain text,
  Unicode, angle-bracket, inert-markup, and action-URL checks.
- `weekly-project-report-v2` passed visual and decoded MIME verification at
  `0%`, `75%`, and `100%` progress.
- Every required provider variable contract matched the backend contract.
- An assignment retry with the same idempotency key returned the same provider
  email ID. The provider delivery-count confirmation is still pending, so one
  logical delivery is not yet verified.

Phase 7.1 adds the immutable `resend_hosted_v2` reader/writer contract and the
four versioned aliases. V2 stores the resolved alias and variables at enqueue
time so retries do not rebuild or drift. Existing legacy and
`resend_hosted_v1` rows retain their original readers and contracts.

## Rollout

1. Compatibility release: set both rollout flags to `false`, deploy the Phase
   7.1-or-newer V2-capable reader to every API instance and worker, and leave
   hosted delivery disabled. It continues writing the historical payload shape,
   so older strict readers can coexist during this step only.
2. Confirm every API instance and worker is V2-capable and wait for every older
   instance, worker, and lease to drain. Verify sender and frontend
   configuration, then deploy the writer release with metadata writes `true`
   and hosted templates `false`.
3. Run reconciliation after correcting any sender configuration problem. It
   creates the missing row from the immutable notification event; upsert
   `update: {}` preserves any delivery contract that won a concurrent insert.
4. Only after the pending provider delivery-count confirmation and controlled
   application test are complete may an approved later rollout set both flags
   to `true` and enable V2 hosted delivery. Reconfirm that no pre-V2 API
   instance, worker, or lease remains before this creates the first V2 row;
   mixed incompatible workers are prohibited during V2 activation.

Before any V2 row exists, the safe minimum rollback target after step 2 remains
the Phase 4.1 compatibility reader. Once any V2 row exists, the rollback floor
is Phase 7.1-or-newer: a pre-V2 reader cannot parse the persisted V2 request and
must never be allowed to claim it.

To roll back after V2 rows exist, first stop outbox processing on every active
instance and wait for leases to drain, then set the hosted flag to `false`.
Deploy only Phase 7.1-or-newer readers and restart processing after confirming
all active instances remain V2-capable. Stopping processing alone does not make
it safe to restart pre-V2 workers: they could claim retained V2 rows when
processing resumes. A rollback below Phase 7.1 requires an explicit disposition
that makes every V2 row unclaimable before any pre-V2 worker starts. Existing V2
rows must not be converted to V1 or legacy HTML.

## Provider compatibility finding

Controlled dashboard tests established that ordinary comparison characters,
Unicode, quotes, and ampersands render correctly in the tested cases. They
also established the unresolved compatibility problem: raw generic syntax
such as `List<T>` loses its type notation in HTML, and HTML-like values are
interpreted as markup. Pre-escaping a value protects the HTML body, but reusing
that value in the subject exposes HTML entities. Resend's automatically
generated plain-text part also retains those entities. A distinct raw subject
value fixes the subject, and the tested `ACTION_URL` values remained correct in
HTML `href` attributes.

Consequently, the current V1 mapper's angle-bracket rejection remains required
markup protection. The `resend_hosted_v1` profile and its four aliases must not
be changed in place. V2 resolves the finding through a new immutable profile
and aliases rather than changing V1 semantics.

## Remaining controlled rollout checklist

- [ ] Confirm the provider recorded one delivery for the assignment retry that
      returned the same email ID. Do not repeat the send solely for this check.
- [ ] Confirm the deployed GitHub secrets for both rollout flags are explicitly
      `false`; repository defaults cannot prove the external secret values.
- [ ] Deploy the V2-compatible reader with both flags `false`.
- [ ] Confirm every API instance and worker is V2-compatible, then drain all
      older instances, workers, and leases.
- [ ] Verify `FRONTEND_URL` and `TRANSACTIONAL_EMAIL_FROM`, then deploy metadata
      writes `true` while hosted templates remain `false`.
- [ ] Reconcile eligible immutable events and verify no existing legacy or V1
      row changed profile, request, sender, URL, or idempotency key.
- [ ] In an approved non-production application test, create one event per V2
      template and verify the stored V2 contract, provider request, delivered
      subject, HTML, custom plain text, CTA, and weekly progress.
- [ ] Retry one application-created row and verify the persisted provider
      request and idempotency key are reused and only one logical email is
      delivered.
- [ ] Review outbox failures, permanent payload errors, duplicate deliveries,
      and reconciliation results before requesting production activation.
- [ ] Obtain explicit activation approval before enabling hosted templates.

## Current decisions

- **Implementation: GO.** The V2 contract is additive and remains dormant
  while both flags are disabled.
- **Compatibility deployment: GO.** Deploy only with both rollout flags
  explicitly `false`, following the expand-first sequence and worker-drain and
  rollback restrictions above.
- **Activation: NO-GO.** Provider single-delivery count confirmation and the
  controlled application-level compatibility/retry test remain blockers.

References: [Resend Templates](https://resend.com/blog/introducing-templates)
and [Get Template API](https://resend.com/docs/api-reference/templates/get-template).
