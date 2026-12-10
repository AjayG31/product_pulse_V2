"""Generate the reproducible synthetic Reviews-v2 and Returns-v2 LOCAL_HYBRID samples."""

from __future__ import annotations

import csv
import hashlib
import io
import json
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "data" / "local-hybrid-samples-v1"
PUBLIC_OUTPUT = ROOT / "frontend" / "public" / "samples" / "local-hybrid-samples-v1"
VERSION = "local-hybrid-samples-v1"
TAXONOMY_VERSION_ID = "tax_local_demo_apparel_v1"
SAMPLE_SOURCE = "synthetic-local-hybrid-v1"

PRODUCTS = (
    ("PULSE-OUTER-01", "Summit shell jacket", "Outerwear"),
    ("PULSE-INSULATED-02", "Thermal trail coat", "Outerwear"),
)
SUPPLIER = ("PULSE-SUP-01", "North Ridge Apparel")
BATCHES = (
    ("PULSE-BATCH-01", "PULSE-OUTER-01"),
    ("PULSE-BATCH-02", "PULSE-OUTER-01"),
    ("PULSE-BATCH-03", "PULSE-INSULATED-02"),
)

REVIEW_ROWS = (
    ("The front fastening separates when I tug the pull tab.", 1, "paraphrase"),
    ("The material split beside the pocket during normal wear.", 1, "fabric_tear"),
    ("The chest is narrower than the size guide indicates.", 2, "too_small"),
    ("The coat feels comfortable throughout a full day outdoors.", 5, "non_defect"),
    ("There is no tear in the fabric; the line is only a fold.", 4, "negation"),
    ("The fabric is soft, but water comes through in a light shower.", 2, "mixed_positive_negative"),
    ("The fastening jams and a hole opened near the side seam.", 1, "multiple_defects"),
    ("Something about the garment feels odd, but I cannot explain what.", 3, "ambiguous"),
    ("The jacket is not my preferred colour, with no quality concern.", 3, "unsupported"),
    ("A dark mark remains on the sleeve before first wear.", 2, "appearance_defect"),
    ("The elbows became threadbare after only a few outings.", 2, "premature_wear"),
    ("The lining rubs my neck whenever I turn my head.", 1, "fit_discomfort"),
)

RETURN_ROWS = (
    ("The box was caved in when the parcel reached me.", 1, "packaging_damage"),
    ("A panel was damaged between dispatch and delivery.", 1, "shipping_damage"),
    ("The sleeves extend much farther than the size chart says.", 2, "too_large"),
    ("The seams look neat and the item arrived in perfect condition.", 5, "non_defect"),
    ("The zipper does not stick and the coat closes without trouble.", 4, "negation"),
    ("The coat looks good, although its water barrier lets rain pass through.", 2, "mixed_positive_negative"),
    ("The carton arrived crushed and the coat inside was bent in transit.", 1, "multiple_damage_context"),
    ("The fit or fabric might be wrong; I cannot decide which.", 3, "ambiguous"),
    ("I changed my mind about the style and noticed no defect.", 3, "unsupported"),
    ("The surface coating flakes away at the cuff edge.", 2, "finish_defect"),
    ("The protective layer lets a light breeze through.", 2, "performance_failure"),
    ("The size fits well and does not restrict my movement.", 5, "non_defect"),
)


def _csv_bytes(headers: tuple[str, ...], rows: tuple[tuple[Any, ...], ...]) -> bytes:
    stream = io.StringIO(newline="")
    writer = csv.writer(stream, lineterminator="\r\n", quoting=csv.QUOTE_MINIMAL)
    writer.writerow(headers)
    writer.writerows(rows)
    return stream.getvalue().encode("utf-8")


def build_files() -> dict[str, bytes]:
    products = {product_id: (name, category) for product_id, name, category in PRODUCTS}
    product_batches: dict[str, tuple[str, ...]] = {
        product_id: tuple(batch_id for batch_id, parent_product_id in BATCHES if parent_product_id == product_id)
        for product_id in products
    }
    review_headers = (
        "review_id", "product_id", "supplier_id", "batch_id", "review_timestamp", "review_text",
        "rating", "source", "product_name", "category", "supplier_name",
    )
    reviews = []
    for index, (text, rating, _scenario) in enumerate(REVIEW_ROWS, start=1):
        product_id = PRODUCTS[0][0] if index % 3 else PRODUCTS[1][0]
        product_name, category = products[product_id]
        batches = product_batches[product_id]
        batch_id = batches[(index - 1) % len(batches)]
        reviews.append((
            f"PPH-R-{index:03d}", product_id, SUPPLIER[0], batch_id,
            f"2026-12-{(index % 9) + 1:02d}T09:00:00Z", text, rating, SAMPLE_SOURCE,
            product_name, category, SUPPLIER[1],
        ))

    return_headers = (
        "return_id", "product_id", "supplier_id", "batch_id", "return_timestamp", "return_reason",
        "return_quantity", "return_category", "product_name", "category", "supplier_name",
    )
    returns = []
    for index, (text, quantity, _scenario) in enumerate(RETURN_ROWS, start=1):
        product_id = PRODUCTS[1][0] if index % 3 else PRODUCTS[0][0]
        product_name, category = products[product_id]
        batches = product_batches[product_id]
        batch_id = batches[(index - 1) % len(batches)]
        return_category = "QUALITY" if index not in {4, 8, 9, 12} else "PREFERENCE"
        returns.append((
            f"PPH-T-{index:03d}", product_id, SUPPLIER[0], batch_id,
            f"2026-12-{(index % 9) + 1:02d}T11:30:00Z", text, quantity, return_category,
            product_name, category, SUPPLIER[1],
        ))
    return {
        "reviews-v2.csv": _csv_bytes(review_headers, tuple(reviews)),
        "returns-v2.csv": _csv_bytes(return_headers, tuple(returns)),
    }


def build_manifest(files: dict[str, bytes]) -> dict[str, Any]:
    return {
        "version": VERSION,
        "provenance": "synthetic_only",
        "taxonomy_version_id": TAXONOMY_VERSION_ID,
        "supplier_id": SUPPLIER[0],
        "rows": {
            name: {
                "count": len(REVIEW_ROWS) if name.startswith("reviews") else len(RETURN_ROWS),
                "sha256": hashlib.sha256(content).hexdigest(),
            }
            for name, content in sorted(files.items())
        },
        "scenario_counts": {
            "reviews": {scenario: sum(item[2] == scenario for item in REVIEW_ROWS) for scenario in sorted({item[2] for item in REVIEW_ROWS})},
            "returns": {scenario: sum(item[2] == scenario for item in RETURN_ROWS) for scenario in sorted({item[2] for item in RETURN_ROWS})},
        },
    }


def write_samples(directory: Path = OUTPUT, public_directory: Path | None = PUBLIC_OUTPUT) -> dict[str, Any]:
    directory.mkdir(parents=True, exist_ok=True)
    files = build_files()
    for filename, content in files.items():
        (directory / filename).write_bytes(content)
    manifest = build_manifest(files)
    (directory / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    if public_directory is not None:
        public_directory.mkdir(parents=True, exist_ok=True)
        for filename, content in files.items():
            (public_directory / filename).write_bytes(content)
        (public_directory / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    return manifest


if __name__ == "__main__":
    result = write_samples()
    print(json.dumps(result, indent=2, sort_keys=True))
