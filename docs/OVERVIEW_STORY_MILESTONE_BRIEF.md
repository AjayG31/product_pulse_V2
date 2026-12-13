# Overview Dashboard Story Refresh — Milestone Brief

**Date:** 13 December 2026  
**Status:** Prepared for Product Owner milestone approval; no implementation has started.  
**Plan:** [Overview Dashboard Story](https://chatgpt.com/space/page_8a7672891dc08191af2413c704c7e6cf)  
**Ticket:** [PP-088 — Rebuild Overview as a bounded investigation story](../tickets/PP-088.md)

## Authorization boundary

This proposal covers one implementation ticket, PP-088. The Product Owner approved the story flow, data consolidation, visual direction, data-source choice, and denominator helper copy on 13 December 2026. This milestone approval is still required before any application code changes. It does not authorize API changes, migrations, alert/detection activation, incidents, notifications, real-data mutation, commit, push, merge, or deployment.

## Bounded scope

Build the Overview as **Trust the picture → See what is changing → Find where to investigate → Inspect the matching evidence**. Group the classified count, eligible denominator, coverage, freshness, and Returns records/units in the headline zone; disclose return reasons on demand. Use the patterned coverage strip, default Annotated Signal Pulse with Coverage Ribbon and `Pulse`/`Calendar`/`Table` modes, and one bounded Cleveland Dot Plot investigation parent with Products, Defect categories, and Supplier–batch pairs tabs plus Visual/Table modes. Provide a keyboard-operable focus-managed evidence drawer.

Target approximately one 1440×900 desktop viewport. Cap the Pulse/Calendar/Table visual frame at 220px and the ranked visual/table frame at 252px. Preserve separately labelled `LINKED` and `LINKAGE_PENDING` daily streams and their corresponding coverage states in the Signal Pulse. Use one document scrollbar on smaller viewports, no nested chart/card scrollbars, pagination rather than clipping, and a scroll-locked overlay when the evidence drawer is open. Meet WCAG 2.2 AA: normal text contrast ≥4.5:1; large text and control/focus indicators ≥3:1; pointer targets at least 24×24 CSS px where applicable; preserve readable, non-color-only state cues.

### Exclusions

- Backend/API schema or data calculation changes; PRD changes; new dependencies.
- Separate supplier or batch totals; product × category Dot Matrix; treemap; generic bar, column, or donut charts.
- Alert integration, warning/risk inference, detection activation, incidents, notifications, or external actions.
- Any change to Product Intelligence or Admin business behavior.

## Governing sources and readiness findings

- Requirements: PRD v2.0 §§6.2–6.3; AGENTS.md.
- Approved presentation contract: UI_SPEC v0.5.2 §13.2, with accessibility rules in §§1.1, 5, 9, and 13.4.
- Approved decisions: Decision Register v2.9 Overview Dashboard disposition, including “Eligible records” label and helper copy.
- API: API_SPEC v1.6.1 remains unchanged. `/dashboard/summary` provides the classified numerator/count, denominator, coverage, freshness, returns, units, and unique defect count. `/dashboard/trends` provides UTC complaint/category/product/pair/reason series with coverage and linkage statuses. Product-selected pairs use `supplier_batch_comparison` filtered by `product_id`, UTC range, provider, and taxonomy. `/products/{product_id}` association counts are not the selected concern-count source. `/feedback` supplies matching evidence under existing filters. A full product × category matrix is not returned by one current endpoint and is excluded.
- Existing UI: Overview is implemented in `frontend/src/demo.tsx`; reusable chart/table frames are in `frontend/src/AnalyticsChartCard.tsx`; the current card and chart regions are 540px/380px and need an Overview-specific compact frame. Tests exist in `DemoDashboard.test.tsx` and `AnalyticsChartCard.test.tsx`; `QAAccessibility.test.tsx` already provides axe-core coverage.
- Tooling: Node ≥22.22.0, npm 11.20.0, React/MUI/Recharts, Vitest, RTL, and axe-core are already installed and approved. No new package is required. Use the direct npm commands listed in PP-088; `scripts/check.ps1` currently does not include PP-088 in its ticket allowlist.
- Dependencies: PP-079, PP-080, PP-082, PP-083, and PP-087 are Done with retained evidence in the current workspace. No unresolved product, API, security, or tooling decision blocks this UI-only ticket. Detection, incidents, and notifications remain fail-closed.

## Ticket order and readiness

| Order | Ticket | Readiness | Dependencies | Governing specification |
|---:|---|---|---|---|
| 1 | [PP-088](../tickets/PP-088.md) | **Implementation Ready** — rechecked 13 December 2026; recheck immediately before start | PP-079, PP-080, PP-082, PP-083, PP-087 complete with evidence | PRD v2.0; UI_SPEC v0.5.2; API_SPEC v1.6.1 unchanged; Decision Register v2.9; AGENTS.md |

## Acceptance checks and evidence

PP-088 maps automated tests to each criterion in the ticket. Planned commands:

- `npm.cmd test -- --run frontend/src/DemoDashboard.test.tsx frontend/src/AnalyticsChartCard.test.tsx frontend/src/QAAccessibility.test.tsx`
- `npm.cmd test -- --run`
- `npm.cmd run build`
- `git diff --check`

Manual authenticated Business User observation is required at 1440×900, 1024×768, 390×844, and 720×450 (or actual 200% zoom). Record story fit, no nested scrollbars, keyboard operation, focus entry/return, tooltip parity, linked/pending distinction, and visual contrast. Keep manual results separate from automated axe/RTL results. Retain the per-ticket transcript at `docs/evidence/ui-modernization/PP-088.txt`. Any failed or unavailable required check blocks PP-088 completion.

## Execution controls and risks

- Execute the single ticket only after this milestone is explicitly approved; recheck readiness immediately before starting.
- Do not change API response fields or implementations. If the accepted view cannot be built within current contracts, stop and report the blocker instead of adding an endpoint.
- Preserve the selected provider, taxonomy, filters, exact UTC windows, and source linkage on every request. Keep customer feedback text untrusted and out of logs/evidence.
- Do not imply alert state, validated risk, or production detection from observed counts.
- No commit, push, merge, or deployment is included.
