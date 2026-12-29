import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { AppError } from '../middleware/errorHandler.js';
import { AnalysisDoc, AnalysisModel } from '../models/Analysis.js';
import {
  BriefVersionEntry,
  BriefVersionSource,
  ChangeHistoryEntry,
  ChecklistItem,
  ClientQuestion,
  ClientResponseItem,
  ConfirmedRequirement,
  MissingRequirement,
  ProjectBrief,
  ProjectType,
  PublicReviewDTO,
  RequirementStatus,
  UnclearRequirement,
} from '../types/analysis.js';
import { BriefCompiler } from './BriefCompiler.js';
import { ChecklistService } from './ChecklistService.js';
import { inferDecisionKey, QuestionGenerator } from './QuestionGenerator.js';
import { QuoteVerifier } from './QuoteVerifier.js';
import { RequirementAnalyzer } from './RequirementAnalyzer.js';

function assertValidObjectId(id: string): void {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError('Invalid analysis ID.', 400, 'INVALID_ID');
  }
}

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

function cloneBrief(brief: ProjectBrief): ProjectBrief {
  return JSON.parse(JSON.stringify(brief)) as ProjectBrief;
}

function computeChangedSections(prev: ProjectBrief, next: ProjectBrief): string[] {
  const changed: string[] = [];
  if (prev.title !== next.title) changed.push('Project title');
  if ((prev.clientName ?? '') !== (next.clientName ?? '')) changed.push('Client name');
  if (prev.statusLabel !== next.statusLabel) {
    changed.push(`Status (${prev.statusLabel} → ${next.statusLabel})`);
  }

  const prevByKey = new Map(prev.sections.map((s) => [s.id || s.key, s]));
  const nextByKey = new Map(next.sections.map((s) => [s.id || s.key, s]));

  for (const sec of next.sections) {
    const old = prevByKey.get(sec.id || sec.key);
    if (!old) {
      changed.push(`${sec.heading} (added)`);
    } else if (old.heading !== sec.heading || old.content !== sec.content) {
      changed.push(sec.heading);
    }
  }
  for (const sec of prev.sections) {
    if (!nextByKey.has(sec.id || sec.key)) {
      changed.push(`${sec.heading} (removed)`);
    }
  }
  return changed;
}

export class AnalysisService {
  private static recordBriefVersion(
    doc: AnalysisDoc,
    opts: {
      source: BriefVersionSource;
      actor: string;
      summary: string;
      historyAction?: ChangeHistoryEntry['action'];
      clientQuote?: string;
    }
  ): BriefVersionEntry {
    doc.briefVersions = doc.briefVersions ?? [];
    const prev = doc.briefVersions[doc.briefVersions.length - 1];
    const nextVersion = (prev?.version ?? 0) + 1;
    const now = new Date().toISOString();
    const changedSections = prev
      ? computeChangedSections(prev.brief, doc.brief)
      : doc.brief.sections.map((s) => s.heading);
    const activeShareToken =
      doc.shareToken && !doc.shareRevoked ? doc.shareToken : undefined;

    const entry: BriefVersionEntry = {
      version: nextVersion,
      brief: cloneBrief(doc.brief),
      summary: opts.summary,
      actor: opts.actor,
      source: opts.source,
      changedSections,
      shareTokenSnapshot: activeShareToken,
      createdAt: now,
    };

    doc.briefVersions.push(entry);
    if (doc.briefVersions.length > 50) {
      doc.briefVersions = doc.briefVersions.slice(-50);
    }
    doc.markModified('briefVersions');

    if (opts.historyAction) {
      doc.changeHistory = doc.changeHistory ?? [];
      doc.changeHistory.push({
        id: makeId('hist'),
        action: opts.historyAction,
        summary: `${opts.summary} (v${nextVersion})`,
        clientQuote: opts.clientQuote,
        actor: opts.actor,
        version: nextVersion,
        shareToken: activeShareToken,
        timestamp: now,
      });
      doc.markModified('changeHistory');
    }

    return entry;
  }

  static async createAnalysis(
    originalRequest: string,
    projectType: ProjectType
  ): Promise<AnalysisDoc> {
    const requirements = await RequirementAnalyzer.analyzeWithAI(originalRequest, projectType);
    const brief = BriefCompiler.compile(requirements, projectType, undefined, originalRequest);
    const checklist = ChecklistService.generate(requirements);
    const questions = QuestionGenerator.generate(requirements);

    const initialVersion: BriefVersionEntry = {
      version: 1,
      brief: cloneBrief(brief),
      summary: 'Initial project brief compiled.',
      actor: 'System (AI)',
      source: 'INITIAL',
      changedSections: brief.sections.map((s) => s.heading),
      createdAt: new Date().toISOString(),
    };

    const doc = await AnalysisModel.create({
      originalRequest,
      projectType,
      status: 'completed',
      requirements,
      brief,
      checklist,
      questions,
      briefVersions: [initialVersion],
    });

    return doc;
  }

  static async getAnalysisById(id: string): Promise<AnalysisDoc> {
    assertValidObjectId(id);
    const doc = await AnalysisModel.findById(id);
    if (!doc) {
      throw new AppError('Analysis not found.', 404, 'ANALYSIS_NOT_FOUND');
    }
    return doc;
  }

  static async reanalyze(id: string, projectType?: ProjectType): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const nextType = projectType ?? doc.projectType;
    const requirements = await RequirementAnalyzer.analyzeWithAI(doc.originalRequest, nextType);
    doc.projectType = nextType;
    doc.requirements = requirements;
    doc.brief = BriefCompiler.compile(requirements, nextType, doc.brief, doc.originalRequest);
    doc.checklist = ChecklistService.generate(requirements);
    doc.questions = QuestionGenerator.generate(requirements, undefined, doc.questions);
    this.recordBriefVersion(doc, {
      source: 'INITIAL',
      actor: 'System (AI)',
      summary: 'Brief recompiled after re-analysis.',
      historyAction: 'BRIEF_EDITED',
    });
    await doc.save();
    return doc;
  }

  static async deleteAnalysis(id: string): Promise<void> {
    assertValidObjectId(id);
    const res = await AnalysisModel.findByIdAndDelete(id);
    if (!res) {
      throw new AppError('Analysis not found.', 404, 'ANALYSIS_NOT_FOUND');
    }
  }

  static async updateAnalysis(
    id: string,
    payload: {
      projectType?: ProjectType;
      brief?: Partial<ProjectBrief>;
      resetBrief?: boolean;
      addRequirement?: {
        status: RequirementStatus;
        title: string;
        description?: string;
        category?: ConfirmedRequirement['category'];
        quote?: string;
        reason?: string;
        suggestedQuestion?: string;
      };
      addChecklistItem?: {
        title: string;
        description: string;
        status: 'CONFIRMED' | 'PENDING';
      };
      addQuestion?: {
        text: string;
        priority: ClientQuestion['priority'];
        reason: string;
      };
    }
  ): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);

    if (payload.projectType) {
      doc.projectType = payload.projectType;
    }

    const prevBriefSnapshot = cloneBrief(doc.brief);

    if (payload.resetBrief) {
      doc.brief = BriefCompiler.compile(doc.requirements, doc.projectType, {
        ...doc.brief,
        userEdited: false,
      });
      this.recordBriefVersion(doc, {
        source: 'RESET',
        actor: 'Owner',
        summary: 'Brief reset to compiled scope.',
        historyAction: 'BRIEF_EDITED',
      });
    } else if (payload.brief) {
      doc.brief = {
        ...doc.brief,
        ...payload.brief,
        userEdited: true,
        lastCompiledAt: new Date().toISOString(),
      };
      const changed = computeChangedSections(prevBriefSnapshot, doc.brief);
      const isStatusOnly =
        changed.length === 1 && prevBriefSnapshot.statusLabel !== doc.brief.statusLabel;
      if (changed.length > 0) {
        this.recordBriefVersion(doc, {
          source: isStatusOnly ? 'STATUS_CHANGE' : 'MANUAL_EDIT',
          actor: 'Owner',
          summary: isStatusOnly
            ? `Brief status changed to ${doc.brief.statusLabel}.`
            : `Updated brief (${changed.slice(0, 3).join(', ')}${changed.length > 3 ? '…' : ''}).`,
          historyAction:
            isStatusOnly && doc.brief.statusLabel.toUpperCase().includes('APPROVED')
              ? 'BRIEF_APPROVED'
              : 'BRIEF_EDITED',
        });
      }
    }

    if (payload.addRequirement) {
      const req = payload.addRequirement;
      const quote = req.quote?.trim() || '';
      const verification = quote
        ? QuoteVerifier.verify(doc.originalRequest, quote)
        : {
            verified: false,
            exactMatch: false,
            verificationStatus: 'UNVERIFIED' as const,
            startOffset: -1,
            endOffset: -1,
          };

      if (req.status === 'CONFIRMED') {
        doc.requirements.confirmed.push({
          id: makeId('conf'),
          title: req.title,
          description: req.description || req.title,
          category: req.category || 'other',
          quote: quote || 'Manual entry (unquoted)',
          startOffset: verification.startOffset,
          endOffset: verification.endOffset,
          verificationStatus: verification.verificationStatus,
          status: 'CONFIRMED',
          verified: verification.verified,
          needsReview: !verification.verified,
        });
      } else if (req.status === 'UNCLEAR') {
        doc.requirements.unclear.push({
          id: makeId('uncl'),
          title: req.title,
          quote: quote || 'Manual entry',
          startOffset: verification.startOffset,
          endOffset: verification.endOffset,
          verificationStatus: verification.verificationStatus,
          reason: req.reason || 'Needs clarification.',
          reasonCode: 'MANUAL_REVIEW',
          suggestedQuestion: req.suggestedQuestion || `Could you clarify "${req.title}"?`,
          status: 'UNCLEAR',
          verified: verification.verified,
          needsReview: !verification.verified,
        });
      } else {
        doc.requirements.missing.push({
          id: makeId('miss'),
          title: req.title,
          quote: 'Not mentioned in the original request.',
          whyItMatters: req.reason || 'Clarifies project scope.',
          suggestedQuestion: req.suggestedQuestion || `Could you share details on "${req.title}"?`,
          status: 'MISSING',
        });
      }

      doc.brief = BriefCompiler.compile(doc.requirements, doc.projectType, doc.brief, doc.originalRequest);
      doc.questions = QuestionGenerator.generate(doc.requirements, undefined, doc.questions);
    }

    if (payload.addChecklistItem) {
      const now = new Date().toISOString();
      const newItem: ChecklistItem = {
        id: makeId('chk'),
        title: payload.addChecklistItem.title,
        description: payload.addChecklistItem.description,
        status: payload.addChecklistItem.status,
        completed: false,
        createdAt: now,
        updatedAt: now,
      };
      doc.checklist.push(newItem);
    }

    if (payload.addQuestion) {
      doc.questions.push({
        id: makeId('q'),
        text: payload.addQuestion.text,
        priority: payload.addQuestion.priority,
        reason: payload.addQuestion.reason,
        answered: false,
        userCreated: true,
      });
    }

    doc.markModified('requirements');
    doc.markModified('brief');
    doc.markModified('checklist');
    doc.markModified('questions');
    await doc.save();
    return doc;
  }

  static async updateRequirement(
    id: string,
    requirementId: string,
    updates: {
      title?: string;
      description?: string;
      category?: ConfirmedRequirement['category'];
      quote?: string;
      reason?: string;
      whyItMatters?: string;
      suggestedQuestion?: string;
      status?: RequirementStatus;
    }
  ): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const { confirmed, unclear, missing } = doc.requirements;

    let foundBucket: RequirementStatus | null = null;
    let foundIndex = -1;

    foundIndex = confirmed.findIndex((r) => r.id === requirementId);
    if (foundIndex !== -1) foundBucket = 'CONFIRMED';

    if (!foundBucket) {
      foundIndex = unclear.findIndex((r) => r.id === requirementId);
      if (foundIndex !== -1) foundBucket = 'UNCLEAR';
    }

    if (!foundBucket) {
      foundIndex = missing.findIndex((r) => r.id === requirementId);
      if (foundIndex !== -1) foundBucket = 'MISSING';
    }

    if (!foundBucket || foundIndex === -1) {
      throw new AppError('Requirement not found.', 404, 'REQUIREMENT_NOT_FOUND');
    }

    const targetStatus = updates.status ?? foundBucket;

    if (foundBucket === targetStatus) {
      // In-place update preserving identity
      if (foundBucket === 'CONFIRMED') {
        const item = confirmed[foundIndex];
        if (updates.title !== undefined) item.title = updates.title;
        if (updates.description !== undefined) item.description = updates.description;
        if (updates.category !== undefined) item.category = updates.category;
        if (updates.quote !== undefined) {
          item.quote = updates.quote;
          const v = QuoteVerifier.verify(doc.originalRequest, updates.quote);
          item.verified = v.verified;
          item.startOffset = v.startOffset;
          item.endOffset = v.endOffset;
          item.verificationStatus = v.verificationStatus;
          item.needsReview = !v.verified;
        }
      } else if (foundBucket === 'UNCLEAR') {
        const item = unclear[foundIndex];
        if (updates.title !== undefined) item.title = updates.title;
        if (updates.reason !== undefined) item.reason = updates.reason;
        if (updates.suggestedQuestion !== undefined) item.suggestedQuestion = updates.suggestedQuestion;
        if (updates.quote !== undefined) {
          item.quote = updates.quote;
          const v = QuoteVerifier.verify(doc.originalRequest, updates.quote);
          item.verified = v.verified;
          item.startOffset = v.startOffset;
          item.endOffset = v.endOffset;
          item.verificationStatus = v.verificationStatus;
          item.needsReview = !v.verified;
        }
      } else {
        const item = missing[foundIndex];
        if (updates.title !== undefined) item.title = updates.title;
        if (updates.whyItMatters !== undefined) item.whyItMatters = updates.whyItMatters;
        if (updates.suggestedQuestion !== undefined) item.suggestedQuestion = updates.suggestedQuestion;
      }
    } else {
      // Move across buckets while preserving requirement ID
      let title = updates.title ?? '';
      let quote = updates.quote ?? '';
      let descOrReason = updates.description ?? updates.reason ?? updates.whyItMatters ?? '';
      let suggestedQuestion = updates.suggestedQuestion ?? '';
      let templateKey: string | undefined;

      if (foundBucket === 'CONFIRMED') {
        const [removed] = confirmed.splice(foundIndex, 1);
        title = title || removed.title;
        quote = quote || removed.quote;
        descOrReason = descOrReason || removed.description;
        templateKey = removed.templateKey;
      } else if (foundBucket === 'UNCLEAR') {
        const [removed] = unclear.splice(foundIndex, 1);
        title = title || removed.title;
        quote = quote || removed.quote;
        descOrReason = descOrReason || removed.reason;
        suggestedQuestion = suggestedQuestion || removed.suggestedQuestion;
        templateKey = removed.templateKey;
      } else {
        const [removed] = missing.splice(foundIndex, 1);
        title = title || removed.title;
        descOrReason = descOrReason || removed.whyItMatters;
        suggestedQuestion = suggestedQuestion || removed.suggestedQuestion;
        templateKey = removed.templateKey;
      }

      if (targetStatus === 'CONFIRMED') {
        const v = QuoteVerifier.verify(doc.originalRequest, quote);
        const moved: ConfirmedRequirement = {
          id: requirementId,
          title,
          description: descOrReason || title,
          category: updates.category ?? 'other',
          quote: quote || 'Confirmed by user',
          startOffset: v.startOffset,
          endOffset: v.endOffset,
          verificationStatus: v.verificationStatus,
          status: 'CONFIRMED',
          verified: v.verified,
          needsReview: !v.verified,
          templateKey,
        };
        confirmed.push(moved);
      } else if (targetStatus === 'UNCLEAR') {
        const v = QuoteVerifier.verify(doc.originalRequest, quote);
        const moved: UnclearRequirement = {
          id: requirementId,
          title,
          quote: quote || 'Needs clarification',
          startOffset: v.startOffset,
          endOffset: v.endOffset,
          verificationStatus: v.verificationStatus,
          reason: descOrReason || 'Marked as unclear by user.',
          reasonCode: 'MANUAL_REVIEW',
          suggestedQuestion: suggestedQuestion || `Could you clarify "${title}"?`,
          status: 'UNCLEAR',
          verified: v.verified,
          needsReview: !v.verified,
          templateKey,
        };
        unclear.push(moved);
      } else {
        const moved: MissingRequirement = {
          id: requirementId,
          title,
          quote: 'Not mentioned in the original request.',
          whyItMatters: descOrReason || 'Marked as missing by user.',
          suggestedQuestion: suggestedQuestion || `Could you provide details about "${title}"?`,
          status: 'MISSING',
          templateKey,
        };
        missing.push(moved);
      }
    }

    // Propagate changes to dependent brief, checklist item status, and questions
    doc.brief = BriefCompiler.compile(doc.requirements, doc.projectType, doc.brief);
    for (const chk of doc.checklist) {
      if (chk.sourceRequirementId === requirementId) {
        chk.title = updates.title ?? chk.title;
        chk.status = targetStatus === 'CONFIRMED' ? 'CONFIRMED' : 'PENDING';
      }
    }
    doc.questions = QuestionGenerator.generate(doc.requirements);

    doc.markModified('requirements');
    doc.markModified('brief');
    doc.markModified('checklist');
    doc.markModified('questions');
    await doc.save();
    return doc;
  }

  static async deleteRequirement(id: string, requirementId: string): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const before =
      doc.requirements.confirmed.length +
      doc.requirements.unclear.length +
      doc.requirements.missing.length;

    doc.requirements.confirmed = doc.requirements.confirmed.filter((r) => r.id !== requirementId);
    doc.requirements.unclear = doc.requirements.unclear.filter((r) => r.id !== requirementId);
    doc.requirements.missing = doc.requirements.missing.filter((r) => r.id !== requirementId);

    const after =
      doc.requirements.confirmed.length +
      doc.requirements.unclear.length +
      doc.requirements.missing.length;

    if (before === after) {
      throw new AppError('Requirement not found.', 404, 'REQUIREMENT_NOT_FOUND');
    }

    doc.brief = BriefCompiler.compile(doc.requirements, doc.projectType, doc.brief);
    doc.questions = QuestionGenerator.generate(doc.requirements);

    doc.markModified('requirements');
    doc.markModified('brief');
    doc.markModified('questions');
    await doc.save();
    return doc;
  }

  static async createChecklistItem(
    id: string,
    payload: { title: string; description: string; status: 'CONFIRMED' | 'PENDING' }
  ): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const now = new Date().toISOString();
    doc.checklist.push({
      id: makeId('chk'),
      title: payload.title,
      description: payload.description,
      status: payload.status,
      completed: false,
      createdAt: now,
      updatedAt: now,
    });
    doc.markModified('checklist');
    await doc.save();
    return doc;
  }

  static async updateChecklistItem(
    id: string,
    itemId: string,
    updates: Partial<Pick<ChecklistItem, 'title' | 'description' | 'status' | 'completed'>>
  ): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const item = doc.checklist.find((c) => c.id === itemId);
    if (!item) {
      throw new AppError('Checklist item not found.', 404, 'CHECKLIST_ITEM_NOT_FOUND');
    }

    if (updates.title !== undefined) item.title = updates.title;
    if (updates.description !== undefined) item.description = updates.description;
    if (updates.status !== undefined) item.status = updates.status;
    if (updates.completed !== undefined) item.completed = updates.completed;
    item.updatedAt = new Date().toISOString();

    doc.markModified('checklist');
    await doc.save();
    return doc;
  }

  static async deleteChecklistItem(id: string, itemId: string): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const before = doc.checklist.length;
    doc.checklist = doc.checklist.filter((c) => c.id !== itemId);
    if (doc.checklist.length === before) {
      throw new AppError('Checklist item not found.', 404, 'CHECKLIST_ITEM_NOT_FOUND');
    }
    // Note: Do NOT delete the original requirement when deleting a checklist item
    doc.markModified('checklist');
    await doc.save();
    return doc;
  }

  static async createQuestion(
    id: string,
    payload: { text: string; priority: ClientQuestion['priority']; reason: string }
  ): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    doc.questions.push({
      id: makeId('q'),
      text: payload.text,
      priority: payload.priority,
      reason: payload.reason,
      answered: false,
      userCreated: true,
    });
    doc.markModified('questions');
    await doc.save();
    return doc;
  }

  static async updateQuestion(
    id: string,
    questionId: string,
    updates: Partial<Pick<ClientQuestion, 'text' | 'priority' | 'reason' | 'answered' | 'answer'>>
  ): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const q = doc.questions.find((item) => item.id === questionId);
    if (!q) {
      throw new AppError('Question not found.', 404, 'QUESTION_NOT_FOUND');
    }

    if (updates.text !== undefined) {
      q.text = updates.text;
      q.userEdited = true;
    }
    if (updates.priority !== undefined) q.priority = updates.priority;
    if (updates.reason !== undefined) q.reason = updates.reason;
    if (updates.answered !== undefined) q.answered = updates.answered;
    if (updates.answer !== undefined) {
      q.answer = updates.answer;
      if (updates.answered === undefined) {
        q.answered = updates.answer.trim().length > 0;
      }
      if (updates.answer.trim().length > 0) {
        const prevBrief = cloneBrief(doc.brief);
        this.syncAnswerToBrief(doc, q, updates.answer.trim());
        const changed = computeChangedSections(prevBrief, doc.brief);
        if (changed.length > 0) {
          this.recordBriefVersion(doc, {
            source: 'AUTO_SYNC',
            actor: 'Owner',
            summary: `Synced answer for "${q.text}" into brief.`,
            historyAction: 'BRIEF_AUTO_SYNCED',
          });
        }
      }
    }

    doc.markModified('questions');
    doc.markModified('brief');
    await doc.save();
    return doc;
  }

  private static syncAnswerToBrief(
    doc: AnalysisDoc,
    q: ClientQuestion,
    answer: string
  ): void {
    const cleanAnswer = answer.replace(/\.+$/, '');
    const key = q.decisionKey ?? inferDecisionKey('', q.text, q.reason);

    const findSection = (keys: string[]) =>
      doc.brief.sections.find((s) => keys.includes(s.key));

    if (key === 'budget') {
      const sec = findSection(['timeline', 'constraints']);
      if (sec) {
        sec.content = sec.content.includes('Budget: To be confirmed')
          ? sec.content.replace(/Budget:\s*To be confirmed\.?/i, `Budget: ${cleanAnswer}.`)
          : `${sec.content} Budget: ${cleanAnswer}.`;
        sec.hasPending = sec.content.includes('To be confirmed');
      }
    } else if (key === 'deadline') {
      const sec = findSection(['timeline', 'constraints']);
      if (sec) {
        if (/Exact calendar launch date:\s*To be confirmed\.?/i.test(sec.content)) {
          sec.content = sec.content.replace(
            /Exact calendar launch date:\s*To be confirmed\.?/i,
            `Confirmed launch date: ${cleanAnswer}.`
          );
        } else if (/Launch date(?: and project start date)?:\s*To be confirmed\.?/i.test(sec.content)) {
          sec.content = sec.content.replace(
            /Launch date(?: and project start date)?:\s*To be confirmed\.?/i,
            `Confirmed launch date: ${cleanAnswer}.`
          );
        } else {
          sec.content = `${sec.content} Confirmed launch date: ${cleanAnswer}.`;
        }
        sec.hasPending = sec.content.includes('To be confirmed');
      }
    } else if (key === 'paymentMethod') {
      const sec = findSection(['technical']);
      if (sec) {
        sec.content = /Payment gateway provider:\s*To be confirmed\.?/i.test(sec.content)
          ? sec.content.replace(
              /Payment gateway provider:\s*To be confirmed\.?/i,
              `Payment gateway provider: ${cleanAnswer}.`
            )
          : `${sec.content} Payment gateway: ${cleanAnswer}.`;
        sec.hasPending = sec.content.includes('To be confirmed');
      }
    } else if (key === 'notificationChannel') {
      const sec = findSection(['technical']);
      if (sec) {
        sec.content = /Notification delivery provider\/channel:\s*To be confirmed\.?/i.test(sec.content)
          ? sec.content.replace(
              /Notification delivery provider\/channel:\s*To be confirmed\.?/i,
              `Notification delivery channel: ${cleanAnswer}.`
            )
          : `${sec.content} Notification delivery channel: ${cleanAnswer}.`;
        sec.hasPending = sec.content.includes('To be confirmed');
      }
    } else if (key === 'domainHosting') {
      const sec = findSection(['technical']);
      if (sec) {
        sec.content = /Hosting and domain setup:\s*To be confirmed\.?/i.test(sec.content)
          ? sec.content.replace(
              /Hosting and domain setup:\s*To be confirmed\.?/i,
              `Hosting and domain: ${cleanAnswer}.`
            )
          : `${sec.content} Hosting and domain: ${cleanAnswer}.`;
        sec.hasPending = sec.content.includes('To be confirmed');
      }
    } else if (key === 'definitionOfDone') {
      const sec = findSection(['definition_of_done']);
      if (sec) {
        sec.content = `${cleanAnswer}.`;
        sec.hasPending = false;
      }
    } else if (key === 'contentResponsibility' || key === 'approvalProcess' || key === 'imagesMedia') {
      const sec = findSection(['responsibilities']);
      if (sec) {
        sec.content = `${sec.content} Client update: ${cleanAnswer}.`;
        sec.edited = true;
      }
    } else if (key === 'pageCount') {
      const sec = findSection(['deliverables']);
      if (sec) {
        sec.content = `${sec.content} Confirmed page scope: ${cleanAnswer}.`;
      }
    } else {
      const sec = findSection(['functionality', 'pending']);
      if (sec) {
        sec.content = `${sec.content} Client confirmed: ${cleanAnswer}.`;
      }
    }

    doc.brief.lastCompiledAt = new Date().toISOString();
    if (doc.questions.length > 0 && doc.questions.every((item) => item.answered)) {
      doc.brief.statusLabel = 'READY';
    }
  }

  static async deleteQuestion(id: string, questionId: string): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const before = doc.questions.length;
    doc.questions = doc.questions.filter((q) => q.id !== questionId);
    if (doc.questions.length === before) {
      throw new AppError('Question not found.', 404, 'QUESTION_NOT_FOUND');
    }
    doc.markModified('questions');
    await doc.save();
    return doc;
  }

  private static toPublicReview(doc: AnalysisDoc): PublicReviewDTO {
    return {
      projectType: doc.projectType,
      brief: doc.brief,
      questions: doc.questions.map((q) => ({
        id: q.id,
        text: q.text,
        priority: q.priority,
        reason: q.reason,
        answered: q.answered,
        answer: q.answer,
      })),
      pendingDecisions: (doc.requirements.pendingDecisions ?? []).map((pd) => ({
        id: pd.id,
        title: pd.title,
        question: pd.question,
      })),
      clientResponses: doc.clientResponses ?? [],
      shareExpiresAt: doc.shareExpiresAt?.toISOString(),
    };
  }

  private static async getActiveSharedDoc(token: string): Promise<AnalysisDoc> {
    const cleanToken = token.trim();
    if (!cleanToken) {
      throw new AppError('Review link is invalid.', 404, 'SHARE_NOT_FOUND');
    }
    const doc = await AnalysisModel.findOne({ shareToken: cleanToken });
    if (!doc) {
      throw new AppError('Review link not found or invalid.', 404, 'SHARE_NOT_FOUND');
    }
    if (doc.shareRevoked) {
      throw new AppError('This review link has been revoked by the project owner.', 410, 'SHARE_REVOKED');
    }
    if (doc.shareExpiresAt && doc.shareExpiresAt.getTime() < Date.now()) {
      throw new AppError('This review link has expired.', 410, 'SHARE_EXPIRED');
    }
    return doc;
  }

  static async createShareLink(
    id: string,
    options: { expiresInDays?: number; regenerate?: boolean } = {}
  ): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const isExpired = doc.shareExpiresAt ? doc.shareExpiresAt.getTime() < Date.now() : false;

    if (!doc.shareToken || doc.shareRevoked || isExpired || options.regenerate) {
      doc.shareToken = crypto.randomBytes(24).toString('base64url');
      doc.shareRevoked = false;
    }

    const days = options.expiresInDays ?? 14;
    doc.shareExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
    doc.changeHistory = doc.changeHistory ?? [];
    doc.changeHistory.push({
      id: makeId('hist'),
      action: 'SHARE_CREATED',
      summary: 'Client review link created.',
      actor: 'Owner',
      timestamp: new Date().toISOString(),
    });
    doc.markModified('changeHistory');
    await doc.save();
    return doc;
  }

  static async revokeShareLink(id: string): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    doc.shareRevoked = true;
    doc.changeHistory = doc.changeHistory ?? [];
    doc.changeHistory.push({
      id: makeId('hist'),
      action: 'SHARE_REVOKED',
      summary: 'Client review link revoked.',
      actor: 'Owner',
      timestamp: new Date().toISOString(),
    });
    doc.markModified('changeHistory');
    await doc.save();
    return doc;
  }

  static async getPublicReviewByToken(token: string): Promise<PublicReviewDTO> {
    const doc = await this.getActiveSharedDoc(token);
    const now = Date.now();
    doc.changeHistory = doc.changeHistory ?? [];
    const lastView = [...doc.changeHistory]
      .reverse()
      .find((e) => e.action === 'SHARE_VIEWED' && e.shareToken === token);
    const lastViewMs = lastView ? new Date(lastView.timestamp).getTime() : 0;
    if (!lastView || now - lastViewMs > 5 * 60 * 1000) {
      doc.changeHistory.push({
        id: makeId('hist'),
        action: 'SHARE_VIEWED',
        summary: 'Client opened the shared review link.',
        actor: 'Client',
        shareToken: token,
        timestamp: new Date(now).toISOString(),
      });
      doc.markModified('changeHistory');
      await doc.save();
    }
    return this.toPublicReview(doc);
  }

  static async restoreBriefVersion(id: string, version: number): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const target = (doc.briefVersions ?? []).find((v) => v.version === version);
    if (!target) {
      throw new AppError(`Brief version v${version} not found.`, 404, 'VERSION_NOT_FOUND');
    }

    doc.brief = {
      ...cloneBrief(target.brief),
      lastCompiledAt: new Date().toISOString(),
    };
    this.recordBriefVersion(doc, {
      source: 'RESTORE',
      actor: 'Owner',
      summary: `Restored brief from v${version}.`,
      historyAction: 'BRIEF_RESTORED',
    });
    doc.markModified('brief');
    await doc.save();
    return doc;
  }

  static async submitClientResponses(
    token: string,
    responderName: string,
    answers: Array<{ questionId: string; answer: string }>
  ): Promise<PublicReviewDTO> {
    const doc = await this.getActiveSharedDoc(token);
    const questionMap = new Map(doc.questions.map((q) => [q.id, q]));
    doc.clientResponses = doc.clientResponses ?? [];
    const now = new Date().toISOString();

    let recorded = 0;
    for (const entry of answers) {
      const q = questionMap.get(entry.questionId);
      if (!q) continue;
      const cleanAnswer = entry.answer.trim();
      if (!cleanAnswer) continue;

      const existingOpen = doc.clientResponses.find(
        (r) =>
          r.questionId === q.id &&
          (r.status === 'PENDING_REVIEW' ||
            r.status === 'CLARIFICATION_REQUESTED' ||
            r.status === 'REJECTED')
      );
      if (existingOpen) {
        existingOpen.answer = cleanAnswer;
        existingOpen.responderName = responderName;
        existingOpen.status = 'PENDING_REVIEW';
        existingOpen.clarificationNote = undefined;
        existingOpen.reviewedAt = undefined;
        existingOpen.submittedAt = now;
      } else {
        const item: ClientResponseItem = {
          id: makeId('resp'),
          questionId: q.id,
          questionText: q.text,
          answer: cleanAnswer,
          responderName,
          status: 'PENDING_REVIEW',
          submittedAt: now,
        };
        doc.clientResponses.push(item);
      }
      recorded++;
    }

    if (recorded === 0) {
      throw new AppError('No matching open questions found for submitted answers.', 400, 'INVALID_SUBMISSION');
    }

    doc.markModified('clientResponses');
    await doc.save();
    return this.toPublicReview(doc);
  }

  static async acceptClientResponse(id: string, responseId: string): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const resp = (doc.clientResponses ?? []).find((r) => r.id === responseId);
    if (!resp) {
      throw new AppError('Client response not found.', 404, 'RESPONSE_NOT_FOUND');
    }

    // Idempotent: repeated acceptance must not duplicate brief edits or history entries
    if (resp.status === 'ACCEPTED') {
      return doc;
    }

    const now = new Date().toISOString();
    resp.status = 'ACCEPTED';
    resp.reviewedAt = now;

    const q = doc.questions.find((item) => item.id === resp.questionId);
    const prevBrief = cloneBrief(doc.brief);
    if (q) {
      q.answer = resp.answer;
      q.answered = true;
      this.syncAnswerToBrief(doc, q, `${resp.answer} [Client-provided]`);

      // Sync matching checklist item so deliverables reflect the accepted answer
      const key = q.decisionKey ?? inferDecisionKey('', q.text, q.reason);
      const matchingChk = doc.checklist.find(
        (chk) =>
          (q.relatedRequirementId && chk.sourceRequirementId === q.relatedRequirementId) ||
          (key === 'budget' && /\bbudget\b/i.test(chk.title)) ||
          (key === 'deadline' && /\b(deadline|date|launch)\b/i.test(chk.title)) ||
          (key === 'paymentMethod' && /\b(payment|gateway|ordering)\b/i.test(chk.title)) ||
          (key === 'domainHosting' && /\b(domain|hosting)\b/i.test(chk.title)) ||
          (key === 'contentResponsibility' && /\b(content|copy|page text)\b/i.test(chk.title))
      );
      if (matchingChk) {
        matchingChk.status = 'CONFIRMED';
        matchingChk.description = `${resp.answer} [Client-provided]`;
        matchingChk.updatedAt = now;
      }
    }

    doc.changeHistory = doc.changeHistory ?? [];
    const briefChanged = computeChangedSections(prevBrief, doc.brief);
    let syncedVersion: number | undefined;
    if (briefChanged.length > 0) {
      const ver = this.recordBriefVersion(doc, {
        source: 'AUTO_SYNC',
        actor: resp.responderName || 'Client',
        summary: `Accepted client answer synced into brief.`,
      });
      syncedVersion = ver.version;
    }

    const histEntry: ChangeHistoryEntry = {
      id: makeId('hist'),
      action: 'CLIENT_ANSWER_ACCEPTED',
      summary: `Accepted client answer for "${resp.questionText}"`,
      clientQuote: resp.answer,
      actor: resp.responderName || 'Client',
      version: syncedVersion,
      shareToken: doc.shareToken && !doc.shareRevoked ? doc.shareToken : undefined,
      timestamp: now,
    };
    doc.changeHistory.push(histEntry);

    doc.markModified('clientResponses');
    doc.markModified('questions');
    doc.markModified('brief');
    doc.markModified('checklist');
    doc.markModified('changeHistory');
    await doc.save();
    return doc;
  }

  static async requestClarification(
    id: string,
    responseId: string,
    note: string
  ): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const resp = (doc.clientResponses ?? []).find((r) => r.id === responseId);
    if (!resp) {
      throw new AppError('Client response not found.', 404, 'RESPONSE_NOT_FOUND');
    }

    const now = new Date().toISOString();
    resp.status = 'CLARIFICATION_REQUESTED';
    resp.clarificationNote = note;
    resp.reviewedAt = now;

    doc.changeHistory = doc.changeHistory ?? [];
    doc.changeHistory.push({
      id: makeId('hist'),
      action: 'CLIENT_CLARIFICATION_REQUESTED',
      summary: `Requested clarification for "${resp.questionText}": ${note}`,
      clientQuote: resp.answer,
      actor: 'Owner',
      timestamp: now,
    });

    doc.markModified('clientResponses');
    doc.markModified('changeHistory');
    await doc.save();
    return doc;
  }

  static async rejectClientResponse(id: string, responseId: string): Promise<AnalysisDoc> {
    const doc = await this.getAnalysisById(id);
    const resp = (doc.clientResponses ?? []).find((r) => r.id === responseId);
    if (!resp) {
      throw new AppError('Client response not found.', 404, 'RESPONSE_NOT_FOUND');
    }

    if (resp.status === 'REJECTED') {
      return doc;
    }

    const now = new Date().toISOString();
    resp.status = 'REJECTED';
    resp.reviewedAt = now;

    doc.changeHistory = doc.changeHistory ?? [];
    doc.changeHistory.push({
      id: makeId('hist'),
      action: 'CLIENT_ANSWER_REJECTED',
      summary: `Declined client answer for "${resp.questionText}"`,
      clientQuote: resp.answer,
      actor: resp.responderName || 'Client',
      timestamp: now,
    });

    doc.markModified('clientResponses');
    doc.markModified('changeHistory');
    await doc.save();
    return doc;
  }
}
