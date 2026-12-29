import { describe, expect, it } from 'vitest';
import { RequirementCollection } from '../../types/analysis.js';
import { computePRF, EvalCase, evaluateSingleCase, safeDivide } from '../metrics.js';

function emptyCollection(): RequirementCollection {
  return {
    confirmed: [],
    unclear: [],
    missing: [],
    contradictions: [],
    pendingDecisions: [],
  };
}

describe('Benchmark Metrics & Edge Cases', () => {
  it('computes precision, recall, and F1 accurately', () => {
    const res = computePRF({ tp: 3, fp: 1, fn: 2 });
    expect(res.precision).toBeCloseTo(0.75, 4);
    expect(res.recall).toBeCloseTo(0.6, 4);
    expect(res.f1).toBeCloseTo((2 * 0.75 * 0.6) / (0.75 + 0.6), 4);
  });

  it('handles zero denominators explicitly for empty prediction and ground-truth sets', () => {
    expect(safeDivide(0, 0, 1)).toBe(1);
    expect(safeDivide(0, 0, 0)).toBe(0);

    // Both empty -> P=1, R=1, F1=1
    const bothEmpty = computePRF({ tp: 0, fp: 0, fn: 0 });
    expect(bothEmpty.precision).toBe(1);
    expect(bothEmpty.recall).toBe(1);
    expect(bothEmpty.f1).toBe(1);

    // Empty predictions when ground truth exists -> P=0, R=0, F1=0
    const emptyPred = computePRF({ tp: 0, fp: 0, fn: 2 });
    expect(emptyPred.precision).toBe(0);
    expect(emptyPred.recall).toBe(0);
    expect(emptyPred.f1).toBe(0);

    // Spurious predictions when ground truth is empty -> P=0, R=0, F1=0
    const emptyTruth = computePRF({ tp: 0, fp: 2, fn: 0 });
    expect(emptyTruth.precision).toBe(0);
    expect(emptyTruth.recall).toBe(0);
    expect(emptyTruth.f1).toBe(0);
  });

  it('penalizes incorrect/unverified evidence quotes', () => {
    const tc: EvalCase = {
      id: 'bad-quote',
      projectType: 'website',
      category: 'detailed',
      prompt: 'Build a bakery website.',
      expectedConfirmed: [{ keyword: 'bakery website' }],
    };
    const pred = emptyCollection();
    pred.confirmed.push({
      id: 'c1',
      title: 'Bakery website',
      description: 'Website for bakery.',
      category: 'deliverable',
      quote: 'Fabricated quote not in prompt',
      verificationStatus: 'INVALID',
      status: 'CONFIRMED',
      verified: false,
    });

    const evalRes = evaluateSingleCase(tc, pred, 1);
    expect(evalRes.quoteTotal).toBe(1);
    expect(evalRes.quoteValid).toBe(0);
    expect(evalRes.passed).toBe(false);
    expect(evalRes.failureReasons.some((r) => r.includes('Unverified confirmed quote'))).toBe(true);
  });

  it('penalizes false inferred requirements (forbiddenInferred)', () => {
    const tc: EvalCase = {
      id: 'false-infer',
      projectType: 'website',
      category: 'non_inference',
      prompt: 'Build a simple 4-page brochure website.',
      expectedConfirmed: [{ keyword: '4-page' }],
      forbiddenInferred: ['payment', 'database'],
    };
    const pred = emptyCollection();
    pred.confirmed.push(
      {
        id: 'c1',
        title: '4-page website',
        description: '4-page brochure website.',
        category: 'deliverable',
        quote: '4-page brochure website',
        verificationStatus: 'VERIFIED',
        status: 'CONFIRMED',
        verified: true,
      },
      {
        id: 'c2',
        title: 'Stripe payment integration',
        description: 'Payment gateway.',
        category: 'functionality',
        quote: 'brochure website',
        verificationStatus: 'VERIFIED',
        status: 'CONFIRMED',
        verified: true,
      }
    );

    const evalRes = evaluateSingleCase(tc, pred, 1);
    expect(evalRes.extraction.tp).toBe(1);
    expect(evalRes.extraction.fp).toBe(1);
    expect(evalRes.passed).toBe(false);
    expect(evalRes.failureReasons.some((r) => r.includes('False inferred confirmed requirement'))).toBe(true);
  });

  it('tracks contradiction and pending-decision precision and recall', () => {
    const tc: EvalCase = {
      id: 'con-pend',
      projectType: 'saas',
      category: 'conflict',
      prompt: '5 pages vs 3 pages. Undecided on SSO.',
      expectedConflictKeys: ['pageCount'],
      expectedPendingKeywords: ['sso'],
    };
    const pred = emptyCollection();
    pred.contradictions.push(
      {
        id: 'k1',
        conflictKey: 'pageCount',
        title: 'Conflicting page count',
        description: '5 vs 3',
        statementA: '5 pages',
        quoteA: '5 pages',
        verificationStatusA: 'VERIFIED',
        statementB: '3 pages',
        quoteB: '3 pages',
        verificationStatusB: 'VERIFIED',
        status: 'CONFLICT',
        suggestedQuestion: 'How many pages?',
      },
      {
        id: 'k2',
        conflictKey: 'spuriousConflict',
        title: 'Spurious',
        description: 'Spurious',
        statementA: 'A',
        quoteA: 'A',
        verificationStatusA: 'INVALID',
        statementB: 'B',
        quoteB: 'B',
        verificationStatusB: 'INVALID',
        status: 'CONFLICT',
        suggestedQuestion: '?',
      }
    );
    pred.pendingDecisions = [
      {
        id: 'p1',
        title: 'SSO requirement',
        question: 'Is SSO needed?',
        quote: 'Undecided on SSO',
        verificationStatus: 'VERIFIED',
        verified: true,
        status: 'PENDING_DECISION',
      },
    ];

    const evalRes = evaluateSingleCase(tc, pred, 1);
    expect(evalRes.contradiction).toEqual({ tp: 1, fp: 1, fn: 0 });
    expect(evalRes.pending).toEqual({ tp: 1, fp: 0, fn: 0 });
    expect(evalRes.passed).toBe(false);
  });
});
