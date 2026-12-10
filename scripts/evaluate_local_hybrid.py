"""Run the approved EV-06 synthetic LOCAL_HYBRID development comparison."""

from __future__ import annotations

import ctypes
from contextlib import redirect_stderr, redirect_stdout
import hashlib
import importlib.metadata
import json
import math
import os
from pathlib import Path
import re
import sys
import socket
import io
import tempfile
import time
from datetime import datetime, timezone
from typing import Any, Iterable

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from productpulse.local_demo_classifier import classify_apparel_feedback
from productpulse.local_hybrid_classifier import (
    DEFAULT_REFERENCE_LIBRARY,
    DEFAULT_REFERENCE_LIBRARY_SHA256,
    NO_DEFECT_REFERENCE_CODE,
    SemanticCandidate,
    SemanticRanking,
    Thresholds,
    classify_hybrid,
    load_reference_library,
    load_runtime,
)
from productpulse.settings import Settings


DATA = ROOT / "productpulse" / "data"
DEV_PATH = DATA / "local_hybrid_development_set_v1.json"
TAXONOMY_PATH = ROOT / "tests" / "fixtures" / "apparel_taxonomy.json"
THRESHOLD_PATH = DATA / "local_hybrid_thresholds_dev_v1.json"
REPORT_PATH = ROOT / "docs" / "LOCAL_HYBRID_EVALUATION.md"
OUTCOMES = {"DEFECT", "NO_DEFECT", "UNCERTAIN"}
QUANTILES = (0.0, 0.15, 0.30, 0.50, 0.70, 0.85, 1.0)


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def _normalized(text: str) -> str:
    return " ".join(re.findall(r"[a-z0-9]+", text.casefold()))


def _token_jaccard(first: str, second: str) -> float:
    left, right = set(_normalized(first).split()), set(_normalized(second).split())
    return len(left & right) / len(left | right) if left or right else 1.0


def _validate_fixtures() -> tuple[dict[str, Any], list[dict[str, Any]], dict[str, tuple[str, str]]]:
    reference_payload = json.loads(DEFAULT_REFERENCE_LIBRARY.read_text(encoding="utf-8"))
    development = json.loads(DEV_PATH.read_text(encoding="utf-8"))
    taxonomy = json.loads(TAXONOMY_PATH.read_text(encoding="utf-8"))
    if _sha256(DEFAULT_REFERENCE_LIBRARY) != DEFAULT_REFERENCE_LIBRARY_SHA256:
        raise ValueError("The pinned reference library digest does not match.")
    if reference_payload.get("version") != "apparel-reference-library-v2":
        raise ValueError("Unexpected reference-library version.")
    if development.get("version") != "local-hybrid-ev06-development-v1" or development.get("partition") != "development_only":
        raise ValueError("Unexpected development fixture version or partition.")
    if reference_payload.get("taxonomy_version") != taxonomy.get("version_label") or development.get("taxonomy_version") != taxonomy.get("version_label"):
        raise ValueError("Reference, development, and taxonomy versions must match.")

    issue_to_taxonomy = {
        row["specific_issue_code"]: (row["category_code"], row["logical_defect_id"])
        for row in taxonomy["issue_codes"]
    }
    allowed_labels = set(issue_to_taxonomy) | {NO_DEFECT_REFERENCE_CODE}
    examples = reference_payload.get("examples")
    if not isinstance(examples, list) or not examples:
        raise ValueError("The reference library must contain examples.")
    counts: dict[str, int] = {}
    ref_texts: set[str] = set()
    for item in examples:
        if set(item) != {"issue_code", "text"} or item["issue_code"] not in allowed_labels or not item["text"].strip():
            raise ValueError("Invalid reference example schema or taxonomy label.")
        normalized = _normalized(item["text"])
        if normalized in ref_texts:
            raise ValueError("The reference library contains an exact duplicate.")
        ref_texts.add(normalized)
        counts[item["issue_code"]] = counts.get(item["issue_code"], 0) + 1
    if any(counts.get(code, 0) < 20 or counts[code] > 30 for code in issue_to_taxonomy):
        raise ValueError("Each defect code needs 20–30 reference examples.")
    if not 30 <= counts.get(NO_DEFECT_REFERENCE_CODE, 0) <= 50:
        raise ValueError("The reference library needs 30–50 no-defect examples.")

    records = development.get("records")
    if not isinstance(records, list) or len(records) != 200:
        raise ValueError("The development set must contain exactly 200 records.")
    ids: set[tuple[str, str]] = set()
    source_counts = {"REVIEW": 0, "RETURN": 0}
    dev_texts: set[str] = set()
    for row in records:
        expected = {"source_type", "source_record_id", "text", "gold_outcome", "gold_issue_codes", "scenario"}
        if set(row) != expected or row["source_type"] not in source_counts or row["gold_outcome"] not in OUTCOMES:
            raise ValueError("Invalid development record schema.")
        if not isinstance(row["source_record_id"], str) or not row["source_record_id"].startswith("ev06-") or not isinstance(row["text"], str) or not isinstance(row["scenario"], str):
            raise ValueError("Development records require stable string IDs, text, and scenario labels.")
        identity = (row["source_type"], row["source_record_id"])
        if identity in ids or not row["text"].strip():
            raise ValueError("Development records need unique source identity and nonempty text.")
        ids.add(identity)
        source_counts[row["source_type"]] += 1
        normalized = _normalized(row["text"])
        if normalized in dev_texts:
            raise ValueError("The development set contains an exact duplicate.")
        dev_texts.add(normalized)
        labels = row["gold_issue_codes"]
        if not isinstance(labels, list) or len(labels) > 2 or any(code not in issue_to_taxonomy for code in labels):
            raise ValueError("Development labels are outside the approved taxonomy.")
        if row["gold_outcome"] == "DEFECT" and not labels:
            raise ValueError("Defect records require one or two supported labels.")
        if row["gold_outcome"] != "DEFECT" and labels:
            raise ValueError("No-defect and uncertain records may not carry defect labels.")
    if source_counts != {"REVIEW": 100, "RETURN": 100}:
        raise ValueError("The development fixture must contain 100 reviews and 100 returns.")

    collisions: list[tuple[str, str, float]] = []
    for dev in records:
        for reference in examples:
            similarity = _token_jaccard(dev["text"], reference["text"])
            if similarity >= 0.72:
                collisions.append((dev["source_record_id"], reference["issue_code"], similarity))
    if collisions:
        first = collisions[0]
        raise ValueError(f"Reference/development near-duplicate leakage found: {first}.")
    return reference_payload, records, issue_to_taxonomy


def _quantile_values(values: list[float]) -> list[float]:
    if not values:
        return [0.0, 1.0]
    ordered = sorted(values)
    selected = {0.0, 1.0}
    for probability in QUANTILES:
        index = round(probability * (len(ordered) - 1))
        selected.add(round(ordered[index], 6))
    return sorted(selected)


def _candidate(ranking: SemanticRanking, thresholds: Thresholds) -> SemanticCandidate:
    if ranking.issue_code is None or ranking.best_similarity is None or ranking.second_similarity is None:
        return SemanticCandidate("NO_CANDIDATE")
    if ranking.best_similarity < thresholds.minimum_similarity:
        return SemanticCandidate("BELOW_THRESHOLD")
    if ranking.best_similarity - ranking.second_similarity < thresholds.minimum_margin:
        return SemanticCandidate("INSUFFICIENT_MARGIN")
    return SemanticCandidate("MATCH", ranking.issue_code, ranking.evidence_excerpt)


def _regex_output(text: str) -> dict[str, Any]:
    decision = classify_apparel_feedback(text)
    labels = [decision.issue_code] if decision.issue_code else []
    return {"status": decision.state, "has_defect": decision.has_defect, "labels": labels, "evidence": decision.evidence_excerpt}


def _hybrid_output(text: str, ranking: SemanticRanking, issue_map: dict[str, tuple[str, str]], thresholds: Thresholds) -> dict[str, Any]:
    decision = classify_hybrid(
        text,
        issue_to_taxonomy=issue_map,
        semantic_match=lambda _text: _candidate(ranking, thresholds),
    )
    labels = [decision.issue_code] if decision.issue_code else []
    return {"status": decision.status, "has_defect": decision.has_defect, "labels": labels, "evidence": decision.evidence_excerpt}


def _predict(
    records: list[dict[str, Any]],
    rankings: list[SemanticRanking],
    indexes: Iterable[int],
    issue_map: dict[str, tuple[str, str]],
    thresholds: Thresholds,
    provider: str,
) -> list[dict[str, Any]]:
    predictions: list[dict[str, Any]] = []
    for index in indexes:
        row = records[index]
        output = _regex_output(row["text"]) if provider == "regex" else _hybrid_output(row["text"], rankings[index], issue_map, thresholds)
        output.update({"source_type": row["source_type"], "source_record_id": row["source_record_id"]})
        predictions.append(output)
    return predictions


def _actual_labels(row: dict[str, Any]) -> set[str]:
    if row["gold_outcome"] == "NO_DEFECT":
        return {NO_DEFECT_REFERENCE_CODE}
    return set(row["gold_issue_codes"])


def _f1(precision: float, recall: float) -> float:
    return 2 * precision * recall / (precision + recall) if precision + recall else 0.0


def _metric_summary(records: list[dict[str, Any]], predictions: list[dict[str, Any]]) -> dict[str, Any]:
    by_identity = {(row["source_type"], row["source_record_id"]): row for row in records}
    if len(predictions) != len(records):
        raise ValueError("Evaluator output count does not match fixture input.")
    completed = [row for row in predictions if row["status"] == "COMPLETED"]
    review = [row for row in predictions if row["status"] == "NEEDS_REVIEW"]
    definitive = [row for row in records if row["gold_outcome"] != "UNCERTAIN"]
    single = [row for row in definitive if len(_actual_labels(row)) == 1]
    multi = [row for row in definitive if len(_actual_labels(row)) > 1]
    pred_by_id = {(row["source_type"], row["source_record_id"]): row for row in predictions}
    prediction_identity_counts: dict[tuple[str, str], int] = {}
    for row in predictions:
        identity = (row["source_type"], row["source_record_id"])
        prediction_identity_counts[identity] = prediction_identity_counts.get(identity, 0) + 1

    def exact_match(row: dict[str, Any]) -> bool:
        prediction = pred_by_id[(row["source_type"], row["source_record_id"])]
        if prediction["status"] != "COMPLETED":
            return False
        labels = set(prediction["labels"])
        if prediction["has_defect"] is False:
            labels = {NO_DEFECT_REFERENCE_CODE}
        return labels == _actual_labels(row)

    single_correct = sum(exact_match(row) for row in single)
    definitive_exact = sum(exact_match(row) for row in definitive)
    multi_pred = [pred_by_id[(row["source_type"], row["source_record_id"])] for row in multi]
    multi_tp = sum(len(set(pred["labels"]) & _actual_labels(row)) for row, pred in zip(multi, multi_pred, strict=True) if pred["status"] == "COMPLETED")
    multi_predicted = sum(len(set(pred["labels"])) for pred in multi_pred if pred["status"] == "COMPLETED")
    multi_gold = sum(len(_actual_labels(row)) for row in multi)

    labels = sorted({code for row in definitive for code in _actual_labels(row)})
    per_class: dict[str, dict[str, Any]] = {}
    f1_values: list[float] = []
    total_tp = total_fp = total_fn = 0
    for label in labels:
        tp = fp = fn = 0
        support = 0
        for row in definitive:
            gold = label in _actual_labels(row)
            support += int(gold)
            prediction = pred_by_id[(row["source_type"], row["source_record_id"])]
            predicted = prediction["status"] == "COMPLETED" and (
                label in prediction["labels"] or (label == NO_DEFECT_REFERENCE_CODE and prediction["has_defect"] is False)
            )
            tp += int(gold and predicted)
            fp += int(not gold and predicted)
            fn += int(gold and not predicted)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        score = _f1(precision, recall)
        f1_values.append(score)
        per_class[label] = {"support": support, "precision": precision, "recall": recall, "f1": score}
        total_tp += tp
        total_fp += fp
        total_fn += fn

    exact_evidence = sum(
        prediction["evidence"] is not None and prediction["evidence"] in by_identity[(prediction["source_type"], prediction["source_record_id"])]["text"]
        for prediction in completed
    )
    invalid_schema = 0
    for prediction in completed:
        row = by_identity[(prediction["source_type"], prediction["source_record_id"])]
        labels_for_output = prediction["labels"]
        if len(labels_for_output) > 2 or prediction["evidence"] is None:
            invalid_schema += 1
        elif prediction["has_defect"] is True and (not labels_for_output or any(code not in labels for code in labels_for_output)):
            invalid_schema += 1
        elif prediction["has_defect"] is False and labels_for_output:
            invalid_schema += 1
        elif row["source_type"] != prediction["source_type"] or row["source_record_id"] != prediction["source_record_id"]:
            invalid_schema += 1

    uncertain = [row for row in records if row["gold_outcome"] == "UNCERTAIN"]
    uncertain_review = sum(pred_by_id[(row["source_type"], row["source_record_id"])]["status"] == "NEEDS_REVIEW" for row in uncertain)
    primary_gold = sum(1 for row in definitive if row["gold_outcome"] == "DEFECT")
    accuracy = single_correct / len(single) if single else 0.0
    macro_f1 = sum(f1_values) / len(f1_values) if f1_values else 0.0
    micro_precision = total_tp / (total_tp + total_fp) if total_tp + total_fp else 0.0
    micro_recall = total_tp / (total_tp + total_fn) if total_tp + total_fn else 0.0
    return {
        "records": len(records),
        "definitive_coverage": len(completed) / len(records) if records else 0.0,
        "definitive_coverage_on_definitive_gold": sum(pred_by_id[(row["source_type"], row["source_record_id"])]["status"] == "COMPLETED" for row in definitive) / len(definitive) if definitive else 0.0,
        "single_label_accuracy": accuracy,
        "single_label_accuracy_support": len(single),
        "exact_label_set_accuracy_on_definitive_gold": definitive_exact / len(definitive) if definitive else 0.0,
        "exact_label_set_accuracy_support": len(definitive),
        "macro_f1": macro_f1,
        "micro_precision": micro_precision,
        "micro_recall": micro_recall,
        "micro_f1": _f1(micro_precision, micro_recall),
        "needs_review_rate": len(review) / len(predictions) if predictions else 0.0,
        "needs_review_count": len(review),
        "uncertain_gold_count": len(uncertain),
        "uncertain_capture_rate": uncertain_review / len(uncertain) if uncertain else 0.0,
        "uncertain_definitive_assertion_count": len(uncertain) - uncertain_review,
        "multi_label_count": len(multi),
        "multi_label_exact_set_accuracy": sum(exact_match(row) for row in multi) / len(multi) if multi else 0.0,
        "multi_label_precision": multi_tp / multi_predicted if multi_predicted else 0.0,
        "multi_label_recall": multi_tp / multi_gold if multi_gold else 0.0,
        "multi_label_f1": _f1(multi_tp / multi_predicted if multi_predicted else 0.0, multi_tp / multi_gold if multi_gold else 0.0),
        "evidence_exact_substring_rate": exact_evidence / len(completed) if completed else 0.0,
        "evidence_correct_count": exact_evidence,
        "completed_count": len(completed),
        "strict_schema_invalid_completed_count": invalid_schema,
        "source_identity_exact_rate": sum(
            prediction_identity_counts.get(identity, 0) == 1 for identity in by_identity
        ) / len(records) if records else 0.0,
        "source_identity_count": len(predictions),
        "per_class": per_class,
        "_calibration_objective": macro_f1,
    }


def _folds(records: list[dict[str, Any]], fold_count: int = 5) -> list[list[int]]:
    buckets: dict[tuple[str, str, str], list[int]] = {}
    for index, row in enumerate(records):
        codes = row["gold_issue_codes"]
        primary = "MULTI" if len(codes) > 1 else (codes[0] if codes else row["gold_outcome"])
        if row["gold_outcome"] == "UNCERTAIN":
            primary = row["scenario"]
        buckets.setdefault((row["source_type"], row["gold_outcome"], primary), []).append(index)
    folds = [[] for _ in range(fold_count)]
    for bucket in buckets.values():
        for position, index in enumerate(sorted(bucket, key=lambda item: records[item]["source_record_id"])):
            selected = min(range(fold_count), key=lambda fold_index: (len(folds[fold_index]), fold_index))
            folds[selected].append(index)
    return [sorted(fold) for fold in folds]


def _calibrate(
    records: list[dict[str, Any]],
    rankings: list[SemanticRanking],
    indexes: list[int],
    issue_map: dict[str, tuple[str, str]],
) -> Thresholds:
    scored = [rankings[index] for index in indexes if rankings[index].best_similarity is not None]
    similarities = [ranking.best_similarity for ranking in scored if ranking.best_similarity is not None]
    margins = [ranking.best_similarity - (ranking.second_similarity or 0.0) for ranking in scored if ranking.best_similarity is not None]
    best_key: tuple[float, float, float, float] | None = None
    best = Thresholds("local-hybrid-thresholds-dev-v1", 1.0, 1.0)
    for similarity in _quantile_values(similarities):
        for margin in _quantile_values(margins):
            candidate = Thresholds("local-hybrid-thresholds-dev-v1", similarity, margin)
            predictions = _predict(records, rankings, indexes, issue_map, candidate, "hybrid")
            metrics = _metric_summary([records[index] for index in indexes], predictions)
            # Macro-F1 is the calibration objective. Higher thresholds break exact metric ties conservatively.
            key = (metrics["macro_f1"], metrics["single_label_accuracy"], -metrics["definitive_coverage"], similarity + margin)
            if best_key is None or key > best_key:
                best_key, best = key, candidate
    return best


def _peak_working_set_bytes() -> int | None:
    if os.name == "nt":
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD), ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t), ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t), ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t), ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t)]

        counters = Counters()
        counters.cb = ctypes.sizeof(counters)
        kernel = ctypes.WinDLL("kernel32", use_last_error=True)
        psapi = ctypes.WinDLL("psapi", use_last_error=True)
        kernel.GetCurrentProcess.restype = wintypes.HANDLE
        get_memory_info = psapi.GetProcessMemoryInfo
        get_memory_info.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
        get_memory_info.restype = wintypes.BOOL
        ok = get_memory_info(kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb)
        return int(counters.PeakWorkingSetSize) if ok else None
    status_path = Path("/proc/self/status")
    if status_path.exists():
        for line in status_path.read_text(encoding="ascii").splitlines():
            if line.startswith("VmHWM:"):
                return int(line.split()[1]) * 1024
    return None


def _directory_bytes(directory: Path) -> int:
    return sum(path.stat().st_size for path in directory.rglob("*") if path.is_file() and not path.is_symlink())


def _package_bytes() -> int:
    total = 0
    for package in ("numpy", "sentence-transformers", "torch", "transformers"):
        distribution = importlib.metadata.distribution(package)
        for relative in distribution.files or ():
            path = Path(distribution.locate_file(relative))
            try:
                if path.is_file() and not path.is_symlink():
                    total += path.stat().st_size
            except OSError:
                continue
    return total


def _write_report(payload: dict[str, Any], records: list[dict[str, Any]], folds: list[list[int]], leakage_count: int) -> None:
    methods = payload["metrics"]
    per_class_lines = ["| Label | Support | Regex P / R / F1 | Hybrid P / R / F1 |", "|---|---:|---:|---:|"]
    labels = sorted(set(methods["regex"]["per_class"]) | set(methods["hybrid"]["per_class"]))
    for label in labels:
        regex = methods["regex"]["per_class"].get(label, {"support": 0, "precision": 0, "recall": 0, "f1": 0})
        hybrid = methods["hybrid"]["per_class"].get(label, {"support": 0, "precision": 0, "recall": 0, "f1": 0})
        per_class_lines.append(
            f"| `{label}` | {regex['support']} | {regex['precision']:.3f} / {regex['recall']:.3f} / {regex['f1']:.3f} | {hybrid['precision']:.3f} / {hybrid['recall']:.3f} / {hybrid['f1']:.3f} |"
        )
    metric_rows = (
        ("Definitive coverage, all records", "definitive_coverage"),
        ("Definitive coverage, definitive gold", "definitive_coverage_on_definitive_gold"),
        ("Single-label exact accuracy", "single_label_accuracy"),
        ("Exact label-set accuracy, definitive gold", "exact_label_set_accuracy_on_definitive_gold"),
        ("Macro F1", "macro_f1"),
        ("Micro F1", "micro_f1"),
        ("NEEDS_REVIEW rate", "needs_review_rate"),
        ("Uncertain-gold NEEDS_REVIEW capture", "uncertain_capture_rate"),
        ("Multi-label exact-set accuracy", "multi_label_exact_set_accuracy"),
        ("Multi-label F1", "multi_label_f1"),
        ("Exact source-text evidence", "evidence_exact_substring_rate"),
        ("Source identity exact match", "source_identity_exact_rate"),
    )
    lines = [
        "# LOCAL_HYBRID development evaluation (EV-06)",
        "",
        "This is a synthetic, development-only comparison. It does not establish production quality, held-out performance, an approved numeric release gate, detection activation, or PP-016/PP-017 completion.",
        "",
        f"Run UTC: `{payload['run_utc']}`  ",
        f"Taxonomy fixture: `{payload['taxonomy_version']}`  ",
        f"Reference library: `{payload['reference_version']}`; SHA-256 `{payload['reference_sha256']}`  ",
        f"Development set: `{payload['development_version']}`; SHA-256 `{payload['development_sha256']}`  ",
        f"Model: `{payload['model_id']}` at `{payload['model_revision']}`  ",
        f"Threshold output: `{payload['thresholds']}`  ",
        "",
        "## Data and leakage checks",
        "",
        f"The versioned reference library contains {payload['reference_counts']['defect_examples_per_issue']} synthetic examples for each of 11 specific defect codes plus {payload['reference_counts']['no_defect_examples']} non-defect examples ({payload['reference_counts']['total']} total). The separate development fixture contains {len(records)} synthetic records: {payload['source_counts']['REVIEW']} reviews and {payload['source_counts']['RETURN']} returns. It covers unseen paraphrases, negation, mixed positive/negative text, multi-defect records, ambiguity, non-defect feedback, and unsupported expressions.",
        f"Exact duplicate check: passed. Cross-library/development token-Jaccard near-duplicate check at 0.72: {leakage_count} pairs. The fixtures use the same reviewed taxonomy fixture and contain no held-out records.",
        "",
        "## Calibration and paired method",
        "",
        f"Five deterministic stratified folds were used. Each fold's similarity threshold and score margin were selected only on the other four folds by maximizing macro F1 across definitive gold labels; ties prefer higher single-label accuracy, then lower definitive coverage. Fold-specific settings produced the out-of-fold comparison below. A final setting was then calibrated on the complete development set and written as a development-only runtime configuration. Similarity values are scores, not confidence probabilities.",
        f"Final development-only calibration: version `{payload['thresholds']['version']}`, minimum similarity `{payload['thresholds']['minimum_similarity']:.6f}`, minimum margin `{payload['thresholds']['minimum_margin']:.6f}`. This is not a production threshold or quality gate.",
        "",
        "## Out-of-fold comparison",
        "",
        f"The comparison uses the same out-of-fold records for LOCAL_DEMO Regex and LOCAL_HYBRID. Gold-uncertain records are excluded from per-class label quality and reported separately. Non-completed outputs never count as NO_DEFECT. Single-label accuracy is reported on definitive gold with at most one label; exact label-set accuracy also includes the multi-defect records.",
        "",
        "| Measure | Regex | LOCAL_HYBRID |",
        "|---|---:|---:|",
    ]
    for name, key in metric_rows:
        lines.append(f"| {name} | {methods['regex'][key]:.3%} | {methods['hybrid'][key]:.3%} |")
    lines.extend(["", *per_class_lines, ""])
    lines.extend([
        "## Multi-defect, evidence, identity, and schema results",
        "",
        f"Multi-defect support: {methods['hybrid']['multi_label_count']}. Regex multi-label exact match/F1: {methods['regex']['multi_label_exact_set_accuracy']:.3%} / {methods['regex']['multi_label_f1']:.3%}. Hybrid: {methods['hybrid']['multi_label_exact_set_accuracy']:.3%} / {methods['hybrid']['multi_label_f1']:.3%}. Both implementations emit no secondary label in this version; uncertain multi-defect outcomes are not converted to a guessed single label.",
        f"Exact evidence substring among completed outputs: Regex {methods['regex']['evidence_correct_count']}/{methods['regex']['completed_count']}; hybrid {methods['hybrid']['evidence_correct_count']}/{methods['hybrid']['completed_count']}. Invalid completed schemas: Regex {methods['regex']['strict_schema_invalid_completed_count']}; hybrid {methods['hybrid']['strict_schema_invalid_completed_count']}. Synthetic source identity pass-through: Regex {methods['regex']['source_identity_count']}/{len(records)}; hybrid {methods['hybrid']['source_identity_count']}/{len(records)}.",
        f"For uncertain gold, Regex emitted {methods['regex']['uncertain_capture_rate']:.1%} NEEDS_REVIEW and made {methods['regex']['uncertain_definitive_assertion_count']} definitive assertions; hybrid emitted {methods['hybrid']['uncertain_capture_rate']:.1%} NEEDS_REVIEW and made {methods['hybrid']['uncertain_definitive_assertion_count']} definitive assertions. These are descriptive overconfidence counts.",
        "",
        "## Local resource measurements",
        "",
        f"Regex batch latency: {payload['resources']['regex_batch_ms']:.1f} ms ({payload['resources']['regex_per_record_ms']:.3f} ms/record), with {payload['resources']['regex_cpu_seconds']:.3f} CPU seconds per 200 records ({payload['resources']['regex_cpu_seconds_per_1000']:.3f} CPU seconds per 1,000). Pinned-model load (cold): {payload['resources']['cold_load_ms']:.1f} ms. Hybrid first full-set inference: {payload['resources']['cold_first_batch_ms']:.1f} ms ({payload['resources']['cold_first_per_record_ms']:.3f} ms/record). Repeated full-set inference: {payload['resources']['warm_batch_ms']:.1f} ms ({payload['resources']['warm_per_record_ms']:.3f} ms/record). Warm hybrid classifier CPU: {payload['resources']['warm_cpu_seconds']:.3f} s ({payload['resources']['cpu_seconds_per_1000']:.3f} CPU seconds per 1,000 records). Peak process working set: {payload['resources']['peak_working_set_mb']:.1f} MB. Model plus four pinned runtime distributions: {payload['resources']['assets_mb']:.1f} MB, or {payload['resources']['asset_mb_per_1000']:.1f} MB amortized per 1,000 records in this 200-record run. These are local development machine measurements, not deployment estimates.",
        "",
        "## Disposition",
        "",
        f"Recommendation: **{payload['disposition']['recommendation']}**. {payload['disposition']['reason']} The observed single-label accuracy change is {payload['disposition']['single_label_accuracy_delta']:+.3%}; definitive coverage change is {payload['disposition']['coverage_delta']:+.3%}. No production-quality threshold was approved, so this recommendation is limited to the synthetic development path and does not activate detection or notifications.",
        "",
        "## Limitations",
        "",
        "The 200-record synthetic development cohort is small and author-created. Five-fold results are descriptive, not held-out evidence. Source identity checks verify stable fixture ID passthrough, not persisted database drill-down. This model emits at most one label, so the multi-defect subset exposes a known limitation. No real customer data, OpenAI API, detection path, incident, notification, or external service was used.",
        "",
    ])
    REPORT_PATH.write_text("\n".join(lines), encoding="utf-8")


def run(model_directory: Path) -> dict[str, Any]:
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    def network_is_disabled(*_args: Any, **_kwargs: Any) -> None:
        raise RuntimeError("Evaluation is local-only; network access is disabled.")

    socket.create_connection = network_is_disabled  # type: ignore[assignment]
    socket.socket.connect = network_is_disabled  # type: ignore[method-assign]
    try:
        import huggingface_hub

        huggingface_hub.snapshot_download = network_is_disabled  # type: ignore[assignment]
    except ImportError:
        raise RuntimeError("The pinned offline model runtime is unavailable.")
    reference_payload, records, issue_map = _validate_fixtures()
    reference_version, reference_examples = load_reference_library()
    folds = _folds(records)

    with tempfile.TemporaryDirectory(prefix="pp069-calibration-") as temporary:
        provisional = Path(temporary) / "bootstrap-thresholds.json"
        provisional.write_text(json.dumps({"version": "pp069-bootstrap", "minimum_similarity": 0.0, "minimum_margin": 0.0}), encoding="utf-8")
        settings = Settings(Path(temporary) / "data", 5000, local_hybrid_model_dir=model_directory, local_hybrid_thresholds=provisional)
        cold_load_started = time.perf_counter()
        try:
            with redirect_stdout(io.StringIO()), redirect_stderr(io.StringIO()):
                runtime = load_runtime(settings)
        except Exception as error:
            raise RuntimeError(f"Pinned local model could not be loaded offline ({type(error).__name__}).") from None
        cold_load_ms = (time.perf_counter() - cold_load_started) * 1000
        all_texts = [row["text"] for row in records]
        warm_started = time.perf_counter()
        rankings = runtime.rank_semantic_many(all_texts)
        warm_rank_seconds = time.perf_counter() - warm_started

        oof_regex: list[dict[str, Any]] = []
        oof_hybrid: list[dict[str, Any]] = []
        fold_configurations = []
        for fold in folds:
            training = sorted(set(range(len(records))) - set(fold))
            thresholds = _calibrate(records, rankings, training, issue_map)
            fold_configurations.append({"test_records": len(fold), "minimum_similarity": thresholds.minimum_similarity, "minimum_margin": thresholds.minimum_margin})
            oof_regex.extend(_predict(records, rankings, fold, issue_map, thresholds, "regex"))
            oof_hybrid.extend(_predict(records, rankings, fold, issue_map, thresholds, "hybrid"))
        if len(oof_regex) != len(records) or len(oof_hybrid) != len(records):
            raise ValueError("Cross-validation folds do not cover every development record exactly once.")

        final_thresholds = _calibrate(records, rankings, list(range(len(records))), issue_map)
        runtime.thresholds = final_thresholds
        regex_cpu_started = time.process_time()
        regex_started = time.perf_counter()
        regex_warm_predictions = [_regex_output(text) for text in all_texts]
        regex_batch_ms = (time.perf_counter() - regex_started) * 1000
        regex_cpu_seconds = time.process_time() - regex_cpu_started
        for row, output in zip(records, regex_warm_predictions, strict=True):
            output.update({"source_type": row["source_type"], "source_record_id": row["source_record_id"]})
        cold_inference_started = time.perf_counter()
        first_predictions = runtime.classify_many(all_texts, issue_map)
        cold_first_batch_ms = (time.perf_counter() - cold_inference_started) * 1000
        warm_cpu_started = time.process_time()
        warm_inference_started = time.perf_counter()
        warm_predictions = runtime.classify_many(all_texts, issue_map)
        warm_batch_ms = (time.perf_counter() - warm_inference_started) * 1000
        warm_cpu_seconds = time.process_time() - warm_cpu_started
        if tuple(first_predictions) != tuple(warm_predictions):
            raise ValueError("Repeated local model inference was not deterministic.")

    THRESHOLD_PATH.write_text(json.dumps({
        "version": final_thresholds.version,
        "minimum_similarity": final_thresholds.minimum_similarity,
        "minimum_margin": final_thresholds.minimum_margin,
    }, indent=2) + "\n", encoding="utf-8")

    regex_metrics = _metric_summary(records, oof_regex)
    hybrid_metrics = _metric_summary(records, oof_hybrid)
    reference_counts: dict[str, int] = {}
    for example in reference_examples:
        reference_counts[example.issue_code] = reference_counts.get(example.issue_code, 0) + 1
    model_bytes = _directory_bytes(model_directory)
    package_bytes = _package_bytes()
    asset_bytes = model_bytes + package_bytes
    disposition: dict[str, Any]
    evidence_identity_ok = all(
        summary["evidence_exact_substring_rate"] == 1.0
        and summary["source_identity_exact_rate"] == 1.0
        and summary["strict_schema_invalid_completed_count"] == 0
        for summary in (regex_metrics, hybrid_metrics)
    )
    coverage_delta = hybrid_metrics["definitive_coverage"] - regex_metrics["definitive_coverage"]
    accuracy_delta = hybrid_metrics["single_label_accuracy"] - regex_metrics["single_label_accuracy"]
    if not evidence_identity_ok:
        disposition = {"recommendation": "RETAIN_LOCAL_DEMO", "reason": "An evidence, source-identity, or strict-schema invariant failed; provider exposure is blocked."}
    elif coverage_delta <= 0:
        disposition = {"recommendation": "RETAIN_LOCAL_DEMO", "reason": "Hybrid did not improve definitive coverage on this development comparison."}
    elif accuracy_delta < 0:
        disposition = {"recommendation": "HOLD_FOR_PRODUCT_OWNER_DISPOSITION", "reason": "Hybrid coverage improved, but single-label accuracy decreased. EV-06 defines no numeric acceptable-degradation gate, so this run does not resolve that trade-off."}
    else:
        disposition = {"recommendation": "LIMITED_SYNTHETIC_UI_EXPOSURE", "reason": "Hybrid coverage improved without lower observed single-label accuracy, and evidence/source/schema invariants passed. Exposure remains limited to the approved synthetic LOCAL_HYBRID path."}
    disposition["coverage_delta"] = coverage_delta
    disposition["single_label_accuracy_delta"] = accuracy_delta

    payload = {
        "run_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "taxonomy_version": reference_payload["taxonomy_version"],
        "reference_version": reference_version,
        "reference_sha256": _sha256(DEFAULT_REFERENCE_LIBRARY),
        "development_version": "local-hybrid-ev06-development-v1",
        "development_sha256": _sha256(DEV_PATH),
        "model_id": "sentence-transformers/all-MiniLM-L6-v2",
        "model_revision": "1110a243fdf4706b3f48f1d95db1a4f5529b4d41",
        "thresholds": {"version": final_thresholds.version, "minimum_similarity": final_thresholds.minimum_similarity, "minimum_margin": final_thresholds.minimum_margin},
        "reference_counts": {"defect_examples_per_issue": 20, "no_defect_examples": reference_counts[NO_DEFECT_REFERENCE_CODE], "total": len(reference_examples)},
        "source_counts": {"REVIEW": sum(row["source_type"] == "REVIEW" for row in records), "RETURN": sum(row["source_type"] == "RETURN" for row in records)},
        "folds": fold_configurations,
        "metrics": {"regex": regex_metrics, "hybrid": hybrid_metrics},
        "resources": {
            "regex_batch_ms": regex_batch_ms,
            "regex_per_record_ms": regex_batch_ms / len(records),
            "regex_cpu_seconds": regex_cpu_seconds,
            "regex_cpu_seconds_per_1000": regex_cpu_seconds * 1000 / len(records),
            "cold_load_ms": cold_load_ms,
            "cold_first_batch_ms": cold_first_batch_ms,
            "cold_first_per_record_ms": cold_first_batch_ms / len(records),
            "warm_batch_ms": warm_batch_ms,
            "warm_per_record_ms": warm_batch_ms / len(records),
            "warm_cpu_seconds": warm_cpu_seconds,
            "cpu_seconds_per_1000": warm_cpu_seconds * 1000 / len(records),
            "warm_rank_batch_ms": warm_rank_seconds * 1000,
            "peak_working_set_mb": (_peak_working_set_bytes() or 0) / (1024 * 1024),
            "model_mb": model_bytes / (1024 * 1024),
            "runtime_packages_mb": package_bytes / (1024 * 1024),
            "assets_mb": asset_bytes / (1024 * 1024),
            "asset_mb_per_1000": asset_bytes / (1024 * 1024) * 1000 / len(records),
        },
        "disposition": disposition,
    }
    _write_report(payload, records, folds, 0)
    return payload


def main() -> int:
    model_dir = Path(os.environ.get("PRODUCTPULSE_LOCAL_HYBRID_MODEL_DIR", ".tools/models/pp068-all-minilm-l6-v2")).resolve()
    result = run(model_dir)
    print(json.dumps({
        "thresholds": result["thresholds"],
        "regex": {key: value for key, value in result["metrics"]["regex"].items() if key != "per_class" and not key.startswith("_")},
        "hybrid": {key: value for key, value in result["metrics"]["hybrid"].items() if key != "per_class" and not key.startswith("_")},
        "resources": result["resources"],
        "disposition": result["disposition"],
        "report": "docs/LOCAL_HYBRID_EVALUATION.md",
        "threshold_file": "productpulse/data/local_hybrid_thresholds_dev_v1.json",
    }, indent=2, sort_keys=True))
    if result["metrics"]["hybrid"]["strict_schema_invalid_completed_count"] or result["metrics"]["hybrid"]["evidence_exact_substring_rate"] != 1.0 or result["metrics"]["hybrid"]["source_identity_exact_rate"] != 1.0:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
