import { ProjectType, RequirementCollection } from '../types/analysis.js';
import {
  CaseEvaluationResult,
  computePRF,
  Counts,
  EvalCase,
  evaluateSingleCase,
  PrecisionRecallF1,
  safeDivide,
} from './metrics.js';

export interface DomainMetricsSummary {
  projectType: ProjectType;
  cases: number;
  passedCases: number;
  extraction: PrecisionRecallF1;
  contradiction: PrecisionRecallF1;
  pending: PrecisionRecallF1;
  quoteAccuracy: number;
  missingCoverage: number;
  falseMissingRate: number;
  avgLatencyMs: number;
}

export interface BenchmarkReport {
  mode: 'DETERMINISTIC' | 'AI_ASSISTED';
  generatedAt: string;
  totalCases: number;
  passedCases: number;
  failedCasesCount: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  aggregate: {
    extraction: PrecisionRecallF1;
    contradiction: PrecisionRecallF1;
    pending: PrecisionRecallF1;
    quoteAccuracy: number;
    missingCoverage: number;
    falseMissingRate: number;
  };
  perDomain: DomainMetricsSummary[];
  failedCases: Array<{
    id: string;
    projectType: ProjectType;
    category: string;
    failureReasons: string[];
  }>;
  knownLimitations: string[];
}

function addCounts(acc: Counts, next: Counts): Counts {
  return { tp: acc.tp + next.tp, fp: acc.fp + next.fp, fn: acc.fn + next.fn };
}

function summarizeGroup(results: CaseEvaluationResult[]) {
  let ext: Counts = { tp: 0, fp: 0, fn: 0 };
  let con: Counts = { tp: 0, fp: 0, fn: 0 };
  let pend: Counts = { tp: 0, fp: 0, fn: 0 };
  let quoteTotal = 0;
  let quoteValid = 0;
  let missingExpectedTotal = 0;
  let missingExpectedMatched = 0;
  let forbiddenMissingTotal = 0;
  let forbiddenMissingViolations = 0;
  let latencySum = 0;
  let passedCases = 0;

  for (const r of results) {
    ext = addCounts(ext, r.extraction);
    con = addCounts(con, r.contradiction);
    pend = addCounts(pend, r.pending);
    quoteTotal += r.quoteTotal;
    quoteValid += r.quoteValid;
    missingExpectedTotal += r.missingExpectedTotal;
    missingExpectedMatched += r.missingExpectedMatched;
    forbiddenMissingTotal += r.forbiddenMissingTotal;
    forbiddenMissingViolations += r.forbiddenMissingViolations;
    latencySum += r.latencyMs;
    if (r.passed) passedCases++;
  }

  return {
    passedCases,
    extraction: computePRF(ext),
    contradiction: computePRF(con),
    pending: computePRF(pend),
    quoteAccuracy: safeDivide(quoteValid, quoteTotal, 1),
    missingCoverage: safeDivide(missingExpectedMatched, missingExpectedTotal, 1),
    falseMissingRate: safeDivide(forbiddenMissingViolations, forbiddenMissingTotal, 0),
    avgLatencyMs: safeDivide(latencySum, results.length, 0),
  };
}

export async function runBenchmark(
  dataset: EvalCase[],
  analyzerFn: (prompt: string, projectType: ProjectType) => RequirementCollection | Promise<RequirementCollection>,
  mode: 'DETERMINISTIC' | 'AI_ASSISTED' = 'DETERMINISTIC'
): Promise<BenchmarkReport> {
  const caseResults: CaseEvaluationResult[] = [];
  const startTotal = process.hrtime.bigint();

  for (const tc of dataset) {
    const t0 = process.hrtime.bigint();
    const prediction = await analyzerFn(tc.prompt, tc.projectType);
    const latencyMs = Number(process.hrtime.bigint() - t0) / 1e6;
    caseResults.push(evaluateSingleCase(tc, prediction, latencyMs));
  }

  const totalLatencyMs = Number(process.hrtime.bigint() - startTotal) / 1e6;
  const agg = summarizeGroup(caseResults);

  const byDomain = new Map<ProjectType, CaseEvaluationResult[]>();
  for (const r of caseResults) {
    const arr = byDomain.get(r.projectType) ?? [];
    arr.push(r);
    byDomain.set(r.projectType, arr);
  }

  const perDomain: DomainMetricsSummary[] = Array.from(byDomain.entries()).map(
    ([projectType, rows]) => {
      const s = summarizeGroup(rows);
      return {
        projectType,
        cases: rows.length,
        passedCases: s.passedCases,
        extraction: s.extraction,
        contradiction: s.contradiction,
        pending: s.pending,
        quoteAccuracy: s.quoteAccuracy,
        missingCoverage: s.missingCoverage,
        falseMissingRate: s.falseMissingRate,
        avgLatencyMs: s.avgLatencyMs,
      };
    }
  );

  const failedCases = caseResults
    .filter((r) => !r.passed)
    .map((r) => ({
      id: r.id,
      projectType: r.projectType,
      category: r.category,
      failureReasons: r.failureReasons,
    }));

  return {
    mode,
    generatedAt: new Date().toISOString(),
    totalCases: dataset.length,
    passedCases: agg.passedCases,
    failedCasesCount: failedCases.length,
    totalLatencyMs,
    avgLatencyMs: safeDivide(totalLatencyMs, dataset.length, 0),
    aggregate: {
      extraction: agg.extraction,
      contradiction: agg.contradiction,
      pending: agg.pending,
      quoteAccuracy: agg.quoteAccuracy,
      missingCoverage: agg.missingCoverage,
      falseMissingRate: agg.falseMissingRate,
    },
    perDomain,
    failedCases,
    knownLimitations: [
      'Results reflect a curated ground-truth dataset and do not prove 100% real-world accuracy on arbitrary unseen client messages.',
      'Deterministic benchmark evaluates RequirementAnalyzer.analyze() without external LLM inference; AI-assisted mode requires a live GEMINI_API_KEY and introduces non-deterministic variance.',
      'Extraction precision penalizes explicit forbiddenInferred violations and spurious extractions on zero-confirmed cases rather than exhaustive token-level labeling.',
    ],
  };
}

function pct(val: number): string {
  return `${(val * 100).toFixed(1)}%`;
}

export function formatReportMarkdown(report: BenchmarkReport): string {
  const lines: string[] = [
    `# BriefReady Analysis Quality Benchmark (${report.mode})`,
    '',
    `- **Generated**: ${report.generatedAt}`,
    `- **Total Cases**: ${report.totalCases} (${report.passedCases} passed, ${report.failedCasesCount} failed)`,
    `- **Total Latency**: ${report.totalLatencyMs.toFixed(2)} ms (avg ${report.avgLatencyMs.toFixed(3)} ms/case)`,
    '',
    '## Aggregate Metrics',
    '',
    '| Metric | Score | Counts / Notes |',
    '|---|---|---|',
    `| Extraction Precision | ${pct(report.aggregate.extraction.precision)} | TP=${report.aggregate.extraction.tp}, FP=${report.aggregate.extraction.fp} |`,
    `| Extraction Recall | ${pct(report.aggregate.extraction.recall)} | TP=${report.aggregate.extraction.tp}, FN=${report.aggregate.extraction.fn} |`,
    `| Extraction F1 | ${pct(report.aggregate.extraction.f1)} | Harmonic mean of Precision & Recall |`,
    `| Quote Accuracy | ${pct(report.aggregate.quoteAccuracy)} | Verified verbatim/normalized quotes |`,
    `| Contradiction Precision | ${pct(report.aggregate.contradiction.precision)} | TP=${report.aggregate.contradiction.tp}, FP=${report.aggregate.contradiction.fp} |`,
    `| Contradiction Recall | ${pct(report.aggregate.contradiction.recall)} | TP=${report.aggregate.contradiction.tp}, FN=${report.aggregate.contradiction.fn} |`,
    `| Pending-Decision Precision | ${pct(report.aggregate.pending.precision)} | TP=${report.aggregate.pending.tp}, FP=${report.aggregate.pending.fp} |`,
    `| Pending-Decision Recall | ${pct(report.aggregate.pending.recall)} | TP=${report.aggregate.pending.tp}, FN=${report.aggregate.pending.fn} |`,
    `| Missing Coverage | ${pct(report.aggregate.missingCoverage)} | Expected missing templates detected |`,
    `| False Missing Rate | ${pct(report.aggregate.falseMissingRate)} | Forbidden missing violations |`,
    '',
    '## Per-Domain Results',
    '',
    '| Domain | Cases | Passed | Ext P / R / F1 | Quote Acc | Conflict P / R | Pending P / R | False Missing |',
    '|---|---|---|---|---|---|---|---|',
    ...report.perDomain.map(
      (d) =>
        `| ${d.projectType} | ${d.cases} | ${d.passedCases}/${d.cases} | ${pct(d.extraction.precision)} / ${pct(d.extraction.recall)} / ${pct(d.extraction.f1)} | ${pct(d.quoteAccuracy)} | ${pct(d.contradiction.precision)} / ${pct(d.contradiction.recall)} | ${pct(d.pending.precision)} / ${pct(d.pending.recall)} | ${pct(d.falseMissingRate)} |`
    ),
    '',
    '## Failed Cases',
    '',
    report.failedCases.length === 0
      ? '_None (all cases matched ground truth)._'
      : report.failedCases
          .map((f) => `- **${f.id}** (${f.projectType}/${f.category}): ${f.failureReasons.join('; ')}`)
          .join('\n'),
    '',
    '## Known Limitations',
    '',
    ...report.knownLimitations.map((l) => `- ${l}`),
  ];

  return lines.join('\n');
}
