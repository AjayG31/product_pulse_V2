# Targeted Control Spacing Milestone — PP-090 and PP-091

**Date:** 14 December 2026  
**Authorization:** The Product Owner directly requested the three named control corrections in the 14 December message and waived additional viewport checks for this targeted work.  
**Status:** Complete. The authorized request was bounded to the three named control corrections below.

## Scope

| Ticket | Group | Included work | Readiness |
|---|---|---|---|
| [PP-090](../tickets/PP-090.md) | Product Intelligence and Feedback Explorer | Restore horizontal padding on the Product Intelligence product-name button and Feedback Explorer Source record button. | Implementation Ready; PP-081/082/083 are Done. |
| [PP-091](../tickets/PP-091.md) | Admin workflows and reset dialog | Shrink the Conflict kind label in the default empty-value state so it does not overlap “All conflict kinds.” | Implementation Ready; PP-085/086 are Done. |

The shared shell/authentication group and reset dialog are not included. The broader platform-spacing follow-on remains deferred. PP-089 remains an independent Overview ticket and retains its actual-200%-zoom acceptance gate.

## Governing sources

- PRD v2.0.
- UI_SPEC v0.5.3 §§4.3, 4.4, 6, 9, 13.3–13.4.
- API_SPEC v1.6.1, unchanged.
- Existing shared spacing tokens and ActionButton behavior.
- PP-081/082/083 Product Intelligence and Feedback Explorer completion records; PP-085/086 Conflict Review and responsive completion records.

No product/security decision or specification amendment is needed. Scope is presentation-only.

## Execution order and checks

Implement tickets one at a time.

1. **PP-090:** Add focused RTL checks to `DemoExplorer.test.tsx` for the two button insets and existing selection/focus behavior. Run `npm.cmd test -- --run frontend/src/DemoExplorer.test.tsx` before starting PP-091.
2. **PP-091:** Add a focused RTL check to `ConflictReview.test.tsx` for the shrunk label and retain existing filter request assertions. Run `npm.cmd test -- --run frontend/src/ConflictReview.test.tsx`.
3. Run `npm.cmd run build` and `git diff --check` once after both tickets. Perform one read-only browser inspection of each named target in the current view without resizing, as requested.

## Exclusions and hold points

- No changes to backend, API schema, provider/taxonomy filtering, authentication/session behavior, routes, data, conflict decisions, shared button defaults, or unrelated controls.
- No viewport matrix or actual 200% zoom check for this targeted milestone.
- If an implementation requires changing an approved spec or behavior, stop and obtain separate approval.
- PP-089's actual 200% zoom limitation remains recorded separately and does not alter these tickets' independent readiness.

## Evidence

Per-ticket commands, results, and browser observations are recorded in [PP-090 evidence](evidence/ui-modernization/PP-090.txt) and [PP-091 evidence](evidence/ui-modernization/PP-091.txt). The consolidated completion review follows.

## Consolidated completion review

- **PP-090 — Done.** Product-name and Source record buttons use the existing 8 px horizontal spacing token. Focused `DemoExplorer.test.tsx` passed (6 tests); both controls were inspected once in the existing authenticated browser view without resizing.
- **PP-091 — Done.** The default Conflict kind label is explicitly shrunk above the empty all-kinds value. Focused `ConflictReview.test.tsx` passed (9 tests); the default Conflict Review filter was inspected once in the existing authenticated browser view without resizing.
- Final `npm.cmd run build` passed. Vite retained its existing advisory that the main minified bundle exceeds 500 kB.
- Final `git diff --check` passed (exit 0; Git printed only an LF-to-CRLF working-copy notice).
- Code review found only the requested two horizontal padding values and one label presentation prop, plus their focused regression assertions and milestone records. No backend, API, schema, auth/session, navigation, filter, or business behavior changed. `productpulse/` and `docs/API_SPEC.yaml` remain unchanged.
- No deviations from the authorized presentation scope. Additional viewport checks were intentionally not run under the Product Owner's instruction.
- The separate PP-089 Overview ticket remains blocked on actual 200% zoom and manual contrast observation; this does not block PP-090 or PP-091.
