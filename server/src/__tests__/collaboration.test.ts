import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { AnalysisModel } from '../models/Analysis.js';
import { BriefCompiler } from '../services/BriefCompiler.js';
import { ChecklistService } from '../services/ChecklistService.js';
import { QuestionGenerator } from '../services/QuestionGenerator.js';
import { RequirementAnalyzer } from '../services/RequirementAnalyzer.js';
import { GeminiService } from '../services/geminiService.js';

const app = createApp();
const TEST_DB_URI = 'mongodb://127.0.0.1:27017/briefready_collab_test';

async function seedAnalysisDirectly() {
  const originalRequest =
    'I need a 5-page website for my bakery: Home, Menu, About, Contact and Gallery. Make it modern and finish next month.';
  const requirements = RequirementAnalyzer.analyze(originalRequest, 'website');
  const brief = BriefCompiler.compile(requirements, 'website', undefined, originalRequest);
  const checklist = ChecklistService.generate(requirements);
  const questions = QuestionGenerator.generate(requirements);

  return AnalysisModel.create({
    originalRequest,
    projectType: 'website',
    status: 'completed',
    requirements,
    brief,
    checklist,
    questions,
  });
}

describe('Round 3 — Client Collaboration Workflow (Gemini-Independent)', () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db?.dropDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.db?.dropDatabase();
    await mongoose.disconnect();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('supports share link creation, safe public review, client response, and idempotent owner acceptance without Gemini', async () => {
    // Ensure Gemini is completely disabled/unconfigured during collaboration
    vi.spyOn(GeminiService, 'isConfigured').mockReturnValue(false);
    const geminiSpy = vi.spyOn(GeminiService, 'extractRequirements');

    const doc = await seedAnalysisDirectly();
    const id = String(doc._id);

    // 1. Create share link
    const shareRes = await request(app).post(`/api/analyses/${id}/share`).send({});
    expect(shareRes.status).toBe(200);
    const token = shareRes.body.shareToken as string;
    expect(token).toBeTruthy();

    // 2. Fetch public review & verify safe public access (no internal id or originalRequest)
    const pubRes = await request(app).get(`/api/analyses/share/${token}`);
    expect(pubRes.status).toBe(200);
    expect(pubRes.body.id).toBeUndefined();
    expect(pubRes.body._id).toBeUndefined();
    expect(pubRes.body.originalRequest).toBeUndefined();
    expect(pubRes.body.brief.title).toBeTruthy();
    expect(pubRes.body.questions.length).toBeGreaterThan(0);

    const targetQuestion = pubRes.body.questions.find((q: { text: string }) =>
      /budget/i.test(q.text)
    ) ?? pubRes.body.questions[0];

    // 3. Repeated submissions for same question update pending response cleanly
    const sub1 = await request(app)
      .post(`/api/analyses/share/${token}/respond`)
      .send({
        responderName: 'Sarah (Bakery Owner)',
        answers: [{ questionId: targetQuestion.id, answer: '$2,000' }],
      });
    expect(sub1.status).toBe(201);
    expect(sub1.body.clientResponses).toHaveLength(1);

    const sub2 = await request(app)
      .post(`/api/analyses/share/${token}/respond`)
      .send({
        responderName: 'Sarah (Bakery Owner)',
        answers: [{ questionId: targetQuestion.id, answer: '$2,500 total budget' }],
      });
    expect(sub2.status).toBe(201);
    expect(sub2.body.clientResponses).toHaveLength(1);
    expect(sub2.body.clientResponses[0].answer).toBe('$2,500 total budget');

    const responseId = sub2.body.clientResponses[0].id;

    // 4. Owner requests clarification -> client sees status -> client resubmits -> owner accepts
    const clarRes = await request(app)
      .post(`/api/analyses/${id}/responses/${responseId}/clarify`)
      .send({ note: 'Does this include domain and hosting?' });
    expect(clarRes.status).toBe(200);
    expect(clarRes.body.clientResponses[0].status).toBe('CLARIFICATION_REQUESTED');

    const pubAfterClar = await request(app).get(`/api/analyses/share/${token}`);
    expect(pubAfterClar.body.clientResponses[0].status).toBe('CLARIFICATION_REQUESTED');
    expect(pubAfterClar.body.clientResponses[0].clarificationNote).toBe(
      'Does this include domain and hosting?'
    );

    const sub3 = await request(app)
      .post(`/api/analyses/share/${token}/respond`)
      .send({
        responderName: 'Sarah (Bakery Owner)',
        answers: [{ questionId: targetQuestion.id, answer: '$2,500 total budget (excluding hosting)' }],
      });
    expect(sub3.status).toBe(201);
    expect(sub3.body.clientResponses[0].status).toBe('PENDING_REVIEW');

    // 5. Owner accepts response (must preserve originalRequest, mark [Client-provided], update checklist, and log history)
    const acc1 = await request(app).post(`/api/analyses/${id}/responses/${responseId}/accept`);
    expect(acc1.status).toBe(200);
    expect(acc1.body.originalRequest).toBe(doc.originalRequest);
    expect(acc1.body.clientResponses[0].status).toBe('ACCEPTED');
    expect(
      acc1.body.brief.sections.some((s: { content: string }) =>
        s.content.includes('$2,500 total budget (excluding hosting) [Client-provided]')
      )
    ).toBe(true);
    expect(
      acc1.body.checklist.some(
        (c: { status: string; description: string }) =>
          c.status === 'CONFIRMED' && c.description.includes('[Client-provided]')
      )
    ).toBe(true);
    const historyLenAfterAccept = acc1.body.changeHistory.length;

    // 6. Repeated acceptance is idempotent (no duplicate brief edits or history entries)
    const acc2 = await request(app).post(`/api/analyses/${id}/responses/${responseId}/accept`);
    expect(acc2.status).toBe(200);
    expect(acc2.body.changeHistory).toHaveLength(historyLenAfterAccept);

    expect(geminiSpy).not.toHaveBeenCalled();
  });

  it('rejects invalid, expired, and revoked share links with 404 / 410', async () => {
    const invalidRes = await request(app).get('/api/analyses/share/nonexistent-token-123');
    expect(invalidRes.status).toBe(404);

    const doc = await seedAnalysisDirectly();
    const id = String(doc._id);
    const shareRes = await request(app).post(`/api/analyses/${id}/share`).send({});
    const token = shareRes.body.shareToken as string;

    // Force expiration
    await AnalysisModel.updateOne(
      { _id: doc._id },
      { $set: { shareExpiresAt: new Date(Date.now() - 60_000) } }
    );
    const expiredRes = await request(app).get(`/api/analyses/share/${token}`);
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.body.error.code).toBe('SHARE_EXPIRED');

    // Re-enable then revoke
    await request(app).post(`/api/analyses/${id}/share`).send({ regenerate: true });
    const latest = await AnalysisModel.findById(id);
    const newToken = latest!.shareToken!;

    await request(app).delete(`/api/analyses/${id}/share`);
    const revokedGet = await request(app).get(`/api/analyses/share/${newToken}`);
    expect(revokedGet.status).toBe(410);
    expect(revokedGet.body.error.code).toBe('SHARE_REVOKED');

    const revokedPost = await request(app)
      .post(`/api/analyses/share/${newToken}/respond`)
      .send({
        responderName: 'Client',
        answers: [{ questionId: latest!.questions[0].id, answer: 'Test' }],
      });
    expect(revokedPost.status).toBe(410);
  });

  it('exposes Declined status to client, allows revised answer back to PENDING_REVIEW without duplicates, and lets owner review it', async () => {
    vi.spyOn(GeminiService, 'isConfigured').mockReturnValue(false);
    const doc = await seedAnalysisDirectly();
    const analysisId = String(doc._id);
    const targetQ = doc.questions[0];

    const shareRes = await request(app).post(`/api/analyses/${analysisId}/share`).send({});
    expect(shareRes.status).toBe(200);
    const token = shareRes.body.shareToken as string;

    // 1. Client submits initial answer
    const initialSubmit = await request(app)
      .post(`/api/analyses/share/${token}/respond`)
      .send({
        responderName: 'Client',
        answers: [{ questionId: targetQ.id, answer: 'Maybe around $500' }],
      });
    expect(initialSubmit.status).toBe(201);
    const firstRespId = initialSubmit.body.clientResponses[0].id as string;

    // 2. Owner declines it
    const rejectRes = await request(app)
      .post(`/api/analyses/${analysisId}/responses/${firstRespId}/reject`)
      .send({});
    expect(rejectRes.status).toBe(200);
    expect(rejectRes.body.clientResponses[0].status).toBe('REJECTED');

    // 3. Client public review still shows the question, REJECTED status, and previous answer
    const publicAfterReject = await request(app).get(`/api/analyses/share/${token}`);
    expect(publicAfterReject.status).toBe(200);
    const qPublic = publicAfterReject.body.questions.find((q: { id: string }) => q.id === targetQ.id);
    expect(qPublic.answered).toBe(false);
    expect(publicAfterReject.body.clientResponses).toHaveLength(1);
    expect(publicAfterReject.body.clientResponses[0]).toMatchObject({
      id: firstRespId,
      questionId: targetQ.id,
      answer: 'Maybe around $500',
      status: 'REJECTED',
    });

    // 4. Client submits a revised answer -> updates existing response to PENDING_REVIEW (no duplicate)
    const revisedSubmit = await request(app)
      .post(`/api/analyses/share/${token}/respond`)
      .send({
        responderName: 'Client',
        answers: [{ questionId: targetQ.id, answer: 'Confirmed budget is $2,500' }],
      });
    expect(revisedSubmit.status).toBe(201);
    expect(revisedSubmit.body.clientResponses).toHaveLength(1);
    expect(revisedSubmit.body.clientResponses[0]).toMatchObject({
      id: firstRespId,
      questionId: targetQ.id,
      answer: 'Confirmed budget is $2,500',
      status: 'PENDING_REVIEW',
    });

    // 5. Owner can accept the revised answer
    const acceptRevised = await request(app)
      .post(`/api/analyses/${analysisId}/responses/${firstRespId}/accept`)
      .send({});
    expect(acceptRevised.status).toBe(200);
    expect(acceptRevised.body.clientResponses[0].status).toBe('ACCEPTED');
  });
});
