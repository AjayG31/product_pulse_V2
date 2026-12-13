# Phase 1A trust and data integrity audit

On 11 December 2026, at ProductPulse revision `31f62545047900396ce4f2969b598b343122a43a`, a read-only audit of UI/UX findings P1-02, P1-03, and P1-04 confirmed the contracts summarized below. No application code or approved specification was changed. No authentication/session-expiry logic was intentionally inspected. The task handoff remains subject to the separate P1-01 security hold. [Audit report](../UI_UX_AUDIT.md) · [Phase 1A milestone proposal](../PHASE_1A_MILESTONE_BRIEF.md)

## Provider provenance — P1-02

On 11 December 2026, the shell in `frontend/src/App.tsx` still contained fixed Local Classification labels independent of the selected engine. The existing selected context contains `classifier_provider` and `taxonomy_version_id`. The product response echoes both; dashboard summary returns them in `applied_filters`; feedback classification summaries return `classifier_provider`, `taxonomy_version_id`, `api_path`, model and local-provider provenance fields. Product feedback details already compare returned provider and taxonomy against the selected context, but no common shell presenter or page-level mismatch behavior was found. These observations are at revision `31f62545047900396ce4f2969b598b343122a43a`.

The relevant approved baselines on that date were UI_SPEC v0.5.0 and AI_SPEC v1.5. UI_SPEC §14 requires provider/taxonomy isolation and LOCAL_HYBRID's synthetic-only boundary. A presentation-only change can consume existing provenance fields; it must not imply active OpenAI execution.

## Product and feedback pagination — P1-03

On 11 December 2026, `GET /products` required `taxonomy_version_id` and `classifier_provider`; it accepted `q`, `from_utc`, `to_utc`, `page` (default 1), `page_size` (default 50, maximum 100), `sort_by` (`product_id`, `name`, `defect_feedback_count`, `return_record_count`), and `sort_order` (`asc`, `desc`). `ProductPage` returned `classifier_provider`, `taxonomy_version_id`, `items`, and page metadata (`page`, `page_size`, `total_items`, `total_pages`).

On that date, `GET /feedback` required `classifier_provider` and accepted `q`, `source_type`, `product_id`, `supplier_id`, `batch_id`, `from_utc`, `to_utc`, `category_code`, `logical_defect_id`, `classification_status`, `linkage_status`, `incident_id`, `page`, `page_size` (maximum 100), `sort_by` (`event_time_utc`, `ingested_at`, `source_record_id`), and `sort_order`. `FeedbackPage` returned `items` and the same page metadata. Each classification summary included its provider and taxonomy version plus engine-specific provenance.

The P1-03 contract hold is that UI_SPEC v0.5.0 §14 says feedback pages query and display only the selected provider and taxonomy version, while API_SPEC v1.6.0 and the implementation of `GET /feedback` have no `taxonomy_version_id` parameter. The query selects the latest attempt per record for a provider without restricting taxonomy version. A server-side taxonomy filter would require a separately approved API/specification change; the existing API must not be silently expanded or presented as applying a taxonomy filter it does not support. `incident_id` is an API parameter but currently returns no rows because this demo has no incident-producing workflow; the gated incident surface remains out of scope.

## Conflict comparison — P1-04

On 11 December 2026, the conflict detail schema contained conflict/preview/row identifiers, kind, existing feedback ID, source type and record ID, `existing_value_hash`, `incoming_value_hash`, mapping key, state, resolution note, timestamps, and resolver metadata. It did not contain existing/incoming comparison fields. API_SPEC v1.6.0 describes conflict detail as identifiers, hashes, and safe reason codes, not mutable source text. The safe UI behavior is therefore to explain that readable field-level comparison data is unavailable and place existing hashes in a collapsible technical disclosure; no payload-derived diff may be constructed.

The existing PP-048 conflict UI ticket is Done and does not authorize this follow-up. No Phase 1A tickets existed at the audited revision; the repository ticket sequence ended at PP-070. See the milestone proposal for candidate tickets and the approval/readiness holds. [Ticket PP-048](../../tickets/PP-048.md)

## P1-03 disposition — 12 December 2026

On 12 December 2026, the Product Owner approved server-side taxonomy scoping for Feedback Explorer. The Product Owner separately authorized API_SPEC v1.6.1 and UI_SPEC v0.5.1 amendments: `GET /feedback` and `GET /feedback/{feedback_id}` require the exact selected provider and taxonomy, classification data comes only from an attempt matching both, no other taxonomy is used as fallback, and source records without a matching attempt remain visible as unclassified. See [Decision Register P1-03](../DECISION_REGISTER.md#12-december-2026-product-owner-disposition) and [PP-083](../../tickets/PP-083.md).

This supersedes the P1-03 blocker recorded in the 11 December audit. It does not authorize work outside the approved Phase 3 milestone, add feedback text or search text to URLs, or change provider/taxonomy processing. The P1-02 and P1-04 audit findings remain as recorded.
