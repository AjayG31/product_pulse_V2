from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
import json
import sqlite3
from threading import Barrier

from fastapi import Depends
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import MetaData, Table, event, inspect, select, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from productpulse import record_taxonomy_approval, taxonomy_api
from productpulse.auth_api import AuthContext, get_auth_context
from productpulse.main import create_app
from productpulse.models import (
    AuditEvent, BackgroundJob, Batch, Classification, ClassificationLabel, Feedback, LogicalDefect, Product, Supplier,
    TaxonomyCategory, TaxonomyCommandResult, TaxonomyIssueCode, TaxonomyVersion, TaxonomyVersionApproval,
)
from productpulse.taxonomy_content import canonical_taxonomy_content, taxonomy_content_digest
from test_taxonomy_api import (
    CREATED, REVIEWED, ROUTE, apparel, assert_authorization_denial, authorization_denials, authorized_client,
    create, persisted_counts, taxonomy_app,
)


FIRST_SWITCH = "2026-12-04T08:00:00.000Z"
SECOND_SWITCH = "2026-12-04T08:30:00.000Z"
APPROVAL_REF = "fixture-owner-review"


def _draft(client, csrf, label, *, key=None):
    body = {**apparel(), "version_label": label}
    response = create(client, csrf, body, key or f"draft-{label}")
    assert response.status_code == 201, response.text
    return response.json()


def _record(draft, *, reference=APPROVAL_REF, time=REVIEWED, digest=None):
    return record_taxonomy_approval.main([
        "--taxonomy-version-id", draft["taxonomy_version_id"],
        "--content-sha256", digest or draft["content_sha256"],
        "--approval-reference", reference, "--approved-at", time,
    ])


def _activate(client, csrf, draft, key="activate-fixture", **kwargs):
    headers = {"Idempotency-Key": key} if key is not None else {}
    if csrf is not None:
        headers["X-CSRF-Token"] = csrf
    return client.post(f"{ROUTE}/{draft['taxonomy_version_id']}/activate", headers=headers, **kwargs)


def _detail(client, draft):
    response = client.get(f"{ROUTE}/{draft['taxonomy_version_id']}")
    assert response.status_code == 200, response.text
    return response.json()


def _aggregate_values(response):
    assert response.status_code == 200, response.text
    payload = response.json()
    payload.pop("generated_at")
    return payload


def _audit_snapshot(engine):
    with Session(engine) as db:
        events = db.scalars(select(AuditEvent).where(AuditEvent.action == "TAXONOMY_ACTIVATED")).all()
        entries = {
            event.resource_id: (
                event.audit_event_id, event.actor_user_id, event.outcome, event.request_id,
                json.loads(event.before_state_text), json.loads(event.after_state_text),
            )
            for event in events
        }
        assert len(entries) == len(events)
        return entries


def _seed_classification_history(engine, draft):
    version_id = draft["taxonomy_version_id"]
    issue = draft["issue_codes"][0]
    with Session(engine) as db, db.begin():
        db.add(Product(product_id="historic-product", created_at=CREATED, updated_at=CREATED))
        db.add(Supplier(supplier_id="historic-supplier", created_at=CREATED, updated_at=CREATED))
        db.flush()
        db.add(Batch(
            batch_id="historic-batch", product_id="historic-product", supplier_id="historic-supplier",
            created_at=CREATED, updated_at=CREATED,
        ))
        db.add(BackgroundJob(
            background_job_id="historic-job", job_type="CLASSIFICATION", work_key="historic-work",
            status="COMPLETED", attempt_count=1, max_attempts=3, scheduled_at=FIRST_SWITCH,
            created_at=FIRST_SWITCH, started_at=FIRST_SWITCH, completed_at=FIRST_SWITCH,
        ))
        db.flush()
        db.add(Feedback(
            feedback_id="historic-feedback", source_type="REVIEW", source_record_id="synthetic-review",
            product_id="historic-product", supplier_id="historic-supplier", batch_id="historic-batch",
            linkage_status="LINKED", event_time_utc=CREATED, feedback_text="synthetic feedback", rating=2,
            payload_sha256="0" * 64, record_origin="SYNTHETIC_SEED", origin_manifest_ref="synthetic-feedback-fixture",
            ingested_at=CREATED,
        ))
        db.flush()
        db.add(Classification(
            classification_id="historic-class", feedback_id="historic-feedback", attempt_number=1,
            background_job_id="historic-job", taxonomy_version_id=version_id, api_path="RESPONSES",
            prompt_version="synthetic-prompt", schema_version="synthetic-schema", status="COMPLETED", has_defect=True,
            needs_review=False, created_at=FIRST_SWITCH, started_at=FIRST_SWITCH, completed_at=FIRST_SWITCH,
        ))
        db.flush()
        db.add(ClassificationLabel(
            classification_id="historic-class", taxonomy_version_id=version_id, label_role="PRIMARY", label_order=0,
            category_code=issue["category_code"], specific_issue_code=issue["specific_issue_code"],
            logical_defect_id=issue["logical_defect_id"],
        ))


def _side_effect_snapshot(engine):
    watched = {
        "taxonomy_categories", "taxonomy_issue_codes", "logical_defects", "taxonomy_version_approvals",
        "background_jobs", "background_job_attempts", "classifications", "classification_labels", "feedback",
        "detection_rule_versions", "detection_results", "defect_clusters",
    }
    with engine.connect() as connection:
        metadata = MetaData()
        return {
            table_name: {tuple(row) for row in connection.execute(select(Table(table_name, metadata, autoload_with=connection)))}
            for table_name in inspect(connection).get_table_names()
            if table_name in watched or table_name.startswith(("incident", "notification"))
        }


def test_approved_switch_retires_prior_and_preserves_exact_history_and_replay(taxonomy_app, monkeypatch):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    actual_utc_text = taxonomy_api.utc_text
    now = CREATED
    monkeypatch.setattr(taxonomy_api, "utc_text", lambda value=None: now if value is None else actual_utc_text(value))
    shared_key = "create-and-activate-shared-key"
    first = _draft(admin, csrf, "fixture-v1", key=shared_key)
    second = _draft(admin, csrf, "fixture-v2")
    first_id, second_id = first["taxonomy_version_id"], second["taxonomy_version_id"]
    assert _record(first) == 0
    assert _record(second, reference="second-owner-review") == 0

    now = FIRST_SWITCH
    first_activation = _activate(admin, csrf, first, shared_key)
    assert first_activation.status_code == 200, first_activation.text
    assert first_activation.headers["Cache-Control"] == "no-store"
    assert first_activation.json() == {
        **first, "state": "ACTIVE", "activated_at": FIRST_SWITCH,
        "owner_approval": {"approval_reference": APPROVAL_REF, "approved_at": REVIEWED},
    }
    assert _detail(admin, first) == first_activation.json()
    first_audit = _audit_snapshot(engine)[first_id]
    assert first_audit[4] == {"state": "DRAFT", "previous_active_version_id": None, "previous_state": None}
    _seed_classification_history(engine, first)
    before = _side_effect_snapshot(engine)
    assert len(before["classifications"]) == len(before["background_jobs"]) == 1
    history_url = f"/products/historic-product?taxonomy_version_id={first_id}&classifier_provider=OPENAI"
    history = _aggregate_values(admin.get(history_url))
    assert history["product"]["defect_feedback_count"] == 1

    now = SECOND_SWITCH
    assert _activate(admin, csrf, second, shared_key).json()["code"] == "IDEMPOTENCY_CONFLICT"
    second_response = _activate(admin, csrf, second, "activate-second")
    assert second_response.status_code == 200, second_response.text
    assert second_response.json() == {
        **second, "state": "ACTIVE", "activated_at": SECOND_SWITCH,
        "owner_approval": {"approval_reference": "second-owner-review", "approved_at": REVIEWED},
    }
    assert _detail(admin, first) == {**first_activation.json(), "state": "RETIRED", "retired_at": SECOND_SWITCH}
    assert admin.get(ROUTE, params={"state": "ACTIVE"}).json()["items"] == [second_response.json()]
    assert _aggregate_values(admin.get(history_url)) == history
    other_history = admin.get(
        f"/products/historic-product?taxonomy_version_id={second_id}&classifier_provider=OPENAI"
    ).json()["product"]
    assert other_history["defect_feedback_count"] == 0 and other_history["unclassified_feedback_count"] == 1
    assert _activate(admin, csrf, first, shared_key).json() == first_activation.json()
    new_key_retired = _activate(admin, csrf, first, "fresh-retired-key")
    assert (new_key_retired.status_code, new_key_retired.json()["code"]) == (409, "TAXONOMY_NOT_DRAFT")
    new_key_active = _activate(admin, csrf, second, "fresh-active-key")
    assert (new_key_active.status_code, new_key_active.json()["code"]) == (409, "TAXONOMY_NOT_DRAFT")
    assert _side_effect_snapshot(engine) == before

    audits = _audit_snapshot(engine)
    assert len(audits) == 2 and audits[first_id] == first_audit
    _, actor, outcome, request_id, before_state, after_state = audits[second_id]
    assert (actor, outcome, request_id) == ("usr_taxonomy", "SUCCESS", second_response.headers["X-Request-ID"])
    assert before_state == {"state": "DRAFT", "previous_active_version_id": first_id, "previous_state": "ACTIVE"}
    assert after_state == {
        "state": "ACTIVE", "previous_active_version_id": first_id, "previous_state": "RETIRED",
        "content_sha256": second["content_sha256"], "approval_reference": "second-owner-review", "approved_at": REVIEWED,
    }
    with Session(engine) as db:
        commands = db.scalars(select(TaxonomyCommandResult).where(TaxonomyCommandResult.operation == "ACTIVATE_TAXONOMY")).all()
        assert {(command.taxonomy_version_id, command.key_sha256) for command in commands} == {
            (first_id, sha256(shared_key.encode()).hexdigest()), (second_id, sha256(b"activate-second").hexdigest()),
        }
        for secret in (csrf, admin.headers["Cookie"].split("=", 1)[1], shared_key, "activate-second"):
            assert secret not in json.dumps(audits)
            assert all(secret not in command.response_text for command in commands)

    reopened = create_app(app.state.settings)
    with TestClient(reopened, base_url="https://testserver", headers={"Cookie": admin.headers["Cookie"]}) as restarted:
        assert _detail(restarted, first)["state"] == "RETIRED"
        assert _detail(restarted, second) == second_response.json()
        assert _activate(restarted, csrf, first, shared_key).json() == first_activation.json()
        assert _aggregate_values(restarted.get(history_url)) == history

    other_admin, other_csrf = authorized_client(app, engine, "usr_second_admin")
    third = _draft(admin, csrf, "fixture-v3")
    assert _record(third) == 0
    assert _activate(other_admin, other_csrf, third, shared_key).status_code == 200


def test_server_operator_records_only_exact_safe_immutable_evidence(taxonomy_app, capsys):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    target = _draft(admin, csrf, "approval-target")
    another = _draft(admin, csrf, "different-target")
    assert _record(another, reference="other-review") == 0
    before = persisted_counts(engine)
    for evidence in (
        {"digest": another["content_sha256"]}, {"digest": "F" * 64}, {"reference": "fixture@example.test"},
        {"reference": "synthetic\nraw-reference"}, {"time": "2026-12-04T07:30:00"},
        {"time": "2026-12-04T07:30:00+05:30"}, {"time": "2026-02-30T07:30:00Z"},
    ):
        assert _record(target, **evidence) == 1
    assert "fixture@example.test" not in capsys.readouterr().err
    assert persisted_counts(engine) == before
    assert _detail(admin, target)["owner_approval"] is None

    assert _record(target, time="2026-12-04T07:30:00+00:00") == 0
    assert _record(target) == 0
    assert "Identical Product Owner evidence was already recorded." in capsys.readouterr().out
    assert _record(target, reference="changed-review") == 1
    assert _record(target, time=SECOND_SWITCH) == 1
    assert persisted_counts(engine)["taxonomy_version_approvals"] == 2
    assert _detail(admin, target)["owner_approval"] == {"approval_reference": APPROVAL_REF, "approved_at": REVIEWED}
    assert _activate(admin, csrf, target).status_code == 200
    assert _record(target) == 0
    assert _record(target, reference="changed-review") == 1
    assert persisted_counts(engine)["taxonomy_version_approvals"] == 2


@pytest.mark.parametrize("kind", ["mismatched_digest", "invalid_mapping", "unsafe_approval"])
def test_activation_refuses_invalid_saved_content_or_review(taxonomy_app, kind):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    target = {"taxonomy_version_id": f"synthetic-{kind}"}
    version_id = target["taxonomy_version_id"]
    categories = [] if kind == "invalid_mapping" else [apparel()["categories"][0]]
    digest = taxonomy_content_digest(canonical_taxonomy_content(version_id, categories, []))
    target["content_sha256"] = "0" * 64 if kind == "mismatched_digest" else digest
    with Session(engine) as db, db.begin():
        db.execute(text("PRAGMA defer_foreign_keys=ON"))
        db.add_all(TaxonomyCategory(taxonomy_version_id=version_id, **category) for category in categories)
        db.flush()
        db.add(TaxonomyVersion(
            taxonomy_version_id=version_id, version_label=version_id, state="DRAFT",
            content_sha256=target["content_sha256"], created_by="usr_taxonomy", created_at=CREATED,
        ))
        db.flush()
        db.add(TaxonomyVersionApproval(
            content_sha256=target["content_sha256"], approved_at=REVIEWED,
            approval_reference="synthetic@example.test" if kind == "unsafe_approval" else APPROVAL_REF,
        ))
    before = persisted_counts(engine)
    response = _activate(admin, csrf, target)
    assert response.status_code == 409
    assert response.json()["code"] == ("TAXONOMY_APPROVAL_REQUIRED" if kind == "unsafe_approval" else "TAXONOMY_INVALID_CONTENT")
    if kind != "unsafe_approval":
        assert _record(target) == 1
    current = _detail(admin, target)
    assert current["state"] == "DRAFT"
    if kind != "invalid_mapping":
        assert current["owner_approval"] is None
    assert _audit_snapshot(engine) == {}
    assert persisted_counts(engine) == before


def test_legacy_conflicting_stable_identity_cannot_be_attested_or_activated(taxonomy_app):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    original = _draft(admin, csrf, "original-semantic-mapping")
    source_issue = original["issue_codes"][0]
    category = next(row for row in original["categories"] if row["category_code"] == source_issue["category_code"])
    target_id = "legacy-taxonomy-conflicting-code"
    issue = {**source_issue, "logical_defect_id": "legacy-different-stable-id"}
    digest = taxonomy_content_digest(canonical_taxonomy_content(target_id, [category], [issue]))
    target = {"taxonomy_version_id": target_id, "content_sha256": digest}
    with Session(engine) as db, db.begin():
        db.execute(text("PRAGMA defer_foreign_keys=ON"))
        db.add(LogicalDefect(
            logical_defect_id=issue["logical_defect_id"], meaning_description=issue["meaning_description"],
            created_by="usr_taxonomy", created_at=CREATED,
        ))
        db.add(TaxonomyCategory(taxonomy_version_id=target_id, **category))
        db.flush()
        issue_fields = {name: value for name, value in issue.items() if name != "meaning_description"}
        db.add(TaxonomyIssueCode(taxonomy_version_id=target_id, **issue_fields))
        db.flush()
        db.add(TaxonomyVersion(
            taxonomy_version_id=target_id, version_label=target_id, state="DRAFT", content_sha256=digest,
            created_by="usr_taxonomy", created_at=CREATED,
        ))
    before = persisted_counts(engine)
    assert _record(target) == 1
    assert persisted_counts(engine) == before
    with Session(engine) as db, db.begin():
        db.add(TaxonomyVersionApproval(content_sha256=digest, approval_reference=APPROVAL_REF, approved_at=REVIEWED))
    before = persisted_counts(engine)
    denied = _activate(admin, csrf, target)
    assert (denied.status_code, denied.json()["code"]) == (409, "TAXONOMY_INVALID_CONTENT")
    assert _detail(admin, target)["state"] == "DRAFT"
    assert persisted_counts(engine) == before and _audit_snapshot(engine) == {}


def test_activation_denies_without_matching_review_unknown_target_invalid_csrf_role_or_key(taxonomy_app):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    draft = _draft(admin, csrf, "unapproved-target")
    other_draft = _draft(admin, csrf, "approved-target")
    assert _record(other_draft) == 0
    before = persisted_counts(engine)
    fake_evidence = {
        "owner_approval": {"approval_reference": "fake-http-approval", "approved_at": REVIEWED},
        "content_sha256": other_draft["content_sha256"],
    }
    business, business_csrf = authorized_client(app, engine, "usr_business_activate", role="BUSINESS_USER")
    restricted, restricted_csrf = authorized_client(app, engine, "usr_restricted_activate", restricted=True)
    revoked, revoked_csrf = authorized_client(app, engine, "usr_revoked_activate", revoked=True)
    anonymous = TestClient(app, base_url="https://testserver")
    for response, status, code in (
        (_activate(admin, csrf, draft, json=fake_evidence), 409, "TAXONOMY_APPROVAL_REQUIRED"),
        (_activate(admin, csrf, {"taxonomy_version_id": "unknown-taxonomy"}), 404, "TAXONOMY_NOT_FOUND"),
        (_activate(admin, csrf, {"taxonomy_version_id": "x" * 201}), 422, "VALIDATION_ERROR"),
        (_activate(anonymous, csrf, other_draft), 401, "UNAUTHENTICATED"),
        (_activate(business, business_csrf, other_draft), 403, "FORBIDDEN"),
        (_activate(restricted, restricted_csrf, other_draft), 403, "FORBIDDEN"),
        (_activate(revoked, revoked_csrf, other_draft), 401, "SESSION_INVALID"),
        (_activate(admin, None, other_draft), 403, "CSRF_INVALID"),
        (_activate(admin, "wrong", other_draft), 403, "CSRF_INVALID"),
        (_activate(admin, csrf, other_draft, None), 422, "VALIDATION_ERROR"),
        (_activate(admin, csrf, other_draft, "x" * 7), 422, "VALIDATION_ERROR"),
        (_activate(admin, csrf, other_draft, "x" * 201), 422, "VALIDATION_ERROR"),
    ):
        assert (response.status_code, response.json()["code"], response.headers["Cache-Control"]) == (status, code, "no-store")
        assert "fake-http-approval" not in response.text
    operation = app.openapi()["paths"][f"{ROUTE}/{{taxonomy_version_id}}/activate"]["post"]
    assert operation["operationId"] == "activateTaxonomyVersion" and "requestBody" not in operation
    assert _audit_snapshot(engine) == {}
    assert persisted_counts(engine) == before
    assert admin.get(ROUTE, params={"state": "ACTIVE"}).json()["items"] == []
    assert len(authorization_denials(engine)) == 2
    assert _activate(admin, csrf, other_draft, "x" * 8).status_code == 200
    assert _record(draft) == 0
    assert _activate(admin, csrf, draft, "x" * 200).status_code == 200


@pytest.mark.parametrize(("change", "replay", "status", "code"), [
    ("UPDATE sessions SET revoked_at = :at WHERE user_id = :id", False, 401, "SESSION_INVALID"),
    ("UPDATE users SET role = 'BUSINESS_USER' WHERE user_id = :id", True, 403, "FORBIDDEN"),
])
def test_activation_rechecks_live_admin_before_lookup_and_replay(taxonomy_app, change, replay, status, code):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    target = _draft(admin, csrf, "transaction-time-check")
    assert _record(target) == 0
    if replay:
        assert _activate(admin, csrf, target).status_code == 200
    before = persisted_counts(engine)
    audits = _audit_snapshot(engine)

    def change_after_authentication(context: AuthContext = Depends(get_auth_context)) -> AuthContext:
        verified = taxonomy_api.get_taxonomy_admin_context(context)
        with engine.begin() as connection:
            connection.execute(text(change), {"id": context.user.user_id, "at": REVIEWED})
        return verified

    app.dependency_overrides[taxonomy_api.get_taxonomy_admin_context] = change_after_authentication
    response = _activate(admin, csrf, target)
    assert (response.status_code, response.json()["code"]) == (status, code)
    assert response.headers["Cache-Control"] == "no-store"
    assert persisted_counts(engine) == before and _audit_snapshot(engine) == audits
    denials = authorization_denials(engine)
    if replay:
        (denial,) = denials
        assert_authorization_denial(
            denial, actor="usr_taxonomy", role="BUSINESS_USER", restricted=False, request_id=response.headers["X-Request-ID"],
        )
    else:
        assert denials == []


@pytest.mark.parametrize("failure", ["audit", "command"])
def test_activation_rolls_back_both_lifecycle_changes_when_a_required_insert_fails(taxonomy_app, failure):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    first = _draft(admin, csrf, "rollback-current")
    target = _draft(admin, csrf, "rollback-target")
    assert _record(first) == _record(target) == 0
    active = _activate(admin, csrf, first, "activate-current")
    assert active.status_code == 200
    before = persisted_counts(engine)
    audits = _audit_snapshot(engine)

    statement = {
        "audit": "CREATE TRIGGER synthetic_insert_failure BEFORE INSERT ON audit_events "
                 "WHEN NEW.action = 'TAXONOMY_ACTIVATED' ",
        "command": "CREATE TRIGGER synthetic_insert_failure BEFORE INSERT ON taxonomy_command_results "
                   "WHEN NEW.operation = 'ACTIVATE_TAXONOMY' ",
    }[failure]
    with engine.begin() as connection:
        connection.exec_driver_sql(statement + "BEGIN SELECT RAISE(ABORT, 'synthetic insert failure'); END")
    rejected = _activate(admin, csrf, target, "retry-target-activation")
    assert rejected.status_code == 500
    assert rejected.headers["Content-Type"] == "application/problem+json"
    assert rejected.headers["Cache-Control"] == "no-store"
    assert rejected.json()["request_id"] == rejected.headers["X-Request-ID"]
    assert rejected.json()["code"] == "INTERNAL_ERROR"
    assert rejected.json()["detail"] == "The request could not be completed."
    assert "synthetic insert failure" not in rejected.text
    assert _detail(admin, first) == active.json()
    assert _detail(admin, target)["state"] == "DRAFT"
    assert _audit_snapshot(engine) == audits and persisted_counts(engine) == before

    with engine.begin() as connection:
        connection.exec_driver_sql("DROP TRIGGER synthetic_insert_failure")
    assert _activate(admin, csrf, target, "retry-target-activation").status_code == 200
    assert _detail(admin, first)["state"] == "RETIRED"


def test_sqlite_busy_retries_then_returns_safe_error_when_exhausted(taxonomy_app):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    target = _draft(admin, csrf, "sqlite-busy-target")
    assert _record(target) == 0
    before = persisted_counts(engine)
    failed_attempts = 0
    failure_limit = 3

    def block_begin(_connection, _cursor, sql, _parameters, _execution, _executemany):
        nonlocal failed_attempts
        if sql == "BEGIN IMMEDIATE" and failed_attempts < failure_limit:
            failed_attempts += 1
            busy = sqlite3.OperationalError("synthetic writer conflict")
            busy.sqlite_errorcode = sqlite3.SQLITE_BUSY
            raise OperationalError(sql, (), busy)

    event.listen(engine, "before_cursor_execute", block_begin)
    try:
        denied = _activate(admin, csrf, target)
        assert failed_attempts == 3
        assert denied.status_code == 500 and denied.headers["Content-Type"] == "application/problem+json"
        assert denied.json()["request_id"] == denied.headers["X-Request-ID"]
        assert "synthetic writer conflict" not in denied.text
        assert _detail(admin, target)["state"] == "DRAFT"
        assert _audit_snapshot(engine) == {} and persisted_counts(engine) == before
        failure_limit = failed_attempts + 2
        assert _activate(admin, csrf, target).status_code == 200
        assert failed_attempts == 5
    finally:
        event.remove(engine, "before_cursor_execute", block_begin)


@pytest.mark.parametrize("race", ["same_command", "same_target", "different_targets"])
def test_concurrent_activation_keeps_one_active_version_and_one_result_per_switch(taxonomy_app, race):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    first = _draft(admin, csrf, "concurrent-first")
    second = _draft(admin, csrf, "concurrent-second") if race == "different_targets" else first
    assert _record(first) == _record(second) == 0
    concurrent_authentications = Barrier(2, timeout=20)

    def synchronize_before_command(context: AuthContext = Depends(get_auth_context)) -> AuthContext:
        verified = taxonomy_api.get_taxonomy_admin_context(context)
        concurrent_authentications.wait()
        return verified

    def send_activation(target, key):
        client = TestClient(app, base_url="https://testserver", headers={"Cookie": admin.headers["Cookie"]})
        try:
            return _activate(client, csrf, target, key)
        finally:
            client.close()

    app.dependency_overrides[taxonomy_api.get_taxonomy_admin_context] = synchronize_before_command
    with ThreadPoolExecutor(max_workers=2) as pool:
        requests = (
            pool.submit(send_activation, first, "concurrent-one"),
            pool.submit(send_activation, second, "concurrent-one" if race == "same_command" else "concurrent-two"),
        )
        responses = [request.result(timeout=30) for request in requests]
    del app.dependency_overrides[taxonomy_api.get_taxonomy_admin_context]

    active = admin.get(ROUTE, params={"state": "ACTIVE"}).json()["items"]
    retired = admin.get(ROUTE, params={"state": "RETIRED"}).json()["items"]
    assert len(active) == 1
    audit = _audit_snapshot(engine)
    if race == "different_targets":
        assert [response.status_code for response in responses] == [200, 200]
        assert len(audit) == 2 and len(retired) == 1
        active_id = active[0]["taxonomy_version_id"]
        retired_id = retired[0]["taxonomy_version_id"]
        assert {active_id, retired_id} == {first["taxonomy_version_id"], second["taxonomy_version_id"]}
        assert audit[active_id][5]["previous_active_version_id"] == retired_id
        assert retired[0]["retired_at"] == active[0]["activated_at"]
    else:
        assert len(audit) == 1 and retired == []
        if race == "same_command":
            assert [response.status_code for response in responses] == [200, 200]
            assert responses[0].json() == responses[1].json() == active[0]
        else:
            successful, rejected = sorted(responses, key=lambda response: response.status_code)
            assert successful.status_code == 200 and rejected.status_code == 409
            assert rejected.json()["code"] == "TAXONOMY_NOT_DRAFT"
    with Session(engine) as db:
        commands = db.scalars(select(TaxonomyCommandResult).where(TaxonomyCommandResult.operation == "ACTIVATE_TAXONOMY")).all()
        assert {command.taxonomy_version_id for command in commands} == audit.keys()
        assert len(commands) == len(audit)
