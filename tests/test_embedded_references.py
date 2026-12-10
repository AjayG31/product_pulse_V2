import csv
import io
import json
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from productpulse.database import create_database_engine
from productpulse.main import create_app
from productpulse.models import Base, Batch, Feedback, IngestionConflict, Product, Supplier, User
from productpulse.security.identity import normalize_email
from productpulse.security.passwords import hash_password
from productpulse.security.sessions import utc_text
from productpulse.settings import Settings


PASSWORD = "Correct horse battery staple 2026"
REVIEW_HEADER = [
    "review_id", "product_id", "supplier_id", "batch_id", "review_timestamp", "review_text",
    "rating", "source", "product_name", "category", "supplier_name",
]
RETURN_HEADER = [
    "return_id", "product_id", "supplier_id", "batch_id", "return_timestamp", "return_reason",
    "return_quantity", "return_category", "product_name", "category", "supplier_name",
]


def _csv(header: list[str], rows: list[list[str]]) -> bytes:
    output = io.StringIO(newline="")
    writer = csv.writer(output, lineterminator="\r\n")
    writer.writerow(header)
    writer.writerows(rows)
    return output.getvalue().encode("utf-8")


def _app(tmp_path):
    settings = Settings(data_dir=tmp_path / "data", sqlite_busy_timeout_ms=1000)
    engine = create_database_engine(settings)
    Base.metadata.create_all(engine)
    display, normalized = normalize_email("admin@example.test")
    with Session(engine) as db:
        db.add(User(
            user_id="usr_admin_embedded", email=display, email_normalized=normalized,
            password_hash=hash_password(PASSWORD), role="ADMIN", status="ACTIVE",
            must_change_password=False, created_at=utc_text(), updated_at=utc_text(), deactivated_at=None,
        ))
        db.commit()
    app = create_app(settings)
    app.state.database_engine = engine
    return app, engine


def _login(client: TestClient) -> str:
    csrf = client.get("/auth/csrf").json()["csrf_token"]
    response = client.post(
        "/auth/login", headers={"X-CSRF-Token": csrf, "Origin": "https://testserver"},
        json={"email": "admin@example.test", "password": PASSWORD},
    )
    assert response.status_code == 200
    return response.json()["csrf_token"]


def _preview(client: TestClient, csrf: str, kind: str, header: list[str], rows: list[list[str]]):
    content = _csv(header, rows)
    mappings = [
        {"source_column_index": index, "source_header": column, "target_field": column}
        for index, column in enumerate(header)
    ]
    response = client.post(
        "/admin/ingestion/previews",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": f"embedded-{uuid.uuid4().hex}"},
        files={
            "upload_kind": (None, kind),
            "column_mappings": (None, json.dumps(mappings), "application/json"),
            "file": (f"{kind.lower()}.csv", content, "text/csv"),
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def _confirm(client: TestClient, csrf: str, preview: dict, key: str = "embedded-confirm"):
    return client.post(
        f"/admin/ingestion/previews/{preview['preview_id']}/confirm",
        headers={"X-CSRF-Token": csrf, "Idempotency-Key": key},
        json={"verified_sha256": preview["verified_sha256"], "processing_mode": "HISTORICAL_BATCH"},
    )


def test_v2_review_import_previews_references_without_writes_then_confirms_atomically(tmp_path):
    app, engine = _app(tmp_path)
    try:
        with Session(engine) as db:
            now = utc_text()
            db.add(Product(product_id="p-existing", name=None, category="Apparel", created_at=now, updated_at=now))
            db.add(Supplier(supplier_id="s-existing", name=None, created_at=now, updated_at=now))
            db.flush()
            db.add(Batch(batch_id="b-existing", product_id="p-existing", supplier_id="s-existing", created_at=now, updated_at=now))
            db.commit()

        with TestClient(app, base_url="https://testserver") as client:
            csrf = _login(client)
            template = client.get("/admin/ingestion/templates/REVIEWS")
            assert template.status_code == 200
            assert template.content.decode().strip().endswith("product_name,category,supplier_name")
            rows = [
                ["r-existing", "p-existing", "s-existing", "b-existing", "2026-12-01T09:00:00Z", "synthetic review", "5", "site", "Wool shirt", "Apparel", "Maker"],
                ["r-new", "p-new", "s-new", "b-new", "2026-12-01T10:00:00Z", "synthetic review", "4", "site", "Cotton shirt", "Apparel", "Factory"],
                ["r-pending", "p-pending", "", "", "2026-12-01T11:00:00Z", "synthetic review", "3", "site", "Jacket", "Outerwear", ""],
            ]
            preview = _preview(client, csrf, "REVIEWS", REVIEW_HEADER, rows)
            assert preview["parser_contract_version"] == "reviews-v2"
            listed = client.get(f"/admin/ingestion/previews/{preview['preview_id']}/rows?page_size=100")
            outcomes = [item["reference_outcomes"] for item in listed.json()["items"]]
            assert [item["outcome"] for item in outcomes[0]] == ["REUSE", "REUSE", "REUSE"]
            assert [item["outcome"] for item in outcomes[1]] == ["CREATE_ON_CONFIRM"] * 3
            assert [item["outcome"] for item in outcomes[2]] == ["CREATE_ON_CONFIRM", "LINKAGE_PENDING", "LINKAGE_PENDING"]

        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(Feedback)) == 0
            assert db.get(Product, "p-new") is None
            assert db.get(Supplier, "s-new") is None
            assert db.get(Batch, "b-new") is None

        with TestClient(app, base_url="https://testserver") as client:
            csrf = _login(client)
            confirmed = _confirm(client, csrf, preview)
            assert confirmed.status_code == 202, confirmed.text
            replay = _confirm(client, csrf, preview)
            assert replay.status_code == 202 and replay.json() == confirmed.json()

        with Session(engine) as db:
            existing_product = db.get(Product, "p-existing")
            assert existing_product.name == "Wool shirt"
            assert existing_product.category == "Apparel"
            assert db.get(Supplier, "s-existing").name == "Maker"
            assert db.get(Product, "p-new").name == "Cotton shirt"
            assert db.get(Supplier, "s-new").name == "Factory"
            assert db.get(Batch, "b-new") is not None
            feedback = db.scalars(select(Feedback).order_by(Feedback.source_record_id)).all()
            assert [item.linkage_status for item in feedback] == ["LINKED", "LINKED", "LINKAGE_PENDING"]
            assert db.scalar(select(func.count()).select_from(IngestionConflict)) == 0
    finally:
        engine.dispose()


def test_returns_v2_is_independently_uploadable_and_creates_exact_references(tmp_path):
    app, engine = _app(tmp_path)
    row = ["ret-1", "p-return", "s-return", "b-return", "2026-12-02T09:00:00Z", "zipper failed", "1", "quality", "Coat", "Outerwear", "Factory"]
    try:
        with TestClient(app, base_url="https://testserver") as client:
            csrf = _login(client)
            template = client.get("/admin/ingestion/templates/RETURNS")
            assert template.status_code == 200
            assert template.content.decode().strip().endswith("product_name,category,supplier_name")
            preview = _preview(client, csrf, "RETURNS", RETURN_HEADER, [row])
            assert preview["parser_contract_version"] == "returns-v2"
            assert preview["counts"]["accepted_rows"] == 1
            confirmed = _confirm(client, csrf, preview, "return-confirm")
            assert confirmed.status_code == 202, confirmed.text
        with Session(engine) as db:
            feedback = db.scalar(select(Feedback).where(Feedback.source_record_id == "ret-1"))
            assert feedback is not None and feedback.source_type == "RETURN" and feedback.linkage_status == "LINKED"
            assert db.get(Product, "p-return").name == "Coat"
            assert db.get(Supplier, "s-return").name == "Factory"
            assert db.get(Batch, "b-return") is not None
    finally:
        engine.dispose()


def test_conflicting_embedded_reference_is_excluded_and_reference_changes_stale_preview(tmp_path):
    app, engine = _app(tmp_path)
    try:
        with TestClient(app, base_url="https://testserver") as client:
            csrf = _login(client)
            rows = [
                ["r-first", "p-shared", "s-1", "b-1", "2026-12-03T09:00:00Z", "synthetic", "", "", "First name", "", "Supplier"],
                ["r-conflict", "p-shared", "s-2", "b-2", "2026-12-03T10:00:00Z", "synthetic", "", "", "Different name", "", "Supplier"],
            ]
            preview = _preview(client, csrf, "REVIEWS", REVIEW_HEADER, rows)
            listed = client.get(f"/admin/ingestion/previews/{preview['preview_id']}/rows?page_size=100").json()["items"]
            assert [item["row_status"] for item in listed] == ["ACCEPTED", "CONFLICT"]
            assert "REFERENCE_MAPPING_CONFLICT" in listed[1]["rejection_codes"]
            assert next(item for item in listed[1]["reference_outcomes"] if item["reference_type"] == "PRODUCT")["outcome"] == "CONFLICT"
            assert _confirm(client, csrf, preview, "conflict-confirm").status_code == 202

            stale_preview = _preview(client, csrf, "REVIEWS", REVIEW_HEADER, [
                ["r-stale", "p-stale", "s-stale", "b-stale", "2026-12-03T11:00:00Z", "synthetic", "", "", "Planned", "", "Supplier"],
            ])
            with Session(engine) as db:
                now = utc_text()
                db.add(Product(product_id="p-stale", name="Different", category=None, created_at=now, updated_at=now))
                db.commit()
            stale = _confirm(client, csrf, stale_preview, "stale-reference-confirm")
            assert stale.status_code == 409
            assert stale.json()["code"] == "PREVIEW_STALE"

        with Session(engine) as db:
            assert db.scalar(select(func.count()).select_from(Feedback)) == 1
            assert db.get(Product, "p-shared").name == "First name"
            assert db.scalar(select(func.count()).select_from(IngestionConflict)) == 0
    finally:
        engine.dispose()
