export type ProjectType =
  | 'website'
  | 'mobile'
  | 'ecommerce'
  | 'saas'
  | 'branding'
  | 'uiux'
  | 'software'
  | 'general';

export type RequirementStatus = 'CONFIRMED' | 'UNCLEAR' | 'MISSING';

export type VerificationStatus = 'VERIFIED' | 'INVALID' | 'UNVERIFIED';

export type RequirementCategory =
  | 'deliverable'
  | 'functionality'
  | 'content'
  | 'timeline'
  | 'budget'
  | 'responsibility'
  | 'technical'
  | 'other';

export type UnclearReasonCode =
  | 'VAGUE_QUALITY'
  | 'RELATIVE_DEADLINE'
  | 'UNSPECIFIED_QUANTITY'
  | 'AMBIGUOUS_FUNCTIONALITY'
  | 'CONFLICTING_INSTRUCTIONS'
  | 'UNCLEAR_RESPONSIBILITY'
  | 'MANUAL_REVIEW';

export interface ConfirmedRequirement {
  id: string;
  title: string;
  description: string;
  category: RequirementCategory;
  quote: string;
  startOffset?: number;
  endOffset?: number;
  verificationStatus: VerificationStatus;
  status: 'CONFIRMED';
  verified: boolean;
  needsReview?: boolean;
  templateKey?: string;
}

export interface UnclearRequirement {
  id: string;
  title: string;
  quote: string;
  startOffset?: number;
  endOffset?: number;
  verificationStatus: VerificationStatus;
  reason: string;
  reasonCode: UnclearReasonCode;
  suggestedQuestion: string;
  status: 'UNCLEAR';
  verified: boolean;
  needsReview?: boolean;
  templateKey?: string;
}

export interface MissingRequirement {
  id: string;
  title: string;
  quote: string;
  whyItMatters: string;
  suggestedQuestion: string;
  status: 'MISSING';
  templateKey?: string;
}

export interface ContradictionItem {
  id: string;
  conflictKey?: string;
  title: string;
  description: string;
  statementA: string;
  quoteA: string;
  startOffsetA?: number;
  endOffsetA?: number;
  verificationStatusA: VerificationStatus;
  statementB: string;
  quoteB: string;
  startOffsetB?: number;
  endOffsetB?: number;
  verificationStatusB: VerificationStatus;
  status: 'CONFLICT';
  resolved?: boolean;
  resolutionNote?: string;
  suggestedQuestion: string;
}

export interface PendingDecisionItem {
  id: string;
  title: string;
  question: string;
  quote: string;
  startOffset?: number;
  endOffset?: number;
  verificationStatus: VerificationStatus;
  verified: boolean;
  needsReview?: boolean;
  decisionKey?: string;
  status: 'PENDING_DECISION';
}

export interface RequirementCollection {
  confirmed: ConfirmedRequirement[];
  unclear: UnclearRequirement[];
  missing: MissingRequirement[];
  contradictions: ContradictionItem[];
  pendingDecisions?: PendingDecisionItem[];
}

export interface BriefSection {
  id: string;
  key: string;
  heading: string;
  content: string;
  hasPending?: boolean;
  edited?: boolean;
}

export interface ProjectBrief {
  title: string;
  clientName: string;
  statusLabel: string;
  dateLabel: string;
  sections: BriefSection[];
  userEdited: boolean;
  lastCompiledAt: string;
}

export interface ChecklistItem {
  id: string;
  title: string;
  description: string;
  status: 'CONFIRMED' | 'PENDING';
  sourceRequirementId?: string;
  completed: boolean;
  createdAt: string;
  updatedAt: string;
}

export type QuestionPriority = 'CRITICAL' | 'IMPORTANT' | 'OPTIONAL';

export interface ClientQuestion {
  id: string;
  text: string;
  priority: QuestionPriority;
  decisionKey?: string;
  relatedRequirementId?: string;
  reason: string;
  answered: boolean;
  answer?: string;
  userCreated?: boolean;
  userEdited?: boolean;
}

export type ClientResponseStatus =
  | 'PENDING_REVIEW'
  | 'CLARIFICATION_REQUESTED'
  | 'ACCEPTED'
  | 'REJECTED';

export interface ClientResponseItem {
  id: string;
  questionId: string;
  questionText: string;
  answer: string;
  responderName: string;
  status: ClientResponseStatus;
  clarificationNote?: string;
  submittedAt: string;
  reviewedAt?: string;
}

export type BriefVersionSource =
  | 'INITIAL'
  | 'MANUAL_EDIT'
  | 'AUTO_SYNC'
  | 'STATUS_CHANGE'
  | 'RESET'
  | 'RESTORE';

export interface BriefVersionEntry {
  version: number;
  brief: ProjectBrief;
  summary: string;
  actor: string;
  source: BriefVersionSource;
  changedSections: string[];
  shareTokenSnapshot?: string;
  createdAt: string;
}

export interface ChangeHistoryEntry {
  id: string;
  action:
    | 'CLIENT_ANSWER_ACCEPTED'
    | 'CLIENT_ANSWER_REJECTED'
    | 'CLIENT_CLARIFICATION_REQUESTED'
    | 'SHARE_CREATED'
    | 'SHARE_VIEWED'
    | 'SHARE_REVOKED'
    | 'BRIEF_EDITED'
    | 'BRIEF_APPROVED'
    | 'BRIEF_AUTO_SYNCED'
    | 'BRIEF_RESTORED';
  summary: string;
  clientQuote?: string;
  actor: string;
  version?: number;
  shareToken?: string;
  timestamp: string;
}

export interface PublicReviewDTO {
  projectType: ProjectType;
  brief: ProjectBrief;
  questions: Array<Pick<ClientQuestion, 'id' | 'text' | 'priority' | 'reason' | 'answered' | 'answer'>>;
  pendingDecisions: Array<{ id: string; title: string; question: string }>;
  clientResponses: ClientResponseItem[];
  shareExpiresAt?: string;
}

export interface AnalysisDTO {
  id: string;
  originalRequest: string;
  projectType: ProjectType;
  status: 'completed' | 'draft';
  requirements: RequirementCollection;
  brief: ProjectBrief;
  checklist: ChecklistItem[];
  questions: ClientQuestion[];
  shareToken?: string;
  shareExpiresAt?: string;
  shareRevoked?: boolean;
  clientResponses?: ClientResponseItem[];
  changeHistory?: ChangeHistoryEntry[];
  briefVersions?: BriefVersionEntry[];
  createdAt: string;
  updatedAt: string;
}
