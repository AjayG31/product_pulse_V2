# PP-074 readiness and implementation brief

**Date:** 11 December 2026  
**Ticket:** [PP-074 — Clear protected client state and return to sign-in on 401 session expiry](../../tickets/PP-074.md)  
**Source revision before implementation:** `31f62545047900396ce4f2969b598b343122a43a`  
**Authorization:** The user explicitly lifted the P1-01 hold and authorized creation and implementation of PP-074 on 11 December 2026.

## Scope

Centralize handling of 401 responses from authenticated frontend requests. Clear in-memory user and CSRF values, abort requests in the active session scope, unmount protected React state, stop polling, return to Sign-In, show one accessible session-expired notice, and restore focus. Preserve initial signed-out behavior, generic invalid credentials, mutation non-replay, and forced temporary-password rotation.

## Exclusions

No backend authentication/authorization middleware, API, session/cookie semantics, CSRF enforcement, password policy, role policy, public registration, password recovery, notification/detection/incident activation, or unrelated UI changes. A separate backend security defect is an immediate stop condition.

## Governing requirements and readiness

- UI_SPEC v0.5.0 §§4.1 and 8.
- SECURITY v1.2; approved SEC-01/02 in DECISION_REGISTER v2.7.
- PRD v2.0.
- Dependency PP-012 is Done with retained evidence.
- The request path is frontend-only; no backend auth implementation is required or authorized.
- Fresh ticket readiness recheck is documented in PP-074; no unresolved prerequisite remains for this scope.

## Acceptance and checks

The authoritative criteria and test mapping are in PP-074. Planned commands are `npm test -- --run`, `npm run build`, `git diff --check`, and read-only `pytest tests/test_auth.py`. Evidence will be recorded after checks in `docs/evidence/security/PP-074.txt`. Manual browser verification must use a synthetic local account and include no credentials or feedback text.
