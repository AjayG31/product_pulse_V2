# Phase 3: storytelling, charts, and explorer

**Date:** 12 December 2026  
**Source revision:** `cfaf8f23b748e9b8a1b2e64004757bb799155de1`  
**Current state (12 December 2026):** PP-077–083 are Done with evidence. P1-03 is resolved and its API/UI amendments are approved. PP-083's frontend/backend checks and narrow authenticated review pass; the user confirmed desktop review is complete. The Phase 4 visual-review hold remains separate.

**Superseding update, 13 December 2026:** The Product Owner approved the Phase 3 visual review and separately authorized Phase 4. PP-084–087 are complete; outcomes and QA evidence are recorded in [Phase 4 Admin workbench and QA acceptance](phase-4-admin-workbench-qa.md).

## Completed Phase 3 work

- **PP-078 — Overview readiness and context rail:** Done. Compact context/readiness states and the data-window disclosure are recorded in [PP-078 evidence](../evidence/ui-modernization/PP-078.txt).
- **PP-079 — bounded interactive chart cards:** Done. Chart and table modes, keyboard detail, exact API values, and supported product drilldown are recorded in [PP-079 evidence](../evidence/ui-modernization/PP-079.txt).
- **PP-080 — three-act Overview:** Done. The readiness rail, grouped signal strip, bounded two-column chart workbench, and 1440×900 / 390×844 browser observations are recorded in [PP-080 evidence](../evidence/ui-modernization/PP-080.txt).

## PP-081 implementation and acceptance record

The Product Intelligence source now has a desktop master-detail split, independently scrollable bounded panes, explicit selected-row state, returned API counts, supplier/batch identity and linked counts, and a narrow detail view with Back. RTL verifies Enter selection, selection retention, focus return, empty states, API scoping, and informational-only associations.

Automated checks passed: focused explorer tests (5), full suite (121), production build, and `git diff --check`. On 12 December, the Product Owner reported Pass for the requested 1440×900 desktop split, 390×844 keyboard Back and focus behavior, 200% zoom or 720×450 equivalent, and provider/taxonomy/count/association details. This closes PP-081's manual gate; see [PP-081 evidence](../evidence/ui-modernization/PP-081.txt).

## PP-082 URL routing and focus

PP-082 is Done. Overview and Product Intelligence restore safe view, provider, taxonomy, supported filters, Product pagination/sort, dates, and `productId`. Serialization is endpoint-specific; product search `q`, `feedbackId`, feedback text, unknown values, and Feedback view state are omitted. Browser history restores direct Product loads, refresh state, Back, and Forward. Route changes focus the destination `h1` with a visible focus outline.

Verification passed: route-focused RTL (23 tests), the full suite (125 tests across 11 files), production build, and `git diff --check`. The mapped accessibility assertions run through RTL; this repo has no standalone axe command. See [PP-082 evidence](../evidence/ui-modernization/PP-082.txt).

## PP-083 completion and disposition

- **PP-083 — Feedback Explorer and feedback-targeting routes:** Done. Server-side provider/taxonomy scope, frontend navigation and filters, narrow responsive detail, backend/API tests, and authenticated browser review evidence are recorded in [PP-083 evidence](../evidence/ui-modernization/PP-083.txt). The user confirmed desktop review complete. The later Phase 3 visual review approval and Phase 4 completion are recorded in [Phase 4 QA](phase-4-admin-workbench-qa.md).
- PP-081's pre-existing Product Intelligence “Investigate feedback” limitation was resolved in PP-083 under the approved P1-03 disposition.

## Phase 3 visual review checklist — completed 13 December 2026

The Product Owner approved the review on 13 December. The checklist below records the requested review scope; Phase 4's detailed results are in [Phase 4 QA](phase-4-admin-workbench-qa.md).

1. At 1440×900, check Overview Act 1 rail, grouped KPI strip, bounded two-column charts, and no page-level horizontal overflow.
2. Use keyboard focus on chart controls and data points/rows. Check mode toggles, tooltip visibility/content, integer axes, timestamps, and exact API count values.
3. On Product Intelligence, check the selected-row marker, desktop split and internal scrolling. At 390×844, use Enter to open a product, Back to the list, and confirm selection and focus return. At 720×450 (200% zoom equivalent), check usable controls and no horizontal overflow.
4. Review PP-082 direct route load, refresh, Back/Forward, provider/taxonomy, pagination, safe filters, and destination-heading focus. Confirm customer feedback text and `q` never appear in the URL.
5. Confirm P1-03's recorded Product Owner disposition and server-side provider/taxonomy scoping; this was completed with PP-083 before the 13 December visual review approval.

## Tooling friction

The local browser tab and preview service can outlive one another; this review began with a loaded tab but no listening web/API processes. Ports 5173 and 8000 also had no listeners during PP-082 verification. The documented demo path was outside the accessible local profile. A small, read-only startup health check that verifies the approved existing data directory and confirms ports 8000/5173 before opening the browser would make later visual reviews more reproducible. No new launcher or data setup was added in this milestone.

## P1-03 disposition and PP-083 start — 12 December 2026

On 12 December 2026, the Product Owner approved server-side provider/taxonomy scoping for feedback list and detail reads and separately authorized the API/UI contract amendments. API_SPEC v1.6.1 and UI_SPEC v0.5.1 require exact `classifier_provider` and `taxonomy_version_id` values, forbid taxonomy fallback, and keep source records without a matching attempt visible as unclassified. The full disposition is in [Decision Register P1-03](../DECISION_REGISTER.md#12-december-2026-product-owner-disposition); the accepted contract is recorded in [PP-083](../../tickets/PP-083.md).

The existing Phase 3 authorization covers PP-083. PP-079–PP-082 and PP-077 passed with retained evidence, so PP-083 was rechecked as Implementation Ready and entered In Progress on 12 December. The Product Owner's visual review remained a hard stop before Phase 4 at that time; the 13 December disposition above supersedes that hold.
