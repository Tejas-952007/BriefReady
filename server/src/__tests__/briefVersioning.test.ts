import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { AnalysisModel } from '../models/Analysis.js';
import { BriefCompiler } from '../services/BriefCompiler.js';
import { ChecklistService } from '../services/ChecklistService.js';
import { QuestionGenerator } from '../services/QuestionGenerator.js';
import { RequirementAnalyzer } from '../services/RequirementAnalyzer.js';

const app = createApp();
const TEST_DB_URI = 'mongodb://127.0.0.1:27017/briefready_versioning_test';

async function seedWithInitialVersion() {
  const originalRequest =
    'I need a 5-page website for my bakery: Home, Menu, About, Contact and Gallery. Budget is $1200.';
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
    briefVersions: [
      {
        version: 1,
        brief: JSON.parse(JSON.stringify(brief)),
        summary: 'Initial project brief compiled.',
        actor: 'System (AI)',
        source: 'INITIAL',
        changedSections: brief.sections.map((s) => s.heading),
        createdAt: new Date().toISOString(),
      },
    ],
  });
}

describe('Brief Versioning & Audit Trail', () => {
  beforeAll(async () => {
    await mongoose.connect(TEST_DB_URI);
    await mongoose.connection.db?.dropDatabase();
  });

  afterAll(async () => {
    await mongoose.connection.db?.dropDatabase();
    await mongoose.disconnect();
  });

  it('tracks manual edits, approvals, share link views, and restores an earlier version', async () => {
    const doc = await seedWithInitialVersion();
    const id = String(doc._id);
    const originalTitle = doc.brief.title;

    const baseBrief = JSON.parse(JSON.stringify(doc.brief));

    // 1. Manual brief edit -> v2
    const editRes = await request(app)
      .patch(`/api/analyses/${id}`)
      .send({ brief: { ...baseBrief, title: 'Sweet Crust Bakery — Updated Scope' } });
    expect(editRes.status).toBe(200);
    expect(editRes.body.briefVersions).toHaveLength(2);
    expect(editRes.body.briefVersions[1].version).toBe(2);
    expect(editRes.body.briefVersions[1].source).toBe('MANUAL_EDIT');
    expect(editRes.body.briefVersions[1].changedSections).toContain('Project title');
    expect(editRes.body.changeHistory.some((e: { action: string }) => e.action === 'BRIEF_EDITED')).toBe(true);

    // 2. Approve brief -> v3
    const approveRes = await request(app)
      .patch(`/api/analyses/${id}`)
      .send({ brief: { ...editRes.body.brief, statusLabel: 'APPROVED' } });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.briefVersions).toHaveLength(3);
    expect(approveRes.body.briefVersions[2].source).toBe('STATUS_CHANGE');
    expect(approveRes.body.changeHistory.some((e: { action: string }) => e.action === 'BRIEF_APPROVED')).toBe(true);

    // 3. Create & view share link -> logs SHARE_VIEWED once (throttled)
    const shareRes = await request(app).post(`/api/analyses/${id}/share`).send({});
    expect(shareRes.status).toBe(200);
    const token = shareRes.body.shareToken;

    const view1 = await request(app).get(`/api/analyses/share/${token}`);
    expect(view1.status).toBe(200);
    const view2 = await request(app).get(`/api/analyses/share/${token}`);
    expect(view2.status).toBe(200);

    const afterView = await request(app).get(`/api/analyses/${id}`);
    const viewedLogs = afterView.body.changeHistory.filter(
      (e: { action: string }) => e.action === 'SHARE_VIEWED'
    );
    expect(viewedLogs).toHaveLength(1);

    // 4. Restore v1 -> v4 with original title
    const restoreRes = await request(app)
      .post(`/api/analyses/${id}/brief/restore`)
      .send({ version: 1 });
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.brief.title).toBe(originalTitle);
    expect(restoreRes.body.briefVersions).toHaveLength(4);
    expect(restoreRes.body.briefVersions[3].source).toBe('RESTORE');
    expect(
      restoreRes.body.changeHistory.some((e: { action: string }) => e.action === 'BRIEF_RESTORED')
    ).toBe(true);
  });
});
