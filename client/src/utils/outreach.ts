import type { ClientQuestion } from '../types/analysis';

export interface OutreachMessage {
  subject: string;
  body: string;
}

export function buildClientOutreachMessage(params: {
  projectTitle: string;
  clientName?: string;
  questions: ClientQuestion[];
  shareUrl?: string | null;
}): OutreachMessage | null {
  const { projectTitle, clientName, questions, shareUrl } = params;
  if (questions.length === 0) return null;

  const pending = questions.filter((q) => !q.answered);
  const targetQuestions = pending.length > 0 ? pending : questions;

  const cleanClient =
    clientName && clientName !== 'To be confirmed' ? clientName.trim() : '';
  const greeting = cleanClient ? `Hi ${cleanClient} team,` : 'Hi,';
  const title = projectTitle.trim() || 'your project';

  const lines = [
    greeting,
    '',
    `Thanks for sharing the details for ${title}. Before we finalize the scope, timeline, and estimate, could you please clarify these quick points?`,
    '',
    ...targetQuestions.map((q, idx) => `${idx + 1}. ${q.text}`),
  ];

  if (shareUrl) {
    lines.push('', `You can review the brief and submit your answers directly here: ${shareUrl}`);
  }

  lines.push(
    '',
    'Once we have your answers, we can lock the brief and get started right away.',
    '',
    'Best regards,'
  );

  return {
    subject: `Quick scope questions — ${title}`,
    body: lines.join('\n'),
  };
}

export function buildMailtoUrl(params: {
  recipient?: string;
  subject: string;
  body: string;
}): string {
  const cleanRecipient = (params.recipient ?? '').trim();
  const normalizedBody = params.body.replace(/\r?\n/g, '\r\n');
  const encodedSubject = encodeURIComponent(params.subject);
  const encodedBody = encodeURIComponent(normalizedBody);
  const recipientPart = cleanRecipient ? encodeURIComponent(cleanRecipient) : '';
  return `mailto:${recipientPart}?subject=${encodedSubject}&body=${encodedBody}`;
}

export function buildWhatsAppUrl(message: string): string {
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
