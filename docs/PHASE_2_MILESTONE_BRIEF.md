# ProductPulse UI Modernization — Phase 2 Milestone Brief

**Date:** 11 December 2026  
**Source revision:** `f603b2ad6386e61d5ff74f298cd5db071917f18b` (post-PP-074)  
**Authorization:** The Product Owner's request in this chat explicitly authorizes Phase 2 only. It is the single bounded milestone approval for PP-075, PP-076, and PP-077. The requested visual review is a hard hold before Phase 3.

## Bounded scope

**Later authorization note, 11 December 2026:** This brief records the earlier Phase 2 approval and its visual-review hold. The Product Owner later approved Phase 3 separately under [the Phase 3 milestone brief](PHASE_3_MILESTONE_BRIEF.md); that later brief governs Phase 3 and does not expand this Phase 2 scope.

Implement the Phase 2 contracts in [the UI modernization roadmap](wiki/ui-modernization-roadmap.md):

- PP-075: 60:30:10 semantic tokens, theme centralization, contrast math, tabular numerals, KPI accent cleanup, and removal of feature color literals.
- PP-076: shared eight-state, intent-mapped action controls; `StatusBadge`; disabled explanations; search/refresh/job-link presentation; WCAG foundation.
- PP-077: persistent responsive sidebar and decluttered shell, accessible profile menu, and analysis-context prominence rules.

The tickets execute **one at a time** in that order. PP-076 is Implementation Ready after PP-075 passes; PP-077 is Implementation Ready after PP-076 passes. Recheck each ticket's gates immediately before implementation.

## Exclusions

No Phase 3 or Phase 4 implementation; no routing/URL state changes; no API, backend, database, auth/session policy, provider/taxonomy contract, or business-rule changes; no ingestion confirmation-flow changes; no Alerts & Incidents, lifecycle actions, detection triggers, notifications, or unexposed Admin settings; no new runtime dependency, API call, data reset, commit, push, merge, or deployment. Preserve the PP-074 401 behavior and forced temporary-password handoff unchanged.

## Readiness and governing sources

| Order | Ticket | Readiness | Dependency | Source revision |
|---:|---|---|---|---|
| 1 | [PP-075](../tickets/PP-075.md) | Implementation Ready | None | `f603b2ad6386e61d5ff74f298cd5db071917f18b` |
| 2 | [PP-076](../tickets/PP-076.md) | IR after PP-075 acceptance evidence | PP-075 | `f603b2ad6386e61d5ff74f298cd5db071917f18b` |
| 3 | [PP-077](../tickets/PP-077.md) | IR after PP-076 acceptance evidence | PP-076 | `f603b2ad6386e61d5ff74f298cd5db071917f18b` |

Governing requirements are PRD v2.0, approved UI_SPEC v0.5.0, approved Tech Stack v1.3, Security v1.2, Decision Register v2.7, AGENTS.md, and the 11 December 2026 UI/UX audit. UI_SPEC §11 leaves exact design tokens open; this milestone resolves that presentation choice within the Product Owner's explicit 60:30:10 contract. The implementation does not amend UI_SPEC or any API contract. PP-074 is not a dependency: its backend auth regression remains Blocked due to the offline dependency cache, while Phase 2 changes only presentation and shared UI primitives. Stop if a new security issue or contract conflict is found.

## Acceptance checks and retained evidence

Each ticket maps criteria to Vitest/React Testing Library checks and records its commands, results, review findings, and limitations in `docs/evidence/ui-modernization/PP-0XX.txt` and the ticket execution record. Use the existing dependency set: `jest-axe` is not installed, so equivalent checks cover accessible roles/names, input labels, keyboard operation, focus, live announcements, disabled reasons, component states, and mathematically calculated contrast. Do not add or change repository tooling in this milestone. If implementation friction shows a tooling change is needed, stop and offer the root-cause tooling fix before changing tooling.

For each ticket, run its focused frontend tests, `npm.cmd run build`, and `git diff --check`. At the end, run the full frontend Vitest/RTL suite, `npm.cmd run build`, and `git diff --check`; retain exact commands/results and the reviewed source revision. A failed required check blocks the affected ticket and dependent tickets. No ticket is marked Done without its mapped evidence.

## Execution results — 11 December 2026

| Ticket | Final status | Evidence |
|---|---|---|
| [PP-075](../tickets/PP-075.md) | Done | 25/25 focused tests passed; all 17 mathematical contrast pairs passed; feature color-literal scan returned zero matches; build and diff check passed. [Evidence](evidence/ui-modernization/PP-075.txt) |
| [PP-076](../tickets/PP-076.md) | Done | 49/49 focused tests across six files passed; intent/state, accessible names, disabled reasons, keyboard/focus, skip link, and live-announcer checks passed; build and diff check passed. [Evidence](evidence/ui-modernization/PP-076.txt) |
| [PP-077](../tickets/PP-077.md) | Blocked | 19/19 focused tests and the complete 77/77 frontend suite passed; build and diff check passed. Browser observations covered the 1023px/1024px behavior, both rail sizes, tooltips, drawer Escape/focus return, profile menu, and analysis-context placement on all three analytical views. Manual reduced-motion appearance remains unavailable, and the static “Local · rule-based” provider chip needs Product Owner disposition before changing its wording or behavior. [Automated evidence](evidence/ui-modernization/PP-077.txt) · [Manual review](evidence/ui-modernization/PP-077-review.md) |

Final full-suite command: `npm.cmd test -- --run` — 8 files, 77 tests passed. Final production command: `npm.cmd run build` — TypeScript and Vite build passed; the main minified bundle was 1,123.83 kB and Vite emitted its existing 500 kB chunk advisory. `git diff --check` passed with existing LF-to-CRLF normalization warnings for `docs/wiki/index.md` and `docs/wiki/p1-01-session-expiry.md`. No tests were skipped in the automated suites. The browser-level reduced-motion visual observation was unavailable; the mapped RTL test verifies zero transition duration. `jest-axe` is not installed, so equivalent Vitest/RTL accessibility assertions were used without changing dependencies or repository tooling.

No security or API issue was found. The provider chip wording is an unresolved product-context issue, so PP-077 remains Blocked. No commit, push, merge, deployment, Phase 3, or Phase 4 work was performed. The requested Product Owner visual review is the hold point before any later phase.

## Risks and review hold points

- The prior Impeccable engine could not load because the environment lacks its binary and cannot write its user cache; no retry or tooling install was attempted. The approved UI_SPEC and UI/UX audit provide the design baseline, and browser-visible visual acceptance remains pending.
- `docs/evidence/security/PP-074.txt` records a passing frontend suite/build but an unavailable backend auth regression. PP-074 remains Blocked; preserve its code and do not infer that its missing check passed.
- At Phase 2 review, present the summary, contrast matrix, and views/behaviors for the Product Owner's visual review. PP-077's open checks and copy disposition are recorded. Do not start Phase 3 until the user reviews and approves it.
