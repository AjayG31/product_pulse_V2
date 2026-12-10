"""Fail-closed active and approved taxonomy snapshot for LOCAL_HYBRID."""

from __future__ import annotations

from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from productpulse.models import (
    LogicalDefect,
    TaxonomyCategory,
    TaxonomyIssueCode,
    TaxonomyVersion,
    TaxonomyVersionApproval,
)
from productpulse.taxonomy_content import read_taxonomy_contents, taxonomy_content_digest


class HybridTaxonomyError(RuntimeError):
    """The current taxonomy has no trustworthy active approval snapshot."""


@dataclass(frozen=True)
class HybridTaxonomy:
    taxonomy_version_id: str
    issue_to_taxonomy: dict[str, tuple[str, str]]


def load_active_approved_taxonomy(db: Session) -> HybridTaxonomy:
    versions = list(db.scalars(select(TaxonomyVersion).where(TaxonomyVersion.state == "ACTIVE").limit(2)))
    if len(versions) != 1:
        raise HybridTaxonomyError("There must be exactly one active taxonomy.")
    version = versions[0]
    try:
        saved_content = read_taxonomy_contents(
            db.connection(), {version.taxonomy_version_id: version.version_label},
        )[version.taxonomy_version_id]
        digest = taxonomy_content_digest(saved_content)
    except Exception as error:
        raise HybridTaxonomyError("The active taxonomy content is unavailable.") from error
    if digest != version.content_sha256:
        raise HybridTaxonomyError("The active taxonomy content does not match its digest.")
    approval = db.get(TaxonomyVersionApproval, digest)
    if approval is None or not approval.approval_reference.strip() or not approval.approved_at:
        raise HybridTaxonomyError("The active taxonomy has no approval record.")

    categories = {
        item.category_code: item.category_kind
        for item in db.scalars(
            select(TaxonomyCategory).where(TaxonomyCategory.taxonomy_version_id == version.taxonomy_version_id)
        )
    }
    if categories.get("no_defect_non_actionable") != "NO_DEFECT":
        raise HybridTaxonomyError("The active taxonomy has no approved no-defect label.")
    issue_to_taxonomy: dict[str, tuple[str, str]] = {}
    rows = db.scalars(
        select(TaxonomyIssueCode).where(
            TaxonomyIssueCode.taxonomy_version_id == version.taxonomy_version_id,
            TaxonomyIssueCode.active.is_(True),
        )
    ).all()
    for row in rows:
        if categories.get(row.category_code) != "DEFECT":
            raise HybridTaxonomyError("An active issue is outside a defect category.")
        logical_defect = db.get(LogicalDefect, row.logical_defect_id)
        if logical_defect is None:
            raise HybridTaxonomyError("An active issue is missing its logical defect.")
        issue_to_taxonomy[row.specific_issue_code] = (row.category_code, row.logical_defect_id)
    if not issue_to_taxonomy:
        raise HybridTaxonomyError("The active taxonomy has no active defect issue codes.")
    return HybridTaxonomy(version.taxonomy_version_id, issue_to_taxonomy)
