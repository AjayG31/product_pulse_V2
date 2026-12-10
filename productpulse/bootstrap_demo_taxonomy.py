"""Provision the Product Owner-approved apparel taxonomy for the local demo."""

from __future__ import annotations

import json
import os
from pathlib import Path
import sys
import uuid

from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from productpulse.api_common import safe_audit
from productpulse.database import create_database_engine
from productpulse.demo_fixture import (
    APPROVED_TAXONOMY_SHA256,
    DEMO_TAXONOMY_VERSION_LABEL,
    TAXONOMY_PATH,
    sha256_file,
)
from productpulse.models import (
    LogicalDefect,
    TaxonomyCategory,
    TaxonomyIssueCode,
    TaxonomyVersion,
    TaxonomyVersionApproval,
    User,
)
from productpulse.security.sessions import utc_text
from productpulse.settings import SettingsError, get_settings
from productpulse.taxonomy_api import CreateTaxonomyRequest
from productpulse.taxonomy_content import canonical_taxonomy_content, taxonomy_content_digest


APPROVAL_REFERENCE = "PO-DECISION-REGISTER-2026-12-07-LOCAL-DEMO"
# The owner decision records a calendar date without a time; this is its UTC date boundary.
APPROVED_AT = "2026-12-07T00:00:00Z"
TAXONOMY_VERSION_ID = "tax_local_demo_apparel_v1"
APPROVED_DATA_DIRECTORY_NAMES = (
    "leadership-demo-2026-12-07",
    "local-hybrid-2026-12-10",
)


def is_approved_isolated_data_dir(data_dir: str | Path, local_app_data: str | Path) -> bool:
    """Accept only the explicitly approved, resolved local database paths."""

    productpulse_root = Path(local_app_data).expanduser().resolve() / "ProductPulse"
    approved_paths = {
        (productpulse_root / directory_name).resolve()
        for directory_name in APPROVED_DATA_DIRECTORY_NAMES
    }
    return Path(data_dir).expanduser().resolve() in approved_paths


def approved_taxonomy_content() -> tuple[dict[str, object], str]:
    if sha256_file(TAXONOMY_PATH) != APPROVED_TAXONOMY_SHA256:
        raise RuntimeError("The approved Demo Mode taxonomy file failed its digest check")
    try:
        source = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
        request = CreateTaxonomyRequest.model_validate({
            "version_label": DEMO_TAXONOMY_VERSION_LABEL,
            "categories": source["categories"],
            "issue_codes": source["issue_codes"],
        })
    except (OSError, ValueError, KeyError, TypeError) as error:
        raise RuntimeError("The approved Demo Mode taxonomy content is invalid") from error
    content = canonical_taxonomy_content(
        request.version_label,
        (item.model_dump() for item in request.categories),
        (item.model_dump() for item in request.issue_codes),
    )
    return content, taxonomy_content_digest(content)


def provision_demo_taxonomy(engine, *, now: str | None = None) -> bool:
    """Activate the approved seed once; return False when already provisioned."""

    content, digest = approved_taxonomy_content()
    current = now or utc_text()
    with Session(engine, expire_on_commit=False) as db:
        try:
            db.execute(text("BEGIN IMMEDIATE"))
            admin = db.scalar(select(User).where(User.role == "ADMIN", User.status == "ACTIVE").order_by(User.created_at).limit(1))
            if admin is None:
                raise RuntimeError("Provision the first Admin before the demo taxonomy")

            active = db.scalar(select(TaxonomyVersion).where(TaxonomyVersion.state == "ACTIVE"))
            if active is not None and active.taxonomy_version_id != TAXONOMY_VERSION_ID:
                raise RuntimeError("A conflicting active taxonomy exists; Demo Mode bootstrap refused")

            version = db.get(TaxonomyVersion, TAXONOMY_VERSION_ID)
            by_label = db.scalar(select(TaxonomyVersion).where(TaxonomyVersion.version_label == DEMO_TAXONOMY_VERSION_LABEL))
            if version is None and by_label is not None:
                raise RuntimeError("A conflicting taxonomy already uses the approved Demo Mode label")
            if version is not None:
                if version.version_label != DEMO_TAXONOMY_VERSION_LABEL or version.content_sha256 != digest:
                    raise RuntimeError("The existing Demo Mode taxonomy does not match the approved digest")
                saved_categories = db.scalars(
                    select(TaxonomyCategory).where(TaxonomyCategory.taxonomy_version_id == TAXONOMY_VERSION_ID)
                ).all()
                saved_issues = db.scalars(
                    select(TaxonomyIssueCode).where(TaxonomyIssueCode.taxonomy_version_id == TAXONOMY_VERSION_ID)
                ).all()
                saved_content = canonical_taxonomy_content(
                    version.version_label,
                    ({"category_code": row.category_code, "display_name": row.display_name, "category_kind": row.category_kind} for row in saved_categories),
                    ({
                        "category_code": row.category_code,
                        "specific_issue_code": row.specific_issue_code,
                        "logical_defect_id": row.logical_defect_id,
                        "display_name": row.display_name,
                        "meaning_description": db.get(LogicalDefect, row.logical_defect_id).meaning_description,
                        "active": row.active,
                    } for row in saved_issues),
                )
                if taxonomy_content_digest(saved_content) != digest:
                    raise RuntimeError("The saved Demo Mode taxonomy content does not match its digest")
                approval = db.get(TaxonomyVersionApproval, digest)
                if approval is not None and (
                    approval.approval_reference != APPROVAL_REFERENCE or approval.approved_at != APPROVED_AT
                ):
                    raise RuntimeError("Conflicting approval evidence exists for the Demo Mode taxonomy")
                if version.state == "RETIRED":
                    raise RuntimeError("A retired Demo Mode taxonomy cannot be reactivated by bootstrap")
                if version.state == "ACTIVE":
                    if approval is None:
                        raise RuntimeError("The active Demo Mode taxonomy lacks approved digest evidence")
                    db.commit()
                    return False
            else:
                issue_rows = list(content["issue_codes"])
                for issue in issue_rows:
                    existing_defect = db.get(LogicalDefect, issue["logical_defect_id"])
                    if existing_defect is not None and existing_defect.meaning_description != issue["meaning_description"]:
                        raise RuntimeError("An approved Demo Mode issue identity has conflicting meaning")
                db.execute(text("PRAGMA defer_foreign_keys=ON"))
                new_defects = {}
                for issue in issue_rows:
                    new_defects[issue["logical_defect_id"]] = issue["meaning_description"]
                db.add_all(
                    LogicalDefect(
                        logical_defect_id=identity,
                        meaning_description=meaning,
                        created_by=admin.user_id,
                        created_at=current,
                    )
                    for identity, meaning in new_defects.items()
                    if db.get(LogicalDefect, identity) is None
                )
                db.flush()
                db.add_all(
                    TaxonomyCategory(taxonomy_version_id=TAXONOMY_VERSION_ID, **row)
                    for row in content["categories"]
                )
                db.flush()
                db.add_all(
                    TaxonomyIssueCode(
                        taxonomy_version_id=TAXONOMY_VERSION_ID,
                        **{key: value for key, value in row.items() if key != "meaning_description"},
                    )
                    for row in issue_rows
                )
                db.flush()
                version = TaxonomyVersion(
                    taxonomy_version_id=TAXONOMY_VERSION_ID,
                    version_label=DEMO_TAXONOMY_VERSION_LABEL,
                    content_sha256=digest,
                    state="DRAFT",
                    created_by=admin.user_id,
                    created_at=current,
                    activated_at=None,
                    retired_at=None,
                )
                db.add(version)
                db.flush()

            if version.state == "DRAFT":
                if db.get(TaxonomyVersionApproval, digest) is None:
                    db.add(TaxonomyVersionApproval(
                        content_sha256=digest,
                        approval_reference=APPROVAL_REFERENCE,
                        approved_at=APPROVED_AT,
                    ))
                    db.flush()
                version.state = "ACTIVE"
                version.activated_at = current
                safe_audit(
                    db,
                    action="TAXONOMY_ACTIVATED",
                    resource_type="TAXONOMY_VERSION",
                    resource_id=version.taxonomy_version_id,
                    actor_user_id=admin.user_id,
                    after={
                        "state": "ACTIVE",
                        "content_sha256": digest,
                        "approval_reference": APPROVAL_REFERENCE,
                        "approved_at": APPROVED_AT,
                        "bootstrap": "LOCAL_DEMO",
                    },
                )
            db.commit()
            return True
        except Exception:
            db.rollback()
            raise


def main() -> int:
    try:
        settings = get_settings()
        local_app_data = os.environ.get("LOCALAPPDATA")
        if not local_app_data:
            raise RuntimeError("LOCALAPPDATA is required for the isolated demo database")
        if not is_approved_isolated_data_dir(settings.data_dir, local_app_data):
            raise RuntimeError("Demo taxonomy bootstrap is restricted to the approved isolated database path")
        engine = create_database_engine(settings)
        try:
            changed = provision_demo_taxonomy(engine)
        finally:
            engine.dispose()
    except (SettingsError, RuntimeError, IntegrityError) as error:
        print(str(error), file=sys.stderr)
        return 1
    print("Approved Demo Mode taxonomy provisioned." if changed else "Approved Demo Mode taxonomy already provisioned.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
