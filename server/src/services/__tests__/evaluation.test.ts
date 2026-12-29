import { describe, expect, it } from 'vitest';
import { formatReportMarkdown, runBenchmark } from '../../evaluation/benchmarkRunner.js';
import { RequirementAnalyzer } from '../RequirementAnalyzer.js';
import { EVALUATION_DATASET } from './evaluationDataset.js';

describe('BriefReady Automated Evaluation Benchmark (48 Cases)', () => {
  it('evaluates precision, recall, F1, quote accuracy, contradictions, pending decisions, coverage, and false missing rate', async () => {
    const report = await runBenchmark(
      EVALUATION_DATASET,
      (prompt, projectType) => RequirementAnalyzer.analyze(prompt, projectType),
      'DETERMINISTIC'
    );

    const { aggregate } = report;
    console.info(
      `[Eval Benchmark ${report.mode}] cases=${report.totalCases} passed=${report.passedCases}/${report.totalCases} ` +
        `avgMs=${report.avgLatencyMs.toFixed(3)} ` +
        `extP=${(aggregate.extraction.precision * 100).toFixed(1)}% extR=${(aggregate.extraction.recall * 100).toFixed(1)}% extF1=${(aggregate.extraction.f1 * 100).toFixed(1)}% ` +
        `quoteAcc=${(aggregate.quoteAccuracy * 100).toFixed(1)}% ` +
        `conflictP=${(aggregate.contradiction.precision * 100).toFixed(1)}% conflictR=${(aggregate.contradiction.recall * 100).toFixed(1)}% ` +
        `pendingP=${(aggregate.pending.precision * 100).toFixed(1)}% pendingR=${(aggregate.pending.recall * 100).toFixed(1)}% ` +
        `missingCov=${(aggregate.missingCoverage * 100).toFixed(1)}% falseMissing=${(aggregate.falseMissingRate * 100).toFixed(1)}%`
    );

    const md = formatReportMarkdown(report);
    expect(md).toContain('Aggregate Metrics');
    expect(md).toContain('Per-Domain Results');

    expect(report.totalCases).toBe(48);
    expect(aggregate.quoteAccuracy).toBe(1);
    expect(aggregate.extraction.precision).toBeGreaterThanOrEqual(0.95);
    expect(aggregate.extraction.recall).toBeGreaterThanOrEqual(0.95);
    expect(aggregate.contradiction.recall).toBe(1);
    expect(aggregate.pending.recall).toBe(1);
    expect(aggregate.falseMissingRate).toBe(0);
    expect(report.avgLatencyMs).toBeLessThan(20);
  });
});
