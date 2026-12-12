# Phase 3: storytelling, charts, and explorer

**Date:** 12 December 2026  
**Source revision:** `cfaf8f23b748e9b8a1b2e64004757bb799155de1`  
**Current state:** PP-077–082 are Done with evidence. PP-083 remains blocked by P1-03. Stop here for the Product Owner's visual review before Phase 4. The full Phase 3 scope remains contract-gated until PP-083 can proceed.

## Completed Phase 3 work

- **PP-078 — Overview readiness and context rail:** Done. Compact context/readiness states and the data-window disclosure are recorded in [PP-078 evidence](../evidence/ui-modernization/PP-078.txt).
- **PP-079 — bounded interactive chart cards:** Done. Chart and table modes, keyboard detail, exact API values, and supported product drilldown are recorded in [PP-079 evidence](../evidence/ui-modernization/PP-079.txt).
- **PP-080 — three-act Overview:** Done. The readiness rail, grouped signal strip, bounded two-column chart workbench, and 1440×900 / 390×844 browser observations are recorded in [PP-080 evidence](../evidence/ui-modernization/PP-080.txt).

## PP-081 current implementation and gate

The Product Intelligence source now has a desktop master-detail split, independently scrollable bounded panes, explicit selected-row state, returned API counts, supplier/batch identity and linked counts, and a narrow detail view with Back. RTL verifies Enter selection, selection retention, focus return, empty states, API scoping, and informational-only associations.

Automated checks passed: focused explorer tests (5), full suite (121), production build, and `git diff --check`. On 12 December, the Product Owner reported Pass for the requested 1440×900 desktop split, 390×844 keyboard Back and focus behavior, 200% zoom or 720×450 equivalent, and provider/taxonomy/count/association details. This closes PP-081's manual gate; see [PP-081 evidence](../evidence/ui-modernization/PP-081.txt).

## PP-082 URL routing and focus

PP-082 is Done. Overview and Product Intelligence restore safe view, provider, taxonomy, supported filters, Product pagination/sort, dates, and `productId`. Serialization is endpoint-specific; product search `q`, `feedbackId`, feedback text, unknown values, and Feedback view state are omitted. Browser history restores direct Product loads, refresh state, Back, and Forward. Route changes focus the destination `h1` with a visible focus outline.

Verification passed: route-focused RTL (23 tests), the full suite (125 tests across 11 files), production build, and `git diff --check`. The mapped accessibility assertions run through RTL; this repo has no standalone axe command. See [PP-082 evidence](../evidence/ui-modernization/PP-082.txt).

## Remaining gate

- **PP-083 — Feedback Explorer and feedback-targeting routes:** Blocked by P1-03. UI_SPEC §14 requires selected-taxonomy filtering, but API_SPEC v1.6.0 and the backend Feedback routes do not accept `taxonomy_version_id`. Do not add browser-side filtering or alter an approved contract without the separate Product Owner disposition and specification approval. The Overview Feedback CTA and Supplier/Batch-to-Feedback actions remain held in this ticket.
- The pre-existing Product Intelligence “Investigate feedback” action was not modified in PP-081 and remains a known P1-03 limitation.

## Phase 3 visual review checklist

1. At 1440×900, check Overview Act 1 rail, grouped KPI strip, bounded two-column charts, and no page-level horizontal overflow.
2. Use keyboard focus on chart controls and data points/rows. Check mode toggles, tooltip visibility/content, integer axes, timestamps, and exact API count values.
3. On Product Intelligence, check the selected-row marker, desktop split and internal scrolling. At 390×844, use Enter to open a product, Back to the list, and confirm selection and focus return. At 720×450 (200% zoom equivalent), check usable controls and no horizontal overflow.
4. Review PP-082 direct route load, refresh, Back/Forward, provider/taxonomy, pagination, safe filters, and destination-heading focus. Confirm customer feedback text and `q` never appear in the URL.
5. Keep Feedback Explorer and feedback-targeting actions gated until P1-03 receives a recorded Product Owner disposition.

## Tooling friction

The local browser tab and preview service can outlive one another; this review began with a loaded tab but no listening web/API processes. Ports 5173 and 8000 also had no listeners during PP-082 verification. The documented demo path was outside the accessible local profile. A small, read-only startup health check that verifies the approved existing data directory and confirms ports 8000/5173 before opening the browser would make later visual reviews more reproducible. No new launcher or data setup was added in this milestone.
