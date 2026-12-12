# Codex workflow and chief-of-staff usage

## Explicit skill use

- On 11 December 2026, the user supplied `.agents/skills/chief-of-staff/SKILL.md` and asked why it had not been used. The skill's frontmatter sets `disable-model-invocation: true`; the user's explicit pointer is still an instruction to read and apply it. Future sessions should read the file when the user names or links it, even if the host skill catalog does not list it.
- On 11 December 2026, the user approved adding a repository-level pointer, and a pointer was added to `AGENTS.md` for future sessions to find the skill and this shared wiki index.
- In the skill instructions read on 11 December 2026, delegated work was required to go to a fresh-context subagent and durable findings were required to be recorded in dated wiki pages. `docs/wiki/index.md` is the shared wiki entry point.

## PP-079 contract review

- On 11 December 2026, a read-only subagent reviewed PP-079 against the Phase 3 milestone brief and the approved API/UI contracts at source revision `cfaf8f23b748e9b8a1b2e64004757bb799155de1`. It reported PP-079 Implementation Ready after PP-077/078 evidence passed. The review confirmed that `/dashboard/trends`, `/products`, and `/products/{product_id}` support the bounded charts and product drill-down; `/feedback` still lacks `taxonomy_version_id`, so PP-079 must not add Feedback Explorer routes. See [PP-079](../../tickets/PP-079.md), [the Phase 3 brief](../PHASE_3_MILESTONE_BRIEF.md), and [the UI design-token record](ui-design-tokens-and-components.md).
- On 11 December 2026, the subagent found stale Phase 2 authorization text in the UI design-token record; review of linked milestone records found the roadmap and Phase 2 history page also needed dated superseding notes. Those pages now point to the Phase 3 milestone brief as the authorization source, while the original Phase 2 statements remain historical.
- On 11 December 2026, a read-only handoff review confirmed that PP-079's **Implementation Ready** label is its readiness state, while **In progress** is its execution status; the required authenticated browser observation still blocks completion. The review confirmed the next sequence is PP-079 browser evidence, then PP-080, PP-081, and PP-082, while PP-083 remains held by P1-03 and requires Product Owner disposition plus separate approval for any specification change.
- On 11 December 2026, the user directed that the remaining authorized Phase 3 implementation be continued in the next session. This pause did not change the approved scope or ticket order; the PP-079 manual gate remains the first resume item.
