import crypto from 'node:crypto';
import {
  ConfirmedRequirement,
  ContradictionItem,
  PendingDecisionItem,
  UnclearRequirement,
} from '../types/analysis.js';
import { PendingDecisionExtractor } from './PendingDecisionExtractor.js';
import { QuoteVerifier } from './QuoteVerifier.js';

function makeId(): string {
  return `conf-${crypto.randomUUID().slice(0, 8)}`;
}

interface AtomicClause {
  id: string;
  title: string;
  description: string;
  category: ConfirmedRequirement['category'];
  quote: string;
  polarity: 'positive' | 'negative' | 'neutral';
  subjectTokens: string[];
  templateKey?: string;
}

const SENTENCE_SPLIT_RE = /[^.!?\n]+[.!?]?/g;

function extractSubjectTokens(text: string): string[] {
  const stop = new Set([
    'the', 'a', 'an', 'and', 'or', 'to', 'be', 'able', 'should', 'must', 'can',
    'cannot', 'not', 'only', 'have', 'permission', 'allowed', 'for', 'of', 'in', 'with',
  ]);
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s₹$€£]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !stop.has(w));
}

function isClauseCovered(
  clause: AtomicClause,
  confirmed: ConfirmedRequirement[],
  unclear: UnclearRequirement[],
  pendingDecisions: PendingDecisionItem[],
  contradictions: ContradictionItem[]
): boolean {
  // Check if already represented in contradictions (e.g. conflicting permissions)
  if (contradictions.length > 0) {
    const conflictText = contradictions
      .map((c) => `${c.title} ${c.description} ${c.statementA} ${c.statementB} ${c.quoteA} ${c.quoteB}`)
      .join(' ')
      .toLowerCase();
    const hits = clause.subjectTokens.filter((t) => conflictText.includes(t));
    if (hits.length >= Math.min(2, clause.subjectTokens.length)) {
      return true;
    }
  }

  // Check pending decisions
  for (const pd of pendingDecisions) {
    const text = `${pd.title} ${pd.question} ${pd.quote}`.toLowerCase();
    const hits = clause.subjectTokens.filter((t) => text.includes(t));
    if (hits.length >= Math.min(2, clause.subjectTokens.length)) {
      return true;
    }
  }

  // Polarity-aware check against confirmed items:
  // "Staff can update stock" MUST NOT satisfy "Staff cannot delete products"
  for (const conf of confirmed) {
    const confText = `${conf.title} ${conf.description} ${conf.quote}`.toLowerCase();
    const confNegative = /\b(cannot|can't|can not|must not|should not|not be able|prohibit|restrict|disallow|only\s+admin)/i.test(
      confText
    );
    if (clause.polarity === 'negative' && !confNegative) continue;
    if (clause.polarity === 'positive' && confNegative) continue;

    const hits = clause.subjectTokens.filter((t) => confText.includes(t));
    const threshold = clause.subjectTokens.length <= 2 ? clause.subjectTokens.length : Math.ceil(clause.subjectTokens.length * 0.65);
    if (hits.length >= Math.max(1, threshold)) {
      return true;
    }
  }

  // Also check unclear for non-polarity items (e.g., vague descriptions)
  if (clause.polarity === 'neutral') {
    for (const uncl of unclear) {
      const unclText = `${uncl.title} ${uncl.reason} ${uncl.quote}`.toLowerCase();
      const hits = clause.subjectTokens.filter((t) => unclText.includes(t));
      if (hits.length >= Math.min(2, clause.subjectTokens.length)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Extracts critical atomic requirements (especially role permissions/restrictions,
 * budgets, explicit dates, approximate quantities, and client-provided assets)
 * and verifies that none were silently dropped by the AI extraction pass.
 */
export class RequirementCoverageVerifier {
  static extractAtomicClauses(originalRequest: string): AtomicClause[] {
    const clauses: AtomicClause[] = [];
    const sentences = originalRequest.match(SENTENCE_SPLIT_RE) ?? [originalRequest];

    for (const rawSentence of sentences) {
      const sentence = rawSentence.trim();
      if (!sentence) continue;
      // Skip explicitly undecided sentences (handled by PendingDecisionExtractor)
      if (PendingDecisionExtractor.isUndecidedStatement(sentence)) continue;

      // 1. Role permissions and restrictions:
      // e.g. "Staff should be able to update stock but should not be able to delete products or manage employee accounts."
      const rolePermMatch = sentence.match(
        /\b(staff|employees?|administrators?|admins?|users?|customers?|managers?)\s+(?:should\s+be\s+able\s+to|can|must)\s+([^.!?\n]+?)(?:\s*,?\s+but\s+(?:(?:staff|employees?|administrators?|admins?|users?|customers?|managers?)\s+)?(?:should\s+not\s+be\s+able\s+to|cannot|must\s+not)\s+([^.!?\n]+))?[.!?]*$/i
      );
      if (rolePermMatch) {
        const role = rolePermMatch[1].trim();
        const allowPart = rolePermMatch[2].trim();
        const denyPart = rolePermMatch[3]?.trim();

        const allowActions = allowPart
          .split(/\s*,\s*|\s+and\s+/i)
          .map((s) => s.trim())
          .filter(Boolean);
        for (const action of allowActions) {
          clauses.push({
            id: `cov-allow-${clauses.length}`,
            title: `${role} can ${action}`,
            description: `${role} should be able to ${action}.`,
            category: 'functionality',
            quote: action,
            polarity: 'positive',
            subjectTokens: extractSubjectTokens(`${role} ${action}`),
            templateKey: 'auth_roles',
          });
        }

        if (denyPart) {
          const denyActions = denyPart
            .split(/\s*,\s*|\s+or\s+/i)
            .map((s) => s.trim())
            .filter(Boolean);
          for (const action of denyActions) {
            clauses.push({
              id: `cov-deny-${clauses.length}`,
              title: `${role} cannot ${action}`,
              description: `${role} must not be able to ${action}.`,
              category: 'functionality',
              quote: action,
              polarity: 'negative',
              subjectTokens: extractSubjectTokens(`${role} ${action}`),
              templateKey: 'auth_roles',
            });
          }
        }
      }

      // Standalone negative restriction: "Staff cannot X" / "only administrator should have permission to X"
      if (!rolePermMatch) {
        const negMatch = sentence.match(
          /\b(staff|employees?|users?|customers?)\s+(?:cannot|can['’]?t|must\s+not|should\s+not\s+(?:be\s+able\s+to)?)\s+([^.!?\n]+)/i
        );
        if (negMatch) {
          const role = negMatch[1].trim();
          const action = negMatch[2].replace(/[.!?]+$/, '').trim();
          clauses.push({
            id: `cov-neg-${clauses.length}`,
            title: `${role} cannot ${action}`,
            description: `${role} must not ${action}.`,
            category: 'functionality',
            quote: negMatch[0].replace(/[.!?]+$/, '').trim(),
            polarity: 'negative',
            subjectTokens: extractSubjectTokens(`${role} ${action}`),
            templateKey: 'auth_roles',
          });
        }
      }

      // 2. Approximate quantities (e.g. "around 150 participants", "about 50 users")
      const approxMatch = sentence.match(
        /\b(?:around|about|approximately|roughly)\s+(\d[\d,]*)\s+([a-zA-Z]+(?:\s+[a-zA-Z]+)?)/i
      );
      if (approxMatch) {
        const fullApprox = approxMatch[0].trim();
        clauses.push({
          id: `cov-approx-${clauses.length}`,
          title: `Approximately ${approxMatch[1]} ${approxMatch[2]} (estimate)`,
          description: `Expected ${approxMatch[2]}: approximately ${approxMatch[1]} (not an exact confirmed count).`,
          category: 'other',
          quote: fullApprox,
          polarity: 'neutral',
          subjectTokens: extractSubjectTokens(`${approxMatch[1]} ${approxMatch[2]}`),
        });
      }

      // 3. Explicit budget
      const budgetMatch = sentence.match(
        /(?:budget\s+(?:is|of)\s+)?([\$£€₹]\s?\d[\d,]*(?:\s?-\s?[\$£€₹]?\s?\d[\d,]*)?|\d[\d,]+\s?(?:usd|eur|gbp|inr))/i
      );
      if (budgetMatch) {
        clauses.push({
          id: `cov-budget-${clauses.length}`,
          title: `Budget: ${budgetMatch[1].trim()}`,
          description: `Client stated a budget of ${budgetMatch[1].trim()}.`,
          category: 'budget',
          quote: budgetMatch[0].trim(),
          polarity: 'neutral',
          subjectTokens: extractSubjectTokens(budgetMatch[1]),
          templateKey: 'budget',
        });
      }

      // 4. Explicit calendar date (e.g. "20 February 2027", "before 10 March 2027")
      const dateMatch = sentence.match(
        /\b(\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4})\b/i
      );
      if (dateMatch) {
        clauses.push({
          id: `cov-date-${clauses.length}`,
          title: `Deadline: ${dateMatch[1]}`,
          description: `Target date specified: ${dateMatch[1]}.`,
          category: 'timeline',
          quote: dateMatch[0].trim(),
          polarity: 'neutral',
          subjectTokens: extractSubjectTokens(dateMatch[1]),
          templateKey: 'deadline',
        });
      }
    }

    return clauses;
  }

  static verifyAndRecover(
    originalRequest: string,
    confirmed: ConfirmedRequirement[],
    unclear: UnclearRequirement[],
    pendingDecisions: PendingDecisionItem[],
    contradictions: ContradictionItem[],
    preNormalizedOriginal?: string
  ): {
    confirmed: ConfirmedRequirement[];
    recoveredCount: number;
    totalAtomicClauses: number;
    coverageScore: number;
  } {
    const preNorm = preNormalizedOriginal ?? QuoteVerifier.normalize(originalRequest);

    // Filter out any confirmed item that is actually an explicitly undecided statement
    const cleanedConfirmed = confirmed.filter(
      (c) => !PendingDecisionExtractor.isUndecidedStatement(c.quote)
    );

    const atomicClauses = this.extractAtomicClauses(originalRequest);
    let recoveredCount = 0;

    for (const clause of atomicClauses) {
      const covered = isClauseCovered(
        clause,
        cleanedConfirmed,
        unclear,
        pendingDecisions,
        contradictions
      );
      if (!covered) {
        const check = QuoteVerifier.verify(originalRequest, clause.quote, preNorm);
        if (check.verified) {
          cleanedConfirmed.push({
            id: makeId(),
            title: clause.title,
            description: clause.description,
            category: clause.category,
            quote: clause.quote,
            startOffset: check.startOffset,
            endOffset: check.endOffset,
            verificationStatus: check.verificationStatus,
            status: 'CONFIRMED',
            verified: true,
            needsReview: false,
            templateKey: clause.templateKey,
          });
          recoveredCount++;
        }
      }
    }

    const totalAtomicClauses = atomicClauses.length;
    const coverageScore =
      totalAtomicClauses === 0
        ? 1
        : Math.min(1, cleanedConfirmed.length / Math.max(1, totalAtomicClauses));

    return {
      confirmed: cleanedConfirmed,
      recoveredCount,
      totalAtomicClauses,
      coverageScore,
    };
  }
}
