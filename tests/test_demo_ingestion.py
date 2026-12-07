import json
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.database import create_database_engine
from productpulse.demo_fixture import DEMO_FIXTURE_DIR
from productpulse.main import create_app
from productpulse.models import BackgroundJob, Base, Feedback, IngestionJob, SourceCoverage, User
from productpulse.security.identity import normalize_email
from productpulse.security.passwords import hash_password
from productpulse.security.sessions import utc_text
from productpulse.settings import Settings


PASSWORD = "Correct horse battery staple 2026"
REVIEW_MAPPINGS = [
    {"source_column_index": 0, "source_header": "review_id", "target_field": "review_id"},
    {"source_column_index": 1, "source_header": "product_id", "target_field": "product_id"},
    {"source_column_index": 2, "source_header": "supplier_id", "target_field": "supplier_id"},
    {"source_column_index": 3, "source_header": "batch_id", "target_field": "batch_id"},
    {"source_column_index": 4, "source_header": "review_timestamp", "target_field": "review_timestamp"},
    {"source_column_index": 5, "source_header": "review_text", "target_field": "review_text"},
    {"source_column_index": 6, "source_header": "rating", "target_field": "rating"},
    {"source_column_index": 7, "source_header": "source", "target_field": "source"},
]


@pytest.fixture
def demo_app(tmp_path):
    settings = Settings(data_dir=tmp_path / "demo-test", sqlite_busy_timeout_ms=1000)
    engine = create_database_engine(settings)
    Base.metadata.create_all(engine)
    with Session(engine) as db:
        for user_id, email, role in (
            ("usr_demo_admin", "demo-admin@example.test", "ADMIN"),
            ("usr_demo_business", "demo-business@example.test", "BUSINESS_USER"),
        ):
            display, normalized = normalize_email(email)
            db.add(User(
                user_id=user_id,
                email=display,
                email_normalized=normalized,
                password_hash=hash_password(PASSWORD),
                role=role,
                status="ACTIVE",
                must_change_password=False,
                created_at=utc_text(),
                updated_at=utc_text(),
                deactivated_at=None,
            ))
        db.commit()
    app = create_app(settings)
    app.state.database_engine = engine
    try:
        yield app, engine
    finally:
        engine.dispose()


def _login(client: TestClient, email: str) -> str:
    csrf = client.get("/auth/csrf").json()["csrf_token"]
    response = client.post(
        "/auth/login",
        headers={"X-CSRF-Token": csrf, "Origin": "https://testserver"},
        json={"email": email, "password": PASSWORD},
    )
    assert response.status_code == 200, response.text
    return response.json()["csrf_token"]


def _preview(client: TestClient, csrf: str, content: bytes) -> dict[str, object]:
    response = client.post(
        "/admin/ingestion/previews",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": f"preview-{uuid.uuid4().hex}"},
        files={
            "upload_kind": (None, "REVIEWS"),
            "column_mappings": (None, json.dumps(REVIEW_MAPPINGS), "application/json"),
            "file": ("reviews.csv", content, "text/csv"),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _confirm(client: TestClient, csrf: str, preview: dict[str, object], key: str):
    return client.post(
        f"/admin/ingestion/previews/{preview['preview_id']}/confirm",
        headers={
            "X-CSRF-Token": csrf,
            "Origin": "https://testserver",
            "Idempotency-Key": key,
        },
        json={"verified_sha256": preview["verified_sha256"], "processing_mode": "LOCAL_DEMO"},
    )


def test_local_demo_confirmation_is_hash_allowlisted_admin_only_and_side_effect_bounded(demo_app):
    app, engine = demo_app
    fixture = (DEMO_FIXTURE_DIR / "reviews.csv").read_bytes()
    modified = fixture + b"\n"
    with TestClient(app, base_url="https://testserver") as admin, TestClient(app, base_url="https://testserver") as business:
        admin_csrf = _login(admin, "demo-admin@example.test")
        business_csrf = _login(business, "demo-business@example.test")
        changed_preview = _preview(admin, admin_csrf, modified)
        assert changed_preview["local_demo_eligible"] is False
        rejected = _confirm(admin, admin_csrf, changed_preview, "modified-fixture-confirm")
        assert rejected.status_code == 422
        assert rejected.json()["code"] == "LOCAL_DEMO_FIXTURE_REQUIRED"

        approved_preview = _preview(admin, admin_csrf, fixture)
        assert approved_preview["local_demo_eligible"] is True
        denied = _confirm(business, business_csrf, approved_preview, "business-demo-confirm")
        assert denied.status_code == 403
        assert denied.json()["code"] == "FORBIDDEN"
        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(IngestionJob)) == 0
            assert db.scalar(select(func.count()).select_from(Feedback)) == 0
            assert db.scalar(select(func.count()).select_from(BackgroundJob)) == 0
            assert db.scalar(select(func.count()).select_from(SourceCoverage)) == 0

        confirmed = _confirm(admin, admin_csrf, approved_preview, "approved-demo-confirm")
        assert confirmed.status_code == 202, confirmed.text
        job = confirmed.json()
        assert job["processing_mode"] == "LOCAL_DEMO"
        assert job["status"] == "QUEUED"
        repeated = _confirm(admin, admin_csrf, approved_preview, "approved-demo-confirm")
        assert repeated.status_code == 202 and repeated.json()["job_id"] == job["job_id"]
        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(IngestionJob)) == 1
            assert db.scalar(select(func.count()).select_from(Feedback)) == 20
            assert db.scalar(select(func.count()).select_from(BackgroundJob)) == 1
            coverage = db.scalars(select(SourceCoverage)).all()
            assert len(coverage) == 1
            assert coverage[0].completeness_status == "COMPLETE"
            assert coverage[0].scope_key == '{"batch_id":"B101","product_id":"P1001","supplier_id":"SUP01"}'
