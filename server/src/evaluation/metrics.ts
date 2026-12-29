import { ProjectType, RequirementCollection } from '../types/analysis.js';
import { QuoteVerifier } from '../services/QuoteVerifier.js';

export interface ExpectedRequirementGroundTruth {
  keyword: string;
  expectedQuote?: string;
}

export interface EvalCase {
  id: string;
  projectType: ProjectType;
  category:
    | 'detailed'
    | 'vague'
    | 'conflict'
    | 'pending'
    | 'missing'
    | 'permissions'
    | 'approximate'
    | 'dates'
    | 'exclusions'
    | 'revisions'
    | 'similar_distinct'
    | 'non_inference';
  prompt: string;
  /** Expected confirmed requirements (keyword + optional expected source quote) */
  expectedConfirmed?: ExpectedRequirementGroundTruth[];
  /** Legacy shorthand supported alongside expectedConfirmed */
  expectedConfirmedKeywords?: string[];
  /** Keywords/concepts that MUST NOT be inferred as confirmed requirements */
  forbiddenInferred?: string[];
  /** Expected pending decision keywords */
  expectedPendingKeywords?: string[];
  /** Expected conflict keys (supports single key or multiple) */
  expectedConflictKey?: string;
  expectedConflictKeys?: string[];
  /** Expected unclear reason codes */
  expectedUnclearCodes?: string[];
  /** Missing template keys that MUST be flagged */
  expectedMissingKeys?: string[];
  /** Template keys that MUST NOT be flagged as missing */
  forbiddenMissingKeys?: string[];
}

export interface Counts {
  tp: number;
  fp: number;
  fn: number;
}

export interface PrecisionRecallF1 {
  precision: number;
  recall: number;
  f1: number;
  tp: number;
  fp: number;
  fn: number;
}

export interface CaseEvaluationResult {
  id: string;
  projectType: ProjectType;
  category: EvalCase['category'];
  latencyMs: number;
  extraction: Counts;
  contradiction: Counts;
  pending: Counts;
  quoteTotal: number;
  quoteValid: number;
  missingExpectedTotal: number;
  missingExpectedMatched: number;
  forbiddenMissingTotal: number;
  forbiddenMissingViolations: number;
  passed: boolean;
  failureReasons: string[];
}

export function safeDivide(numerator: number, denominator: number, zeroFallback = 0): number {
  if (denominator <= 0) return zeroFallback;
  return numerator / denominator;
}

export function computePRF(counts: Counts): PrecisionRecallF1 {
  const { tp, fp, fn } = counts;
  let precision: number;
  if (tp + fp === 0) {
    precision = fn === 0 ? 1 : 0;
  } else {
    precision = tp / (tp + fp);
  }

  let recall: number;
  if (tp + fn === 0) {
    recall = fp === 0 ? 1 : 0;
  } else {
    recall = tp / (tp + fn);
  }

  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);

  return { precision, recall, f1, tp, fp, fn };
}

export function evaluateSingleCase(
  tc: EvalCase,
  res: RequirementCollection,
  latencyMs: number
): CaseEvaluationResult {
  const failureReasons: string[] = [];

  // 1. Quote Accuracy (every confirmed & unclear item must verify against prompt)
  let quoteTotal = 0;
  let quoteValid = 0;
  for (const c of res.confirmed) {
    quoteTotal++;
    const check = QuoteVerifier.verify(tc.prompt, c.quote);
    if (c.verified && c.verificationStatus === 'VERIFIED' && check.verified) {
      quoteValid++;
    } else {
      failureReasons.push(`Unverified confirmed quote: "${c.quote}"`);
    }
  }
  for (const u of res.unclear) {
    quoteTotal++;
    const check = QuoteVerifier.verify(tc.prompt, u.quote);
    if (u.verified && u.verificationStatus === 'VERIFIED' && check.verified) {
      quoteValid++;
    } else {
      failureReasons.push(`Unverified unclear quote: "${u.quote}"`);
    }
  }

  // 2. Extraction Precision & Recall
  const expectedConfirmed: ExpectedRequirementGroundTruth[] = [
    ...(tc.expectedConfirmed ?? []),
    ...(tc.expectedConfirmedKeywords ?? []).map((keyword) => ({ keyword })),
  ];

  const confItemsText = res.confirmed.map((c) => ({
    text: `${c.title} ${c.description} ${c.quote}`.toLowerCase(),
    quote: c.quote.toLowerCase(),
    title: c.title,
  }));

  let extTp = 0;
  let extFn = 0;
  let extFp = 0;

  for (const exp of expectedConfirmed) {
    const kw = exp.keyword.toLowerCase();
    const matched = confItemsText.find((item) => {
      const hasKw = item.text.includes(kw);
      if (!hasKw) return false;
      if (exp.expectedQuote) {
        return item.quote.includes(exp.expectedQuote.toLowerCase());
      }
      return true;
    });
    if (matched) {
      extTp++;
    } else {
      extFn++;
      failureReasons.push(`Missed expected confirmed requirement: "${exp.keyword}"`);
    }
  }

  // Forbidden inferred requirements count as false positives
  if (tc.forbiddenInferred && tc.forbiddenInferred.length > 0) {
    for (const forbidden of tc.forbiddenInferred) {
      const fLower = forbidden.toLowerCase();
      if (confItemsText.some((item) => item.text.includes(fLower))) {
        extFp++;
        failureReasons.push(`False inferred confirmed requirement: "${forbidden}"`);
      }
    }
  }

  // If ground truth explicitly expects 0 confirmed items, any confirmed output is FP
  if (tc.expectedConfirmed && tc.expectedConfirmed.length === 0 && res.confirmed.length > 0) {
    extFp += res.confirmed.length;
    failureReasons.push(
      `Expected 0 confirmed items but predicted ${res.confirmed.length}: ${res.confirmed.map((c) => c.title).join(', ')}`
    );
  }

  // 3. Contradiction Precision & Recall
  const expectedConflicts = tc.expectedConflictKeys ?? (tc.expectedConflictKey ? [tc.expectedConflictKey] : []);
  const predictedConflictKeys = res.contradictions.map((c) => c.conflictKey ?? c.title.toLowerCase());
  let conTp = 0;
  let conFn = 0;
  let conFp = 0;

  for (const expKey of expectedConflicts) {
    if (predictedConflictKeys.includes(expKey)) {
      conTp++;
    } else {
      conFn++;
      failureReasons.push(`Missed expected contradiction: "${expKey}"`);
    }
  }
  for (const predKey of predictedConflictKeys) {
    if (!expectedConflicts.includes(predKey)) {
      conFp++;
      failureReasons.push(`Unexpected contradiction flagged: "${predKey}"`);
    }
  }

  // 4. Pending-Decision Precision & Recall
  const expectedPending = tc.expectedPendingKeywords ?? [];
  const predictedPending = (res.pendingDecisions ?? []).map((p) =>
    `${p.title} ${p.question} ${p.quote}`.toLowerCase()
  );

  let pendTp = 0;
  let pendFn = 0;
  let pendFp = 0;

  for (const kw of expectedPending) {
    if (predictedPending.some((txt) => txt.includes(kw.toLowerCase()))) {
      pendTp++;
    } else {
      pendFn++;
      failureReasons.push(`Missed expected pending decision: "${kw}"`);
    }
  }

  // Check if predicted pending items match at least one expected keyword (when expectedPending is defined)
  if (tc.expectedPendingKeywords !== undefined) {
    for (let idx = 0; idx < predictedPending.length; idx++) {
      const txt = predictedPending[idx];
      const matchesAny = expectedPending.some((kw) => txt.includes(kw.toLowerCase()));
      if (!matchesAny) {
        pendFp++;
        failureReasons.push(
          `False positive pending decision: "${res.pendingDecisions?.[idx]?.title}"`
        );
      }
    }
  }

  // 5. Missing Coverage & False Missing Rate
  const missingKeys = new Set(res.missing.map((m) => m.templateKey).filter(Boolean));
  let missingExpectedTotal = 0;
  let missingExpectedMatched = 0;
  for (const reqKey of tc.expectedMissingKeys ?? []) {
    missingExpectedTotal++;
    if (missingKeys.has(reqKey)) {
      missingExpectedMatched++;
    } else {
      failureReasons.push(`Missed expected missing key: "${reqKey}"`);
    }
  }

  let forbiddenMissingTotal = 0;
  let forbiddenMissingViolations = 0;
  for (const fk of tc.forbiddenMissingKeys ?? []) {
    forbiddenMissingTotal++;
    if (missingKeys.has(fk)) {
      forbiddenMissingViolations++;
      failureReasons.push(`False missing violation: "${fk}"`);
    }
  }

  // 6. Expected unclear codes check (if specified)
  if (tc.expectedUnclearCodes) {
    const actualCodes = new Set(res.unclear.map((u) => u.reasonCode));
    for (const code of tc.expectedUnclearCodes) {
      if (!actualCodes.has(code as typeof res.unclear[number]['reasonCode'])) {
        failureReasons.push(`Missed expected unclear code: "${code}"`);
      }
    }
  }

  return {
    id: tc.id,
    projectType: tc.projectType,
    category: tc.category,
    latencyMs,
    extraction: { tp: extTp, fp: extFp, fn: extFn },
    contradiction: { tp: conTp, fp: conFp, fn: conFn },
    pending: { tp: pendTp, fp: pendFp, fn: pendFn },
    quoteTotal,
    quoteValid,
    missingExpectedTotal,
    missingExpectedMatched,
    forbiddenMissingTotal,
    forbiddenMissingViolations,
    passed: failureReasons.length === 0,
    failureReasons,
  };
}
