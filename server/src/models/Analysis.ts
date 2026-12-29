import mongoose, { Document, Schema } from 'mongoose';
import {
  BriefVersionEntry,
  ChangeHistoryEntry,
  ChecklistItem,
  ClientQuestion,
  ClientResponseItem,
  ProjectBrief,
  ProjectType,
  RequirementCollection,
} from '../types/analysis.js';

export interface AnalysisDoc extends Document {
  originalRequest: string;
  projectType: ProjectType;
  status: 'completed' | 'draft';
  requirements: RequirementCollection;
  brief: ProjectBrief;
  checklist: ChecklistItem[];
  questions: ClientQuestion[];
  shareToken?: string;
  shareExpiresAt?: Date;
  shareRevoked?: boolean;
  clientResponses: ClientResponseItem[];
  changeHistory: ChangeHistoryEntry[];
  briefVersions: BriefVersionEntry[];
  createdAt: Date;
  updatedAt: Date;
}

const VERIFICATION_STATUSES = ['VERIFIED', 'INVALID', 'UNVERIFIED'] as const;

const ConfirmedSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    category: { type: String, required: true },
    quote: { type: String, required: true },
    startOffset: { type: Number, default: -1 },
    endOffset: { type: Number, default: -1 },
    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'UNVERIFIED' },
    status: { type: String, enum: ['CONFIRMED'], default: 'CONFIRMED' },
    verified: { type: Boolean, required: true, default: false },
    needsReview: { type: Boolean, default: false },
    templateKey: { type: String },
  },
  { _id: false }
);

const UnclearSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    quote: { type: String, required: true },
    startOffset: { type: Number, default: -1 },
    endOffset: { type: Number, default: -1 },
    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'UNVERIFIED' },
    reason: { type: String, required: true },
    reasonCode: { type: String, required: true },
    suggestedQuestion: { type: String, required: true },
    status: { type: String, enum: ['UNCLEAR'], default: 'UNCLEAR' },
    verified: { type: Boolean, required: true, default: false },
    needsReview: { type: Boolean, default: false },
    templateKey: { type: String },
  },
  { _id: false }
);

const MissingSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    quote: { type: String, required: true, default: 'Not mentioned in the original request.' },
    whyItMatters: { type: String, required: true },
    suggestedQuestion: { type: String, required: true },
    status: { type: String, enum: ['MISSING'], default: 'MISSING' },
    templateKey: { type: String },
  },
  { _id: false }
);

const ContradictionSchema = new Schema(
  {
    id: { type: String, required: true },
    conflictKey: { type: String },
    title: { type: String, required: true },
    description: { type: String, required: true },
    statementA: { type: String, required: true },
    quoteA: { type: String, required: true },
    startOffsetA: { type: Number, default: -1 },
    endOffsetA: { type: Number, default: -1 },
    verificationStatusA: { type: String, enum: VERIFICATION_STATUSES, default: 'UNVERIFIED' },
    statementB: { type: String, required: true },
    quoteB: { type: String, required: true },
    startOffsetB: { type: Number, default: -1 },
    endOffsetB: { type: Number, default: -1 },
    verificationStatusB: { type: String, enum: VERIFICATION_STATUSES, default: 'UNVERIFIED' },
    status: { type: String, enum: ['CONFLICT'], default: 'CONFLICT' },
    resolved: { type: Boolean, default: false },
    resolutionNote: { type: String },
    suggestedQuestion: { type: String, required: true },
  },
  { _id: false }
);

const PendingDecisionSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    question: { type: String, required: true },
    quote: { type: String, required: true },
    startOffset: { type: Number, default: -1 },
    endOffset: { type: Number, default: -1 },
    verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'UNVERIFIED' },
    verified: { type: Boolean, required: true, default: false },
    needsReview: { type: Boolean, default: false },
    decisionKey: { type: String },
    status: { type: String, enum: ['PENDING_DECISION'], default: 'PENDING_DECISION' },
  },
  { _id: false }
);

const BriefSectionSchema = new Schema(
  {
    id: { type: String, required: true },
    key: { type: String, required: true },
    heading: { type: String, required: true },
    content: { type: String, required: true },
    hasPending: { type: Boolean, default: false },
    edited: { type: Boolean, default: false },
  },
  { _id: false }
);

const BriefSchema = new Schema(
  {
    title: { type: String, required: true },
    clientName: { type: String, required: true, default: 'To be confirmed' },
    statusLabel: { type: String, required: true, default: 'DRAFT' },
    dateLabel: { type: String, required: true },
    sections: { type: [BriefSectionSchema], default: [] },
    userEdited: { type: Boolean, default: false },
    lastCompiledAt: { type: String, required: true },
  },
  { _id: false }
);

const ChecklistItemSchema = new Schema(
  {
    id: { type: String, required: true },
    title: { type: String, required: true },
    description: { type: String, required: true },
    status: { type: String, enum: ['CONFIRMED', 'PENDING'], required: true },
    sourceRequirementId: { type: String },
    completed: { type: Boolean, default: false },
    createdAt: { type: String, required: true, default: () => new Date().toISOString() },
    updatedAt: { type: String, required: true, default: () => new Date().toISOString() },
  },
  { _id: false }
);

const QuestionSchema = new Schema(
  {
    id: { type: String, required: true },
    text: { type: String, required: true },
    priority: { type: String, enum: ['CRITICAL', 'IMPORTANT', 'OPTIONAL'], required: true },
    decisionKey: { type: String },
    relatedRequirementId: { type: String },
    reason: { type: String, required: true },
    answered: { type: Boolean, default: false },
    answer: { type: String },
    userCreated: { type: Boolean, default: false },
    userEdited: { type: Boolean, default: false },
  },
  { _id: false }
);

const ClientResponseSchema = new Schema(
  {
    id: { type: String, required: true },
    questionId: { type: String, required: true },
    questionText: { type: String, required: true },
    answer: { type: String, required: true },
    responderName: { type: String, required: true, default: 'Client' },
    status: {
      type: String,
      enum: ['PENDING_REVIEW', 'CLARIFICATION_REQUESTED', 'ACCEPTED', 'REJECTED'],
      default: 'PENDING_REVIEW',
    },
    clarificationNote: { type: String },
    submittedAt: { type: String, required: true },
    reviewedAt: { type: String },
  },
  { _id: false }
);

const ChangeHistorySchema = new Schema(
  {
    id: { type: String, required: true },
    action: {
      type: String,
      enum: [
        'CLIENT_ANSWER_ACCEPTED',
        'CLIENT_ANSWER_REJECTED',
        'CLIENT_CLARIFICATION_REQUESTED',
        'SHARE_CREATED',
        'SHARE_VIEWED',
        'SHARE_REVOKED',
        'BRIEF_EDITED',
        'BRIEF_APPROVED',
        'BRIEF_AUTO_SYNCED',
        'BRIEF_RESTORED',
      ],
      required: true,
    },
    summary: { type: String, required: true },
    clientQuote: { type: String },
    actor: { type: String, required: true },
    version: { type: Number },
    shareToken: { type: String },
    timestamp: { type: String, required: true },
  },
  { _id: false }
);

const BriefVersionSchema = new Schema(
  {
    version: { type: Number, required: true },
    brief: { type: BriefSchema, required: true },
    summary: { type: String, required: true },
    actor: { type: String, required: true },
    source: {
      type: String,
      enum: ['INITIAL', 'MANUAL_EDIT', 'AUTO_SYNC', 'STATUS_CHANGE', 'RESET', 'RESTORE'],
      required: true,
    },
    changedSections: { type: [String], default: [] },
    shareTokenSnapshot: { type: String },
    createdAt: { type: String, required: true },
  },
  { _id: false }
);

const AnalysisSchema = new Schema<AnalysisDoc>(
  {
    originalRequest: { type: String, required: true, maxlength: 6000 },
    projectType: {
      type: String,
      enum: ['website', 'mobile', 'ecommerce', 'saas', 'branding', 'uiux', 'software', 'general'],
      required: true,
      default: 'website',
    },
    status: { type: String, enum: ['completed', 'draft'], default: 'completed' },
    requirements: {
      confirmed: { type: [ConfirmedSchema], default: [] },
      unclear: { type: [UnclearSchema], default: [] },
      missing: { type: [MissingSchema], default: [] },
      contradictions: { type: [ContradictionSchema], default: [] },
      pendingDecisions: { type: [PendingDecisionSchema], default: [] },
    },
    brief: { type: BriefSchema, required: true },
    checklist: { type: [ChecklistItemSchema], default: [] },
    questions: { type: [QuestionSchema], default: [] },
    shareToken: { type: String, unique: true, sparse: true },
    shareExpiresAt: { type: Date },
    shareRevoked: { type: Boolean, default: false },
    clientResponses: { type: [ClientResponseSchema], default: [] },
    changeHistory: { type: [ChangeHistorySchema], default: [] },
    briefVersions: { type: [BriefVersionSchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (_doc, ret: Record<string, unknown>) => {
        ret.id = String(ret._id);
        delete ret._id;
        return ret;
      },
    },
  }
);

AnalysisSchema.index({ createdAt: -1 });
AnalysisSchema.index({ projectType: 1, createdAt: -1 });

export const AnalysisModel = mongoose.model<AnalysisDoc>('Analysis', AnalysisSchema);
