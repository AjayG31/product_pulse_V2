"""Deterministic, synthetic-only apparel classification rules for LOCAL_DEMO."""

from __future__ import annotations

from dataclasses import dataclass
import re


RULESET_VERSION = "local-apparel-keywords-v1"
_NEGATION = re.compile(r"\b(?:not|never|hardly|barely|no longer)\s+$", re.IGNORECASE)
_NON_FAILURE_NEGATION = re.compile(r"\b(?:does|do|did|is|was|were|has|have)\s+not\s+\w+", re.IGNORECASE)


@dataclass(frozen=True)
class RuleMatch:
    issue_code: str | None
    evidence_excerpt: str
    start: int
    is_no_defect: bool = False


@dataclass(frozen=True)
class LocalClassification:
    state: str
    has_defect: bool | None
    needs_review: bool
    issue_code: str | None
    evidence_excerpt: str | None


_DEFECT_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("zipper_failure", re.compile(r"\b(?:zipper|zip)\b.{0,48}\b(?:jam\w*|stuck|fail\w*|break\w*|separat\w*|detach\w*|won't close|will not close|cannot close|can't close|will not fasten|cannot fasten|can't fasten|will not secure|cannot secure|can't secure)\b", re.IGNORECASE)),
    ("zipper_failure", re.compile(r"\b(?:jam\w*|stuck|fail\w*|break\w*|separat\w*|detach\w*)\b.{0,48}\b(?:zipper|zip)\b", re.IGNORECASE)),
    ("too_small", re.compile(r"\b(?:too small|runs small|ran small|smaller than expected|too tight)\b", re.IGNORECASE)),
    ("too_large", re.compile(r"\b(?:too large|runs large|ran large|larger than expected)\b", re.IGNORECASE)),
    ("fit_discomfort", re.compile(r"\b(?:uncomfortable fit|fit is uncomfortable|uncomfortable to wear)\b", re.IGNORECASE)),
    ("fabric_tear", re.compile(r"\b(?:fabric|seam|stitching)\b.{0,36}\b(?:tear\w*|rip\w*)\b|\b(?:tear\w*|rip\w*)\b.{0,36}\b(?:fabric|seam|stitching)\b", re.IGNORECASE)),
    ("premature_wear", re.compile(r"\b(?:wore out|wearing out|worn out|premature wear)\b", re.IGNORECASE)),
    ("appearance_defect", re.compile(r"\b(?:stain\w*|discolor\w*|visible defect)\b", re.IGNORECASE)),
    ("finish_defect", re.compile(r"\b(?:poor stitching|loose stitching|finish defect|coating peeled)\b", re.IGNORECASE)),
    ("packaging_damage", re.compile(r"\b(?:packaging|package|box)\b.{0,36}\b(?:damag\w*|crush\w*|tear\w*)\b", re.IGNORECASE)),
    ("shipping_damage", re.compile(r"\b(?:damag\w*|broken)\b.{0,36}\b(?:in transit|during shipping|on delivery)\b", re.IGNORECASE)),
)
_NO_DEFECT_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bno (?:issues?|problems?)\b", re.IGNORECASE),
    re.compile(r"\bworks? as expected\b", re.IGNORECASE),
    re.compile(r"\bfits? as expected\b", re.IGNORECASE),
    re.compile(r"\bworks? smoothly\b", re.IGNORECASE),
    re.compile(r"\b(?:good|great) condition\b", re.IGNORECASE),
    re.compile(r"\bfits? well\b", re.IGNORECASE),
)


def classify_apparel_feedback(text: str) -> LocalClassification:
    """Classify only explicit supported patterns; uncertainty remains NEEDS_REVIEW."""

    defects: dict[str, RuleMatch] = {}
    no_defect: list[RuleMatch] = []
    for issue_code, pattern in _DEFECT_PATTERNS:
        for match in pattern.finditer(text):
            if _is_negated(text, match.start()) or _NON_FAILURE_NEGATION.search(match.group(0)):
                continue
            current = RuleMatch(issue_code, match.group(0), match.start())
            previous = defects.get(issue_code)
            if previous is None or current.start < previous.start:
                defects[issue_code] = current
    for pattern in _NO_DEFECT_PATTERNS:
        for match in pattern.finditer(text):
            if not _is_negated(text, match.start()):
                no_defect.append(RuleMatch(None, match.group(0), match.start(), True))

    if len(defects) > 1 or (defects and no_defect):
        return LocalClassification("NEEDS_REVIEW", None, True, None, None)
    if defects:
        match = min(defects.values(), key=lambda row: row.start)
        return LocalClassification("COMPLETED", True, False, match.issue_code, match.evidence_excerpt)
    if no_defect:
        match = min(no_defect, key=lambda row: row.start)
        return LocalClassification("COMPLETED", False, False, None, match.evidence_excerpt)
    return LocalClassification("NEEDS_REVIEW", None, True, None, None)


def _is_negated(text: str, start: int) -> bool:
    return _NEGATION.search(text[max(0, start - 24):start]) is not None
