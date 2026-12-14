# PP-089 Overview visual craft

**Date:** 14 December 2026  
**Sources:** Product Owner request and four UI reference mockups, `UI_SPEC.md` §13.5, `DECISION_REGISTER.md` PP-089 disposition, `tickets/PP-089.md`, and `OVERVIEW_VISUAL_CRAFT_MILESTONE_BRIEF.md`.

## Approved direction

On 14 December 2026, the Product Owner approved a presentation-only supersession of the 13 December Overview visuals: a two-card executive hero, API-dated Heatmap default with Pulse/Table alternatives, an API-bound radial/ranked-card investigation workbench, and a filter-scoped Matching Evidence drawer. The unique-defect total appears once in the hero; the classified/eligible/unclassified counts are supporting metrics. API nulls, missing dates, real codes, provider/taxonomy filters, and gated functionality remain authoritative. No API_SPEC or backend change is authorized.

On 14 December 2026, the Product Owner also authorized the named PP-089 single-ticket milestone. This approval does not waive readiness, testing, security, or dependency gates. See [UI_SPEC §13.5](../UI_SPEC.md), [Decision Register](../DECISION_REGISTER.md), [PP-089](../../tickets/PP-089.md), and [milestone brief](../OVERVIEW_VISUAL_CRAFT_MILESTONE_BRIEF.md).

## Readiness record

As of 14 December 2026, the working tree held the PP-088 Overview implementation as three modified files and one new file, all unstaged/untracked; the handoff's staged-state note was stale. The PP-088 ticket still said Planned and `docs/evidence/ui-modernization/PP-088.txt` did not exist. The handoff recorded PP-079, PP-080, PP-082, PP-083, and PP-087 complete, but PP-088 final verification and authenticated role/browser observations remained incomplete. PP-089 is therefore not ready to implement until its sequential predecessor completes with evidence.

The 14 December read-only API audit found no authorization to change API_SPEC v1.6.1. Trend-point contributor IDs and structured supplier/batch series-key formats are not guaranteed by that contract, so PP-089 must not claim exact contributor membership or infer pair IDs where the actual response does not provide them. Label drawer results according to applied API-supported filters. Preserve human-readable values on the canvas and exact API codes/UTC details in accessible detail.

## Next-session sequence

1. Complete PP-088's authorized remaining automated/manual checks and evidence; do not mark it Done if a required check remains blocked.
2. Recheck PP-089 readiness and scope.
3. Delegate implementation to a fresh-context subagent after readiness passes.
4. Complete mapped automated checks, review, authenticated Business User/Admin viewport/keyboard observations, evidence, and wiki update.

Related pages: [Overview Dashboard story planning](overview-dashboard-story-planning.md), [UI design tokens and components](ui-design-tokens-and-components.md), [UI modernization roadmap](ui-modernization-roadmap.md).

## Product Owner verification clarification — 14 December 2026

Later on 14 December 2026, the Product Owner clarified that a separate Business User browser check is not needed before the shared Overview redesign because the Admin session uses the same synthetic data. Automated axe/RTL role coverage for both roles remains in PP-089. The old visual viewport checks were deferred to PP-089. PP-088 is superseded for visual acceptance and is not marked Done; see [PP-089](../../tickets/PP-089.md) and the [milestone brief](../OVERVIEW_VISUAL_CRAFT_MILESTONE_BRIEF.md).

## Superseding readiness clarification — 14 December 2026

Later on 14 December 2026, the Product Owner clarified that the shared synthetic-data Admin session is sufficient for the old PP-088 role smoke and that the old visual viewport check should move to PP-089. The earlier initial-readiness statement above is superseded by this disposition: PP-088 is not Done, but its visual acceptance is no longer a PP-089 dependency. PP-089 is Implementation Ready after an immediate pre-start recheck. Automated axe/RTL coverage for both roles remains required; PP-089 manual visual review uses the Admin session. See the current [milestone brief](../OVERVIEW_VISUAL_CRAFT_MILESTONE_BRIEF.md) and [ticket](../../tickets/PP-089.md).

## Follow-on platform spacing direction — 14 December 2026

On 14 December 2026, during follow-on planning, the Product Owner expanded the desired spacing correction to every existing ProductPulse screen, including Sign In, the forced temporary-password change screen, and the Admin password-reset dialog. The expansion is presentation-only; authentication and session behavior, APIs, data mapping, application state, and interactions remain unchanged. No self-service password recovery, registration, SSO, Alerts/Incidents, or notification behavior is authorized by this spacing direction.

On 14 December 2026, the Product Owner chose a shared spacing scale with page-specific values for cards, forms, tables, and dense components. Visual verification is to cover every screen and applicable role at desktop and mobile sizes, with each distinct layout type also checked at tablet, short viewport, and actual 200% zoom. The Product Owner chose to complete PP-089 under its existing Overview-only authorization first, then prepare a separate bounded platform-wide milestone for the remaining screens. The agreed follow-on ticket groups are shared shell/auth presentation; Product Intelligence and Feedback Explorer; and Admin workflows including the reset dialog. This follow-on planning direction does not amend PP-089 or authorize implementation of the additional platform scope.

## PP-089 viewport spacing disposition — 14 December 2026

The Product Owner chose reference-matched vertical spacing over fitting every Overview row into the initial 1440×900 viewport. PP-089 may use one natural document scroll to reach the lower rows. No content may be clipped; nested card/chart scrollbars and horizontal page overflow remain disallowed. This disposition is recorded in [UI_SPEC §13.5](../UI_SPEC.md), the [Decision Register](../DECISION_REGISTER.md), and [PP-089](../../tickets/PP-089.md). The current local browser has no authenticated Admin session, so live viewport and 200% zoom observations remain a final acceptance gate.

## PP-089 spacing implementation — 14 December 2026

The Overview main inset, section gaps, card padding, and selected table/ranked-card spacing now use the shared spacing tokens with responsive values. The 184px Heatmap/Pulse, 220px trend Table, and 160px radial frame baselines are unchanged. Focused tests (4 files, 46 tests), full frontend tests (12 files, 126 tests), production build, and `git diff --check` pass. An authenticated Admin browser walkthrough covered the 1440×900, 1024×768, 390×844, 720×900, 1440×450, and 720×450 layouts, chart/workbench modes, utility popovers, and drawer focus return; measured pages had no horizontal overflow or nested vertical scrolling. Actual 200% zoom and manual contrast measurement remain unavailable in the in-app browser, so PP-089 remains Blocked. See [PP-089 evidence](../evidence/ui-modernization/PP-089.txt).
