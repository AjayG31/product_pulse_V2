"""Small isolated fixture setup shared by Demo Mode read tests."""

from datetime import UTC, datetime

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from productpulse.bootstrap_demo_taxonomy import TAXONOMY_VERSION_ID, provision_demo_taxonomy
from productpulse.demo_fixture import DEMO_FIXTURE_DIR
from productpulse.demo_worker import classification_registration
from productpulse.models import Classification, Feedback
from productpulse.security.sessions import utc_text
from productpulse.worker_runtime import WorkerRuntime
from test_demo_ingestion import _confirm, _login, _preview


def completed_demo(demo_app):
    app, engine = demo_app
    fixture = (DEMO_FIXTURE_DIR / "reviews.csv").read_bytes()
    with TestClient(app, base_url="https://testserver") as client:
        csrf = _login(client, "demo-admin@example.test")
        preview = _preview(client, csrf, fixture)
        response = _confirm(client, csrf, preview, "read-tests-" + utc_text().replace(":", "").replace(".", ""))
        assert response.status_code == 202, response.text
    assert provision_demo_taxonomy(engine, now="2026-12-07T00:00:00.000Z") is True
    runtime = WorkerRuntime(
        engine,
        handlers={"CLASSIFICATION": classification_registration(engine)},
        worker_id="worker_demo_read_test",
        clock=lambda: datetime.now(UTC),
    )
    assert runtime.run_once() is True
    with Session(engine) as db:
        records = db.query(Feedback).order_by(Feedback.source_record_id).all()
        classifications = db.query(Classification).all()
        assert len(records) == len(classifications) == 20
    return app, engine


def counts(engine):
    from sqlalchemy import text

    with engine.connect() as connection:
        names = set(connection.execute(text("SELECT name FROM sqlite_master WHERE type='table'")).scalars())
        relevant = ("feedback", "classifications", "classification_labels", "source_coverage", "detection_results", "incidents", "notification_outbox", "audit_events")
        return {("audit_events" if name == "audit_events" else name): connection.execute(text(f'SELECT COUNT(*) FROM "{name}"')).scalar_one() for name in relevant if name in names}


def read_snapshot(engine):
    from sqlalchemy import text

    with engine.connect() as connection:
        names = sorted(connection.execute(text("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")).scalars())
        return {
            name: [tuple(row) for row in connection.execute(text(f'SELECT * FROM "{name}" ORDER BY rowid')).all()]
            for name in names if name != "sessions"
        }
