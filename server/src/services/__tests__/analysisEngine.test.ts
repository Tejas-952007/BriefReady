import { afterEach, describe, expect, it, vi } from 'vitest';
import { BriefCompiler } from '../BriefCompiler.js';
import { ChecklistService } from '../ChecklistService.js';
import { GeminiService } from '../geminiService.js';
import { QuestionGenerator } from '../QuestionGenerator.js';
import { RequirementAnalyzer } from '../RequirementAnalyzer.js';

describe('BriefReady Analysis Engine — Required 10 Scenarios', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Test 1: Requirement coverage preserves all permissions and negative restrictions even if AI drops them', async () => {
    const request =
      'I need an inventory system. Staff should be able to update stock but should not be able to delete products or manage employee accounts.';

    // Mock Gemini dropping the negative restrictions
    vi.spyOn(GeminiService, 'extractRequirements').mockResolvedValue({
      confirmed: [
        {
          title: 'Inventory system',
          description: 'Web-based inventory system.',
          category: 'deliverable',
          quote: 'inventory system',
        },
        {
          title: 'Staff stock updates',
          description: 'Staff can update stock.',
          category: 'functionality',
          quote: 'Staff should be able to update stock',
        },
      ],
      unclear: [],
      missing: [],
      contradictions: [],
      pendingDecisions: [],
    });

    const result = await RequirementAnalyzer.analyzeWithAI(request, 'software');
    const titlesAndDescs = result.confirmed.map((c) => `${c.title} ${c.description}`.toLowerCase());

    expect(titlesAndDescs.some((t) => t.includes('update stock'))).toBe(true);
    expect(titlesAndDescs.some((t) => t.includes('cannot delete products') || t.includes('not be able to delete products'))).toBe(true);
    expect(titlesAndDescs.some((t) => t.includes('cannot manage employee accounts') || t.includes('not be able to manage employee accounts'))).toBe(true);
  });

  it('Test 2: Pending decisions captures explicit undecided statements and splits compound ones', () => {
    const storeReq =
      "I need an online store. I haven't decided whether order updates should use SMS or WhatsApp.";
    const storeRes = RequirementAnalyzer.analyze(storeReq, 'ecommerce');
    expect(storeRes.pendingDecisions?.length).toBeGreaterThanOrEqual(1);
    expect(storeRes.pendingDecisions?.some((p) => /sms|whatsapp/i.test(`${p.title} ${p.question}`))).toBe(true);

    const workshopReq =
      "We are organizing a college workshop. We haven't finalized the exact event date or the registration platform yet.";
    const workshopRes = RequirementAnalyzer.analyze(workshopReq, 'general');
    expect(workshopRes.pendingDecisions?.length).toBe(2);
    expect(workshopRes.pendingDecisions?.some((p) => /event date/i.test(p.title))).toBe(true);
    expect(workshopRes.pendingDecisions?.some((p) => /registration platform/i.test(p.title))).toBe(true);
  });

  it('Test 3: Unclear requirement flags vague visual direction without inventing details', () => {
    const req = 'Build a modern, professional website.';
    const res = RequirementAnalyzer.analyze(req, 'website');
    expect(res.unclear.some((u) => u.reasonCode === 'VAGUE_QUALITY')).toBe(true);
    expect(res.confirmed.some((c) => /dark mode|tailwind|animations/i.test(c.title))).toBe(false);
  });

  it('Test 4: Missing requirement raises relevant unspecified e-commerce decisions without pretending they were requested', () => {
    const req = 'I need an online store with products, cart and checkout.';
    const res = RequirementAnalyzer.analyze(req, 'ecommerce');
    const missingKeys = res.missing.map((m) => m.templateKey);
    expect(missingKeys).toContain('budget');
    expect(missingKeys).toContain('shipping_tax');
    expect(res.missing.every((m) => m.quote === 'Not mentioned in the original request.')).toBe(true);
  });

  it('Test 5: Contradiction preserves conflicting permissions and timeline preference vs deadline', () => {
    const permReq =
      'I need an inventory system. Staff should be able to delete products. However, only the administrator should have permission to delete products.';
    const permRes = RequirementAnalyzer.analyze(permReq, 'software');
    expect(permRes.contradictions.length).toBeGreaterThanOrEqual(1);
    expect(permRes.contradictions[0].conflictKey).toBe('permission_delete');
    expect(permRes.contradictions[0].verificationStatusA).toBe('VERIFIED');
    expect(permRes.contradictions[0].verificationStatusB).toBe('VERIFIED');

    const timeReq =
      'It should be ready within 30 days, but I would prefer delivery within 20 days if possible.';
    const timeRes = RequirementAnalyzer.analyze(timeReq, 'software');
    expect(timeRes.contradictions.some((c) => c.conflictKey === 'timeline')).toBe(true);
  });

  it('Test 6: Approximate quantities are preserved as approximate estimates', () => {
    const req = 'We expect around 150 participants for the workshop.';
    const res = RequirementAnalyzer.analyze(req, 'general');
    const approx = res.confirmed.find((c) => /150/.test(c.title));
    expect(approx).toBeDefined();
    expect(approx?.title.toLowerCase()).toContain('approximately 150');
    expect(approx?.title.toLowerCase()).not.toContain('confirmed participants');
  });

  it('Test 7: Unsupported quote from mocked AI fails verification and is flagged needsReview', async () => {
    const req = 'I need a simple 3-page portfolio website.';
    vi.spyOn(GeminiService, 'extractRequirements').mockResolvedValue({
      confirmed: [
        {
          title: 'Stripe Integration',
          description: 'Accept payments via Stripe.',
          category: 'functionality',
          quote: 'integrate Stripe payments at checkout',
        },
      ],
      unclear: [],
      missing: [],
      contradictions: [],
      pendingDecisions: [],
    });

    const res = await RequirementAnalyzer.analyzeWithAI(req, 'website');
    const fabricated = res.confirmed.find((c) => c.title === 'Stripe Integration');
    expect(fabricated).toBeDefined();
    expect(fabricated?.verified).toBe(false);
    expect(fabricated?.verificationStatus).toBe('INVALID');
    expect(fabricated?.needsReview).toBe(true);
  });

  it('Test 8: UI/UX-only redesign does not generate hosting, domain, or backend missing items', () => {
    const req =
      'I need a UI/UX redesign for my existing food delivery application. Please create wireframes and high-fidelity designs in Figma.';
    const res = RequirementAnalyzer.analyze(req, 'uiux');
    const missingKeys = res.missing.map((m) => m.templateKey);
    expect(missingKeys).not.toContain('domainHosting');
    expect(missingKeys).not.toContain('backend_api');
  });

  it('Test 9: Full report consistency across BriefCompiler, ChecklistService, and QuestionGenerator', () => {
    const req =
      "I want to build a mobile application called FitTrack. Please complete it by 20 February 2027. Budget is ₹2,00,000. I haven't decided whether the app should work without an internet connection.";
    const analysis = RequirementAnalyzer.analyze(req, 'mobile');
    const brief = BriefCompiler.compile(analysis, 'mobile', undefined, req);
    const checklist = ChecklistService.generate(analysis);
    const questions = QuestionGenerator.generate(analysis);

    expect(brief.clientName).toBe('FitTrack');
    const timelineSec = brief.sections.find((s) => s.key === 'timeline');
    expect(timelineSec?.content).toContain('20 February 2027');
    expect(timelineSec?.content).not.toContain('Exact calendar launch date: To be confirmed');

    const pendingSec = brief.sections.find((s) => s.key === 'pending');
    expect(pendingSec?.content).toContain('Offline support');

    expect(checklist.some((i) => i.status === 'PENDING' && /offline support/i.test(i.title))).toBe(true);
    expect(questions.some((q) => /offline/i.test(q.text))).toBe(true);
  });
});
