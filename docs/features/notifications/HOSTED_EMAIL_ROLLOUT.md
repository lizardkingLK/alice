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

## Direct-provider smoke-test result

A manual direct Resend API smoke test successfully delivered all four existing
published aliases using the current backend-equivalent variable contracts:

- `work-item-assignment`
- `work-item-reassignment`
- `work-item-status-change`
- `weekly-project-report`

The delivered messages used the new Alice HTML designs and visibly substituted
ordinary string variables. The weekly report rendered completed-this-week,
created, and overdue counts of `3`, `5`, and `2`, respectively. Its progress
percentage and progress bar also rendered correctly at `75%`.

This confirms basic direct-provider delivery and ordinary substitution only. It
does not yet confirm every delivered subject and variable, special-character
escaping, custom plain-text output, URL attribute safety, provider-level
idempotency, percentage boundaries at `0%` and `100%`, or application-level
hosted delivery after deployment. Both rollout flags remain disabled.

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

Controlled dashboard tests established that ordinary comparison characters,
Unicode, quotes, and ampersands render correctly in the tested cases. They
also established the unresolved compatibility problem: raw generic syntax
such as `List<T>` loses its type notation in HTML, and HTML-like values are
interpreted as markup. Pre-escaping a value protects the HTML body, but reusing
that value in the subject exposes HTML entities. Resend's automatically
generated plain-text part also retains those entities. A distinct raw subject
value fixes the subject, and the tested `ACTION_URL` values remained correct in
HTML `href` attributes.

Consequently, the current mapper's angle-bracket rejection remains required
markup protection, and hosted delivery remains disabled. The current
`resend_hosted_v1` profile and published aliases must not be changed in place.

### Minimum remaining validation

Do not recreate, clone, or republish the four existing templates. Complete only
the following targeted checks in separately approved follow-up work:

1. For each existing alias, capture the API request and delivered message and
   compare the complete subject, every ordinary variable, and the CTA target
   with its backend contract.
2. Use one dedicated non-production validation template with an explicit
   subject, HTML body, and custom plain-text body, plus an approved test inbox,
   for the unsafe or ambiguous special-character cases below. Reuse a suitable
   validation template if one already exists; create one only if necessary. Do
   not send these cases through the published aliases.
3. In that validation template, verify special-character escaping, custom
   plain-text substitution, URL attribute safety, and numeric progress at `0`,
   `75`, and `100`.
4. Repeat an identical provider request with the same idempotency key and
   require one logical delivery.
5. After the compatibility deployment and only after the provider checks pass,
   run an approved application-level hosted-delivery test before production
   activation. This step does not authorize changing either rollout flag now.

The controlled validation must capture the API request, stored template,
delivered subject, HTML part, plain-text part, and link target for every case:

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

Pass criteria are: raw normalized values in subject and custom plain text,
exactly-once escaping of HTML text values, separately validated and escaped URL
attributes, no element or attribute creation from data, an unchanged safe link
target, and exactly one percent sign for numeric progress values. Repeat an
identical send with the same idempotency key and require one logical delivery.
If these criteria pass, introduce context-specific variables only through a new
immutable delivery profile and new aliases; do not republish the v1 aliases
incompatibly. Prevent double escaping and preserve the stored delivery profile,
provider request, idempotency key, and retry behavior.

## Current decisions

- **Compatibility deployment: GO.** Deploy only with both rollout flags set to
  `false`, following the expand-first sequence and rollback restrictions above.
- **Hosted activation: NO-GO.** Basic provider delivery passed, but the remaining
  provider-safety and application-level checks are activation blockers.

References: [Resend Templates](https://resend.com/blog/introducing-templates)
and [Get Template API](https://resend.com/docs/api-reference/templates/get-template).
