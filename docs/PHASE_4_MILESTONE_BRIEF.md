# ProductPulse Phase 4 — Admin Workbench Polish, Responsive Hardening & Enterprise QA Acceptance Gate

**Date:** 13 December 2026  
**Baseline:** `dev-ajay` at `1203bbf` (`feat: Implement feedback view with taxonomy version support`), tracking `origin/dev-ajay`. PP-083 and its acceptance evidence are included in this merged Phase 3 revision. The Product Owner confirmed Phase 3 visual review approval and authorized Phase 4 in this conversation. No Phase 4 commit, push, merge, or deployment is included.

## Authorization and bounded scope

The Product Owner authorized this Phase 4 scope on 13 December 2026. Execute the tickets below one at a time, rechecking readiness immediately before each start. Preserve the completed Phase 3 implementation present in the worktree and all existing guardrails.

This milestone covers:

- **PP-084 / P2-06 + P2-04 history presentation:** contextual CSV templates and synthetic `LOCAL_HYBRID` samples, accessible file drop zone, and plain-language Processing History.
- **PP-085 / P2-04 conflict presentation:** safe filter defaults, structured empty state, human labels, and progressive technical disclosure.
- **PP-086 / P2-03 responsive hardening:** narrow and 200% zoom review of the named tables and analytical screens, with no page-level horizontal overflow.
- **PP-087 / QA acceptance:** automated accessibility and keyboard checks, authenticated read-only review of the six authenticated screens plus Sign-In, viewport checks, and `QA_ACCEPTANCE_REPORT.md`.

No API/backend behavior, enum values, import semantics, preview binding, five-step order, role authorization, authentication, password handling, business rules, data model, detection activation, incident creation, notifications, or real email changes are authorized. Destructive QA actions must use synthetic fixtures or mocks. Manual real-data review is read-only. Do not record credentials or customer feedback text in evidence.

## Governing sources and readiness findings

- Requirements: PRD v2.0; approved UI_SPEC v0.5.1; approved API_SPEC v1.6.1; Decision Register v2.8.
- UI baseline: [UI modernization roadmap](wiki/ui-modernization-roadmap.md), [design tokens and components](wiki/ui-design-tokens-and-components.md), and [Phase 3 handoff](wiki/phase-3-storytelling-charts-explorer.md).
- Shared components and visual contracts: PP-075/076 primitives, PP-077 shell, and PP-083 approved implementation/evidence in the current worktree.
- `UI_SPEC.md` §6 and §9 require usable narrow tables, keyboard operation, and visible focus. §13.3 preserves the five-step ingestion flow, all CSV types, classification modes, row outcomes, server authorization, and out-of-band temporary-password handoff. §13.4 requires mapped automated and human review.
- The API contract keeps upload kinds, processing modes, job statuses, and retry reason codes server-defined. UI labels may explain them; UI actions must continue to follow server `retry_eligibility` and the server must recheck on submission.
- P2-03 is a structural risk noted by the UI/UX audit, not a previously reproduced overflow defect. Completion requires measured browser evidence rather than assuming a defect or pass.
- Phase 3 visual review was approved by the Product Owner on 13 December 2026. The checkout synchronized to the merged Phase 3 revision `1203bbf` during preflight; this commit is the Phase 4 source baseline.
- Preflight found Vitest, React Testing Library, and jsdom, with no axe-core or browser E2E package installed. PP-087 added axe-core 4.14.1 from the npm registry. Decision Register ARC-06 rejects adding Playwright; axe runs through the existing Vitest/RTL runner and real browser keyboard/viewport behavior is recorded through manual authenticated CUA review.

## Ticket sequence and readiness

| Order | Ticket | Scope | Dependency and readiness |
|---:|---|---|---|
| 1 | [PP-084](../tickets/PP-084.md) | Contextual ingestion resources, file drop zone, plain-language processing history | **Done** — mapped RTL 24/24, build and diff check pass; see [evidence](evidence/ui-modernization/PP-084.txt). |
| 2 | [PP-085](../tickets/PP-085.md) | Conflict filter defaults, empty state, plain-language badges and technical details | **Done** — mapped RTL 8/8, build, diff check, and independent review pass; see [evidence](evidence/ui-modernization/PP-085.txt). |
| 3 | [PP-086](../tickets/PP-086.md) | Responsive table and screen hardening | **Done** — 46/46 focused tests, build, diff check, all seven browser viewport matrices, keyboard scrolling, and independent review pass; see [evidence](evidence/ui-modernization/PP-086.txt). |
| 4 | [PP-087](../tickets/PP-087.md) | Authenticated QA and acceptance report | **Done** — 10 axe-core scans passed, live keyboard walkthrough and all seven-screen viewport matrix passed, full suite 140/140, build, diff check, and independent review passed; see [QA report](../QA_ACCEPTANCE_REPORT.md) and [evidence](evidence/ui-modernization/PP-087.txt). |

## Acceptance and evidence plan

Every ticket must retain exact commands and results in `docs/evidence/ui-modernization/PP-0XX.txt`, map automated checks to its criteria, and record manual findings where code assertions cannot verify actual layout or browser behavior. The final ticket additionally produces [`QA_ACCEPTANCE_REPORT.md`](../QA_ACCEPTANCE_REPORT.md), with zero credentials and zero feedback text.

At milestone close, run `npm.cmd test -- --run`, `npm.cmd run build`, and `git diff --check`. The required report matrix covers Overview Dashboard, Product Intelligence, Feedback Explorer, Data Ingestion (including preview/history states), Conflict Review, User Management, and Sign-In at 1440×900, 1024×768, 390×844, and actual 200% zoom (or the reproducible 720×450 equivalent). Record page overflow, keyboard path, focus return, and any blocked/unavailable check. Do not count an unavailable check as passed.

## Execution controls

- PP-084 preserves the five-step order and all five CSV types, mapping, preview, explicit confirmation, backend enum values, and Admin-only server authorization.
- Preserve `LOCAL_HYBRID` synthetic-only notice and explicit acknowledgement. Acknowledgement does not verify provenance. Do not call OpenAI from this path.
- Do not trigger upload confirmation, conflict resolution, user provisioning/deactivation/password reset, detection, incidents, notifications, or email during real-data QA.
- Keep the existing PP-083 uncommitted files intact except for narrowly necessary Phase 4 edits to shared files, and attribute each change to its ticket.
- No commit, push, merge, external publication, or deployment is included.

## Final closeout — 13 December 2026

- PP-084, PP-085, PP-086, and PP-087 are Done with mapped evidence in `docs/evidence/ui-modernization/`.
- `npm.cmd test -- --run`: PASS — 140 tests across 12 files.
- `npm.cmd run build`: PASS — TypeScript and Vite build succeeded; the large-chunk advisory remains recorded in `QA_ACCEPTANCE_REPORT.md`.
- `git diff --check`: PASS — no whitespace errors; Git emitted line-ending notices for edited wiki pages and the unrelated `skills-lock.json`.
- A fresh read-only wiki lint checked 111 local Markdown links and 3 anchors, found no broken targets, and found no remaining current-looking superseded Phase 2/3 statuses or handoff steps.
- See [QA_ACCEPTANCE_REPORT.md](../QA_ACCEPTANCE_REPORT.md) and [Phase 4 wiki record](wiki/phase-4-admin-workbench-qa.md). No commit, push, merge, or deployment was made.

