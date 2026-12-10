from collections import Counter

from scripts.evaluate_local_hybrid import _folds, _metric_summary, _validate_fixtures
from scripts.generate_local_hybrid_dev_data import build_development_set, build_reference_library


def test_ev06_synthetic_fixtures_are_versioned_taxonomy_valid_and_reproducible():
    reference_payload, records, issue_map = _validate_fixtures()
    assert reference_payload == build_reference_library()
    assert records == build_development_set()["records"]
    assert len(issue_map) == 11
    assert Counter(row["source_type"] for row in records) == {"REVIEW": 100, "RETURN": 100}
    assert Counter(row["gold_outcome"] for row in records) == {"DEFECT": 140, "NO_DEFECT": 30, "UNCERTAIN": 30}
    assert Counter(row["scenario"] for row in records)["multiple_defects"] == 30


def test_ev06_cross_validation_folds_cover_each_record_once_and_balance():
    _reference, records, _issue_map = _validate_fixtures()
    folds = _folds(records)
    flattened = [index for fold in folds for index in fold]
    assert len(folds) == 5
    assert sorted(flattened) == list(range(len(records)))
    assert [len(fold) for fold in folds] == [40, 40, 40, 40, 40]


def test_metric_accounting_keeps_uncertain_and_needs_review_distinct():
    records = [
        {"source_type": "REVIEW", "source_record_id": "a", "text": "zip closes", "gold_outcome": "DEFECT", "gold_issue_codes": ["zipper_failure"], "scenario": "paraphrase"},
        {"source_type": "RETURN", "source_record_id": "b", "text": "no issue", "gold_outcome": "NO_DEFECT", "gold_issue_codes": [], "scenario": "non_defect"},
        {"source_type": "RETURN", "source_record_id": "c", "text": "unclear", "gold_outcome": "UNCERTAIN", "gold_issue_codes": [], "scenario": "ambiguous"},
    ]
    predictions = [
        {"source_type": "REVIEW", "source_record_id": "a", "status": "COMPLETED", "has_defect": True, "labels": ["zipper_failure"], "evidence": "zip"},
        {"source_type": "RETURN", "source_record_id": "b", "status": "COMPLETED", "has_defect": False, "labels": [], "evidence": "no issue"},
        {"source_type": "RETURN", "source_record_id": "c", "status": "NEEDS_REVIEW", "has_defect": None, "labels": [], "evidence": None},
    ]
    metrics = _metric_summary(records, predictions)
    assert metrics["definitive_coverage"] == 2 / 3
    assert metrics["single_label_accuracy"] == 1.0
    assert metrics["uncertain_capture_rate"] == 1.0
    assert metrics["needs_review_count"] == 1
    assert metrics["evidence_exact_substring_rate"] == 1.0
    assert metrics["strict_schema_invalid_completed_count"] == 0
    assert metrics["source_identity_exact_rate"] == 1.0
