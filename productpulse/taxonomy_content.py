from collections.abc import Iterable, Mapping
from hashlib import sha256
import json

from sqlalchemy import Connection, select

from productpulse.models import LogicalDefect, TaxonomyCategory, TaxonomyIssueCode


def canonical_taxonomy_content(
    version_label: str,
    categories: Iterable[Mapping[str, object]],
    issue_codes: Iterable[Mapping[str, object]],
) -> dict[str, object]:
    return {
        "version_label": version_label,
        "categories": sorted((dict(row) for row in categories), key=lambda row: row["category_code"].encode("utf-8")),
        "issue_codes": sorted((dict(row) for row in issue_codes), key=lambda row: row["specific_issue_code"].encode("utf-8")),
    }


def taxonomy_content_digest(content: Mapping[str, object]) -> str:
    encoded = json.dumps(content, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")
    return sha256(encoded).hexdigest()


def read_taxonomy_contents(
    connection: Connection, versions: Mapping[str, str],
) -> dict[str, dict[str, object]]:
    if not versions:
        return {}

    categories = {version_id: [] for version_id in versions}
    issues = {version_id: [] for version_id in versions}
    category = TaxonomyCategory.__table__
    issue = TaxonomyIssueCode.__table__
    defect = LogicalDefect.__table__
    for row in connection.execute(
        select(category.c.taxonomy_version_id, category.c.category_code, category.c.category_kind, category.c.display_name)
        .where(category.c.taxonomy_version_id.in_(versions))
    ).mappings():
        fields = dict(row)
        categories[fields.pop("taxonomy_version_id")].append(fields)
    for row in connection.execute(
        select(
            issue.c.taxonomy_version_id, issue.c.category_code, issue.c.specific_issue_code,
            issue.c.logical_defect_id, issue.c.display_name, issue.c.active, defect.c.meaning_description,
        )
        .join(defect, issue.c.logical_defect_id == defect.c.logical_defect_id)
        .where(issue.c.taxonomy_version_id.in_(versions))
    ).mappings():
        fields = dict(row)
        issues[fields.pop("taxonomy_version_id")].append(fields)

    return {
        version_id: canonical_taxonomy_content(label, categories[version_id], issues[version_id])
        for version_id, label in versions.items()
    }
