"""Record actual Product Owner evidence from a protected ProductPulse server shell."""

import argparse
import re
import sys

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from productpulse.api_common import ApiError
from productpulse.database import create_database_engine
from productpulse.models import TaxonomyVersionApproval
from productpulse.settings import get_settings
from productpulse.taxonomy_api import (
    TaxonomyOwnerApproval, get_taxonomy_version, validate_taxonomy_approval, verify_saved_taxonomy_content,
)


def _record(
    db: Session, *, taxonomy_version_id: str, content_sha256: str, evidence: TaxonomyOwnerApproval,
) -> bool:
    db.execute(text("BEGIN IMMEDIATE"))
    version = get_taxonomy_version(db, taxonomy_version_id)
    if version.content_sha256 != content_sha256:
        raise ValueError("The reviewed digest does not match the saved taxonomy version.")
    verify_saved_taxonomy_content(db, version)
    existing = db.get(TaxonomyVersionApproval, content_sha256)
    if existing is not None:
        if (existing.approval_reference, existing.approved_at) != (evidence.approval_reference, evidence.approved_at):
            raise ValueError("This taxonomy already has different immutable Product Owner evidence.")
        return False
    if version.state != "DRAFT":
        raise ValueError("New Product Owner evidence can only be recorded for a saved taxonomy draft.")

    db.add(TaxonomyVersionApproval(content_sha256=content_sha256, **evidence.model_dump()))
    return True


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--taxonomy-version-id", required=True)
    parser.add_argument("--content-sha256", required=True, help="Lowercase SHA-256 reviewed by the Product Owner")
    parser.add_argument("--approval-reference", required=True, help="Safe opaque reference to the actual approval")
    parser.add_argument("--approved-at", required=True, help="Actual approval time in UTC, e.g. 2026-12-04T07:30:00.000Z")
    args = parser.parse_args(argv)
    try:
        if not re.fullmatch(r"[0-9a-f]{64}", args.content_sha256):
            raise ValueError("The reviewed digest must be a 64-character lowercase SHA-256 value.")
        evidence = validate_taxonomy_approval(args.approval_reference, args.approved_at)
        settings = get_settings()
        if not settings.database_path.is_file():
            raise ValueError("The configured ProductPulse database file does not exist.")
        engine = create_database_engine(settings)
        try:
            with Session(engine) as db, db.begin():
                recorded = _record(
                    db, taxonomy_version_id=args.taxonomy_version_id, content_sha256=args.content_sha256, evidence=evidence,
                )
        finally:
            engine.dispose()
    except ApiError as error:
        print(error.detail, file=sys.stderr)
        return 1
    except ValueError as error:
        print(str(error), file=sys.stderr)
        return 1
    except SQLAlchemyError:
        print("Product Owner evidence could not be recorded in the configured database.", file=sys.stderr)
        return 1

    print("Product Owner evidence recorded." if recorded else "Identical Product Owner evidence was already recorded.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
