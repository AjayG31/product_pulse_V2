# PP-089 Milestone Brief — Overview Visual Craft Overhaul

**Date:** 14 December 2026  
**Authorization:** The Product Owner explicitly authorized the PP-089 single-ticket milestone in the 14 December request, including the named UI_SPEC/Decision Register amendment and fresh-subagent implementation delegation. No additional milestone approval is required for PP-089.  
**Current status:** Prepared, authorized, and Implementation Ready after the Product Owner's 14 December disposition that PP-088 legacy visual checks are superseded by this redesign.

## Bounded scope

Implement only PP-089 from [the ticket](../tickets/PP-089.md). The Overview gets a two-card executive hero, an API-dated Heatmap default with Pulse and paginated Table alternatives, a radial and ranked-card investigation workbench, and a filter-scoped Matching Evidence drawer. Preserve the shared Phase 2 shell, both roles, role-appropriate read-only readiness details, API filters and values, and all fail-closed detection/notification gates.

Explicit exclusions: no changes to productpulse/, docs/API_SPEC.yaml, auth.tsx/api.ts or authentication/session behavior, calculations, schemas, provider/taxonomy filters, gated detection/incident/notification behavior, real-data mutation, external publication, commit, push, merge, or deployment.

## Governing artifacts

- PRD v2.0 §§6.2–6.3; repository AGENTS.md.
- UI_SPEC v0.5.3 §§1.1, 4.2, 5, 9, 13.2–13.5; the PP-089 amendment is explicitly approved by the Product Owner.
- API_SPEC v1.6.1 remains unchanged.
- Decision Register v3.1 PP-089 disposition.
- [PP-089](../tickets/PP-089.md) acceptance checks and [PP-088](../tickets/PP-088.md) existing API-backed UI baseline.
- Existing local frontend stack and test tooling; no new package.

## Dependency and readiness check

PP-079, PP-080, PP-082, PP-083, and PP-087 are recorded Done with retained evidence. PP-088 automated checks and the Admin `/readiness` smoke have been recorded in its evidence file. On 14 December 2026 the Product Owner clarified that the Business User browser check is unnecessary for the shared synthetic-data Overview and that the old visual checks are superseded by PP-089. Accordingly, PP-088's existing API-backed UI is the source baseline, not a ticket-completion dependency. PP-088 is not reported Done. PP-089 is **Implementation Ready**; recheck scope/readiness immediately before implementation.

The requested visual override does not resolve API fields by inference. Use only supported returned values and filters. Where contributor IDs, structured pair identities, or complete date/linkage buckets are not returned, do not claim them; show the filter-matched records wording, keep Table access, or disclose unavailable data as specified in PP-089.

## Execution order

1. Recheck PP-089 scope/readiness immediately before starting; preserve the existing API/auth/backend boundaries.
2. Delegate PP-089 implementation to one fresh-context subagent; implement this single ticket only.
3. Run mapped acceptance tests, full frontend suite, build/typecheck, and diff check. Review the changes against all seven PP-089 criteria.
4. Complete the required read-only Admin browser checks at the viewport matrix and keyboard/drawer paths. Automated axe/RTL checks still cover both Admin and Business User roles.
5. Write per-ticket PP-089 evidence and update the wiki. Mark Done only if all required gates pass; otherwise report Blocked.

## Required checks and evidence

Commands, manual checks, and retained evidence are mapped in PP-088 and PP-089. PP-089 evidence location: `docs/evidence/ui-modernization/PP-089.txt`. Manual browser evidence must not include credentials, account identifiers, or customer feedback text. Existing PP-087 axe/browser evidence is a baseline, not a substitute for PP-089 observations.

## Risks and hold points

- The current local browser opens at Sign in and has no Admin session. Do not bypass authentication or ask for credentials in chat; record live viewport/zoom observations as unavailable until an existing Admin session is available. The Product Owner deferred a separate Business User browser check; automated role coverage for both roles remains required.
- The API contract does not guarantee contributor IDs on trend points or a structured supplier/batch series key. Keep evidence claims and radial labels bounded to values and filters actually returned.
- Any new security/authorization issue stops affected implementation. Any necessary API/spec contract change requires separate approval and is outside this milestone.
- A failed or unavailable required check blocks completion. No commit, push, merge, or deployment is authorized.
