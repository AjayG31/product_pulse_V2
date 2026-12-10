import json

import pytest
import numpy as np

from productpulse.local_hybrid_classifier import (
    HybridConfigurationError,
    HybridRuntime,
    ReferenceExample,
    SemanticCandidate,
    Thresholds,
    classify_hybrid,
    load_reference_library,
    load_thresholds,
)


ISSUE_MAP = {
    "zipper_failure": ("functional_failure", "synthetic-ld-001"),
    "too_small": ("sizing_fit", "synthetic-ld-002"),
    "too_large": ("sizing_fit", "synthetic-ld-003"),
    "fit_discomfort": ("sizing_fit", "synthetic-ld-004"),
    "fabric_tear": ("material_durability", "synthetic-ld-005"),
    "premature_wear": ("material_durability", "synthetic-ld-006"),
    "appearance_defect": ("appearance_finish", "synthetic-ld-007"),
    "finish_defect": ("appearance_finish", "synthetic-ld-008"),
    "packaging_damage": ("packaging_leakage_shipping_damage", "synthetic-ld-009"),
    "shipping_damage": ("packaging_leakage_shipping_damage", "synthetic-ld-010"),
    "performance_failure": ("performance_overheating_battery", "synthetic-ld-011"),
}


def _below(_text: str) -> SemanticCandidate:
    return SemanticCandidate("BELOW_THRESHOLD")


@pytest.mark.parametrize(("source", "issue", "evidence"), [
    ("The zip teeth separated during normal use.", "zipper_failure", "zip teeth separated"),
    ("It runs small across the shoulders.", "too_small", "runs small"),
    ("This one is oversized.", "too_large", "oversized"),
    ("The fabric ripped after one wash.", "fabric_tear", "fabric ripped"),
    ("The material is pilling after a few washes.", "premature_wear", "pilling"),
    ("There is a stain on the front.", "appearance_defect", "stain"),
    ("Loose stitching is visible along the hem.", "finish_defect", "Loose stitching"),
    ("The box arrived crushed.", "packaging_damage", "box arrived crushed"),
    ("The item was damaged in transit.", "shipping_damage", "damaged in transit"),
    ("The waterproofing did not keep me dry.", "performance_failure", "waterproofing did not keep me dry"),
])
def test_rules_classify_only_pinned_taxonomy_codes_with_exact_evidence(source, issue, evidence):
    result = classify_hybrid(source, issue_to_taxonomy=ISSUE_MAP, semantic_match=_below)

    assert result.status == "COMPLETED"
    assert result.issue_code == issue
    assert result.category_code == ISSUE_MAP[issue][0]
    assert result.evidence_excerpt == evidence
    assert result.evidence_excerpt in source


def test_deterministic_rules_handle_contrast_nondefect_and_repeated_same_issue():
    contrast = "It fits well, but the zipper jams and will not close."
    mixed_expressions = "The zipper jams once, then gets stuck again."
    no_defect = "Works as expected and fits well."

    contrast_result = classify_hybrid(contrast, issue_to_taxonomy=ISSUE_MAP, semantic_match=_below)
    repeated_result = classify_hybrid(mixed_expressions, issue_to_taxonomy=ISSUE_MAP, semantic_match=_below)
    no_defect_result = classify_hybrid(no_defect, issue_to_taxonomy=ISSUE_MAP, semantic_match=_below)

    assert contrast_result.status == "COMPLETED"
    assert contrast_result.issue_code == "zipper_failure"
    assert contrast_result.evidence_excerpt in contrast
    assert repeated_result.status == "COMPLETED"
    assert repeated_result.issue_code == "zipper_failure"
    assert no_defect_result.status == "COMPLETED"
    assert no_defect_result.has_defect is False
    assert no_defect_result.category_code == "no_defect_non_actionable"
    assert no_defect_result.evidence_excerpt in no_defect
    no_issues = classify_hybrid("No issues after several wears.", issue_to_taxonomy=ISSUE_MAP, semantic_match=_below)
    assert no_issues.status == "COMPLETED" and no_issues.has_defect is False


@pytest.mark.parametrize("source", [
    "The zipper is not broken.",
    "It is not too small.",
    "The zipper did not fail and the fabric did not tear.",
])
def test_negated_only_and_multiple_issue_text_needs_review(source):
    result = classify_hybrid(source, issue_to_taxonomy=ISSUE_MAP, semantic_match=_below)
    assert result.status == "NEEDS_REVIEW"
    assert result.evidence_excerpt is None
    assert result.issue_code is None


def test_conflicting_rules_and_unsupported_text_need_review():
    mixed = "The zipper jammed and the fabric tore."
    unsupported = "I bought this last week and wore it twice."

    assert classify_hybrid(mixed, issue_to_taxonomy=ISSUE_MAP, semantic_match=_below).status == "NEEDS_REVIEW"
    assert classify_hybrid(unsupported, issue_to_taxonomy=ISSUE_MAP, semantic_match=_below).status == "NEEDS_REVIEW"


def test_semantic_fallback_requires_calibrated_match_and_exact_source_evidence():
    source = "The closure failed while I was walking outside."
    match = lambda _text: SemanticCandidate("MATCH", "zipper_failure", "closure failed while I was walking outside")
    weak = lambda _text: SemanticCandidate("BELOW_THRESHOLD")
    narrow_margin = lambda _text: SemanticCandidate("INSUFFICIENT_MARGIN")
    reference_evidence = lambda _text: SemanticCandidate("MATCH", "zipper_failure", "The zipper jammed and would not close.")

    accepted = classify_hybrid(source, issue_to_taxonomy=ISSUE_MAP, semantic_match=match)
    assert accepted.status == "COMPLETED"
    assert accepted.issue_code == "zipper_failure"
    assert accepted.evidence_excerpt in source
    assert classify_hybrid(source, issue_to_taxonomy=ISSUE_MAP, semantic_match=weak).status == "NEEDS_REVIEW"
    assert classify_hybrid(source, issue_to_taxonomy=ISSUE_MAP, semantic_match=narrow_margin).status == "NEEDS_REVIEW"
    assert classify_hybrid(source, issue_to_taxonomy=ISSUE_MAP, semantic_match=reference_evidence).status == "NEEDS_REVIEW"


def test_semantic_no_defect_reference_requires_exact_source_evidence():
    source = "The jacket performed well throughout the rainy walk."
    matched = classify_hybrid(
        source,
        issue_to_taxonomy=ISSUE_MAP,
        semantic_match=lambda _text: SemanticCandidate("MATCH", "no_defect_non_actionable", "performed well throughout the rainy walk"),
    )
    unsupported_excerpt = classify_hybrid(
        source,
        issue_to_taxonomy=ISSUE_MAP,
        semantic_match=lambda _text: SemanticCandidate("MATCH", "no_defect_non_actionable", "The jacket works perfectly."),
    )

    assert matched.status == "COMPLETED"
    assert matched.has_defect is False
    assert matched.category_code == "no_defect_non_actionable"
    assert matched.evidence_excerpt in source
    assert unsupported_excerpt.status == "NEEDS_REVIEW"


def test_conflicting_semantic_candidate_and_missing_taxonomy_issue_need_review():
    source = "The zipper jammed and will not close."
    conflict = lambda _text: SemanticCandidate("MATCH", "too_small", source)
    not_in_taxonomy = lambda _text: SemanticCandidate("MATCH", "unapproved_issue", source)

    assert classify_hybrid(source, issue_to_taxonomy=ISSUE_MAP, semantic_match=conflict).status == "NEEDS_REVIEW"
    assert classify_hybrid(source, issue_to_taxonomy=ISSUE_MAP, semantic_match=not_in_taxonomy).status == "NEEDS_REVIEW"


def test_runtime_embeds_a_chunk_in_one_cpu_batch_and_keeps_source_evidence():
    class StubModel:
        calls = []

        def encode(self, texts, **_kwargs):
            self.calls.append(list(texts))
            return np.asarray([[1.0, 0.0] if text.startswith("The closure") else [0.0, 1.0] for text in texts])

    model = StubModel()
    runtime = HybridRuntime(
        model=model,
        np=np,
        examples=(
            ReferenceExample("zipper_failure", "The zip would not close."),
            ReferenceExample("too_small", "The garment is smaller than the size chart."),
        ),
        reference_version="test-reference-v1",
        thresholds=Thresholds("test-threshold-v1", 0.7, 0.1),
        reference_embeddings=np.asarray([[1.0, 0.0], [0.0, 1.0]]),
    )

    results = runtime.classify_many([
        "The closure failed after normal use.",
        "The garment is undersized.",
        "The zipper is not broken.",
    ], ISSUE_MAP)

    assert len(model.calls) == 1
    assert model.calls[0] == ["The closure failed after normal use.", "The garment is undersized."]
    assert results[0].issue_code == "zipper_failure"
    assert results[0].evidence_excerpt == "The closure failed after normal use."
    assert results[1].issue_code == "too_small"
    assert results[1].evidence_excerpt == "The garment is undersized."
    assert results[2].status == "NEEDS_REVIEW"


def test_versioned_reference_library_and_threshold_configuration_fail_closed(tmp_path):
    version, examples = load_reference_library()
    assert version == "apparel-reference-library-v2"
    assert len(examples) == 250
    assert {example.issue_code for example in examples} == set(ISSUE_MAP) | {"no_defect_non_actionable"}

    with pytest.raises(HybridConfigurationError):
        load_thresholds(None)

    config = tmp_path / "thresholds.json"
    config.write_text(json.dumps({
        "version": "test-threshold-v1",
        "minimum_similarity": 0.7,
        "minimum_margin": 0.1,
    }), encoding="utf-8")
    assert load_thresholds(config).version == "test-threshold-v1"
    config.write_text('{"version":"same","minimum_similarity":NaN,"minimum_margin":0.1}', encoding="utf-8")
    with pytest.raises(HybridConfigurationError):
        load_thresholds(config)
