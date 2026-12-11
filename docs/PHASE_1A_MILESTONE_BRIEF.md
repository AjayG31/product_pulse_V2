# Phase 1A — Trust & Data Integrity milestone proposal

**Date:** 11 December 2026  
**Source revision audited:** `31f62545047900396ce4f2969b598b343122a43a`  
**Status:** Proposal only. No application code has been changed. This brief does not constitute milestone approval.  
**Audit context:** [UI/UX audit](UI_UX_AUDIT.md), findings P1-02, P1-03, P1-04.

## Proposed bounded scope

Address provider provenance, server-backed product and feedback pagination/investigation filters, and honest conflict evidence presentation. Preserve provider/taxonomy isolation, LOCAL_HYBRID synthetic-only language, and backend authorization. Render feedback text as text and never place it in a URL. Do not change conflict semantics or derive comparison values from stored payloads.

### Exclusions

- Authentication/session-expiry code or middleware (P1-01 security hold).
- Alerts & Incidents surfaces, lifecycle actions, detection triggers, notifications, Admin settings, or any gated behavior.
- OpenAI execution, backend provenance semantics, taxonomy auto-selection, or provider/taxonomy pooling.
- Conflict API payload expansion or raw payload exposure.
- Specification changes without separate explicit approval.

## Candidate ticket split and readiness

The following are proposed IDs based on the ticket sequence ending at PP-070; no ticket files currently exist for these IDs. They must be created and approved before implementation. P1-03 is blocked independently by the approved UI/API contract mismatch described below.

| Order | Proposed ticket | Scope and acceptance summary | Dependencies / readiness |
|---:|---|---|---|
| 1 | PP-071 — Centralize selected and stored provenance | Replace fixed shell labels with one selected-context provenance presenter; consume response provenance on loaded views; visibly report provider/taxonomy mismatches; keep Local Hybrid synthetic-only context visible; never imply live OpenAI execution. Test provider switches, taxonomy clearing, loaded metadata, mismatch states, and helper copy. | Existing completed UI/data-read work is the technical base. Candidate UI-only scope; needs a formal ticket and fresh readiness check. |
| 2 | PP-072 — Paginate and filter product/feedback investigations | Add server-backed page navigation, totals, and range indicators; reset pages on compatible query/context changes; expose supported investigation filters; synchronize provider/taxonomy context and carry only compatible filters into feedback navigation. | **Blocked:** UI_SPEC v0.5.0 §14 requires feedback reads to be scoped to the selected taxonomy, but API_SPEC v1.6.0 `GET /feedback` and its backend implementation do not accept `taxonomy_version_id` and select the latest provider attempt without a taxonomy restriction. Adding that parameter changes the approved API contract; filtering a page client-side cannot provide correct server totals. Resolve through a separate approved spec/API decision or explicitly revise this milestone scope before starting. |
| 3 | PP-073 — Make conflict review evidence readable | Since current detail responses contain hashes but no safe existing/incoming field values, show an explicit unavailable-comparison state and move hashes into a collapsible “Technical identifiers & hashes” disclosure. Test the state and disclosure; do not change the backend response. | Existing conflict contract provides no comparison data. UI fallback is within the user's requested scope. Requires formal ticket and fresh readiness check. |

These IDs are only proposals; they must not be treated as existing, approved tickets. If PP-072 remains blocked, independent tickets may proceed only if a milestone is explicitly authorized for those tickets alone.

## Governing artifacts and confirmed contracts

- PRD v2.0, dated 9 December 2026.
- UI_SPEC v0.5.0, approved baseline amended through 9 December 2026.
- API_SPEC.yaml v1.6.0.
- AI_SPEC v1.5 and existing backend API schemas/endpoints.
- `docs/UI_UX_AUDIT.md`, P1-02 through P1-04.

### Product list API

`GET /products` requires `taxonomy_version_id` and `classifier_provider`. It accepts `q`, `from_utc`, `to_utc`, `page` (default 1), `page_size` (default 50, max 100), `sort_by` (`product_id`, `name`, `defect_feedback_count`, `return_record_count`), and `sort_order` (`asc`, `desc`). `ProductPage` returns `classifier_provider`, `taxonomy_version_id`, `items`, and `page` with `page`, `page_size`, `total_items`, `total_pages`.

### Feedback list API

`GET /feedback` requires `classifier_provider`. It accepts `q`, `source_type`, `product_id`, `supplier_id`, `batch_id`, `from_utc`, `to_utc`, `category_code`, `logical_defect_id`, `classification_status`, `linkage_status`, `incident_id`, `page` (default 1), `page_size` (default 50, max 100), `sort_by` (`event_time_utc`, `ingested_at`, `source_record_id`), and `sort_order` (`asc`, `desc`). `FeedbackPage` returns `items` and `page` (`page`, `page_size`, `total_items`, `total_pages`). Each item contains source/product/linkage identity and time; an optional classification summary contains status, provider, taxonomy, API path, model/prompt/schema and local-provider provenance, labels, and evidence. There is no `taxonomy_version_id` query parameter. `incident_id` returns an empty result in the current demo because incident-producing workflow is absent; do not activate or expose the incident surface.

### Conflict detail API

Conflict detail returns `conflict_id`, `preview_id`, `row_number`, `conflict_kind`, `existing_feedback_id`, `source_type`, `source_record_id`, `existing_value_hash`, `incoming_value_hash`, `mapping_key`, `state`, resolution note, creation/resolution metadata, and resolver identity. It returns no safe existing/incoming comparison values. The contract explicitly limits detail to identifiers, hashes, and safe reason codes rather than mutable source text.

## Required checks and retained evidence (planned; not run)

| Candidate ticket | Automated checks mapped to acceptance | Evidence to retain |
|---|---|---|
| PP-071 | Vitest/RTL for `App.test.tsx`, `DemoDashboard.test.tsx`, and `DemoExplorer.test.tsx`: selected provider labels, taxonomy reset on engine change, returned metadata rendering, mismatch warnings, no OpenAI-live implication, Local Hybrid synthetic-only copy. Run `npm test -- --run ...` and `npm run build`. | Ticket transcript, commands/results, exact source revision, test and build logs, code-review findings. |
| PP-072 | Vitest/RTL for product and feedback pagination, page boundaries, total match count, range labels, page selector and previous/next behavior, resets on search/provider/taxonomy changes, every supported in-scope filter, chip clear/reset, and compatible navigation. Add backend/API tests only if the separately approved API contract changes. Run focused pytest (`tests/test_demo_read_apis.py`, `tests/test_demo_workflow.py`) plus frontend tests/build. | Ticket transcript, commands/results, source revision, filter-to-query assertions, API test logs, code-review findings. |
| PP-073 | Vitest/RTL in `ConflictReview.test.tsx` for honest unavailable-comparison wording, collapsed/expanded hash disclosure, and no fabricated field rendering. Run focused frontend tests/build; existing `tests/test_conflict_resolution.py` remains a regression check if the milestone runner requires it. | Ticket transcript, commands/results, source revision, UI review, code-review findings. |

All commands/results are future acceptance evidence. No checks were run for this proposal. If visual behavior is an acceptance criterion, record reproducible manual observation separately; PP-066's prior visual acceptance remains pending in `docs/evidence/ui/PP-066-review.md`.

## Hold points and open risks

1. Create and approve the implementation ticket files before authorizing the milestone; recheck each ticket's readiness immediately before starting.
2. Resolve P1-03's taxonomy filtering contract mismatch. Do not edit UI_SPEC or API_SPEC, add the API parameter, or pretend the existing endpoint filters by taxonomy without explicit approval.
3. Continue to honor the separate P1-01 auth/session hold and all gated-surface exclusions.
4. Any newly discovered authorization or security issue stops affected work under AGENTS.md.
