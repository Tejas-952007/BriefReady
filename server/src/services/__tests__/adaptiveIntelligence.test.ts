import { describe, expect, it } from 'vitest';
import { BriefCompiler } from '../BriefCompiler.js';
import { ChecklistService } from '../ChecklistService.js';
import { QuestionGenerator } from '../QuestionGenerator.js';
import { RequirementAnalyzer } from '../RequirementAnalyzer.js';

describe('Round 3 — Adaptive Project Intelligence (SaaS & Branding)', () => {
  it('detects SaaS-specific requirements and avoids false missing items when semantically covered', () => {
    const prompt =
      'We are building a multi-tenant SaaS workspace platform with RBAC roles (Owner, Admin, Member), SAML SSO, Stripe billing for monthly and annual subscription tiers, and audit logs. Around 200 organizations expected. Budget is $15,000 by 10 October 2027.';
    const reqs = RequirementAnalyzer.analyze(prompt, 'saas');

    const missingKeys = new Set(reqs.missing.map((m) => m.templateKey));
    expect(missingKeys.has('budget')).toBe(false);
    expect(missingKeys.has('deadline')).toBe(false);
    expect(missingKeys.has('multiTenancy')).toBe(false);
    expect(missingKeys.has('authSso')).toBe(false);
    expect(missingKeys.has('subscriptionPlans')).toBe(false);
    expect(missingKeys.has('paymentMethod')).toBe(false);

    // Approximate quantity preserved
    expect(reqs.confirmed.some((c) => /approximately 200/i.test(c.title))).toBe(true);

    const brief = BriefCompiler.compile(reqs, 'saas', undefined, prompt);
    expect(brief.sections.length).toBeGreaterThanOrEqual(7);
    const checklist = ChecklistService.generate(reqs);
    expect(checklist.length).toBeGreaterThan(0);
    const questions = QuestionGenerator.generate(reqs);
    expect(questions.length).toBeLessThanOrEqual(7);
  });

  it('excludes irrelevant technical infrastructure items on pure Branding projects', () => {
    const prompt =
      'We need a brand identity refresh for our boutique bakery targeting local families. Please include primary and secondary logos, colour palette, and typography.';
    const reqs = RequirementAnalyzer.analyze(prompt, 'branding');

    const missingKeys = new Set(reqs.missing.map((m) => m.templateKey));
    expect(missingKeys.has('domainHosting')).toBe(false);
    expect(missingKeys.has('backend_api')).toBe(false);
    expect(missingKeys.has('tech_stack')).toBe(false);
    expect(missingKeys.has('backups_audit')).toBe(false);

    // Branding-relevant missing items should be surfaced
    expect(missingKeys.has('finalSourceFiles')).toBe(true);
    expect(missingKeys.has('usageRights')).toBe(true);

    const brief = BriefCompiler.compile(reqs, 'branding', undefined, prompt);
    const techSec = brief.sections.find((s) => s.key === 'technical');
    expect(techSec?.content).toContain('Not applicable unless implementation/hosting is added to scope.');
  });

  it('detects SaaS and Branding contradictions and deduplicates pending decisions', () => {
    const saasConflict = RequirementAnalyzer.analyze(
      'The SaaS platform must be completely free forever, while charging a monthly fee for paid tiers. We are not sure if we need Slack webhooks or not sure if we need Slack webhooks.',
      'saas'
    );
    expect(saasConflict.contradictions.some((c) => c.conflictKey === 'pricing_model')).toBe(true);
    const webhookPending = (saasConflict.pendingDecisions ?? []).filter((p) =>
      /webhook/i.test(`${p.title} ${p.question}`)
    );
    expect(webhookPending.length).toBeLessThanOrEqual(1);

    const brandingConflict = RequirementAnalyzer.analyze(
      'Keep our existing logo untouched, and design a new logo from scratch.',
      'branding'
    );
    expect(brandingConflict.contradictions.some((c) => c.conflictKey === 'logo_scope')).toBe(true);
  });
});
