from productpulse.local_demo_classifier import RULESET_VERSION, classify_apparel_feedback


def test_local_demo_zipper_patterns_are_definitive_and_grounded_in_source_text():
    examples = (
        "The zipper jams halfway and will not close.",
        "The zipper teeth separated after one use.",
        "The zipper pull detached while fastening the jacket.",
        "The zipper gets stuck every time I try to close it.",
        "The zipper broke within days and will not fasten.",
        "The zip failed and will not secure the jacket.",
    )

    for source_text in examples:
        result = classify_apparel_feedback(source_text)
        assert result.state == "COMPLETED"
        assert result.has_defect is True
        assert result.needs_review is False
        assert result.issue_code == "zipper_failure"
        assert result.evidence_excerpt
        assert result.evidence_excerpt in source_text
    assert RULESET_VERSION == "local-apparel-keywords-v1"


def test_supported_no_defect_patterns_do_not_invent_an_issue():
    result = classify_apparel_feedback("The jacket is comfortable and has no issues.")

    assert result.state == "COMPLETED"
    assert result.has_defect is False
    assert result.needs_review is False
    assert result.issue_code is None
    assert result.evidence_excerpt == "no issues"


def test_unsupported_ambiguous_conflicting_and_negated_patterns_need_review():
    for source_text in (
        "It was not what I expected.",
        "The jacket is confusingly described.",
        "The zipper jammed but there are no issues.",
        "The zipper does not jam.",
    ):
        result = classify_apparel_feedback(source_text)
        assert result.state == "NEEDS_REVIEW"
        assert result.has_defect is None
        assert result.needs_review is True
        assert result.issue_code is None
        assert result.evidence_excerpt is None
