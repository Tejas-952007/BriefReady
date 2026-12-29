import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import { AnalysisModel } from '../models/Analysis.js';
import { BriefCompiler } from '../services/BriefCompiler.js';
import { ChecklistService } from '../services/ChecklistService.js';
import { QuestionGenerator } from '../services/QuestionGenerator.js';
import { RequirementAnalyzer } from '../services/RequirementAnalyzer.js';

const app = createApp();
const TEST_DB_URI = 'mongodb://127.0.0.1:27017/briefready_reliability_test';

describe('Round 3 — Phase 4: Reliability Hardening Regression Tests', () => {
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

  it('rejects malformed JSON, unsupported Content-Type, oversized payloads, invalid categories, and missing fields safely', async () => {
    // Malformed JSON -> 400 INVALID_JSON (no stack trace)
    const badJson = await request(app)
      .post('/api/analyses')
      .set('Content-Type', 'application/json')
      .send('{"originalRequest": ');
    expect(badJson.status).toBe(400);
    expect(badJson.body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(badJson.body)).not.toContain('SyntaxError');

    // Unsupported Content-Type -> 415 UNSUPPORTED_MEDIA_TYPE
    const badCt = await request(app)
      .post('/api/analyses')
      .set('Content-Type', 'text/plain')
      .send('Build a website');
    expect(badCt.status).toBe(415);
    expect(badCt.body.error.code).toBe('UNSUPPORTED_MEDIA_TYPE');

    // Oversized payload (>64kb) -> 413 PAYLOAD_TOO_LARGE
    const bigPayload = await request(app)
      .post('/api/analyses')
      .set('Content-Type', 'application/json')
      .send({ originalRequest: 'x'.repeat(70_000), projectType: 'website' });
    expect(bigPayload.status).toBe(413);
    expect(bigPayload.body.error.code).toBe('PAYLOAD_TOO_LARGE');

    // Invalid project category -> 400 VALIDATION_ERROR
    const badCat = await request(app)
      .post('/api/analyses')
      .send({ originalRequest: 'Build a website', projectType: 'crypto_scam' });
    expect(badCat.status).toBe(400);
    expect(badCat.body.error.code).toBe('VALIDATION_ERROR');

    // Missing required fields -> 400 VALIDATION_ERROR
    const missingFields = await request(app).post('/api/analyses').send({});
    expect(missingFields.status).toBe(400);
    expect(missingFields.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects malformed client responses and invalid response IDs safely', async () => {
    const reqText = 'Build a 5-page website for my bakery.';
    const reqs = RequirementAnalyzer.analyze(reqText, 'website');
    const doc = await AnalysisModel.create({
      originalRequest: reqText,
      projectType: 'website',
      status: 'completed',
      requirements: reqs,
      brief: BriefCompiler.compile(reqs, 'website', undefined, reqText),
      checklist: ChecklistService.generate(reqs),
      questions: QuestionGenerator.generate(reqs),
    });
    const id = String(doc._id);

    const shareRes = await request(app).post(`/api/analyses/${id}/share`).send({});
    const token = shareRes.body.shareToken as string;

    // Empty answers array -> 400
    const emptyAnswers = await request(app)
      .post(`/api/analyses/share/${token}/respond`)
      .send({ responderName: 'Client', answers: [] });
    expect(emptyAnswers.status).toBe(400);

    // Blank answer text -> 400
    const blankAnswer = await request(app)
      .post(`/api/analyses/share/${token}/respond`)
      .send({ responderName: 'Client', answers: [{ questionId: 'q-1', answer: '   ' }] });
    expect(blankAnswer.status).toBe(400);

    // Nonexistent responseId on accept/reject/clarify -> 404 RESPONSE_NOT_FOUND
    const badAccept = await request(app).post(`/api/analyses/${id}/responses/resp-missing/accept`);
    expect(badAccept.status).toBe(404);
    expect(badAccept.body.error.code).toBe('RESPONSE_NOT_FOUND');

    const badClarify = await request(app)
      .post(`/api/analyses/${id}/responses/resp-missing/clarify`)
      .send({ note: 'Test' });
    expect(badClarify.status).toBe(404);
    expect(badClarify.body.error.code).toBe('RESPONSE_NOT_FOUND');
  });

  it('returns 503 DB_UNAVAILABLE cleanly when MongoDB is disconnected', async () => {
    vi.spyOn(mongoose.connection, 'readyState', 'get').mockReturnValue(0);

    const health = await request(app).get('/api/health');
    expect(health.status).toBe(503);
    expect(health.body.database).toBe('disconnected');

    const apiRes = await request(app).get('/api/analyses/507f1f77bcf86cd799439011');
    expect(apiRes.status).toBe(503);
    expect(apiRes.body.error.code).toBe('DB_UNAVAILABLE');
  });
});
