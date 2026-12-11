# ProductPulse Holistic UI/UX Audit

**Audit date:** 11 December 2026  
**Scope:** Current Admin and Business User experience, plus approved UI_SPEC surfaces and important system states  
**Method:** Expert-led source review, two independent UX assessments, and a limited local browser observation  
**Status:** Audit report complete; authenticated visual coverage and the auth/session stop item remain open

## Executive assessment

ProductPulse has a solid functional base: the current experience distinguishes Admin-only work, carries explicit analysis-engine and taxonomy choices, preserves synthetic-data warnings, and gives CSV imports a five-step flow with preview counts and a confirmation boundary. The dashboard also makes several important limits visible, including pending production warning definitions and provisional local trends.

The highest-value improvements are to make the selected provider and stored-result provenance agree everywhere, let investigators reach the full result set with the filters described in the UI specification, and give Admins human-comparable evidence before they resolve a conflict. The shared overview can also make evidence completeness and the next investigation clearer without adding risk or incident claims.

One potential session-expiry issue meets the repository's security stop condition. It is reported below with a proposed remediation, but was not probed further or changed. Detection, incident, and notification surfaces remain gated as specified; this audit does not authorize activation.

| Priority | Finding | Main audience |
|---|---|---|
| P1 | Expired sessions may leave protected UI state visible — **security hold** | All users |
| P1 | Persistent shell labels can contradict the selected analysis provider | All users |
| P1 | Feedback and product lists stop at one page of 50 results | Business Users, Admins |
| P1 | Conflict decisions lack readable existing-versus-incoming evidence | Admins |
| P2 | Overview omits the specified role-visible readiness projection | All users |
| P2 | Charts and their data tables do not lead into matching investigations | Business Users, Admins |
| P2 | Several Admin tables have unverified narrow-screen usability risk | Admins |
| P2 | Technical status codes need a plain-language status and next step | Admins |
| P2 | Provider/taxonomy setup assumes prior knowledge | All users |
| P2 | The ingestion start area gives secondary resources equal prominence | Admins |
| P2 | The overview has more equal-weight panels than its triage job needs | All users |
| P2 | In-app location and analysis context are not preserved in browser history | All users |
| P3 | Sign-in repeats the product descriptor | All users |
| P3 | Color choices are split between theme tokens and component literals | Product team |

No P0 issue was confirmed in this audit. Priority indicates user impact and task risk, not authorization to implement a change.

## Audit boundary and evidence

The review compared the current React/MUI screens with [PRD v2.0](PRD.md) and the approved [UI_SPEC v0.5.0](UI_SPEC.md). It covered sign-in and forced password change; shared Overview, Product Intelligence, and Feedback Explorer; Admin Data Ingestion, Conflict Review, and User Management; and the approved-but-not-exposed incident and Admin settings surfaces.

The main evidence is in [App.tsx](../frontend/src/App.tsx), [auth.tsx](../frontend/src/auth.tsx), [demo.tsx](../frontend/src/demo.tsx), [ingestion.tsx](../frontend/src/ingestion.tsx), [conflicts.tsx](../frontend/src/conflicts.tsx), and [users.tsx](../frontend/src/users.tsx). The implementation scope and its remaining visual acceptance gate are documented in the [PP-066 review](evidence/ui/PP-066-review.md).

The local app was viewed at the signed-out screen at approximately 989×613 and 319×613 CSS pixels. The sign-in page rendered at both widths without page-level horizontal overflow. The product descriptor appeared twice on that screen. No credentials were entered, and no import, account change, conflict decision, detection action, or notification action was performed. The available app session was signed out, so authenticated Admin and Business User screens could not be visually inspected. The earlier PP-066 visual acceptance record likewise says role-specific visual acceptance is pending.

The audit used expert heuristic review as requested; it did not include participant recruitment, user interviews, or direct user validation. The Impeccable deterministic detector was attempted by the independent source assessor but could not run: engine 0.1.35 is not installed, and the launcher could not create its cache because setup requires network access and write permission. Setup was not retried. Source and expert review continued; no detector result is claimed. No test, build, database, migration, or application-code change was made for this audit.

The design assessment's provisional heuristic score was **22/40 (55%, “Acceptable” in that rubric)**: visibility of status 3/4; real-world language 2/4; user control 2/4; consistency 3/4; error prevention 3/4; recognition over recall 2/4; flexibility/efficiency 2/4; minimalist design 2/4; recovery 2/4; contextual help 1/4. Treat this as a structured expert prompt, not a usability benchmark. Contrast, keyboard focus, assistive-technology behavior, touch sizing, and authenticated responsive layouts were not fully verified.

## Documentation synchronization

The governing documents are recent: [PRD v2.0](PRD.md) is dated 9 December 2026 and [UI_SPEC v0.5.0](UI_SPEC.md) records the scoped UI and LOCAL_HYBRID amendments through 9 December. They are useful and current as product/design baselines, but they are **not a one-to-one description of the frontend currently exposed in code**.

The difference is partly intentional and documented: incident, lifecycle, notification, and broader Admin settings surfaces are specified but not exposed, and their prerequisites remain gated. The current navigation has six pages, while the spec has additional approved target surfaces. Separately, this audit records apparent implementation/spec mismatches in P1-01 through P2-02: 401 session clearing, provider provenance labels, list pagination/filter coverage, readiness display, and chart drill-down. The PP-066 review accurately records its human visual acceptance as pending. So the documentation is recent, while UI implementation alignment is incomplete; treat specified-but-gated surfaces as planned/gated, and resolve the concrete behavior gaps through approved tickets rather than silently rewriting the spec.

## Current experience and approved-surface coverage

| Experience | Current state | Audit note |
|---|---|---|
| Sign-in and forced temporary-password change | Present | Sign-in was visually observed while signed out. Session-expiry behavior is a security hold; see P1-01. |
| Overview Dashboard | Present for both roles | Shows six primary metrics, operational freshness, three chart panels, and a provisional insight. A readiness projection and incident list are not present in the current frontend. |
| Product Intelligence | Present for both roles | Search and product details distinguish linked and linkage-pending counts. Result paging is not exposed. |
| Feedback Explorer | Present for both roles | Search, source type, record details, evidence, and provenance are present. General results expose only a single 50-row request and a small filter set. |
| Data Ingestion | Present for Admins | Five-step workflow, five file types, preview, row outcomes, confirmation, and processing history are implemented. Keep the explicit confirmation and synthetic-only guardrails. |
| Conflict Review | Present for Admins | Queue, decision note, and decisions are implemented. The detail view displays hashes rather than a human-readable comparison. |
| User Management | Present for Admins | Provision, reset, deactivate, confirm, and pagination states are implemented. Visual behavior at narrow widths remains unverified. |
| Alerts & Incidents, investigation timeline/notes, lifecycle actions, manual alert preview | Specified; absent from current navigation | These are approved design surfaces whose detection/notification prerequisites remain gated. Do not activate them through presentation work. |
| Taxonomy, detection/notification rules, recipients/groups/routes, operations, source coverage, audit views | Specified; absent from current navigation | Admin settings remain incomplete in the UI. Respect owning ticket readiness and decision gates before implementation. |
| Public registration, self-service password recovery, Viewer role | Deliberately absent/out of scope | No gap is recommended here; keep the documented two-role model and out-of-band reset flow. |

Navigation is currently role-filtered in the UI and backend authorization remains the authority. UI visibility must not be treated as permission enforcement. Provider provenance, taxonomy version separation, feedback source text handling, and all detection/notification gates are product contracts to preserve.

## Prioritized findings

### P1 — P1-01: Expired sessions may leave protected UI state visible — security hold

**Evidence:** `AuthProvider` requests the session during startup in [auth.tsx](../frontend/src/auth.tsx#L37-L62). The approved UI specification says a 401 must clear stale client session state and return to Login ([UI_SPEC §8](UI_SPEC.md#L325-L328)). The independent review stopped at this point under the repository's security rule.

**Impact:** If an API session expires while a user is in the workspace, data already rendered in component state may remain on screen even though the server no longer accepts the session. This is a potential privacy/session-state issue; no exploit or unauthorized API access was tested or established.

**Proposed remediation:** After explicit direction, verify with an authorized synthetic session and use a shared 401 handling path to clear the local user/CSRF state and protected view data, then return to sign-in. Do not automatically replay a mutation after re-authentication. **No further auth-path inspection or code change is authorized by this audit.**

### P1 — P1-02: Persistent provider labels can contradict the selected analysis stream

**Evidence:** The header selector offers OpenAI, Local Classification, and Local Hybrid Classification ([demo.tsx](../frontend/src/demo.tsx#L203-L230)). The persistent sidebar and header labels remain “LOCAL CLASSIFICATION / Rule-based · synthetic source data” and “Local · rule-based” regardless of that selection ([App.tsx](../frontend/src/App.tsx#L337-L342), [App.tsx](../frontend/src/App.tsx#L384-L385)).

**Impact:** A user can select or investigate another provider's stored results while the shell describes them as local, synthetic, rule-based results. This weakens confidence in counts and obscures the provider separation required by the product.

**Opportunity:** Make the persistent provenance indicator reflect the selected provider and the provenance returned for the records. Describe only what is known; do not imply that live OpenAI processing is active merely because OpenAI is selected. Keep Local Hybrid's synthetic-only boundary visible and distinct.

### P1 — P1-03: Feedback and product investigation stop at a single 50-result request

**Evidence:** Product search sends `page_size=50` without a page parameter or pagination controls ([demo.tsx](../frontend/src/demo.tsx#L669-L688), [demo.tsx](../frontend/src/demo.tsx#L720-L734)). General feedback search requests 50 records sorted by event time but has no page parameter or pagination controls; the visible filters are free-text query and source type, plus product context when drilled in ([demo.tsx](../frontend/src/demo.tsx#L793-L816), [demo.tsx](../frontend/src/demo.tsx#L850-L881)). UI_SPEC expects server pagination and broader investigation filters, including time and linkage/classification context ([UI_SPEC §3](UI_SPEC.md#L75-L83), [UI_SPEC §4.4](UI_SPEC.md#L151-L163)).

**Impact:** Older or lower-ranked records can be unreachable once a result set exceeds 50, and routine investigations depend on knowing an ID or a search phrase. This limits both roles' ability to trace a signal back to source evidence.

**Opportunity:** Use the existing server pagination contract and expose the API-supported investigation filters in a compact, scannable filter bar. Keep filters in sync with the selected provider/taxonomy context and carry only compatible filters into detail navigation.

### P1 — P1-04: Conflict decisions lack human-comparable existing/incoming evidence

**Evidence:** Conflict detail shows identifiers and existing/incoming SHA-256 hashes before presenting “Keep existing,” “Apply incoming reference,” or “Dismiss” ([conflicts.tsx](../frontend/src/conflicts.tsx#L346-L380)). The panel does not show a readable field-level difference.

**Impact:** An Admin is asked to make a consequential resolution based on identity and opaque hashes, without being able to recognize what value would be kept or applied.

**Opportunity:** Confirm what comparison data the approved API/spec safely provides. If available, show the relevant fields side by side with clear “existing” and “incoming” labels. If the contract does not provide safe comparison data, state that limitation and avoid fabricating values or expanding data exposure; record the API/spec dependency before changing the flow.

### P2 — P2-01: Overview freshness does not include the specified readiness projection

**Evidence:** The current dashboard requests summary, trends, provisional trend, and products ([demo.tsx](../frontend/src/demo.tsx#L382-L402)); no `/readiness` request appears in the frontend source. Its operational block presents freshness, job counts, import/classification times, and pending warning definitions ([demo.tsx](../frontend/src/demo.tsx#L521-L540)). UI_SPEC also calls for the role-visible readiness states for detection, monitoring coverage, processing, automatic notification, manual confirmation, and provider availability ([UI_SPEC §1.1](UI_SPEC.md#L19-L31), [UI_SPEC §4.2](UI_SPEC.md#L121-L134)).

**Impact:** Users can see processing freshness but cannot distinguish an intentionally inactive feature from an unknown or unavailable state using the approved readiness projection.

**Opportunity:** Add a compact, informational readiness view from the approved endpoint. Keep `UNKNOWN` and `INACTIVE` explicit, do not style them as healthy or as zero defects, and do not enable actions from the projection. Detection and notification activation remain gated.

### P2 — P2-02: Charts and accessible chart tables do not provide matching investigation actions

**Evidence:** Chart panels are rendered as images with accessible labels, while their data table is behind a collapsed `<details>` section ([demo.tsx](../frontend/src/demo.tsx#L326-L337), [demo.tsx](../frontend/src/demo.tsx#L545-L589)). The inspected chart components do not expose point-selection handlers. UI_SPEC expects chart points to open a compatible product/feedback result while carrying supported filters ([UI_SPEC §4.2](UI_SPEC.md#L129-L132)).

**Impact:** Users can read the aggregate but have to restart their search to examine the source records behind it; keyboard and screen-reader users also need an equivalent path from the data table.

**Opportunity:** Provide an accessible “Explore records” action for chart points and equivalent row actions in the expanded table. Carry only filters supported by the destination endpoint; do not reinterpret a chart as a warning or incident.

### P2 — P2-03: Several Admin data tables need a narrow-screen and zoom check

**Evidence:** Conflict and user tables are rendered without the `TableContainer` used around some other tables ([conflicts.tsx](../frontend/src/conflicts.tsx#L285-L318), [users.tsx](../frontend/src/users.tsx#L308-L342)); ingestion uses a wrapper for preview/history ([ingestion.tsx](../frontend/src/ingestion.tsx#L536-L559), [ingestion.tsx](../frontend/src/ingestion.tsx#L635-L679)). UI_SPEC requires no page-level horizontal overflow and a responsive row/card presentation or keyboard-usable contained scroller ([UI_SPEC §6](UI_SPEC.md#L296-L304)).

**Impact:** The multi-column queues may become difficult to use on phones or at high zoom. This is a structural risk from source review, not a reproduced overflow defect; authenticated narrow-screen pages were unavailable during this audit.

**Opportunity:** Verify these screens at 390×844 and 200% zoom. If a contained scroller is used, ensure keyboard access and preserve identity, status, and action information. Otherwise use a compact row/card layout.

### P2 — P2-04: Admin status copy favors machine vocabulary over next steps

**Evidence:** Conflict rows/details display enum-like values directly, including conflict kind and state ([conflicts.tsx](../frontend/src/conflicts.tsx#L285-L303), [conflicts.tsx](../frontend/src/conflicts.tsx#L346-L360)). Ingestion history exposes raw error and retry reason codes ([ingestion.tsx](../frontend/src/ingestion.tsx#L635-L660)).

**Impact:** Admins need to translate internal terms before deciding whether to retry, review, or wait. Raw codes alone slow recovery and raise avoidable support questions.

**Opportunity:** Lead with a plain-language state and next safe action; retain the exact diagnostic code in a secondary details area for support. Do not change enum values or retry eligibility.

### P2 — P2-05: Initial provider/taxonomy setup assumes prior knowledge

**Evidence:** All three exploration screens stop at the same short prompt when a provider or taxonomy has not been selected ([demo.tsx](../frontend/src/demo.tsx#L199-L201), [demo.tsx](../frontend/src/demo.tsx#L476), [demo.tsx](../frontend/src/demo.tsx#L706), [demo.tsx](../frontend/src/demo.tsx#L840)). The top-level selectors are visible in the shell ([App.tsx](../frontend/src/App.tsx#L379-L385)).

**Impact:** A new user must infer how provider and taxonomy choices change the visible records and aggregates, and why changing the provider clears the selected taxonomy.

**Opportunity:** Add short, plain-language helper text near the controls and an always-visible selected-context summary: which stored provider stream is being viewed, which taxonomy version applies, and that streams/versions are not pooled. Do not silently choose a version.

### P2 — P2-06: Ingestion entry presents secondary resources beside the primary action

**Evidence:** Before file mapping, the page presents multiple template links, synthetic sample/manifest links, CSV type, and file selection in one sequence ([ingestion.tsx](../frontend/src/ingestion.tsx#L421-L468)). The five-step framing and preview counts are good existing scaffolding ([ingestion.tsx](../frontend/src/ingestion.tsx#L421-L427), [ingestion.tsx](../frontend/src/ingestion.tsx#L515-L559)).

**Impact:** First-time Admins must scan many resources before knowing which one applies to their chosen import.

**Opportunity:** Keep the five steps, but group the relevant template/sample with the selected CSV type and make the next action dominant. Keep all file types, mapping, preview, and confirmation behavior unchanged.

### P2 — P2-07: Overview panels compete for attention during triage

**Evidence:** The current overview stacks six equal-grid primary KPI cards, operational status, three charts, a data-window panel, and a provisional insight panel ([demo.tsx](../frontend/src/demo.tsx#L517-L656)). Important caveats are present and should remain.

**Impact:** Users must decide which of many panels deserves attention before understanding whether the evidence is complete and what changed.

**Opportunity:** Lead with one compact evidence/completeness summary, then show the most relevant change and its route to source records. Move detailed freshness and all chart panels into a progressive evidence area. Preserve API-returned units, UTC boundaries, coverage caveats, and the provisional label.

### P2 — P2-08: Workspace location and analysis context are ephemeral

**Evidence:** The selected page, provider/taxonomy context, and selected product/feedback are held in component state ([App.tsx](../frontend/src/App.tsx#L266-L291)); navigation changes this state without route/location updates. The UI specification intentionally leaves exact route URLs unselected, so this is an improvement opportunity rather than a contract violation.

**Impact:** Refreshing or using browser Back does not provide a reliable way to return to the same result context; investigations are harder to resume or share.

**Opportunity:** Introduce stable URLs for page and safe investigation context when implementation is authorized. Preserve browser history, restore focus to the main heading after page changes, and avoid putting sensitive feedback text in URLs.

### P3 — P3-01: Sign-in repeats the product descriptor

**Evidence:** `Brand` already renders “Product Quality Intelligence” below ProductPulse, and `AuthBrand` renders the same line again ([App.tsx](../frontend/src/App.tsx#L101-L116)). The duplicate was visible in the local browser observation at both tested widths.

**Impact:** The sign-in header feels repetitive and uses space that could support a concise trust or account instruction.

**Opportunity:** Keep one descriptor and use the surrounding space for a single clear purpose. Preserve the existing secure sign-in model; do not add public registration or password-recovery controls.

### P3 — P3-02: Visual tokens are partly centralized and partly literal

**Evidence:** The MUI palette is centralized in [App.tsx](../frontend/src/App.tsx#L38-L70), while metric accents and chart colors are set directly in [demo.tsx](../frontend/src/demo.tsx#L236-L249) and later chart definitions.

**Impact:** A future visual direction will be harder to keep consistent, and color semantics can drift across pages. This audit did not establish a contrast failure.

**Opportunity:** If a visual refresh is approved, define a small semantic token set for ink, surface, focus, coverage, provisional, and error states. Pair every meaning with text or shape, not color alone.

## Selected bespoke design concepts

These are behavior-preserving concepts for review, not implementation specifications. The visual direction is a **Quality Signal Workbench**: a composed inspection desk rather than a generic grid of equal dashboard cards. Use a warm mineral canvas, deep ink navigation, measured teal for selected/provider context, and amber for provisional or incomplete evidence. Reserve red for explicit errors or API-returned severity. Use clear tabular numerals for counts, a compact traceability rail for source/taxonomy/UTC context, and evidence rows that feel like a review ledger. Color is always paired with status text.

### 1. Shared Overview — make evidence quality the first question

```text
┌ Overview Dashboard ───────────────── ProductPulse ───────────────┐
│ Engine [Local Hybrid ▾]  Taxonomy [Apparel v1 ▾]  UTC window […] │
├ Evidence status ─ Incomplete coverage ─ Last updated 10:42 UTC ─┤
│ Analyzed        Classified coverage      Defect feedback         │
│ 12,840          94.2% / 12,095 of …       186 records            │
├ What changed? ─ Provisional comparison ─ [Explore 24 records] ──┤
│ Observed 7 days | normalized baseline | source/classification    │
├ Product evidence ─ product · linked · linkage pending ──────────┤
│ Detailed processing / readiness states ▸                         │
└──────────────────────────────────────────────────────────────────┘
```

The counts above are illustrative labels, not ProductPulse data. The concept maps to P1-02, P2-01, P2-02, and P2-07. It makes selected context and evidence quality persistent, then gives a direct route to exact returned records without implying risk or an incident.

### 2. Investigation — turn charts and lists into one evidence trail

```text
┌ Feedback Explorer ─ 18,420 matches ─ Page 1 of 369 ─────────────┐
│ Search …  Date …  Source …  Product …  Linkage …  Classification │
├ Results ─ sort: newest UTC ────────────────────┬ Record detail ─┤
│ Source ID · UTC · Product · Link · Status      │ Original text  │
│ Source ID · UTC · Product · Link · Status      │ Evidence       │
│ …                                             │ Provider · tax │
│ [Previous] [Next]                              │ [Open product] │
└───────────────────────────────────────────────┴────────────────┘
```

The totals are illustrative. This maps to P1-03, P2-02, and P2-08. On narrower screens, the detail becomes a clear next view with a visible “Back to results” action and the compatible filters retained. Sensitive feedback text must not be serialized into a URL.

### 3. Admin workbench — separate importing from decision review

```text
┌ Data Ingestion ─────────────────────────────────────────────────┐
│ 1 Select → 2 Map → 3 Preview → 4 Confirm → 5 Process            │
│ CSV type […]   Template for this type […]   Choose file […]     │
│                                                                  │
│ Preview: 420 accepted · 8 rejected · 2 duplicates · 1 conflict  │
│ Row outcomes: status in plain language · reason · source ID     │
│ Technical diagnostics ▸                                         │
│                                         [Confirm import]         │
└──────────────────────────────────────────────────────────────────┘

┌ Conflict Review ─────────────────────────────────────────────────┐
│ Existing value                    Incoming value                  │
│ Approved API-returned field …     Approved API-returned field …  │
│ Difference summary / unavailable evidence state                  │
│ [Keep existing] [Apply incoming] [Dismiss] + required note       │
└──────────────────────────────────────────────────────────────────┘
```

This maps to P1-04, P2-03, P2-04, and P2-06. It keeps preview and explicit confirmation, separates technical codes from next steps, and requires the approved API contract to supply any comparison; it does not authorize exposing raw payloads or changing conflict semantics.

### 4. Gated incident workspace — reserve the interaction model, keep it inactive

When the owning decisions and readiness gates are approved, the product can use the same evidence ledger for an incident list, detail/timeline, notes, and manual-notification preview. Until then, keep incident-producing current results and notification actions disabled and fail-closed. The current Overview should explain returned readiness states without presenting inactivity as zero defects or unknown as healthy.

## Cross-cutting design and delivery guardrails

- Keep Admin and Business User capabilities distinct and enforce every protected action on the backend.
- Preserve provider-scoped results, explicit taxonomy versions, source identity, exact evidence, and the LOCAL_HYBRID synthetic-data acknowledgement. An acknowledgement does not prove provenance.
- Preserve all five CSV types, explicit preview/confirmation, row-level outcomes, recovery rules, and out-of-band temporary-password handoff.
- Do not enable production detection, incident creation, automatic notification, or manual confirmation before the owning readiness decisions and provider/routing gates are approved.
- Treat customer feedback as untrusted content and never place it in executable markup or in a URL.
- Use semantic headings, visible focus, keyboard-operable controls, focus restoration, readable contrast, reduced-motion support, and non-color state cues. Verify charts with both visual and table/row actions.
- Keep raw API enum values and business behavior stable; improve only their presentation and access pattern unless an approved ticket/spec separately authorizes more.

## Follow-up checks and unresolved limits

1. **Security hold:** obtain explicit direction before resuming auth/session investigation. The evidence and proposed remediation are in P1-01; do not mark it resolved based on this audit.
2. **Authenticated visual pass:** use an authorized local synthetic Admin and Business User session to inspect Overview, Product Intelligence, Feedback Explorer, Data Ingestion, Conflict Review, and User Management at desktop, 390×844, and 200% zoom. Do not import, confirm, reset users, or resolve conflicts during visual inspection. Record pass/fail and screenshots without credentials or feedback text.
3. **Detector:** install/enable the Impeccable engine in an approved environment before rerunning its deterministic source detector. This report does not claim a detector pass.
4. **Spec-to-ticket mapping:** before implementing any finding, map it to an Implementation Ready ticket and its acceptance checks. Resolve dependencies and approvals for incident, notification, readiness, or settings work first.

The audit did not modify application code or approved requirements. It provides expert design direction and a prioritized baseline for a later, separately authorized implementation milestone.
