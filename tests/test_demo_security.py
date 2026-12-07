import json
import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from starlette.testclient import TestClient

from productpulse.demo_fixture import DEMO_FIXTURE_DIR
from productpulse.models import BackgroundJob, Feedback, IngestionJob, UploadPreview
from test_demo_ingestion import REVIEW_MAPPINGS, _confirm, _login

pytest_plugins = ("test_demo_ingestion",)


def _attempt_preview(client: TestClient, csrf: str, fixture: bytes):
    return client.post(
        "/admin/ingestion/previews",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": f"preview-{uuid.uuid4().hex}"},
        files={
            "upload_kind": (None, "REVIEWS"),
            "column_mappings": (None, json.dumps(REVIEW_MAPPINGS), "application/json"),
            "file": ("reviews.csv", fixture, "text/csv"),
        },
    )


def test_admin_upload_boundary_denies_anonymous_and_business_users_without_side_effects(demo_app):
    app, engine = demo_app
    fixture = (DEMO_FIXTURE_DIR / "reviews.csv").read_bytes()

    with TestClient(app, base_url="https://testserver") as anonymous:
        denied = _attempt_preview(anonymous, "", fixture)
        assert denied.status_code == 401

    with TestClient(app, base_url="https://testserver") as business:
        business_csrf = _login(business, "demo-business@example.test")
        denied = _attempt_preview(business, business_csrf, fixture)
        assert denied.status_code == 403
        assert denied.json()["code"] == "FORBIDDEN"

    with TestClient(app, base_url="https://testserver") as admin:
        admin_csrf = _login(admin, "demo-admin@example.test")
        created = _attempt_preview(admin, admin_csrf, fixture)
        assert created.status_code == 201, created.text
        preview = created.json()

    with TestClient(app, base_url="https://testserver") as business:
        business_csrf = _login(business, "demo-business@example.test")
        denied = _confirm(business, business_csrf, preview, "business-confirm-denied")
        assert denied.status_code == 403

    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(UploadPreview)) == 1
        assert db.scalar(select(func.count()).select_from(IngestionJob)) == 0
        assert db.scalar(select(func.count()).select_from(Feedback)) == 0
        assert db.scalar(select(func.count()).select_from(BackgroundJob)) == 0

