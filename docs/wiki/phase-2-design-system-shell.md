# Phase 2 Design System and Shell

**Date:** 11 December 2026  
**Source revision:** `f603b2ad6386e61d5ff74f298cd5db071917f18b` (post-PP-074 / Phase 1B)  
**Authorization:** Product Owner request in this chat; Phase 2 only.  
**Roadmap pointer:** [UI modernization roadmap](ui-modernization-roadmap.md)  
**Design contract:** [UI design tokens and components](ui-design-tokens-and-components.md)  
**Milestone brief:** [Phase 2 milestone](../PHASE_2_MILESTONE_BRIEF.md)

This record captures Phase 2 implementation and verification in the worktree based on the cited post-Phase-1B commit. No commit, push, merge, or deployment was performed. Phase 3 and Phase 4 work has not started.

**Later authorization note, 11 December 2026:** The statement above records the Phase 2 handoff snapshot. Phase 3 was separately authorized later that day under [the Phase 3 milestone brief](../PHASE_3_MILESTONE_BRIEF.md); this Phase 2 page does not grant or govern that later work.

## Ticket outcomes

| Order | Ticket | Status | Delivery |
|---:|---|---|---|
| 1 | [PP-075](../../tickets/PP-075.md) | **Done** | 60:30:10 semantic tokens and one MUI theme; computed and tested contrast pairs; tabular numerals; neutral Overview KPI accents; feature-file color-literal source guard. |
| 2 | [PP-076](../../tickets/PP-076.md) | **Done** | Eight-state intent-mapped controls, `<StatusBadge />`, disabled reasons, styled job identifiers, shared skip link and live announcer, labeled/focusable controls, standardized search and refresh actions. |
| 3 | [PP-077](../../tickets/PP-077.md) | **Done** | Responsive collapsible rail, mobile drawer, decluttered header, accessible profile menu, and context placement are implemented. Automated checks pass. The Product Owner-directed chip removal and reduced-motion visual observation are recorded in the PP-077 evidence. |

Detailed acceptance evidence is retained at [PP-075](../evidence/ui-modernization/PP-075.txt), [PP-076](../evidence/ui-modernization/PP-076.txt), and [PP-077](../evidence/ui-modernization/PP-077.txt). PP-077 browser observations are recorded in [its manual review](../evidence/ui-modernization/PP-077-review.md).

## Verification results

| Check | Result |
|---|---|
| PP-075 focused Vitest/RTL | Pass: 25/25 tests across two files, including all 17 measured contrast pairs. |
| PP-076 focused Vitest/RTL | Pass: 49/49 tests across six files. |
| PP-077 focused Vitest/RTL | Pass: 19/19 tests in `App.test.tsx`, including the Product Owner-directed provider-chip removal. |
| Complete frontend suite, `npm.cmd test -- --run` | Pass: eight test files, 77/77 tests. |
| Production build, `npm.cmd run build` | Pass: TypeScript and Vite production build. The PP-077 follow-up bundle is 1,123.73 kB; Vite reports its existing advisory above the 500 kB chunk threshold. |
| Whitespace, `git diff --check` | Pass: no whitespace errors. Git emits LF-to-CRLF normalization warnings for the updated PP-077 evidence, ticket, and wiki files. |
| Accessibility testing library | `jest-axe` is not installed. Equivalent Vitest/RTL checks covered semantics, labels, state, keyboard behavior, focus, disabled reasons, live announcements, and mathematical contrast. No package or repository tooling was changed. |

During PP-077 implementation, an initial full suite failed three checks because the default collapsed state wrote to `localStorage` on mount and conflicted with no-write Admin assertions. Persistence was changed to write only after a user toggles the rail; the final 77/77 suite passed. Earlier PP-075/076 test failures and corrections are recorded in the individual evidence files.

## Browser review

Authenticated Administrator observations were performed at 1023px and 1024px. The expanded desktop rail measured 240px; the collapsed icon rail measured 64px. A fresh page at the same origin restored the collapsed preference. Collapsed navigation tooltips appeared on keyboard focus and pointer hover. At 1023px, the slide-over drawer opened, Escape closed it, and focus returned to its trigger. The profile menu showed the full email and role without truncation; no email or credential was retained in evidence. Context selectors appeared on Overview, Product Intelligence, and Feedback Explorer, and were absent on Data Ingestion.

The browser could not emulate the operating system reduced-motion preference, so its visual motion behavior was not directly inspected by the agent. The automated test reports zero transition duration under the reduced-motion setting. At 668×696px, a follow-up browser review confirmed the Analysis engine and Taxonomy version controls remain visible without the provider chip. The Product Owner later reported that the drawer opened without its slide transition with reduced motion enabled; the result is recorded in PP-077-review.md.

### Product-copy finding — resolved 11 December 2026

The Overview header showed a static `Local · rule-based` chip while the selected engine was Local Hybrid Classification. AGENTS.md defines LOCAL_HYBRID as deterministic rules plus a pinned pretrained model. The chip could describe the selected provider incompletely. UI_SPEC §13.1 defines LOCAL_DEMO wording but does not settle this selected-provider label. No active processing or data provenance was inferred from the chip.

On 11 December 2026, the Product Owner directed removal of the static “Local · rule-based” header chip because the selected Analysis engine control is sufficient and avoids header clutter and contradictory provider copy. The implementation removes the chip from the shared analytical header and retains the Analysis engine and Taxonomy version controls. Full provider/taxonomy provenance, the LOCAL_HYBRID synthetic-only indicator, and stored-result mismatch reporting remain scoped to PP-071 (P1-02).

## Guardrails and scope

The review found no API or authorization changes, new security issue, or gated surface activation. Admin/Business User separation remains enforced by existing role/backend behavior; provider/taxonomy isolation, LOCAL_HYBRID synthetic-only boundaries, Phase 1B 401 handling, five-step CSV preview/confirmation, and out-of-band temporary-password handoff remain in place. Alerts & Incidents, lifecycle actions, detection triggers, notifications, and unexposed Admin settings remain absent. The client does not derive unverified rates, render feedback as raw HTML, or serialize feedback text into URLs.

No test was skipped in the automated suites. At the Phase 2 close on 11 December, authenticated 200% zoom/table overflow review and complete responsive WCAG 2.2 AA QA remained for the later acceptance scope; PP-086 and PP-087 completed that Phase 4 work, recorded in [Phase 4 QA](phase-4-admin-workbench-qa.md). `docs/evidence/security/PP-074.txt` remains the source for the separate PP-074 backend-auth check, which was unavailable; this milestone does not infer it passed.

## Phase 2 handoff to Phase 3

PP-077 was Done with automated and manual acceptance evidence at Phase 2 close. Phase 3 proceeded under its separately authorized milestone; its planned visual review hold was cleared on 13 December before Phase 4 was authorized. See [Phase 4 QA](phase-4-admin-workbench-qa.md).

The requested optional tooling root-cause follow-up is limited to a proposal: consider adding a repository-owned axe accessibility check and a CI guard for feature color literals. `jest-axe` is absent and no a11y lint check was found; this milestone used equivalent tests and source guards, and did not change dependencies, lint rules, build scripts, or CI.
