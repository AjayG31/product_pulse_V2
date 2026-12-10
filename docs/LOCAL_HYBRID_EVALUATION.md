# LOCAL_HYBRID development evaluation (EV-06)

This is a synthetic, development-only comparison. It does not establish production quality, held-out performance, an approved numeric release gate, detection activation, or PP-016/PP-017 completion.

Run UTC: `2026-12-09T17:56:41+00:00`  
Taxonomy fixture: `Synthetic apparel taxonomy review v1`  
Reference library: `apparel-reference-library-v2`; SHA-256 `de12725d14e5fd210ce9aee46c8917bfce6617db0c041c9b65662f7a60d96dd1`  
Development set: `local-hybrid-ev06-development-v1`; SHA-256 `00bdbb3009f7f0b3a9b228e9630ff9ac2b0c23fb33c4f1b9e1e1ef04a5228ca0`  
Model: `sentence-transformers/all-MiniLM-L6-v2` at `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`  
Threshold output: `{'version': 'local-hybrid-thresholds-dev-v1', 'minimum_similarity': 0.353628, 'minimum_margin': 0.000282}`  

## Data and leakage checks

The versioned reference library contains 20 synthetic examples for each of 11 specific defect codes plus 30 non-defect examples (250 total). The separate development fixture contains 200 synthetic records: 100 reviews and 100 returns. It covers unseen paraphrases, negation, mixed positive/negative text, multi-defect records, ambiguity, non-defect feedback, and unsupported expressions.
Exact duplicate check: passed. Cross-library/development token-Jaccard near-duplicate check at 0.72: 0 pairs. The fixtures use the same reviewed taxonomy fixture and contain no held-out records.

## Calibration and paired method

Five deterministic stratified folds were used. Each fold's similarity threshold and score margin were selected only on the other four folds by maximizing macro F1 across definitive gold labels; ties prefer higher single-label accuracy, then lower definitive coverage. Fold-specific settings produced the out-of-fold comparison below. A final setting was then calibrated on the complete development set and written as a development-only runtime configuration. Similarity values are scores, not confidence probabilities.
Final development-only calibration: version `local-hybrid-thresholds-dev-v1`, minimum similarity `0.353628`, minimum margin `0.000282`. This is not a production threshold or quality gate.

## Out-of-fold comparison

The comparison uses the same out-of-fold records for LOCAL_DEMO Regex and LOCAL_HYBRID. Gold-uncertain records are excluded from per-class label quality and reported separately. Non-completed outputs never count as NO_DEFECT. Single-label accuracy is reported on definitive gold with at most one label; exact label-set accuracy also includes the multi-defect records.

| Measure | Regex | LOCAL_HYBRID |
|---|---:|---:|
| Definitive coverage, all records | 9.500% | 73.000% |
| Definitive coverage, definitive gold | 8.824% | 79.412% |
| Single-label exact accuracy | 8.571% | 65.714% |
| Exact label-set accuracy, definitive gold | 7.059% | 54.118% |
| Macro F1 | 12.898% | 66.617% |
| Micro F1 | 13.953% | 65.672% |
| NEEDS_REVIEW rate | 90.500% | 27.000% |
| Uncertain-gold NEEDS_REVIEW capture | 86.667% | 63.333% |
| Multi-label exact-set accuracy | 0.000% | 0.000% |
| Multi-label F1 | 9.524% | 45.570% |
| Exact source-text evidence | 100.000% | 100.000% |
| Source identity exact match | 100.000% | 100.000% |

| Label | Support | Regex P / R / F1 | Hybrid P / R / F1 |
|---|---:|---:|---:|
| `appearance_defect` | 17 | 1.000 / 0.176 / 0.300 | 0.900 / 0.529 / 0.667 |
| `fabric_tear` | 17 | 1.000 / 0.059 / 0.111 | 0.800 / 0.471 / 0.593 |
| `finish_defect` | 17 | 0.000 / 0.000 / 0.000 | 0.900 / 0.529 / 0.667 |
| `fit_discomfort` | 15 | 0.000 / 0.000 / 0.000 | 0.923 / 0.800 / 0.857 |
| `no_defect_non_actionable` | 30 | 1.000 / 0.067 / 0.125 | 0.550 / 0.367 / 0.440 |
| `packaging_damage` | 14 | 1.000 / 0.357 / 0.526 | 0.733 / 0.786 / 0.759 |
| `performance_failure` | 14 | 0.000 / 0.000 / 0.000 | 0.917 / 0.786 / 0.846 |
| `premature_wear` | 15 | 1.000 / 0.067 / 0.125 | 0.917 / 0.733 / 0.815 |
| `shipping_damage` | 15 | 1.000 / 0.067 / 0.125 | 1.000 / 0.600 / 0.750 |
| `too_large` | 15 | 0.000 / 0.000 / 0.000 | 0.818 / 0.600 / 0.692 |
| `too_small` | 16 | 0.000 / 0.000 / 0.000 | 0.833 / 0.312 / 0.455 |
| `zipper_failure` | 15 | 1.000 / 0.133 / 0.235 | 0.714 / 0.333 / 0.455 |

## Multi-defect, evidence, identity, and schema results

Multi-defect support: 30. Regex multi-label exact match/F1: 0.000% / 9.524%. Hybrid: 0.000% / 45.570%. Both implementations emit no secondary label in this version; uncertain multi-defect outcomes are not converted to a guessed single label.
Exact evidence substring among completed outputs: Regex 19/19; hybrid 146/146. Invalid completed schemas: Regex 0; hybrid 0. Synthetic source identity pass-through: Regex 200/200; hybrid 200/200.
For uncertain gold, Regex emitted 86.7% NEEDS_REVIEW and made 4 definitive assertions; hybrid emitted 63.3% NEEDS_REVIEW and made 11 definitive assertions. These are descriptive overconfidence counts.

## Local resource measurements

Regex batch latency: 10.8 ms (0.054 ms/record), with 0.016 CPU seconds per 200 records (0.078 CPU seconds per 1,000). Pinned-model load (cold): 12193.3 ms. Hybrid first full-set inference: 745.6 ms (3.728 ms/record). Repeated full-set inference: 599.9 ms (3.000 ms/record). Warm hybrid classifier CPU: 3.750 s (18.750 CPU seconds per 1,000 records). Peak process working set: 473.7 MB. Model plus four pinned runtime distributions: 667.4 MB, or 3337.0 MB amortized per 1,000 records in this 200-record run. These are local development machine measurements, not deployment estimates.

## Disposition

Recommendation: **LIMITED_SYNTHETIC_UI_EXPOSURE**. Hybrid coverage improved without lower observed single-label accuracy, and evidence/source/schema invariants passed. Exposure remains limited to the approved synthetic LOCAL_HYBRID path. The observed single-label accuracy change is +57.143%; definitive coverage change is +63.500%. No production-quality threshold was approved, so this recommendation is limited to the synthetic development path and does not activate detection or notifications.

## Limitations

The 200-record synthetic development cohort is small and author-created. Five-fold results are descriptive, not held-out evidence. Source identity checks verify stable fixture ID passthrough, not persisted database drill-down. This model emits at most one label, so the multi-defect subset exposes a known limitation. No real customer data, OpenAI API, detection path, incident, notification, or external service was used.
