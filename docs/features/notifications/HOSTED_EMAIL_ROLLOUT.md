# Hosted notification email rollout

GI-656 uses an expand-first rollout. Hosted delivery remains disabled until
the provider escaping validation below has passed.

## Delivery contracts

- Payloads without `_delivery` are historical records. They use the current
  `FRONTEND_URL` and `TRANSACTIONAL_EMAIL_FROM` when processed.
- Payloads with `_delivery.version = 1` are immutable delivery contracts. The
  stored recipient, sender, frontend URL, profile, provider request fields and
  idempotency key must be reused on every retry.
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

## Rollout

1. Compatibility release: set both rollout flags to `false`, deploy this
   compatibility reader, and leave hosted delivery disabled. It continues
   writing the historical payload shape, so older strict readers can coexist.
2. Confirm every API instance is running the compatibility release and wait
   for all older instances and leases to drain. Verify sender and frontend
   configuration, then deploy the writer release with metadata writes `true`
   and hosted templates `false`.
3. Run reconciliation after correcting any sender configuration problem. It
   creates the missing row from the immutable notification event; upsert
   `update: {}` preserves any delivery contract that won a concurrent insert.
4. Only after the provider validation blocker is cleared, an approved later
   rollout may set both flags to `true` and enable hosted delivery.

The safe minimum rollback target after step 2 is this Phase 4.1 compatibility
reader. Never roll back to a pre-Phase 4.1 strict reader after any `_delivery`
payload has been written.

To roll back the writer release, set metadata writes back to `false` and deploy
only Phase 4.1-or-newer code. Existing versioned rows retain their profiles;
new rows return to the historical shape. To stop a hosted rollout, first set
`EMAIL_OUTBOX_PROCESSING_ENABLED=false`, then set the hosted flag to `false`.
Existing hosted rows must not be converted to legacy HTML. Resume processing
only with a compatible reader/provider path or after an explicit disposition
for those rows.

## Resend escaping validation blocker

Resend documents string/number variables and their use in subject and body,
but its public documentation does not define context-specific escaping for
subject text, HTML text nodes, plain text, or HTML attributes. Mock transport
tests prove only that Alice sends values unchanged; they cannot establish the
provider's rendered output. Keep the angle-bracket rejection in place.

Use a dedicated non-production template and approved test inbox for a later
controlled provider test. Do not use production aliases. For every case,
capture the API request, Resend's stored/rendered source, delivered subject,
HTML part, plain-text part, and link target:

| Case                 | Value / placement                                                            |
| -------------------- | ---------------------------------------------------------------------------- |
| Literal less-than    | `Latency p95 < 200ms` in subject, HTML text and text part                    |
| Literal greater-than | `Node 20 > Node 18` in the same locations                                    |
| Generic syntax       | `Use List<T>` in the same locations                                          |
| Ampersand and quotes | `R&D says "ship" & 'verify'` in all text contexts                            |
| Unicode              | Accented Latin, em dash, CJK and emoji in all text contexts                  |
| HTML-like input      | Benign tags and an inert attribute payload in HTML text                      |
| URL attribute        | Query parameters containing `&`, quotes and encoded brackets in `ACTION_URL` |
| Weekly progress      | Numeric `0`, `75`, and `100` followed by template-owned `%`                  |

Pass criteria are: literal subject/text display, exactly-once HTML escaping,
no element or attribute creation from data, an unchanged safe link target, and
exactly one percent sign. If subject and HTML contexts render differently,
introduce separately named subject and HTML-display variables in a new delivery
profile. Otherwise retain one raw display variable. Do not pre-escape values
until the provider behavior is observed because that can double-escape output.

References: [Resend Templates](https://resend.com/blog/introducing-templates)
and [Get Template API](https://resend.com/docs/api-reference/templates/get-template).
