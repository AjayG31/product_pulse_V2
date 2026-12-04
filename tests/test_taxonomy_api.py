from copy import deepcopy
from hashlib import sha256
import json
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi import Depends
from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from productpulse import taxonomy_api
from productpulse.auth_api import AuthContext, get_auth_context
from productpulse.database import create_database_engine
from productpulse.main import create_app
from productpulse.models import AuditEvent, TaxonomyCommandResult, TaxonomyVersionApproval, User
from productpulse.security.sessions import SESSION_COOKIE, new_session, utc_text
from productpulse.settings import Settings


ROUTE = "/admin/taxonomies"
FIXTURE = Path(__file__).with_name("fixtures") / "apparel_taxonomy.json"
CREATED = "2026-12-04T07:00:00.000Z"
REVIEWED = "2026-12-04T07:30:00.000Z"


@pytest.fixture
def taxonomy_app(tmp_path, monkeypatch):
    settings = Settings(data_dir=tmp_path / "taxonomy", sqlite_busy_timeout_ms=5000)
    monkeypatch.setenv("PRODUCTPULSE_DATA_DIR", str(settings.data_dir))
    monkeypatch.setenv("PRODUCTPULSE_SQLITE_BUSY_TIMEOUT_MS", str(settings.sqlite_busy_timeout_ms))
    command.upgrade(Config("alembic.ini"), "head")
    engine = create_database_engine(settings)
    app = create_app(settings)
    app.state.database_engine = engine
    try:
        yield app, engine
    finally:
        engine.dispose()


def authorized_client(app, engine, user_id="usr_taxonomy", *, role="ADMIN", restricted=False, revoked=False):
    now = utc_text()
    with Session(engine) as db:
        email = f"{user_id}@example.test"
        db.add(User(
            user_id=user_id, email=email, email_normalized=email, password_hash="synthetic-session-fixture",
            role=role, status="ACTIVE", must_change_password=restricted, created_at=now, updated_at=now,
        ))
        db.flush()
        session, bearer, csrf = new_session(user_id)
        session.revoked_at = now if revoked else None
        db.add(session)
        db.commit()
    client = TestClient(app, base_url="https://testserver", headers={"Cookie": f"{SESSION_COOKIE}={bearer}"})
    return client, csrf


def create(client, csrf, body, key="draft-request-key"):
    return client.post(ROUTE, json=body, headers={"Idempotency-Key": key, "X-CSRF-Token": csrf})


def apparel():
    return json.loads(FIXTURE.read_text(encoding="utf-8"))


def canonical_values(body):
    return {
        "categories": sorted(body["categories"], key=lambda row: row["category_code"].encode("utf-8")),
        "issue_codes": sorted(({"active": True, **row} for row in body["issue_codes"]), key=lambda row: row["specific_issue_code"].encode("utf-8")),
        "version_label": body["version_label"],
    }


def expected_digest(body):
    canonical = json.dumps(canonical_values(body), ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return sha256(canonical.encode("utf-8")).hexdigest()


def persisted_counts(engine):
    tables = (
        "taxonomy_versions", "taxonomy_categories", "taxonomy_issue_codes", "logical_defects",
        "taxonomy_version_approvals", "taxonomy_command_results", "background_jobs", "classifications", "detection_results",
    )
    with engine.connect() as connection:
        counts = {table: connection.exec_driver_sql(f"SELECT COUNT(*) FROM {table}").scalar_one() for table in tables}
        counts["taxonomy_audits"] = connection.execute(
            select(func.count()).select_from(AuditEvent).where(AuditEvent.resource_type == "TAXONOMY_VERSION")
        ).scalar_one()
    return counts


def authorization_denials(engine):
    with Session(engine) as db:
        return db.scalars(select(AuditEvent).where(AuditEvent.action == "AUTHORIZATION_DENIED")).all()


def assert_authorization_denial(event, *, actor, role, restricted, request_id):
    assert event.resource_type == "ROUTE"
    assert event.resource_id == "ADMIN_TAXONOMY"
    assert event.actor_user_id == actor
    assert event.outcome == "DENIED"
    assert event.request_id == request_id
    assert event.before_state_text is None
    assert json.loads(event.after_state_text) == {"role": role, "credential_change_required": restricted}


def test_admin_empty_and_synthetic_taxonomy_draft_review(taxonomy_app):
    app, engine = taxonomy_app
    client, csrf = authorized_client(app, engine)
    empty = client.get(ROUTE)
    assert empty.headers["Cache-Control"] == "no-store"
    assert empty.json() == {"items": [], "page": {"page": 1, "page_size": 50, "total_items": 0, "total_pages": 0}}
    unknown = client.get(f"{ROUTE}/does-not-exist")
    assert unknown.status_code == 404
    assert unknown.headers["Cache-Control"] == "no-store"

    body = apparel()
    key = "synthetic-apparel-create-command"
    response = create(client, csrf, body, key)
    assert response.status_code == 201, response.json()
    draft = response.json()
    assert set(draft) == {
        "taxonomy_version_id", "version_label", "state", "created_by", "created_at", "activated_at", "retired_at",
        "categories", "issue_codes", "content_sha256", "owner_approval",
    }
    assert draft["taxonomy_version_id"].startswith("tax_")
    assert draft["created_by"] == "usr_taxonomy"
    assert draft["state"] == "DRAFT"
    assert draft["owner_approval"] is draft["activated_at"] is draft["retired_at"] is None
    assert draft["content_sha256"] == expected_digest(body)
    assert {field: draft[field] for field in canonical_values(body)} == canonical_values(body)
    assert len(draft["categories"]) == 9
    assert {row["specific_issue_code"] for row in draft["issue_codes"]} == {
        "zipper_failure", "too_small", "too_large", "fit_discomfort", "fabric_tear", "premature_wear",
        "appearance_defect", "finish_defect", "packaging_damage", "shipping_damage", "performance_failure",
    }
    assert len({row["logical_defect_id"] for row in draft["issue_codes"]}) == 11
    assert {row["category_code"] for row in draft["issue_codes"]}.isdisjoint({
        "other_product_defect", "no_defect_non_actionable", "uncertain_needs_review",
    })
    resource = f"{ROUTE}/{draft['taxonomy_version_id']}"
    assert client.get(resource).json() == draft
    assert client.get(ROUTE).json()["items"] == [draft]
    assert client.patch(resource, json={"version_label": "edited"}).status_code == 405
    assert client.delete(resource).status_code == 405

    with Session(engine) as db:
        audit = db.scalar(select(AuditEvent).where(AuditEvent.resource_type == "TAXONOMY_VERSION"))
        assert (audit.action, audit.resource_id, audit.actor_user_id, audit.outcome) == (
            "TAXONOMY_DRAFT_CREATED", draft["taxonomy_version_id"], "usr_taxonomy", "SUCCESS",
        )
        assert audit.request_id == response.headers["X-Request-ID"] != key
        assert audit.before_state_text is None
        assert json.loads(audit.after_state_text) == {"state": "DRAFT", "content_sha256": draft["content_sha256"]}
        saved_command = db.scalar(select(TaxonomyCommandResult))
        assert saved_command.key_sha256 == sha256(key.encode()).hexdigest()
        assert key not in saved_command.response_text
    assert persisted_counts(engine) == {
        "taxonomy_versions": 1, "taxonomy_categories": 9, "taxonomy_issue_codes": 11, "logical_defects": 11,
        "taxonomy_version_approvals": 0, "taxonomy_command_results": 1, "taxonomy_audits": 1,
        "background_jobs": 0, "classifications": 0, "detection_results": 0,
    }


def test_canonical_idempotency_snapshot_scope_and_review(taxonomy_app):
    app, engine = taxonomy_app
    client, csrf = authorized_client(app, engine)
    body = apparel()
    body["categories"][0]["display_name"] = 'Fermeture «éclair»\n"test"'
    key = "REPLAY-8"
    first = create(client, csrf, body, key)
    assert first.status_code == 201
    version = first.json()
    assert version["content_sha256"] == expected_digest(body)
    resource = f"{ROUTE}/{version['taxonomy_version_id']}"
    equivalent = deepcopy(body)
    equivalent["categories"].reverse()
    equivalent["issue_codes"].reverse()
    for issue in equivalent["issue_codes"]:
        issue["active"] = True
    assert create(client, csrf, equivalent, key).json() == version

    with Session(engine) as db:
        # A different operation can already own the same actor/key pair.
        db.add(TaxonomyCommandResult(
            actor_user_id="usr_taxonomy", operation="SYNTHETIC_OTHER_COMMAND", key_sha256=sha256(b"operation-scope").hexdigest(),
            request_sha256=version["content_sha256"], taxonomy_version_id=version["taxonomy_version_id"], response_text=first.text,
        ))
        db.add(TaxonomyVersionApproval(content_sha256=version["content_sha256"], approval_reference="fixture-ref", approved_at=REVIEWED))
        db.execute(text("UPDATE taxonomy_versions SET state = 'ACTIVE', activated_at = :at WHERE taxonomy_version_id = :id"),
                   {"at": REVIEWED, "id": version["taxonomy_version_id"]})
        db.commit()
    expected_approval = {"approval_reference": "fixture-ref", "approved_at": REVIEWED}
    current = client.get(resource).json()
    assert current == {**version, "state": "ACTIVE", "activated_at": REVIEWED, "owner_approval": expected_approval}
    assert client.get(ROUTE, params={"state": "ACTIVE"}).json()["items"] == [current]
    assert client.get(ROUTE, params={"state": "DRAFT"}).json()["items"] == []
    assert create(client, csrf, equivalent, key).json() == version

    changed = deepcopy(body)
    changed["issue_codes"][0]["active"] = False
    assert create(client, csrf, changed, key).json()["code"] == "IDEMPOTENCY_CONFLICT"
    assert create(client, csrf, changed, "another-create-key").json()["code"] == "TAXONOMY_LABEL_EXISTS"
    changed["version_label"] = "V2 operation scope"
    other_scope = create(client, csrf, changed, "operation-scope")
    assert other_scope.status_code == 201
    assert other_scope.json()["content_sha256"] == expected_digest(changed)
    assert other_scope.json()["content_sha256"] != version["content_sha256"]
    assert other_scope.json()["owner_approval"] is None

    second, other_csrf = authorized_client(app, engine, "usr_other_admin")
    changed["version_label"] = "V3 actor scope"
    other_actor = create(second, other_csrf, changed, key)
    assert other_actor.status_code == 201
    assert other_actor.json()["created_by"] == "usr_other_admin"
    assert persisted_counts(engine)["taxonomy_audits"] == 3
    assert persisted_counts(engine)["logical_defects"] == 11


def test_pagination_key_bounds_and_cache_control(taxonomy_app, monkeypatch):
    app, engine = taxonomy_app
    client, csrf = authorized_client(app, engine)
    monkeypatch.setattr(taxonomy_api, "utc_text", lambda: CREATED)
    body = {"version_label": "first", "categories": [apparel()["categories"][0]], "issue_codes": []}
    for key in ("x" * 7, "x" * 201):
        invalid = create(client, csrf, body, key)
        assert invalid.status_code == 422
        assert invalid.headers["Cache-Control"] == "no-store"
    assert client.post(ROUTE, json=body, headers={"X-CSRF-Token": csrf}).status_code == 422
    assert client.get(ROUTE, params={"page_size": 101}).status_code == 422
    assert client.get(ROUTE, params={"page": 0}).status_code == 422
    assert client.get(ROUTE, params={"state": "UNKNOWN"}).status_code == 422
    assert client.get(f"{ROUTE}/{'x' * 201}").status_code == 422
    assert all(not count for count in persisted_counts(engine).values())
    first = create(client, csrf, body, "x" * 8)
    second = create(client, csrf, {**body, "version_label": "second"}, "x" * 200)
    assert first.status_code == second.status_code == 201
    versions = sorted([first.json(), second.json()], key=lambda row: row["taxonomy_version_id"], reverse=True)
    assert [row["created_at"] for row in versions] == [CREATED, CREATED]
    for page, version in enumerate(versions, start=1):
        response = client.get(ROUTE, params={"page_size": 1, "page": page, "state": "DRAFT"})
        assert response.json() == {"items": [version], "page": {"page": page, "page_size": 1, "total_items": 2, "total_pages": 2}}
    assert client.get(ROUTE, params={"page": 2 ** 70}).json()["items"] == []


def test_draft_validation_and_failure_atomicity(taxonomy_app):
    app, engine = taxonomy_app
    client, csrf = authorized_client(app, engine)
    valid = apparel()
    duplicates = deepcopy(valid)
    duplicates["issue_codes"].append({**duplicates["issue_codes"][0], "category_code": "sizing_fit"})
    invalid_categories = [
        {**valid, "categories": []},
        {**valid, "categories": [*valid["categories"], valid["categories"][0]]},
        {**valid, "categories": [{**valid["categories"][0], "category_kind": "OTHER"}]},
        {**valid, "categories": [{**valid["categories"][0], "display_name": "x" * 201}]},
        {**valid, "categories": [{**valid["categories"][0], "category_code": "x" * 101}]},
    ]
    invalid_mappings = [
        {**valid, "issue_codes": [{**valid["issue_codes"][0], "category_code": category}]}
        for category in ("missing", "other_product_defect", "no_defect_non_actionable", "uncertain_needs_review")
    ]
    invalid_issue_fields = [
        {**valid, "issue_codes": [{**valid["issue_codes"][0], field: value}]}
        for field, value in (("logical_defect_id", " "), ("meaning_description", "\0"), ("active", "false"), ("specific_issue_code", "Mixed Code"))
    ]
    invalid_cases = [
        {**valid, "version_label": " "}, {**valid, "version_label": "x" * 101},
        {**valid, "owner_approval": {"approval_reference": "untrusted", "approved_at": REVIEWED}},
        {**valid, "content_sha256": "0" * 64}, {**valid, "state": "ACTIVE"}, duplicates,
        *invalid_categories, *invalid_mappings, *invalid_issue_fields,
    ]
    for body in invalid_cases:
        response = create(client, csrf, body)
        assert response.status_code == 422, response.json()
        assert response.headers["Cache-Control"] == "no-store"

    escaped_surrogate = json.dumps({**valid, "version_label": "\ud800"}, ensure_ascii=True)
    response = client.post(ROUTE, content=escaped_surrogate, headers={
        "Content-Type": "application/json", "Idempotency-Key": "invalid-utf8", "X-CSRF-Token": csrf,
    })
    assert response.status_code == 422
    assert all(not count for count in persisted_counts(engine).values())

    first = create(client, csrf, valid)
    assert first.status_code == 201
    before = persisted_counts(engine)
    changed = deepcopy(valid)
    changed["version_label"] = "later taxonomy"
    changed["issue_codes"][0]["logical_defect_id"] = "different-defect-id"
    response = create(client, csrf, changed, "later-request")
    assert response.status_code == 422
    assert response.json()["code"] == "ISSUE_IDENTITY_MISMATCH"
    changed["issue_codes"][0] = {**valid["issue_codes"][0], "meaning_description": "A distinct meaning"}
    response = create(client, csrf, changed, "later-request")
    assert response.status_code == 422
    assert response.json()["code"] == "DEFECT_MEANING_MISMATCH"
    assert persisted_counts(engine) == before
    changed["issue_codes"][0].update(specific_issue_code="synthetic_new_defect", logical_defect_id="new-logical-defect")
    assert create(client, csrf, changed, "later-request").status_code == 201
    assert persisted_counts(engine)["logical_defects"] == before["logical_defects"] + 1


def test_draft_rolls_back_flushed_content_when_audit_fails(taxonomy_app, monkeypatch):
    app, engine = taxonomy_app
    client, csrf = authorized_client(app, engine)
    body = apparel()

    def fail_audit(*args, **kwargs):
        raise RuntimeError("synthetic audit failure")

    with monkeypatch.context() as patch:
        patch.setattr(taxonomy_api, "safe_audit", fail_audit)
        with pytest.raises(RuntimeError, match="synthetic audit failure"):
            create(client, csrf, body)
    assert all(not count for count in persisted_counts(engine).values())
    assert create(client, csrf, body).status_code == 201


def test_taxonomy_admin_and_csrf_denials(taxonomy_app):
    app, engine = taxonomy_app
    body = apparel()
    expected_denials = {}
    for client, csrf, status, denial in (
        (TestClient(app, base_url="https://testserver"), "", 401, None),
        (*authorized_client(app, engine, "usr_business", role="BUSINESS_USER"), 403, ("usr_business", "BUSINESS_USER", False)),
        (*authorized_client(app, engine, "usr_restricted_admin", restricted=True), 403, ("usr_restricted_admin", "ADMIN", True)),
        (*authorized_client(app, engine, "usr_revoked", revoked=True), 401, None),
    ):
        for response in (client.get(ROUTE), client.get(f"{ROUTE}/unissued"), create(client, csrf, body)):
            assert response.status_code == status
            assert response.headers["Cache-Control"] == "no-store"
            if denial is not None:
                expected_denials[response.headers["X-Request-ID"]] = denial
    admin, csrf = authorized_client(app, engine)
    assert create(admin, "invalid-token", body).json()["code"] == "CSRF_INVALID"
    malformed_csrf = admin.post(ROUTE, json=body, headers=[(b"Idempotency-Key", b"malformed-csrf"), (b"X-CSRF-Token", b"\xff")])
    assert malformed_csrf.status_code == 403
    assert malformed_csrf.json()["code"] == "CSRF_INVALID"
    assert admin.post(ROUTE, json=body, headers={"Idempotency-Key": "missing-csrf"}).status_code == 403
    denials = authorization_denials(engine)
    assert len(denials) == len(expected_denials) == 6
    for event in denials:
        actor, role, restricted = expected_denials.pop(event.request_id)
        assert_authorization_denial(event, actor=actor, role=role, restricted=restricted, request_id=event.request_id)
    assert all(not count for count in persisted_counts(engine).values())
    assert create(admin, csrf, body).status_code == 201


@pytest.mark.parametrize(("change", "status", "code", "replay", "denial"), [
    ("UPDATE users SET role = 'BUSINESS_USER' WHERE user_id = :id", 403, "FORBIDDEN", False, ("BUSINESS_USER", False)),
    ("UPDATE users SET must_change_password = 1 WHERE user_id = :id", 403, "FORBIDDEN", False, ("ADMIN", True)),
    ("UPDATE users SET status = 'DEACTIVATED', deactivated_at = :at WHERE user_id = :id", 401, "SESSION_INVALID", False, None),
    ("UPDATE sessions SET revoked_at = :at WHERE user_id = :id", 401, "SESSION_INVALID", True, None),
    ("UPDATE sessions SET expires_at = :at WHERE user_id = :id", 401, "SESSION_EXPIRED", False, None),
    ("UPDATE sessions SET last_seen_at = :at WHERE user_id = :id", 401, "SESSION_EXPIRED", False, None),
    ("UPDATE sessions SET token_hash = 'session-token-replaced' WHERE user_id = :id", 401, "SESSION_INVALID", False, None),
])
def test_taxonomy_write_rechecks_authorization_after_begin(taxonomy_app, change, status, code, replay, denial):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    body = apparel()
    if replay:
        assert create(admin, csrf, body).status_code == 201
    before = persisted_counts(engine)

    def change_after_authentication(context: AuthContext = Depends(get_auth_context)) -> AuthContext:
        verified = taxonomy_api.get_taxonomy_admin_context(context)
        with engine.begin() as connection:
            connection.execute(text(change), {"id": verified.user.user_id, "at": "2000-01-01T00:00:00.000Z"})
        return verified

    app.dependency_overrides[taxonomy_api.get_taxonomy_admin_context] = change_after_authentication
    rejected = create(admin, csrf, body)
    assert rejected.status_code == status
    assert rejected.json()["code"] == code
    assert rejected.headers["Cache-Control"] == "no-store"
    assert persisted_counts(engine) == before
    denials = authorization_denials(engine)
    if denial is None:
        assert denials == []
    else:
        assert len(denials) == 1
        role, restricted = denial
        assert_authorization_denial(
            denials[0], actor="usr_taxonomy", role=role, restricted=restricted, request_id=rejected.headers["X-Request-ID"],
        )


def test_database_guards_preserve_existing_draft_and_approval(taxonomy_app):
    app, engine = taxonomy_app
    admin, csrf = authorized_client(app, engine)
    draft = create(admin, csrf, apparel()).json()
    with engine.begin() as connection:
        connection.execute(text("INSERT INTO taxonomy_version_approvals VALUES (:digest, 'fixture-ref', :at)"),
                           {"digest": draft["content_sha256"], "at": REVIEWED})
    for statement in (
        "UPDATE taxonomy_versions SET version_label = 'different'",
        "UPDATE taxonomy_categories SET display_name = 'different'",
        "UPDATE taxonomy_issue_codes SET active = 0",
        "UPDATE logical_defects SET meaning_description = 'different'",
        "UPDATE taxonomy_version_approvals SET approval_reference = 'different'",
        "DELETE FROM taxonomy_version_approvals",
    ):
        with pytest.raises(IntegrityError), engine.begin() as connection:
            connection.exec_driver_sql(statement)
    for statement in (
        "INSERT INTO taxonomy_categories SELECT taxonomy_version_id, 'extra_category', 'Extra', 'DEFECT' FROM taxonomy_versions",
        "INSERT INTO taxonomy_issue_codes SELECT taxonomy_version_id, category_code, 'extra_issue', logical_defect_id, display_name, active FROM taxonomy_issue_codes LIMIT 1",
    ):
        with pytest.raises(IntegrityError, match="taxonomy version content is immutable"), engine.begin() as connection:
            connection.exec_driver_sql(statement)
    detail = admin.get(f"{ROUTE}/{draft['taxonomy_version_id']}").json()
    assert detail == {**draft, "owner_approval": {"approval_reference": "fixture-ref", "approved_at": REVIEWED}}
