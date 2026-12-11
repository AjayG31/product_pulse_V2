# PP-077 manual visual review

**Status:** Authenticated shell review recorded; reduced-motion visual observation and Product Owner copy disposition remain outstanding.

**Date:** 11 December 2026  
**Application:** Local ProductPulse browser session after user takeover  
**Observed role:** Administrator  
**Privacy:** No email address, credentials, or customer feedback text recorded.

## Observed results

| Viewport / role | Steps performed | Result |
|---|---|---|
| 1024px, Administrator | Viewed expanded and collapsed desktop navigation. Opened a fresh tab at the same origin after collapsing. | Pass: expanded rail was 240px and collapsed rail was 64px. The fresh page loaded with the collapsed 64px preference, confirming persistence across page instances. |
| 1023px, Administrator | Viewed Overview selectors, opened the drawer, checked its navigation contents, then pressed Escape. | Pass: Analysis engine and Taxonomy version were visible on Overview; drawer was 240px and contained role-appropriate Admin links. Escape closed it and returned focus to “Open navigation.” Manual focus cycling was not separately observed; RTL confirms the focus trap. |
| 1024px collapsed desktop rail, Administrator | Focused a collapsed navigation item with the keyboard, then moved the pointer over a collapsed item. | Pass: contextual tooltip appeared for both keyboard focus and pointer hover. |
| Authenticated header, Administrator | Opened the Profile menu. | Pass: full email, role, and Sign out were visible without awkward truncation. No specific email was retained. Enter/Space, Escape, focus return, and single sign-out are covered by RTL. |
| 1024px, Product Intelligence and Feedback Explorer, Administrator | Opened both analytical views. | Pass: Analysis engine and Taxonomy version selectors were visible on both views. |
| 1023px, Data Ingestion, Administrator | Opened the Admin workflow. | Pass: analysis-context selectors were absent. |
| Reduced-motion preference | Checked the mapped RTL test and source behavior. | Automated pass: transition duration is zero with reduced motion. Manual visual motion was not observed because browser-level preference emulation was unavailable. |

## Open product-copy finding

On Overview, the static “Local · rule-based” chip was visible while the selected analysis engine was “Local Hybrid Classification” and a taxonomy was selected. AGENTS.md defines LOCAL_HYBRID as deterministic rules plus a pinned pretrained model, so the chip may describe the selected provider incompletely. No active-processing state or provenance was inferred, and the chip was not changed.

UI_SPEC §13.1 identifies approved LOCAL_DEMO wording and its deterministic-rules/synthetic-source statement, but it does not define the selected-provider chip's wording or conditional behavior. Product Owner disposition is needed before changing the chip text, visibility, or meaning.

## Required follow-up

1. Observe the drawer with reduced-motion enabled, if available, and record the visual result. Automated coverage already confirms zero transition duration.
2. Obtain explicit Product Owner disposition for the static “Local · rule-based” chip before changing its text or conditional behavior.

The Phase 2 visual review is now awaiting the Product Owner. This record does not claim complete PP-077 acceptance or authorize Phase 3.
