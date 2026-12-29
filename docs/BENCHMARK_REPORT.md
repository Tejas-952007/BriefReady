# BriefReady Analysis Quality Benchmark (DETERMINISTIC)

- **Generated**: 2026-12-28T13:00:43.765Z
- **Total Cases**: 48 (48 passed, 0 failed)
- **Total Latency**: 82.76 ms (avg 1.724 ms/case)

## Aggregate Metrics

| Metric | Score | Counts / Notes |
|---|---|---|
| Extraction Precision | 100.0% | TP=53, FP=0 |
| Extraction Recall | 100.0% | TP=53, FN=0 |
| Extraction F1 | 100.0% | Harmonic mean of Precision & Recall |
| Quote Accuracy | 100.0% | Verified verbatim/normalized quotes |
| Contradiction Precision | 100.0% | TP=9, FP=0 |
| Contradiction Recall | 100.0% | TP=9, FN=0 |
| Pending-Decision Precision | 100.0% | TP=19, FP=0 |
| Pending-Decision Recall | 100.0% | TP=19, FN=0 |
| Missing Coverage | 100.0% | Expected missing templates detected |
| False Missing Rate | 0.0% | Forbidden missing violations |

## Per-Domain Results

| Domain | Cases | Passed | Ext P / R / F1 | Quote Acc | Conflict P / R | Pending P / R | False Missing |
|---|---|---|---|---|---|---|---|
| website | 9 | 9/9 | 100.0% / 100.0% / 100.0% | 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 0.0% |
| ecommerce | 8 | 8/8 | 100.0% / 100.0% / 100.0% | 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 0.0% |
| mobile | 6 | 6/6 | 100.0% / 100.0% / 100.0% | 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 0.0% |
| uiux | 5 | 5/5 | 100.0% / 100.0% / 100.0% | 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 0.0% |
| software | 8 | 8/8 | 100.0% / 100.0% / 100.0% | 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 0.0% |
| general | 4 | 4/4 | 100.0% / 100.0% / 100.0% | 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 0.0% |
| saas | 4 | 4/4 | 100.0% / 100.0% / 100.0% | 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 0.0% |
| branding | 4 | 4/4 | 100.0% / 100.0% / 100.0% | 100.0% | 100.0% / 100.0% | 100.0% / 100.0% | 0.0% |

## Failed Cases

_None (all cases matched ground truth)._

## Known Limitations

- Results reflect a curated ground-truth dataset and do not prove 100% real-world accuracy on arbitrary unseen client messages.
- Deterministic benchmark evaluates RequirementAnalyzer.analyze() without external LLM inference; AI-assisted mode requires a live GEMINI_API_KEY and introduces non-deterministic variance.
- Extraction precision penalizes explicit forbiddenInferred violations and spurious extractions on zero-confirmed cases rather than exhaustive token-level labeling.