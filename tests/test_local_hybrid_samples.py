import csv
import hashlib
import io
import json

from scripts.generate_local_hybrid_samples import (
    OUTPUT,
    PUBLIC_OUTPUT,
    build_files,
    build_manifest,
    write_samples,
)


def _read_rows(content: bytes) -> tuple[list[str], list[dict[str, str]]]:
    reader = csv.DictReader(io.StringIO(content.decode("utf-8", errors="strict"), newline=""))
    return list(reader.fieldnames or []), list(reader)


def test_reviews_and_returns_samples_are_repeatable_linked_and_self_contained(tmp_path):
    files = build_files()
    first_manifest = write_samples(tmp_path / "one", public_directory=None)
    second_manifest = write_samples(tmp_path / "two", public_directory=None)
    assert first_manifest == second_manifest == build_manifest(files)
    assert set(files) == {"reviews-v2.csv", "returns-v2.csv"}

    expected_headers = {
        "reviews-v2.csv": ["review_id", "product_id", "supplier_id", "batch_id", "review_timestamp", "review_text", "rating", "source", "product_name", "category", "supplier_name"],
        "returns-v2.csv": ["return_id", "product_id", "supplier_id", "batch_id", "return_timestamp", "return_reason", "return_quantity", "return_category", "product_name", "category", "supplier_name"],
    }
    source_ids: set[str] = set()
    product_parent: dict[str, str] = {}
    for filename, content in files.items():
        headers, rows = _read_rows(content)
        assert headers == expected_headers[filename]
        assert len(rows) == 12
        for row in rows:
            source_key = "review_id" if filename.startswith("reviews") else "return_id"
            assert row[source_key] not in source_ids
            source_ids.add(row[source_key])
            assert row["product_id"].startswith("PULSE-")
            assert row["supplier_id"] == "PULSE-SUP-01"
            assert row["product_name"] and row["category"] and row["supplier_name"]
            assert row["batch_id"].startswith("PULSE-BATCH-")
            previous = product_parent.setdefault(row["batch_id"], row["product_id"])
            assert previous == row["product_id"]

    generated = json.loads((tmp_path / "one" / "manifest.json").read_text(encoding="utf-8"))
    assert generated["provenance"] == "synthetic_only"
    for name, content in files.items():
        assert generated["rows"][name]["sha256"] == hashlib.sha256(content).hexdigest()


def test_checked_in_download_samples_match_generator_manifest():
    files = build_files()
    expected = build_manifest(files)
    manifest = json.loads((OUTPUT / "manifest.json").read_text(encoding="utf-8"))
    assert manifest == expected
    for filename, content in files.items():
        assert (OUTPUT / filename).read_bytes() == content
        assert (PUBLIC_OUTPUT / filename).read_bytes() == content
        assert manifest["rows"][filename]["count"] == 12
