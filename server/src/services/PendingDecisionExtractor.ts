import crypto from 'node:crypto';
import { PendingDecisionItem } from '../types/analysis.js';
import { inferDecisionKey } from './QuestionGenerator.js';
import { QuoteVerifier } from './QuoteVerifier.js';

function makeId(): string {
  return `pend-${crypto.randomUUID().slice(0, 8)}`;
}

const SENTENCE_SPLIT_RE = /[^.!?\n]+[.!?]?/g;

const UNDECIDED_CUE_RE =
  /\b(haven['’]?t\s+decided|have\s+not\s+decided|not\s+decided|haven['’]?t\s+finali[sz]ed|have\s+not\s+finali[sz]ed|not\s+finali[sz]ed|haven['’]?t\s+chosen|have\s+not\s+chosen|not\s+sure|unsure|yet\s+to\s+decide|still\s+under\s+discussion|to\s+be\s+decided|tbd|want\s+to\s+know\s+if\s+we\s+can)\b/i;

function cleanTopic(raw: string): string {
  return raw
    .trim()
    .replace(/^(?:whether\s+(?:or\s+not\s+)?|if\s+|about\s+|on\s+)/i, '')
    .replace(/^(?:we\s+need\s+|the\s+website\s+needs\s+|the\s+app\s+should\s+|it\s+should\s+|there\s+should\s+be\s+)/i, '')
    .replace(/\s+(?:yet|for\s+now|at\s+this\s+stage|right\s+now)[.!?]*$/i, '')
    .replace(/[.!?]+$/, '')
    .trim();
}

function capitalize(s: string): string {
  if (!s) return s;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function buildPendingTitleAndQuestion(
  topic: string,
  fullSentence: string
): { title: string; question: string; decisionKey?: string } {
  const lower = topic.toLowerCase();

  // Specific high-clarity patterns
  if (/\bsms\b.*\bwhatsapp\b|\bwhatsapp\b.*\bsms\b/i.test(lower)) {
    return {
      title: 'Order notification channel (SMS vs WhatsApp)',
      question: 'Which notification channel should be used for order updates: SMS or WhatsApp?',
      decisionKey: 'notificationChannel',
    };
  }
  if (/\bblog\b/i.test(lower)) {
    return {
      title: 'Blog requirement',
      question: 'Is a blog required for the website?',
      decisionKey: 'blogRequirement',
    };
  }
  if (/\boffline\b|\bwithout\s+an?\s+internet\s+connection\b/i.test(lower)) {
    return {
      title: 'Offline support',
      question: 'Should the app work offline without an internet connection?',
      decisionKey: 'offlineSupport',
    };
  }
  if (/\bsmartwatch(?:es)?\b|\bwearable\b/i.test(lower)) {
    return {
      title: 'Smartwatch integration',
      question: 'Should smartwatch integration be supported now or planned for a future phase?',
      decisionKey: 'smartwatchIntegration',
    };
  }
  if (/\btablet\s+layout\b/i.test(lower)) {
    return {
      title: 'Tablet layout',
      question: 'Is a separate tablet layout required?',
      decisionKey: 'tabletLayout',
    };
  }
  if (/\bbarcode\s+scanning\b/i.test(lower)) {
    return {
      title: 'Barcode scanning (v1)',
      question: 'Should barcode scanning be included in the first version?',
      decisionKey: 'barcodeScanning',
    };
  }
  if (/\bexact\s+event\s+date\b|\bevent\s+date\b/i.test(lower)) {
    return {
      title: 'Exact event date',
      question: 'What is the exact date for the event?',
      decisionKey: 'eventDate',
    };
  }
  if (/\bregistration\s+platform\b/i.test(lower)) {
    return {
      title: 'Registration platform',
      question: 'Which registration platform will be used for online registrations?',
      decisionKey: 'registrationPlatform',
    };
  }

  const cleaned = cleanTopic(topic);
  const shortTitle = capitalize(cleaned.replace(/^(?:the|a|an)\s+/i, '').slice(0, 80));
  const question = /\?$/.test(cleaned)
    ? capitalize(cleaned)
    : `Could you confirm the decision regarding: ${cleaned}?`;
  const decisionKey = inferDecisionKey(shortTitle, question, fullSentence);

  return { title: shortTitle || 'Pending decision', question, decisionKey };
}

function extractDeterministicFromSentence(sentence: string): Array<{
  title: string;
  question: string;
  quote: string;
  decisionKey?: string;
}> {
  const trimmed = sentence.trim();
  if (!trimmed || !UNDECIDED_CUE_RE.test(trimmed)) return [];

  const results: Array<{ title: string; question: string; quote: string; decisionKey?: string }> = [];

  // Pattern 1: "haven't finalized A or B yet" / "haven't decided on A or B" (two separate topics, not "SMS or WhatsApp" choice)
  const compoundMatch = trimmed.match(
    /(?:haven['’]?t|have\s+not|not)\s+(?:finali[sz]ed|decided(?:\s+on)?|chosen)\s+(?:the\s+)?(.+?)\s+or\s+(?:the\s+)?(.+?)(?:\s+yet)?[.!?]*$/i
  );
  if (compoundMatch) {
    const partA = compoundMatch[1].trim();
    const partB = compoundMatch[2].trim();
    const isSingleChannelChoice =
      /\b(sms|whatsapp|email|stripe|paypal)\b/i.test(partA) &&
      /\b(sms|whatsapp|email|stripe|paypal)\b/i.test(partB);

    if (!isSingleChannelChoice && !/\bwhether\b/i.test(partA)) {
      const builtA = buildPendingTitleAndQuestion(partA, trimmed);
      const builtB = buildPendingTitleAndQuestion(partB, trimmed);
      results.push({ ...builtA, quote: trimmed });
      results.push({ ...builtB, quote: trimmed });
      return results;
    }
  }

  // Pattern 2: "haven't decided whether ..." / "not sure if ..." / "want to know if ..."
  const whetherMatch = trimmed.match(
    /(?:haven['’]?t\s+decided|have\s+not\s+decided|not\s+decided|not\s+sure|unsure|yet\s+to\s+decide|want\s+to\s+know)\s+(?:whether|if)\s+(.+?)[.!?]*$/i
  );
  if (whetherMatch) {
    const built = buildPendingTitleAndQuestion(whetherMatch[1], trimmed);
    results.push({ ...built, quote: trimmed });
    return results;
  }

  // Pattern 3: Generic undecided sentence fallback
  const built = buildPendingTitleAndQuestion(trimmed, trimmed);
  results.push({ ...built, quote: trimmed });
  return results;
}

export class PendingDecisionExtractor {
  /**
   * Extracts explicit pending decisions deterministically from the client request
   * and merges them with any AI-extracted pending decisions, verifying every quote.
   */
  static extract(
    originalRequest: string,
    aiPending: Array<{ title: string; question: string; quote: string }> = [],
    preNormalizedOriginal?: string
  ): PendingDecisionItem[] {
    const preNorm = preNormalizedOriginal ?? QuoteVerifier.normalize(originalRequest);
    const items: PendingDecisionItem[] = [];
    const seenKeys = new Set<string>();

    const pushItem = (
      title: string,
      question: string,
      quote: string,
      explicitKey?: string
    ) => {
      const cleanQuote = quote.trim();
      if (!cleanQuote) return;
      const check = QuoteVerifier.verify(originalRequest, cleanQuote, preNorm);
      if (!check.verified) return;

      const decisionKey = explicitKey ?? inferDecisionKey(title, question, cleanQuote);
      const dedupeKey = decisionKey || title.toLowerCase();
      if (seenKeys.has(dedupeKey)) return;
      seenKeys.add(dedupeKey);

      items.push({
        id: makeId(),
        title: title.trim(),
        question: question.trim(),
        quote: cleanQuote,
        startOffset: check.startOffset,
        endOffset: check.endOffset,
        verificationStatus: check.verificationStatus,
        verified: check.verified,
        needsReview: !check.verified,
        decisionKey,
        status: 'PENDING_DECISION',
      });
    };

    // 1. Deterministic extraction first (reliable for compound clauses & exact cues)
    const sentences = originalRequest.match(SENTENCE_SPLIT_RE) ?? [originalRequest];
    for (const sentence of sentences) {
      for (const det of extractDeterministicFromSentence(sentence)) {
        pushItem(det.title, det.question, det.quote, det.decisionKey);
      }
    }

    // 2. Merge AI-extracted pending decisions that weren't already captured
    for (const aiItem of aiPending) {
      const built = buildPendingTitleAndQuestion(aiItem.title, aiItem.quote);
      pushItem(
        aiItem.title || built.title,
        aiItem.question || built.question,
        aiItem.quote,
        built.decisionKey
      );
    }

    return items;
  }

  /**
   * Returns true if a quote/text represents an explicit pending/undecided statement
   * that should NOT be classified as a Confirmed requirement.
   */
  static isUndecidedStatement(text: string): boolean {
    return UNDECIDED_CUE_RE.test(text);
  }
}
