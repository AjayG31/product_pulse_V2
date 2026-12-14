# Overview Dashboard story planning

**Date:** 13 December 2026  
**Planning brief:** [Overview Dashboard Story](https://chatgpt.com/space/page_8a7672891dc08191af2413c704c7e6cf)  
**Status:** Planning only. No application code or implementation ticket was authorized.

## User direction

On 13 December 2026, the Product Owner chose the first Overview decision as: where to investigate by finding where concerns concentrate across products, suppliers, or batches. The choice sets the dashboard's primary task; it does not settle which data fields or alert states can be shown.

## Read-only dashboard review

On 13 December 2026, an inspection of the workspace after Phase 4 found a readiness/context rail, four grouped KPI cards, defect trends, category breakdown, and a top-five affected-products view. The `LOCAL_DEMO` path also displays a provisional-comparison card and a separate “Emerging Defect Insights” section with repeated state, counts, coverage, and comparison details. The local Phase 4 handoff says the user's demo path is `LOCAL_HYBRID`, which does not provide the `LOCAL_DEMO` comparison endpoint.

The inspected UI calls `/dashboard/summary`, `/readiness`, `/dashboard/trends`, and `/products`; API contracts also name supplier/batch comparisons, returns by reason, unclassified-feedback trends, and severity distribution. On the reviewed backend contract, no severity-distribution points were returned. Supplier and batch views require verification against actual provider-specific responses and linked values before they are planned as implemented data.

The inspected backend populates `feedback_records_analyzed` with the classified count, and uses that same count as the classification-coverage numerator, while the frontend labels the value “Eligible source records.” The approved contract's intended meaning needs resolution before the dashboard combines, removes, or relabels those measures. Classification coverage, source coverage, and detection coverage are separate concepts.

## Design direction and boundaries

The proposed story for review is data confidence and freshness → change over time → concentration by product/category and supported supplier/batch dimensions → matching product or feedback evidence. A daily heatmap may fit returned day-level complaint counts if incomplete coverage stays explicit and an accessible text or table equivalent remains. A ranked dot view or labeled matrix can compare category/product counts; a funnel does not match the returned data's structure, and a radial chart needs a meaningful comparable scale.

On 13 December 2026, detection activation, incident-producing current results, and automatic notifications remained gated under `AGENTS.md`; `DETECTION_SPEC.md` retained calibration gates and `ALERT_SPEC.md` remained Draft. The dashboard plan must not present observed counts as active warnings, severity rankings, or validated risk while those gates remain closed. The interaction contract retains equivalent keyboard/focus details, Enter/Space expansion, and predictable focus entry and return, consistent with the UI modernization roadmap.

## Open decisions

- Define whether “concern” means observed concentration in classified defect feedback or a separately gated detection/alert state.
- Confirm the approved meaning of `feedback_records_analyzed` relative to eligible records and classification coverage.
- Verify which supplier and batch comparison endpoints return usable linked data for selected providers and time ranges.
- Select the visual treatment only after data comparability is confirmed.

## Sources

- `docs/PRD.md` §6.2
- `docs/API_SPEC.yaml`
- `docs/UI_SPEC.md` §§4.2 and 5.1–5.3
- `productpulse/dashboard_api.py` and `productpulse/api_schemas.py`
- `docs/wiki/ui-modernization-roadmap.md`
- `docs/wiki/phase-3-storytelling-charts-explorer.md`
- `docs/wiki/phase-4-admin-workbench-qa.md`
- `docs/DETECTION_SPEC.md` and `docs/ALERT_SPEC.md`
- `C:\Users\suraj.thakkar\AppData\Local\Temp\ProductPulse-Phase4-handoff-2026-12-13.md`

## Superseding clarification — 13 December 2026

Later on 13 December 2026, the Product Owner defined “concerns” as observed concentration in classified defect feedback, with coverage and freshness shown beside it. Alert integration was deferred to a later approved scope. This resolves the first open decision above; it does not activate warning or detection outputs.

The same day's source review confirmed that `/dashboard/trends` accepts `supplier_batch_comparison` and emits a combined supplier–batch series key with linkage status. The Overview did not call this metric at the reviewed workspace state. The distinction between preserving supplier–batch pairs and producing separate supplier or batch summaries remained open in the planning brief.

Later on 13 December 2026, the Product Owner chose to preserve supplier–batch pairs in the concentration view and exclude separate supplier or batch totals from this scope. The user's choice keeps the relationship visible and does not settle the separate `feedback_records_analyzed` definition or visual treatment.

Later on 13 December 2026, the Product Owner defined `feedback_records_analyzed` as the classified count for this dashboard, shown once with the eligible-source denominator and classification-coverage percentage. The current “Eligible source records” helper needs clarification before implementation; the approved fields and calculations remain subject to the existing specification approval gates.

Later on 13 December 2026, the Product Owner accepted a day-level calendar heatmap for change over time and a product treemap inside one “Where to investigate” parent. Selecting a product reveals supplier–batch pairs and matching evidence. Returns remain a separate group for records, units, and reasons. This is a planning direction; the implementation milestone has not been authorized.

## Superseding visual direction and pre-ticket data check — 13 December 2026

The Product Owner approved the four-part story: **Trust the picture → See what is changing → Find where to investigate → Inspect the matching evidence**. This supersedes the preceding calendar-heatmap default and product-treemap direction. The dashboard should avoid generic bar, column, and donut charts, keep the existing Operate visual system, meet WCAG 2.2 AA, and fit approximately one desktop viewport.

- **Trust:** Show the classified count once, its eligible-record denominator, coverage percentage, and freshness with a compact segmented coverage strip. Use patterns and labels for unclassified/unknown states. Place Returns record and unit totals in the same headline zone and disclose reasons on demand.
- **Change:** Default to an Annotated Signal Pulse over daily UTC counts. Show the API's unique defect-bearing count once as the selected-window total in the pulse header. Highlight non-zero days with clickable and keyboard-operable event nodes; place a separate Coverage Ribbon directly under the axis. Solid, hatched, and dashed patterns distinguish coverage without color alone. Keep `Pulse` ↔ `Calendar` ↔ `Table` inside a fixed-height visual frame.
- **Investigate:** Use one bounded **Where to investigate** parent with `Products` | `Defect categories` | `Supplier–batch pairs` tabs and a `Visual` ↔ `Table` toggle. Use ranked Cleveland Dot Plots. Show `LINKED` and `LINKAGE_PENDING` through distinct node shapes and explicit labels. Selecting a product reveals its supplier–batch pairs; selecting a pair opens matching feedback evidence.
- **Inspect:** The matching evidence drawer must preserve product, supplier–batch, UTC date window, provider, and taxonomy context. Keyboard focus enters the drawer on open and returns to the triggering control on close.

The pre-ticket endpoint check is complete. Product-selected concern-pair counts should come from `GET /dashboard/trends` with `metric=supplier_batch_comparison` and `product_id`, retaining the same UTC date window, provider, taxonomy, and linkage status. `/products/{product_id}` association counts include linked feedback generally and do not provide pair-level pending counts; they are not the concern metric source. Existing `/feedback` filters can provide matching records for the evidence drawer. The current API does not return a full product × defect-category matrix in a single response, so the initial scope omits the optional Dot Matrix.

The planning sketch proposes a 220px maximum for the Pulse/Calendar/Table visual frame and 252px for ranked dot/table tracks. Acceptance should target a 1440×900 desktop view without page overflow; shorter/narrower layouts may use one document scrollbar and must not create nested card/chart scrollbars. Long table views must paginate or open an overlay rather than clip records. These are planning bounds pending ticket-level layout and responsive acceptance details.

The Product Owner subsequently settled the denominator label and helper: inline **Eligible records**, with an accessible hover/focus info control reading “Eligible records are validated feedback records in the selected UTC date range and filters. Coverage = classified ÷ eligible.” The backend applies the selected date window and relevant filters before computing the denominator. This resolves the prior copy gate and is recorded in Decision Register v2.9 and UI_SPEC v0.5.2. No application code has been authorized; the implementation milestone still requires explicit approval.

The implementation-ready scope is tracked as [PP-088](../../tickets/PP-088.md) with the one-ticket [Overview Story milestone brief](../OVERVIEW_STORY_MILESTONE_BRIEF.md). The user approved the design and data decisions; the milestone awaits its separate bounded implementation approval under `AGENTS.md`.

## Superseding visual direction — 14 December 2026

On 14 December 2026, the Product Owner authorized PP-089 to supersede the 13 December Overview visuals: two executive KPI cards; an API-returned date-bucket Heatmap default with separate Pulse and paginated Table modes; a Visual/Table investigation workbench with Products, Defect Categories, and Supplier–Batch Pairs views; and a filter-scoped Matching Evidence drawer. This changes presentation only and preserves API_SPEC v1.6.1, the provider/taxonomy filters, null/unavailable semantics, WCAG 2.2 AA, and gated detection/notification behavior. See [UI_SPEC §13.5](../UI_SPEC.md), [Decision Register PP-089 disposition](../DECISION_REGISTER.md), [PP-089 ticket](../../tickets/PP-089.md), and [PP-089 milestone brief](../OVERVIEW_VISUAL_CRAFT_MILESTONE_BRIEF.md).

As of 14 December 2026, PP-088 had no completion evidence file and remained Planned. PP-089 is therefore authorized but not implementation-ready until PP-088's required checks and authenticated browser observations pass. This gate was recorded in the ticket and brief; approval does not bypass it.

## Product Owner verification clarification — 14 December 2026

Later on 14 December 2026, the Product Owner clarified that a separate Business User browser check is not needed before the shared Overview redesign because the Admin session uses the same synthetic data. Automated axe/RTL role coverage for both roles remains in PP-089. The old visual viewport checks were deferred to PP-089. PP-088 is superseded for visual acceptance and is not marked Done; see [PP-089](../../tickets/PP-089.md) and the [milestone brief](../OVERVIEW_VISUAL_CRAFT_MILESTONE_BRIEF.md).
