# ProductPulse UI Design Tokens and Components

**Date:** 11 December 2026  
**Source revision:** `f603b2ad6386e61d5ff74f298cd5db071917f18b` (post-PP-074 / Phase 1B)  
**Implementation status recorded for this page's source revision:** PP-075 and PP-076 were Done; PP-077 was Blocked on its then-recorded review gates. Phase 3 and Phase 4 were not authorized at that snapshot.
**Roadmap pointer:** [UI modernization roadmap](ui-modernization-roadmap.md)  
**Ticket evidence:** [PP-075](../evidence/ui-modernization/PP-075.txt) · [PP-076](../evidence/ui-modernization/PP-076.txt) · [PP-077](../evidence/ui-modernization/PP-077.txt)

This page records the reusable design-system contract for Phases 2–4. The source revision is the current post-Phase-1B commit; the work described here is in the uncommitted Phase 2 worktree. Do not treat this page as approval to begin a later phase.

**Superseding milestone note, 11 December 2026:** The Product Owner authorized Phase 3 in [the Phase 3 milestone brief](../PHASE_3_MILESTONE_BRIEF.md). The historical Phase 2 status above does not describe that later authorization or PP-077/078 evidence. Use the milestone brief and each ticket's readiness/evidence as the authority for Phase 3 execution.

## Semantic token contract

The shared palette is implemented in [`frontend/src/theme/tokens.ts`](../../frontend/src/theme/tokens.ts) and applied by [`frontend/src/theme/theme.ts`](../../frontend/src/theme/theme.ts). The MUI theme is centralized; feature views consume semantic tokens.

| Role | Token value | Use |
|---|---|---|
| Primary surface | `#FFFFFF` | Primary cards, tables, and elevated surfaces (60% base) |
| Mineral canvas | `#F4F6F8` | Main application background (30% neutral) |
| Subtle surface | `#F8FAFC` | Secondary surfaces |
| Hairline | `#E2E8F0` | Decorative dividers and card separation |
| Primary ink | `#0F172A` | Main text and hierarchy |
| Secondary ink | `#475569` | Supporting text |
| Control boundary | `#64748B` | Identifiable control outlines |
| Brand/action | `#0F766E` | Primary action, active navigation, selected state, light focus (about 7% accent) |
| Brand dark | `#115E59` | Darker selected/hover state |
| Brand light | `#CCFBF1` | Light brand surface |
| Success | `#166534` on `#F0FDF4` | Successful status, paired with label and icon |
| Warning | `#92400E` on `#FFFBEB` | Provisional, needs-review, or unknown status, paired with label and icon |
| Error | `#991B1B` on `#FEF2F2` | Error status, paired with label and icon |
| Neutral | `#475569` on `#F8FAFC` | Pending/inactive status, paired with label and icon |
| Navigation rail | `#1E293B` | Dark-slate collapsible rail, with `#F8FAFC` primary and `#CBD5E1` muted text |
| Dark-rail focus | `#5EEAD4` | Visible focus on the navigation rail |

The palette follows 60:30:10: mostly white content surfaces, cool-gray neutrals, about 7% brand accent and about 3% semantic status accents. Semantic accents communicate actual status only. Counts, KPIs, and timestamps use `tabular-nums`. Overview KPI cards use a neutral treatment; semantic color is not decorative.

### Contrast matrix

Ratios were calculated from sRGB relative luminance using the WCAG contrast formula and are asserted by `frontend/src/theme/tokens.test.ts`. Normal-text pairs require at least 4.5:1. Focus and control-boundary pairs require at least 3:1.

| Foreground / boundary on background | Measured ratio | Requirement | Result |
|---|---:|---:|---|
| Primary ink `#0F172A` on white `#FFFFFF` | 17.85:1 | 4.5:1 | Pass |
| Primary ink `#0F172A` on mineral canvas `#F4F6F8` | 16.48:1 | 4.5:1 | Pass |
| Secondary ink `#475569` on white `#FFFFFF` | 7.58:1 | 4.5:1 | Pass |
| Secondary ink `#475569` on subtle surface `#F8FAFC` | 7.24:1 | 4.5:1 | Pass |
| Brand action `#0F766E` on white `#FFFFFF` | 5.47:1 | 4.5:1 | Pass |
| White label `#FFFFFF` on brand teal `#0F766E` | 5.47:1 | 4.5:1 | Pass |
| Success `#166534` on success surface `#F0FDF4` | 6.81:1 | 4.5:1 | Pass |
| Warning `#92400E` on warning surface `#FFFBEB` | 6.84:1 | 4.5:1 | Pass |
| Error `#991B1B` on error surface `#FEF2F2` | 7.60:1 | 4.5:1 | Pass |
| Neutral `#475569` on neutral surface `#F8FAFC` | 7.24:1 | 4.5:1 | Pass |
| Rail text `#F8FAFC` on slate rail `#1E293B` | 13.98:1 | 4.5:1 | Pass |
| Muted rail text `#CBD5E1` on slate rail `#1E293B` | 9.85:1 | 4.5:1 | Pass |
| Light-surface focus `#0F766E` on white `#FFFFFF` | 5.47:1 | 3:1 | Pass |
| Light-surface focus `#0F766E` on canvas `#F4F6F8` | 5.05:1 | 3:1 | Pass |
| Dark-rail focus `#5EEAD4` on slate rail `#1E293B` | 9.89:1 | 3:1 | Pass |
| Control boundary `#64748B` on white `#FFFFFF` | 4.76:1 | 3:1 | Pass |
| Control boundary `#64748B` on canvas `#F4F6F8` | 4.39:1 | 3:1 | Pass |

The `#E2E8F0` hairline is reserved for decorative separation. Interactive boundaries use the darker `#64748B` token. This matrix is the tested token matrix, not a claim that every combination in every future view has been audited.

## Eight-state and action-intent rules

Shared controls define all eight states:

| State | Contract |
|---|---|
| `default` | Uses semantic token surfaces, text, borders, and a clear action label. |
| `hover` | Provides pointer context without being the only source of meaning. |
| `focus` | Keeps a visible focus indicator for programmatic and pointer focus. |
| `focus-visible` | Keyboard focus is visually distinct from hover and follows the shared focus token. |
| `active` | Shows a short pressed state without implying a different action. |
| `disabled` | Retains native disabled semantics where supported, remains perceivable, and exposes a human-readable reason with hover and keyboard-focus access. |
| `loading` | Announces busy state, disables duplicate action, and shows progress. |
| `error` | Uses semantic error treatment and text/icon cues; a button is not mislabeled as an invalid form field. |

Button intents are `primary` (one per screen or decision section), `secondary`, `tertiary`/ghost, `destructive`, and `disabled`. The shared button minimum is 40px. The StatusBadge uses a 14px semantic icon, a concise text label, and a high-contrast tinted fill. Color never carries status by itself.

## Component inventory

| Component or module | Purpose | Phase 2 evidence |
|---|---|---|
| `ActionButton` | Intent-mapped buttons with the eight states, loading and disabled reasons, focus treatments, and 40px target | PP-076 |
| `StatusBadge` | Tinted semantic status with icon and text | PP-076 |
| `DisabledControlReason` | Shared visible/focusable reason for unavailable non-button controls | PP-076 |
| `JobIdentifierLink` | Monospace interactive job token preserving its destination | PP-076 |
| `SkipLink` | Keyboard-visible route to the main content landmark | PP-076 |
| `LiveAnnouncerProvider` / `useAnnounce` | Persistent polite atomic live region for refresh, filtering, and errors | PP-076 |
| `RefreshIcon` | Shared decorative refresh glyph for labeled refresh action | PP-076 |
| Shared MUI theme and tokens | One reusable palette, control styles, focus, surfaces, status, and tabular numerals | PP-075 |
| Browser theme-color initializer | Initializes browser chrome from the rail token rather than a duplicate hard-coded color | PP-075 |

Source modules are `frontend/src/components/ui/ActionButton.tsx`, `StatusBadge.tsx`, `DisabledControlReason.tsx`, `JobIdentifierLink.tsx`, and `AccessibilityFoundation.tsx`, plus `frontend/src/theme/tokens.ts`, `theme.ts`, and `browserThemeColor.ts`.

## WCAG foundation and limits

The Phase 2 foundation declares `lang="en"`, uses one current-view `h1` with valid nesting, supplies a focus-visible Skip to main content link, provides programmatic control names, maintains visible focus, and announces concise status updates through a shared `aria-live` region. Feedback remains text; it is not inserted as raw HTML or placed in a URL. The covered controls prefer 40px targets, above the 24px minimum.

The automated suite uses the installed Vitest/React Testing Library stack. `jest-axe` is not installed, so mapped equivalent semantic, keyboard, focus, disabled-reason, state, and mathematical contrast assertions were used without a dependency or tooling change. Authenticated 200% zoom, narrow-screen table overflow, and the full responsive accessibility acceptance pass remain in the later QA scope; this page does not certify complete WCAG 2.2 AA conformance.

## References

- [UI modernization roadmap](ui-modernization-roadmap.md)
- [Phase 2 design system and shell results](phase-2-design-system-shell.md)
- [PP-075 ticket](../../tickets/PP-075.md) · [PP-076 ticket](../../tickets/PP-076.md) · [PP-077 ticket](../../tickets/PP-077.md)
