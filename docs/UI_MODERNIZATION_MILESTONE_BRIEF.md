# ProductPulse UI modernization milestone brief

**Approval:** Product Owner authorized the bounded frontend modernization in the attached prompt on 8 December 2026. The approval includes the necessary scoped UI_SPEC presentation addendum.  
**Ticket:** PP-066 — [Modernize the ProductPulse frontend presentation](../tickets/PP-066.md)  
**Status:** Authorized; implementation complete, with PP-066 visual acceptance pending.

## Scope and exclusions

Modernize the existing React/TypeScript/MUI/Recharts experience: shared branded shell and responsive Admin-aware sidebar; terminology and local-classification provenance; overview KPIs and API-backed visualizations; provisional insight card and exact feedback drill-down; product/feedback explorer; five-step Admin CSV presentation; login, conflict review, and user management theme. Preserve all backend authorization, API and database contracts, existing workflow logic, data provenance, manual/30-second refresh, and all pending production gates.

Exclude backend/API changes, database migrations/reset/reimport, OpenAI calls, email, detection activation, severity/risk assignment, incident or notification creation, new dependencies, Playwright/GitHub Actions, and external Git/deployment actions.

## Execution order and readiness

| Order | Ticket | Readiness | Dependencies | Governing specification |
|---:|---|---|---|---|
| 1 | PP-066 | Implementation Ready after PP-065; PP-062 through PP-065 are Done with retained evidence | PP-062, PP-063, PP-064, PP-065 complete | AGENTS.md; PRD v1.9; UI_SPEC v0.4.7; Tech Stack v1.2.1; API_SPEC v1.5.7; Data Model v1.6.1; Security v1.1; Decision Register v2.6; Definition of Done; Detection Specification v1.2 scoped LOCAL_DEMO clause |

The React/TypeScript/MUI/Recharts stack and Vitest/React Testing Library are already installed and approved. The existing API supplies the current KPI, trend, product, feedback, and provisional-trend data. The only specification update is the Product Owner-authorized UI_SPEC v0.4.7 presentation addendum. PB-01 and DAI-06 remain pending and do not block this UI-only scope because no production warning state is activated or inferred.

## Acceptance checks and evidence

PP-066 acceptance criteria and per-criterion automated checks are in the ticket. The required full command is `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check.ps1 -Ticket PP-066`; it runs full backend pytest, full frontend Vitest, frontend type-check/production build, OpenAPI contract, and Bandit. Retain the runner transcript and a ticket review at `docs/evidence/ui/PP-066.txt` and `docs/evidence/ui/PP-066-review.md`.

Responsive layout, keyboard navigation, and visual hierarchy require reproducible manual browser observation, recorded in the review with the exact steps and without credentials or raw feedback. No application data setup or import is part of this milestone.

Automated checks passed on 8 December 2026. The browser access host was unavailable, so the ticket remains in progress pending the manual observations listed in [`docs/evidence/ui/PP-066-review.md`](evidence/ui/PP-066-review.md).

## Risks and hold points

- Existing production warning metrics remain null/PENDING_DEFINITION in secondary status.
- Trend/category/top-product visualizations show only API-returned values and coverage states; unavailable values stay unavailable.
- Emerging trends remain provisional, read-only, and without severity, incidents, or notifications.
- A security/authorization issue, mandatory check failure outside ticket scope, or need for API/business-rule changes stops the affected work under AGENTS.md.
