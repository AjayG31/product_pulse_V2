# ProductPulse UI Modernization Roadmap (Phases 2–4)

**Dated:** 11 December 2026  
**Repository revision:** `f603b2ad6386e61d5ff74f298cd5db071917f18b` (`fix(auth): clear protected client state and return to sign-in on 401 (PP-074)`)  
**Initial scope authorization:** The Product Owner's 11 December 2026 request authorized Phase 2 and required a stop for visual review before Phase 3.
**Source memory:** [Phase 1A trust and data integrity audit](phase-1a-trust-data-integrity.md), [P1-01 expired-session remediation](p1-01-session-expiry.md), [PRD v2.0](../PRD.md), [UI_SPEC v0.5.0](../UI_SPEC.md), [UI/UX audit](../UI_UX_AUDIT.md), and [AGENTS.md](../../AGENTS.md).

This is a dated record of the approved scope and guardrails. It does not claim that later implementation work has passed. PP-074 is committed at the revision above; its ticket remains Blocked because the required offline backend-auth regression was unavailable, as recorded in [PP-074 evidence](../evidence/security/PP-074.txt). Phase 2 does not change or retest that security path.

**Superseding authorization, 11 December 2026:** A later Product Owner approval authorized Phase 3 under [the Phase 3 milestone brief](../PHASE_3_MILESTONE_BRIEF.md). The initial Phase 2 request and visual-review hold above are historical; the later brief governs Phase 3 and its stop for visual review before Phase 4.

## Durable ProductPulse guardrails

These contracts apply to all three phases:

- **Roles and authority:** Preserve strict Administrator versus Business User separation. The backend remains the authorization authority; hiding UI controls does not grant or enforce permission.
- **Data context:** Keep classifier-provider streams and taxonomy versions isolated. Preserve the `LOCAL_HYBRID` synthetic-only boundary, its explicit acknowledgement, and the statement that acknowledgement does not verify provenance.
- **Session security:** Preserve the Phase 1B active-session 401 behavior from PP-074, including clearing protected client state, returning to Sign-In, stopping protected work, and never replaying a mutation after re-authentication. Do not modify the authentication path in these UI tickets.
- **Admin workflows:** Preserve the five-step CSV preview and explicit-confirmation flow, row outcomes, all five import types, role restrictions, and the out-of-band in-person temporary-password handoff. Do not expose self-service registration or password recovery.
- **Gated product surfaces:** Keep Alerts & Incidents, lifecycle actions, detection triggers, notifications, and unexposed Admin settings absent. Do not activate detection, create incidents, or send notifications through presentation work.
- **Truthful data display:** Never derive unverified rates in the browser, turn missing values into zero, or communicate status by color alone. Never render customer feedback as raw HTML or serialize feedback text into a URL.
- **Delivery controls:** Follow [AGENTS.md](../../AGENTS.md): use formal sequential `PP-0XX` ticket files, verify readiness immediately before each ticket, keep acceptance tests mapped to criteria, and stop/report if an unapproved API/spec conflict or new security issue appears. Do not silently change an approved requirement or specification.

## Platform UX rules for Phases 2–4

1. **Cognitive load and information architecture:** Show only what the current decision needs. Keep primary decision points to 5–7 per screen and do not rely on users remembering prior screens.
2. **Progressive disclosure and interaction:** Group related components under one parent and default to essentials. Give hover context a keyboard/focus equivalent. Click/tap panels and modals support Enter/Space, focus trapping where appropriate, and focus return. Navigation is a full context switch.
3. **Visual hierarchy and polish:** Give each screen one unambiguous focal point. Use one reusable design-token set with no ad-hoc hex literals, a consistent grid/radius/shadow/motion system, and no color-only meaning.
4. **Component system and states:** Define `default`, `hover`, `focus`, `focus-visible` (distinct from hover), `active`, `disabled`, `loading`, and `error`. Disabled controls remain in the accessibility tree and explain why they are unavailable. Button intents are `primary` (one per screen/section), `secondary`, `tertiary`/ghost, `destructive`, and `disabled`.
5. **Actionability:** Each page/module has one clear primary action in a standard position, or is explicitly informational-only.
6. **WCAG 2.2 AA foundation:** Target at least 4.5:1 normal-text contrast and 3:1 large-text/UI/focus contrast; support 200% zoom without page-level horizontal scroll; provide full keyboard operation, visible focus, and a skip link; use hit targets at least 24×24px and preferably 36–44px; programmatically label inputs; announce text errors and recovery hints using `aria-live`; declare page language.

## Phased roadmap

### Phase 2 — execute under this request

- [PP-075](../../tickets/PP-075.md) — **P3-02 semantic design tokens**: Establish the 60:30:10 system in `frontend/src/theme/tokens.ts` and `theme.ts`. Use white (`#FFFFFF`) for primary cards/tables; mineral backdrop (`#F4F6F8`), hairline border (`#E2E8F0`), secondary surface (`#F8FAFC`), ink (`#0F172A` / `#475569`), and a dark-slate collapsible rail. Split the 10% accent into about 7% measured brand teal/ink and about 3% semantic success, warning, error, and neutral signals. Verify contrast mathematically in the token tests, apply tabular numerals to counts/KPIs/timestamps, remove Overview KPI rainbow accents, and replace feature-file color literals.
- [PP-076](../../tickets/PP-076.md) — **accessible component primitives and WCAG foundation**: Add the eight-state intent-mapped button primitive and `<StatusBadge />`; standardize one-line 40px search actions, top-right tertiary icon-plus-label refresh controls, and monospace interactive job identifiers. Add the shared skip link/live announcer, programmatic control names, visible focus, and accessible disabled reasons.
- [PP-077](../../tickets/PP-077.md) — **P3-01 responsive shell**: Persist a 240px expanded / 64px icon-only desktop rail. Give collapsed navigation hover and keyboard-focus tooltips. Below 1024px, use a drawer with focus trapping, Escape close, and focus return. Respect reduced motion, remove repeated `Product Quality Intelligence` subtitles from authenticated headers and Sign-In, and put sign-out, full email, and role in an accessible profile menu. Keep analysis engine and taxonomy context prominent on Overview, Product Intelligence, and Feedback Explorer and quiet on Admin workflows.

### Phase 3 — authorized by the 11 December 2026 milestone brief

**Historical planning snapshot, 11 December 2026:** The status bullets below describe the initial sequence and readiness gates before the subsequent Phase 3 execution update. Their open statuses were superseded by the Phase 3 completion record dated 12 December.

- **P2-01 / PP-078:** The Overview readiness rail and details disclosure are Done with retained evidence.
- **P2-02 / PP-079:** Bounded interactive chart cards are in progress; automated checks pass, while the required authenticated browser review waits for local sign-in. See [PP-079 evidence](../evidence/ui-modernization/PP-079.txt).
- **P2-07 / PP-080:** Three-act Overview; blocked until PP-078 and PP-079 pass.
- **Investigation IA / PP-081–PP-082:** Product Intelligence master-detail and safe Overview/Product Intelligence URL state; execute after their ticket dependencies pass.
- **P1-03 / PP-083:** Feedback Explorer and feedback-targeting actions remain blocked by the unresolved taxonomy-filter contract. Do not add browser-side filtering.

**Execution update, 11 December 2026:** PP-079's focused and full Vitest suites, production build, and diff check passed. Its requested browser observation at `localhost:5173` stopped at Sign In because no disposable credential was provided. PP-079 is not complete, so dependent PP-080 and PP-081 remain paused.

**Superseding Phase 3 completion update, 12 December 2026:** PP-077–083 completed with retained evidence. P1-03 was resolved through the recorded Product Owner disposition, and PP-083 completed its authorized server-side provider/taxonomy scope. See [Phase 3 storytelling, charts, and explorer](phase-3-storytelling-charts-explorer.md).

### Phase 4 — original hold, superseded 13 December 2026

- **P2-06:** Add contextual templates and drag-and-drop at Data Ingestion Step 1 without changing preview/confirmation behavior.
- **P2-04:** Humanize history and conflict diagnostics, with technical details disclosed progressively.
- **P2-03:** Keep Conflict blank-default and empty states safe; harden tables at narrow widths and 200% zoom.
- **QA acceptance:** Complete authenticated WCAG 2.2 AA and responsive QA in `QA_ACCEPTANCE_REPORT.md`.

**Superseding authorization and completion, 13 December 2026:** The Product Owner approved the Phase 3 visual review and authorized Phase 4. PP-084–087 are complete with ticket evidence, axe results, authenticated keyboard/viewport observations, and full-suite/build/diff checks. See [Phase 4 Admin workbench and QA acceptance](phase-4-admin-workbench-qa.md) and the [Phase 4 milestone brief](../PHASE_4_MILESTONE_BRIEF.md). The hold above records the prior plan only.

## Phase 2 execution references — 11 December 2026

- [UI design tokens and components](ui-design-tokens-and-components.md) records the delivered token matrix, eight-state rules, shared component inventory, and accessibility limits.
- [Phase 2 design system and shell](phase-2-design-system-shell.md) records ticket outcomes and acceptance evidence. PP-075, PP-076, and PP-077 are Done; PP-077's provider-chip removal and reduced-motion observation are documented in its dated follow-up.
- [Phase 2 milestone brief](../PHASE_2_MILESTONE_BRIEF.md) and the [PP-075](../../tickets/PP-075.md), [PP-076](../../tickets/PP-076.md), and [PP-077](../../tickets/PP-077.md) ticket files retain readiness, acceptance criteria, and execution order.

## Phase 2 boundary and handoff

The Phase 2 implementation is limited to PP-075, PP-076, and PP-077, in that order, with dependencies recorded in the ticket files and [Phase 2 milestone brief](../PHASE_2_MILESTONE_BRIEF.md). Phase 2 is Done. Phase 3 is authorized only within [the Phase 3 milestone brief](../PHASE_3_MILESTONE_BRIEF.md), which governs the ticket sequence and hold points. The Phase 4 hold was the state of this 11 December plan; the Product Owner approved the visual review and authorized Phase 4 on 13 December. PP-084–087 are complete, as recorded in [Phase 4 Admin workbench and QA acceptance](phase-4-admin-workbench-qa.md).
