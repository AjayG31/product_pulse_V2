"""Offline LOCAL_HYBRID classification, evidence validation, and runtime loading."""

from __future__ import annotations

from dataclasses import dataclass
from functools import lru_cache
import hashlib
import importlib.metadata
import importlib.util
import json
import math
import os
from pathlib import Path
import re
from typing import Callable, Literal

from productpulse.local_hybrid_model import verify_model_directory
from productpulse.settings import Settings


RULESET_VERSION = "local-hybrid-rules-v1"
DEFAULT_REFERENCE_LIBRARY = Path(__file__).with_name("data") / "local_hybrid_reference_library_v2.json"
DEFAULT_REFERENCE_LIBRARY_SHA256 = "de12725d14e5fd210ce9aee46c8917bfce6617db0c041c9b65662f7a60d96dd1"
NO_DEFECT_REFERENCE_CODE = "no_defect_non_actionable"
_REQUIRED_PACKAGES = {
    "numpy": "2.5.5",
    "sentence-transformers": "6.3.0",
    "torch": "2.9.1+cpu",
    "transformers": "5.1.0",
}
_SENTENCE_BREAK = re.compile(r"(?<=[.!?;])\s+|\n+")
_NEGATION = re.compile(
    r"\b(?:not|never|no|without|hardly|barely|cannot|can't|won't|wouldn't|doesn't|don't|didn't|isn't|aren't|wasn't|weren't)\b",
    re.IGNORECASE,
)
_NEGATED_CLAUSE_END = re.compile(
    r"\b(?:not|never|no|without|hardly|barely|cannot|can't|won't|wouldn't|doesn't|don't|didn't|isn't|aren't|wasn't|weren't)\b"
    r"(?!\s+only\b)[^,;.!?]{0,60}$",
    re.IGNORECASE,
)
_CONTRAST = re.compile(r"\b(?:but|however|although|though|yet|except)\b", re.IGNORECASE)
_ISSUE_SIGNAL = re.compile(
    r"\b(?:zip(?:per)?|small|large|tight|loose|fit|tear|ripp?ed?|worn|wear|pilling|stain|discolou?red?|"
    r"stitch(?:ing)?|coating|peel(?:ed)?|packag(?:e|ing)|box|damag(?:e|ed)|broken|waterproof|water resistance)\b",
    re.IGNORECASE,
)


@dataclass(frozen=True)
class TextSpan:
    text: str
    start: int
    end: int


@dataclass(frozen=True)
class Thresholds:
    version: str
    minimum_similarity: float
    minimum_margin: float


@dataclass(frozen=True)
class ReferenceExample:
    issue_code: str
    text: str


@dataclass(frozen=True)
class ClassificationDecision:
    status: Literal["COMPLETED", "NEEDS_REVIEW"]
    has_defect: bool | None
    category_code: str | None
    issue_code: str | None
    logical_defect_id: str | None
    evidence_excerpt: str | None


@dataclass(frozen=True)
class SemanticCandidate:
    state: Literal["MATCH", "BELOW_THRESHOLD", "INSUFFICIENT_MARGIN", "NO_CANDIDATE"]
    issue_code: str | None = None
    evidence_excerpt: str | None = None


@dataclass(frozen=True)
class SemanticRanking:
    issue_code: str | None
    evidence_excerpt: str | None
    best_similarity: float | None
    second_similarity: float | None


class HybridConfigurationError(RuntimeError):
    """A required pinned artifact, package, library, or calibration is unavailable."""


def sentence_spans(text: str) -> tuple[TextSpan, ...]:
    spans: list[TextSpan] = []
    cursor = 0
    for separator in _SENTENCE_BREAK.finditer(text):
        start, end = cursor, separator.start()
        while start < end and text[start].isspace():
            start += 1
        while end > start and text[end - 1].isspace():
            end -= 1
        if start < end:
            spans.append(TextSpan(text[start:end], start, end))
        cursor = separator.end()
    start, end = cursor, len(text)
    while start < end and text[start].isspace():
        start += 1
    while end > start and text[end - 1].isspace():
        end -= 1
    if start < end:
        spans.append(TextSpan(text[start:end], start, end))
    return tuple(spans)


_ISSUE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("zipper_failure", re.compile(r"\b(?:zipper|zip)\b.{0,48}\b(?:jam\w*|stuck|fail\w*|break\w*|separat\w*|detach\w*|won['’]?t close|will not close|cannot close|can['’]?t close|will not fasten|cannot fasten|can['’]?t fasten|will not secure|cannot secure|can['’]?t secure)\b", re.IGNORECASE)),
    ("zipper_failure", re.compile(r"\b(?:jam\w*|stuck|fail\w*|break\w*|separat\w*|detach\w*)\b.{0,48}\b(?:zipper|zip)\b", re.IGNORECASE)),
    ("too_small", re.compile(r"\b(?:too small|runs? small|smaller than (?:expected|the size chart)|too tight|tight across the (?:chest|shoulders|waist))\b", re.IGNORECASE)),
    ("too_large", re.compile(r"\b(?:too large|runs? large|larger than (?:expected|the size chart)|oversized|too loose|loose even in)\b", re.IGNORECASE)),
    ("fit_discomfort", re.compile(r"\b(?:uncomfortable fit|fit is uncomfortable|uncomfortable to wear|rubs? (?:when|while) (?:walking|moving|wearing))\b", re.IGNORECASE)),
    ("fabric_tear", re.compile(r"\b(?:fabric|material|seam|stitching)\b.{0,36}\b(?:tear\w*|tore|torn|rip\w*)\b|\b(?:tear\w*|tore|torn|rip\w*)\b.{0,36}\b(?:fabric|material|seam|stitching)\b", re.IGNORECASE)),
    ("premature_wear", re.compile(r"\b(?:wore out|wearing out|worn out|premature wear|pilling|pilled|fray(?:ed|ing)? after (?:one|a few|two))\b", re.IGNORECASE)),
    ("appearance_defect", re.compile(r"\b(?:stain\w*|discolou?r\w*|visible appearance defect|patchy colour|patchy color)\b", re.IGNORECASE)),
    ("finish_defect", re.compile(r"\b(?:poor stitching|loose stitching|finish defect|coating peel\w*|loose threads? along the (?:hem|seam))\b", re.IGNORECASE)),
    ("packaging_damage", re.compile(r"\b(?:packaging|package|box)\b.{0,36}\b(?:damag\w*|crush\w*|tear\w*|split open)\b|\b(?:crush\w*|tear\w*|split open)\b.{0,36}\b(?:packaging|package|box)\b", re.IGNORECASE)),
    ("shipping_damage", re.compile(r"\b(?:damag\w*|broken)\b.{0,36}\b(?:in transit|during shipping|on delivery|during delivery)\b|\b(?:in transit|during shipping|on delivery|during delivery)\b.{0,36}\b(?:damag\w*|broken)\b", re.IGNORECASE)),
    ("performance_failure", re.compile(r"\b(?:water resistance|waterproof(?:ing)?)\b.{0,40}\b(?:fail\w*|did not work|does not work|not keep me dry|leak\w*)\b|\b(?:failed|fail\w*|leak\w*)\b.{0,40}\b(?:water resistance|waterproof(?:ing)?)\b", re.IGNORECASE)),
)
_NO_DEFECT_PATTERNS = (
    re.compile(r"\bno (?:issues?|problems?|defects?)\b", re.IGNORECASE),
    re.compile(r"\bworks? as expected\b", re.IGNORECASE),
    re.compile(r"\bfits? as expected\b", re.IGNORECASE),
    re.compile(r"\bworks? smoothly\b", re.IGNORECASE),
    re.compile(r"\b(?:good|great) condition\b", re.IGNORECASE),
    re.compile(r"\bfits? well\b", re.IGNORECASE),
    re.compile(r"\bno visible damage\b", re.IGNORECASE),
)


def _is_negated(text: str, match_start: int, sentence_start: int, matched_text: str = "") -> bool:
    prefix = text[sentence_start:match_start]
    contrast = list(_CONTRAST.finditer(prefix))
    if contrast:
        prefix = prefix[contrast[-1].end():]
    if _NEGATED_CLAUSE_END.search(prefix) is not None:
        return True
    if re.match(r"\bno\s+(?:issues?|problems?|defects?|visible damage)\b", matched_text, re.IGNORECASE):
        return False
    if _NEGATION.search(matched_text):
        return re.search(
            r"\b(?:will not|cannot|can't|won't|does not|doesn't|did not|didn't)\s+(?:close|fasten|secure|keep me dry|work|function)\b",
            matched_text,
            re.IGNORECASE,
        ) is None
    return False


def _rule_candidate(text: str) -> tuple[str, TextSpan] | None:
    candidates: list[tuple[str, TextSpan]] = []
    negated_issue_seen = False
    spans = sentence_spans(text)
    for span in spans:
        for issue_code, pattern in _ISSUE_PATTERNS:
            for match in pattern.finditer(span.text):
                if _is_negated(span.text, match.start(), 0, match.group(0)):
                    negated_issue_seen = True
                    continue
                candidates.append((issue_code, TextSpan(match.group(0), span.start + match.start(), span.start + match.end())))
    distinct = {issue for issue, _span in candidates}
    if len(distinct) > 1:
        return ("__AMBIGUOUS__", TextSpan("", 0, 0))
    if candidates:
        return candidates[0]
    if negated_issue_seen or (
        _NEGATION.search(text)
        and _ISSUE_SIGNAL.search(text)
        and _no_defect_evidence(text) is None
    ):
        return ("__NEGATED__", TextSpan("", 0, 0))
    return None


def _no_defect_evidence(text: str) -> TextSpan | None:
    for span in sentence_spans(text):
        for pattern in _NO_DEFECT_PATTERNS:
            match = pattern.search(span.text)
            if match and not _is_negated(span.text, match.start(), 0, match.group(0)):
                return TextSpan(match.group(0), span.start + match.start(), span.start + match.end())
    return None


def classify_hybrid(
    text: str,
    *,
    issue_to_taxonomy: dict[str, tuple[str, str]],
    semantic_match: Callable[[str], SemanticCandidate],
) -> ClassificationDecision:
    """Apply deterministic evidence first, then a calibrated semantic candidate."""

    return _classify_with_semantic(text, issue_to_taxonomy, semantic_match(text))


def _classify_with_semantic(
    text: str,
    issue_to_taxonomy: dict[str, tuple[str, str]],
    candidate: SemanticCandidate,
) -> ClassificationDecision:
    rule = _rule_candidate(text)
    no_defect = _no_defect_evidence(text)
    if rule is not None and rule[0] == "__AMBIGUOUS__":
        return _needs_review()
    if rule is not None and rule[0] == "__NEGATED__":
        return _needs_review()

    if rule is not None:
        rule_code, evidence = rule
        if no_defect is not None:
            separators = [match for match in _CONTRAST.finditer(text, no_defect.end, evidence.start)]
            if not separators or not (no_defect.end <= separators[-1].start() < separators[-1].end() <= evidence.start):
                return _needs_review()
        rule_decision = _issue_decision(rule_code, evidence, issue_to_taxonomy, text)
    elif no_defect is not None:
        rule_code = None
        rule_decision = ClassificationDecision("COMPLETED", False, "no_defect_non_actionable", None, None, no_defect.text)
    else:
        rule_code = None
        rule_decision = None

    if candidate.state == "INSUFFICIENT_MARGIN":
        return _needs_review()
    if candidate.state == "MATCH":
        if candidate.issue_code is None or candidate.evidence_excerpt is None or candidate.evidence_excerpt not in text:
            return _needs_review()
        if candidate.issue_code == NO_DEFECT_REFERENCE_CODE:
            semantic_decision = ClassificationDecision(
                "COMPLETED", False, NO_DEFECT_REFERENCE_CODE, None, None, candidate.evidence_excerpt,
            )
        else:
            semantic_decision = _issue_decision(
                candidate.issue_code,
                TextSpan(candidate.evidence_excerpt, text.find(candidate.evidence_excerpt), text.find(candidate.evidence_excerpt) + len(candidate.evidence_excerpt)),
                issue_to_taxonomy,
                text,
            )
        if semantic_decision.status != "COMPLETED":
            return semantic_decision
        if rule_decision is not None:
            same_no_defect = rule_code is None and candidate.issue_code == NO_DEFECT_REFERENCE_CODE
            if rule_code != candidate.issue_code and not same_no_defect:
                return _needs_review()
            return rule_decision
        return semantic_decision
    if rule_decision is not None:
        return rule_decision
    return _needs_review()


def _issue_decision(
    issue_code: str,
    evidence: TextSpan,
    issue_to_taxonomy: dict[str, tuple[str, str]],
    source_text: str,
) -> ClassificationDecision:
    taxonomy = issue_to_taxonomy.get(issue_code)
    if taxonomy is None or not evidence.text or evidence.text not in source_text:
        return _needs_review()
    category_code, logical_defect_id = taxonomy
    return ClassificationDecision("COMPLETED", True, category_code, issue_code, logical_defect_id, evidence.text)


def _needs_review() -> ClassificationDecision:
    return ClassificationDecision("NEEDS_REVIEW", None, None, None, None, None)


def load_reference_library(path: Path | None = None) -> tuple[str, tuple[ReferenceExample, ...]]:
    target = path or DEFAULT_REFERENCE_LIBRARY
    try:
        content = target.read_bytes()
        if path is None and hashlib.sha256(content).hexdigest() != DEFAULT_REFERENCE_LIBRARY_SHA256:
            raise ValueError("reference-library digest mismatch")
        value = json.loads(content.decode("utf-8"))
        version = value["version"]
        records = value["examples"]
        if not isinstance(version, str) or not re.fullmatch(r"[A-Za-z0-9._-]{1,128}", version):
            raise ValueError("invalid reference version")
        if not isinstance(records, list) or not records:
            raise ValueError("empty reference library")
        examples = tuple(
            ReferenceExample(issue_code=row["issue_code"], text=row["text"])
            for row in records
            if isinstance(row, dict)
            and isinstance(row.get("issue_code"), str)
            and isinstance(row.get("text"), str)
            and row["text"].strip()
            and (row["issue_code"] == NO_DEFECT_REFERENCE_CODE or re.fullmatch(r"[a-z][a-z0-9_]{1,63}", row["issue_code"]))
        )
        if len(examples) != len(records):
            raise ValueError("invalid reference record")
        return version, examples
    except (OSError, UnicodeError, ValueError, TypeError, KeyError) as error:
        raise HybridConfigurationError("The configured local reference library is invalid.") from error


def load_thresholds(path: Path | None) -> Thresholds:
    if path is None:
        raise HybridConfigurationError("No approved local-hybrid calibration is configured.")
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        if set(value) != {"version", "minimum_similarity", "minimum_margin"}:
            raise ValueError("unexpected calibration fields")
        version = value["version"]
        similarity = value["minimum_similarity"]
        margin = value["minimum_margin"]
        if not isinstance(version, str) or not re.fullmatch(r"[A-Za-z0-9._-]{1,128}", version):
            raise ValueError("invalid threshold version")
        if isinstance(similarity, bool) or not isinstance(similarity, (float, int)):
            raise ValueError("invalid similarity threshold")
        if isinstance(margin, bool) or not isinstance(margin, (float, int)):
            raise ValueError("invalid margin threshold")
        if not math.isfinite(similarity) or not 0 <= similarity <= 1:
            raise ValueError("similarity threshold outside bounds")
        if not math.isfinite(margin) or not 0 <= margin <= 1:
            raise ValueError("margin threshold outside bounds")
        return Thresholds(version, float(similarity), float(margin))
    except (OSError, UnicodeError, ValueError, TypeError, KeyError) as error:
        raise HybridConfigurationError("The configured local-hybrid calibration is invalid.") from error


def assert_runtime_configuration(settings: Settings) -> tuple[str, tuple[ReferenceExample, ...], Thresholds]:
    model_state = verify_model_directory(settings.local_hybrid_model_dir)
    if model_state.state != "READY":
        raise HybridConfigurationError("The pinned local model is not ready.")
    check_package_pins()
    reference_version, examples = load_reference_library()
    thresholds = load_thresholds(settings.local_hybrid_thresholds)
    return reference_version, examples, thresholds


def check_package_pins() -> None:
    for package, expected in _REQUIRED_PACKAGES.items():
        module_name = package.replace("-", "_")
        if importlib.util.find_spec(module_name) is None:
            raise HybridConfigurationError("A pinned local-hybrid runtime package is unavailable.")
        try:
            actual = importlib.metadata.version(package)
        except importlib.metadata.PackageNotFoundError as error:
            raise HybridConfigurationError("A pinned local-hybrid runtime package is unavailable.") from error
        if actual != expected:
            raise HybridConfigurationError("A local-hybrid runtime package does not match its pinned version.")


@dataclass
class HybridRuntime:
    model: object
    np: object
    examples: tuple[ReferenceExample, ...]
    reference_version: str
    thresholds: Thresholds
    reference_embeddings: object
    ruleset_version: str = RULESET_VERSION

    def classify(self, text: str, issue_to_taxonomy: dict[str, tuple[str, str]]) -> ClassificationDecision:
        return self.classify_many([text], issue_to_taxonomy)[0]

    def classify_many(
        self,
        texts: list[str],
        issue_to_taxonomy: dict[str, tuple[str, str]],
    ) -> tuple[ClassificationDecision, ...]:
        candidates = self._semantic_matches(texts)
        if len(candidates) != len(texts):
            raise HybridConfigurationError("The local semantic matcher returned an invalid result set.")
        return tuple(
            _classify_with_semantic(text, issue_to_taxonomy, candidate)
            for text, candidate in zip(texts, candidates, strict=True)
        )

    def _semantic_matches(self, texts: list[str]) -> list[SemanticCandidate]:
        rankings = self.rank_semantic_many(texts)
        candidates: list[SemanticCandidate] = []
        for ranking in rankings:
            if ranking.issue_code is None or ranking.best_similarity is None or ranking.second_similarity is None:
                candidates.append(SemanticCandidate("NO_CANDIDATE"))
            elif ranking.best_similarity < self.thresholds.minimum_similarity:
                candidates.append(SemanticCandidate("BELOW_THRESHOLD"))
            elif ranking.best_similarity - ranking.second_similarity < self.thresholds.minimum_margin:
                candidates.append(SemanticCandidate("INSUFFICIENT_MARGIN"))
            else:
                candidates.append(SemanticCandidate("MATCH", ranking.issue_code, ranking.evidence_excerpt))
        return candidates

    def rank_semantic_many(self, texts: list[str]) -> list[SemanticRanking]:
        """Return best-per-label similarity ranks for development calibration and production gating."""

        spans_by_record = [
            [span for span in sentence_spans(text) if not _NEGATION.search(span.text)]
            for text in texts
        ]
        flat_spans: list[tuple[int, TextSpan]] = [
            (record_index, span)
            for record_index, spans in enumerate(spans_by_record)
            for span in spans
        ]
        if not flat_spans:
            return [SemanticRanking(None, None, None, None) for _text in texts]
        incoming = self.model.encode(
            [span.text for _record_index, span in flat_spans],
            convert_to_numpy=True,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        similarities = self.np.asarray(incoming) @ self.np.asarray(self.reference_embeddings).T
        rankings: list[SemanticRanking] = []
        for record_index, spans in enumerate(spans_by_record):
            if not spans:
                rankings.append(SemanticRanking(None, None, None, None))
                continue
            indexes = [index for index, (source_index, _span) in enumerate(flat_spans) if source_index == record_index]
            best_by_issue: dict[str, tuple[float, int]] = {}
            for example_index, example in enumerate(self.examples):
                record_scores = similarities[indexes, example_index]
                local_index = int(self.np.argmax(record_scores))
                score = float(record_scores[local_index])
                flat_index = indexes[local_index]
                previous = best_by_issue.get(example.issue_code)
                if previous is None or score > previous[0]:
                    best_by_issue[example.issue_code] = (score, flat_index)
            ranked = sorted(best_by_issue.items(), key=lambda item: (-item[1][0], item[0]))
            if not ranked:
                rankings.append(SemanticRanking(None, None, None, None))
                continue
            best_code, (best_score, best_flat_index) = ranked[0]
            second_score = ranked[1][1][0] if len(ranked) > 1 else 0.0
            rankings.append(SemanticRanking(
                best_code,
                flat_spans[best_flat_index][1].text,
                best_score,
                second_score,
            ))
        return rankings


@lru_cache(maxsize=2)
def _load_runtime_cached(model_directory: Path, threshold_path: Path) -> HybridRuntime:
    state = verify_model_directory(model_directory)
    if state.state != "READY":
        raise HybridConfigurationError("The pinned local model failed verification.")
    check_package_pins()
    reference_version, examples = load_reference_library()
    thresholds = load_thresholds(threshold_path)
    try:
        import numpy as np
        from sentence_transformers import SentenceTransformer

        model = SentenceTransformer(
            str(model_directory),
            device="cpu",
            local_files_only=True,
            trust_remote_code=False,
        )
        embeddings = model.encode(
            [example.text for example in examples],
            convert_to_numpy=True,
            normalize_embeddings=True,
            show_progress_bar=False,
        )
    except Exception as error:
        raise HybridConfigurationError("The pinned local-hybrid model could not be loaded offline.") from error
    return HybridRuntime(model, np, examples, reference_version, thresholds, embeddings)


def load_runtime(settings: Settings) -> HybridRuntime:
    if settings.local_hybrid_model_dir is None or settings.local_hybrid_thresholds is None:
        raise HybridConfigurationError("Local-hybrid model or calibration is not configured.")
    return _load_runtime_cached(
        Path(os.path.abspath(settings.local_hybrid_model_dir)),
        Path(os.path.abspath(settings.local_hybrid_thresholds)),
    )
