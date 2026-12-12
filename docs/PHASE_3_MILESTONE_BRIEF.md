# ProductPulse Phase 3 — Milestone Brief

**Date:** 11 December 2026  
**Phase 2 source revision supplied by the Product Owner:** `cfaf8f23b748e9b8a1b2e64004757bb799155de1`  
**Current branch HEAD:** `cfaf8f23b748e9b8a1b2e64004757bb799155de1`  
**Initial worktree/index comparison:** Both matched the supplied Phase 2 commit tree before the PP-077 follow-up. The current worktree contains the Product Owner-directed chip removal and PP-077 evidence updates; no commit was performed.  
**Authorization:** The Product Owner requested Phase 3 execution in this chat and authorized use of the repository AGENTS.md workflow.  
**Overall status (12 December 2026):** PP-077–082 are Done with retained evidence. PP-083 remains blocked by the unresolved UI_SPEC/API_SPEC taxonomy-filter contract. Stop here for the Product Owner's visual review before Phase 4; the full Phase 3 scope cannot be reported complete while PP-083 remains blocked.

## Bounded scope

This milestone covers only Phase 3: the Overview readiness rail and three-act story, bounded interactive chart cards, Product Intelligence master-detail, Feedback Explorer evidence-ledger workbench, and safe URL routing/focus restoration. It reuses the PP-075/076 tokens and primitives at the supplied Phase 2 source revision.

The milestone does not authorize changes to approved UI/API specifications, backend behavior, classification/business rules, auth/session behavior, provider/taxonomy data, detection activation, incidents, notifications, Data Ingestion, or Phase 4. No feedback text or feedback-search query may enter a URL. No `UNKNOWN` or `INACTIVE` readiness value becomes actionable or green.

## Governing sources and preflight findings

- Product requirements: `docs/PRD.md` v2.0.
- UI requirements: `docs/UI_SPEC.md` v0.5.0.
- API contract: `docs/API_SPEC.yaml` v1.6.0.
- Phase 2 design contract: `docs/wiki/ui-design-tokens-and-components.md` at `cfaf8f23b748e9b8a1b2e64004757bb799155de1`.
- Phase 2 handoff: `docs/wiki/phase-2-design-system-shell.md` at the same source revision.
- Existing API/UI mismatch: `docs/wiki/phase-1a-trust-data-integrity.md`, P1-03.

**`GET /readiness` contract check:** API_SPEC, UI_SPEC, backend `productpulse/main.py`, `ReadinessResponse`, and the existing test agree. The authenticated GET has no query parameters; it returns coarse, read-only states, `Cache-Control: no-store`, and does not authorize actions. The backend returns detection `INACTIVE`, detection coverage `UNKNOWN`, processing `UNKNOWN`, automatic notifications `INACTIVE`, manual confirmation `UNKNOWN`, and email provider `UNKNOWN` unless it can establish the local-hybrid model state. The UI must keep those values informational.

The focused command `\.venv\Scripts\python.exe -m pytest tests\test_api_spec_contract.py tests\test_hybrid_confirmation.py::test_readiness_is_authenticated_coarse_and_safe_for_business_users -q` was attempted; it could not run because `pytest` is not installed in the workspace virtual environment. Source and test assertions were reviewed. Record this unavailable check; do not count it as a pass.

**Supported drill-down parameters:**

- `/dashboard/trends`: required `taxonomy_version_id`, `classifier_provider`, `metric`; optional `bucket`, `from_utc`, `to_utc`, `product_id`, `category_code`, `supplier_id`, `batch_id`, `logical_defect_id`, `severity`, `incident_status`, `source_type`.
- `/products`: required `taxonomy_version_id`, `classifier_provider`; optional `q`, `from_utc`, `to_utc`, `page`, `page_size`, `sort_by`, `sort_order`.
- `/products/{product_id}`: path `product_id`; required `taxonomy_version_id`, `classifier_provider`; optional `from_utc`, `to_utc`.
- `/feedback`: required `classifier_provider`; optional `q`, `source_type`, `product_id`, `supplier_id`, `batch_id`, `from_utc`, `to_utc`, `category_code`, `logical_defect_id`, `classification_status`, `linkage_status`, `incident_id`, `page`, `page_size`, `sort_by`, `sort_order`.
- `/feedback/{feedback_id}`: path `feedback_id`; required `classifier_provider`; no taxonomy-version parameter.

**Open P1-03 contract hold:** UI_SPEC §14 requires Feedback views to query/display only the selected provider and taxonomy. The feedback list/detail API and implementation do not accept a taxonomy filter and select the latest classification attempt by provider. This affects Feedback Explorer scoping, the Overview “Explore defect records” CTA, chart/table feedback drilldowns, Supplier/Batch-to-feedback actions, and feedbackId URL selection. PP-083 remains paused until the Product Owner records a disposition and any specification change is separately authorized and approved. No spec was changed.

**Phase 2 dependency:** The supplied commit exists locally. Before this follow-up, the staged/index and working-tree contents matched its tree. The Product Owner directed removal of the static “Local · rule-based” header chip because the Analysis engine control supplies the needed context; this change and its regression assertions are recorded under PP-077. Full provider/taxonomy provenance, the LOCAL_HYBRID synthetic-only indicator, and stored-result mismatch reporting remain scoped to PP-071 (P1-02). PP-077's required reduced-motion observation was supplied by the Product Owner and recorded in its manual review, completing the Phase 2 dependency. The Product Owner's Phase 3 scope authorization remains in effect.

## Ticket sequence and readiness

| Order | Ticket | Scope | Dependency / readiness |
|---:|---|---|---|
| 1 | [PP-078](../tickets/PP-078.md) | Compact Overview readiness/context rail and details disclosure (P2-01) | Done with retained evidence; see [PP-078 evidence](evidence/ui-modernization/PP-078.txt). |
| 2 | [PP-079](../tickets/PP-079.md) | Bounded `<AnalyticsChartCard />`, chart/table modes, accessible details, supported Product Intelligence drilldown (P2-02) | Done with automated and authenticated browser evidence; see [PP-079 evidence](evidence/ui-modernization/PP-079.txt). |
| 3 | [PP-080](../tickets/PP-080.md) | Three-act Overview layout and KPI signal strip (P2-07) | Done with mapped automated checks and desktop/narrow browser observations; see [PP-080 evidence](evidence/ui-modernization/PP-080.txt). Feedback-targeting CTA remains in PP-083. |
| 4 | [PP-081](../tickets/PP-081.md) | Product Intelligence master-detail split and responsive back action | Done with mapped automated checks and Product Owner manual acceptance reported on 12 December 2026. Feedback navigation from Supplier/Batch cards is isolated in PP-083. |
| 5 | [PP-082](../tickets/PP-082.md) | Safe URL history and focus for Overview/Product Intelligence | Done with direct-load, refresh, Back/Forward, focus, allow-list, and endpoint-parameter evidence; see [PP-082 evidence](evidence/ui-modernization/PP-082.txt). |
| 6 | [PP-083](../tickets/PP-083.md) | Feedback Explorer, feedback-targeting actions, selected feedback URL state | Blocked by P1-03; also depends on PP-079–082 and PP-077. |

PP-078–082 passed with retained evidence. PP-081's Product Owner-reported desktop, narrow, zoom, and detail/association observations were added on 12 December 2026. PP-082's route history, focus, safe-state, and endpoint compatibility checks passed on 12 December. The ticket split keeps PP-083 isolated; it cannot be started or silently completed with browser-side filtering.

**Execution update, 11 December 2026:** PP-079 is Done. Focused and full Vitest suites, production build, diff check, and the authenticated browser review at `localhost:5173` passed. The desktop 1440×900 and narrow 390×844 observations confirmed bounded cards and no page-level horizontal overflow; accessible table values, modes, tooltip detail, and the supported product Enter action were observed. PP-080 is next; PP-081's dependency gate is also met and will be rechecked before it starts. PP-082 remains gated on PP-080 and PP-081. PP-083 remains blocked by P1-03.

**Execution update, 11 December 2026:** PP-080 is Done after its readiness recheck. The focused dashboard/readiness suite passed 39 tests; the full suite passed 119 tests; build and diff check passed. Authenticated 1440×900 and 390×844 observations confirmed the one-row desktop signal strip, aligned two-column workbench, responsive stacking, explicit readiness states, and no page overflow. The Overview's feedback-targeting Primary CTA remains held in PP-083 by P1-03; the Phase 3 Overview is not reported as fully complete while that hold remains.

**Execution update, 11 December 2026:** PP-081 was rechecked after PP-079 and PP-080 completed, with PP-077 also Done and evidence retained. PP-081 is Implementation Ready and In progress. P1-03 remains outside its approved scope; no feedback navigation will be added to Supplier or Batch associations.

**Execution update, 11 December 2026:** PP-081's Product Intelligence workbench and mapped RTL coverage are implemented. The focused explorer suite passed 5 tests, the full suite passed 121 tests, the production build passed, and `git diff --check` passed. The mandatory live review is blocked: the tab initially showed `Failed to fetch` and the pre-change stacked page; after refresh, `localhost:5173` refused the connection. Ports 5173 and 8000 had no listeners. The documented existing leadership-demo directory is unavailable in this profile, and access to the separately approved Local Hybrid directory was denied. No service was started and no database was created, initialized, imported, or changed. PP-081 is Blocked, not Done; PP-082 remains gated and Phase 4 is not authorized.

**Execution update, 12 December 2026:** The Product Owner reported Pass for all four PP-081 manual checks (1440×900 desktop, 390×844 keyboard/back/focus, 200% zoom or 720×450 equivalent, and provider/taxonomy/count/association accuracy). This supersedes the prior unavailable-browser status. PP-081 is Done; PP-082 is next after readiness recheck. PP-083 remains blocked by P1-03.

**Execution update, 12 December 2026:** PP-082 dependencies PP-080 and PP-081 passed with retained evidence; PP-077 is also Done. UI_SPEC §2.2 leaves exact URL encoding to implementation, and the Overview/Product API parameter sets were checked against API_SPEC v1.6.0. PP-082 is Implementation Ready and In progress. Feedback route state, `feedbackId`, and free-text search remain excluded under PP-083/P1-03.

**Execution update, 12 December 2026:** PP-082 is Done. RTL verified direct Product URL load, refresh restoration, Back/Forward, focus transfer to the destination `h1`, URL sanitization, and exact Product list/detail query-key sets. The full frontend suite passed 125 tests across 11 files; `npm.cmd run build` and `git diff --check` passed. A standalone axe runner is not configured, so accessible names, roles, heading structure, and focus assertions were checked in RTL. The build reports a main bundle above 500 kB minified. Ports 5173 and 8000 have no listeners, so a live browser preview was unavailable; the Product Owner's requested visual review is the hard stop. PP-083 remains Blocked by P1-03. No specification change, database setup, commit, push, merge, or deployment occurred.

## Acceptance checks and evidence

Each ticket maps its criteria to focused Vitest/React Testing Library and accessibility assertions. Do not add dependencies or tooling without a separate approved scope; `jest-axe` is not installed. Retain per-ticket evidence under `docs/evidence/ui-modernization/PP-0XX.txt`, including commands/results, source revision, code review findings, and any required manual observation. The milestone's final checks are:

- Focused and full frontend suite: `npm.cmd test -- --run` with the ticket-specific files and final complete suite.
- Production build: `npm.cmd run build`.
- Whitespace: `git diff --check`.
- Product Owner visual review: 1440×900 Overview hierarchy and card heights; keyboard chart/table modes and tooltips; Product split and narrow Back behavior; PP-082 URL/history and focus behavior; no feedback text in URLs. Feedback Explorer review remains held by PP-083/P1-03. The local browser preview was unavailable during implementation; record any remaining checks as unavailable rather than assumed passed.

Required automated checks must pass for every implementation ticket. Human-observation criteria need a reproducible manual result in addition to mapped automated tests. A failed, skipped, unavailable, or unresolved required gate blocks its ticket and dependants.

## Approval and hold points

The Product Owner's Phase 3 request names and authorizes the implementation scope. PP-077–082 are Done with evidence. Keep PP-083 gated by P1-03 and stop for the Product Owner's visual review before Phase 4.

PP-083 additionally requires a Product Owner disposition of the selected-taxonomy feedback contract and separate approval for any approved-spec change. That decision does not block independent tickets after PP-077 passes. No UI_SPEC/API_SPEC change, external issue-tracker publication, commit, push, merge, or deployment is included here.

At milestone end, report each ticket's status and evidence, review findings, deviations/approvals, unresolved gates, and remaining risks. Stop for the Product Owner's visual review before Phase 4; do not infer Phase 4 approval.
