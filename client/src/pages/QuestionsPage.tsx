import React, { useMemo, useState } from 'react';
import { AnalysisEmptyState } from '../components/AnalysisEmptyState';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { useAnalysisStore } from '../store/useAnalysisStore';
import type { ClientQuestion, QuestionPriority } from '../types/analysis';
import { copyToClipboard } from '../utils/clipboard';
import { buildClientOutreachMessage, buildMailtoUrl, buildWhatsAppUrl } from '../utils/outreach';

export const QuestionsPage: React.FC = () => {
  const {
    analysis,
    isSaving,
    updateQuestion,
    deleteQuestion,
    createShareLink,
    revokeShareLink,
    acceptClientResponse,
    rejectClientResponse,
    requestClarification,
    showToast,
  } = useAnalysisStore();

  const [editing, setEditing] = useState<ClientQuestion | null>(null);
  const [editText, setEditText] = useState('');
  const [editPriority, setEditPriority] = useState<QuestionPriority>('IMPORTANT');
  const [editReason, setEditReason] = useState('');
  const [editAnswer, setEditAnswer] = useState('');
  const [emailModal, setEmailModal] = useState<{
    subject: string;
    body: string;
    shareUrl: string | null;
    recipient: string;
  } | null>(null);
  const [whatsappModal, setWhatsappModal] = useState<{
    message: string;
    url: string;
    shareUrl: string | null;
    clipboardOk: boolean;
    popupBlocked: boolean;
  } | null>(null);

  const { critical, important, optional } = useMemo(() => {
    const c: ClientQuestion[] = [];
    const imp: ClientQuestion[] = [];
    const opt: ClientQuestion[] = [];
    for (const q of analysis?.questions ?? []) {
      if (q.priority === 'CRITICAL') c.push(q);
      else if (q.priority === 'IMPORTANT') imp.push(q);
      else opt.push(q);
    }
    return { critical: c, important: imp, optional: opt };
  }, [analysis?.questions]);

  if (!analysis) {
    return (
      <AnalysisEmptyState
        title="No client questions yet"
        description="Analyze a client message first to generate prioritized questions."
      />
    );
  }

  // Grouped in single useMemo pass above

  const handleCopyOne = async (text: string) => {
    const res = await copyToClipboard(text);
    if (res.ok) showToast('Question copied.', 'success');
    else showToast(res.error || 'Copy failed.', 'error');
  };

  const handleCopyAll = async () => {
    if (analysis.questions.length === 0) {
      showToast('No questions to copy.', 'info');
      return;
    }
    const ordered = [...critical, ...important, ...optional];
    const formatted = ordered.map((q, idx) => `${idx + 1}. [${q.priority}] ${q.text}`).join('\n');
    const res = await copyToClipboard(formatted);
    if (res.ok) showToast('All client questions copied.', 'success');
    else showToast(res.error || 'Copy failed.', 'error');
  };

  const ensureShareUrl = async (): Promise<string | null> => {
    if (analysis.shareToken && !analysis.shareRevoked) {
      return `${window.location.origin}/share/${analysis.shareToken}`;
    }
    const token = await createShareLink();
    return token ? `${window.location.origin}/share/${token}` : null;
  };

  const getOutreach = (shareUrl: string | null) => {
    const ordered = [...critical, ...important, ...optional];
    return buildClientOutreachMessage({
      projectTitle: analysis.brief.title || 'your project',
      clientName: analysis.brief.clientName,
      questions: ordered,
      shareUrl,
    });
  };

  const triggerMailto = (mailtoUrl: string) => {
    const link = document.createElement('a');
    link.href = mailtoUrl;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleCopyOutreach = async () => {
    const msg = getOutreach(activeShareUrl);
    if (!msg) {
      showToast('No questions to copy.', 'info');
      return;
    }
    const res = await copyToClipboard(msg.body);
    if (res.ok) showToast('Polite client message copied.', 'success');
    else showToast(res.error || 'Copy failed.', 'error');
  };

  const handleSendEmail = async () => {
    const shareUrl = await ensureShareUrl();
    const msg = getOutreach(shareUrl);
    if (!msg) {
      showToast('No questions to send.', 'info');
      return;
    }
    const mailtoUrl = buildMailtoUrl({
      subject: msg.subject,
      body: msg.body,
    });
    triggerMailto(mailtoUrl);
    setEmailModal({
      subject: msg.subject,
      body: msg.body,
      shareUrl,
      recipient: '',
    });
  };

  const handleSendWhatsApp = async () => {
    const ordered = [...critical, ...important, ...optional];
    if (ordered.length === 0) {
      showToast('No questions to send.', 'info');
      return;
    }

    const hasActiveShare = Boolean(analysis.shareToken && !analysis.shareRevoked);
    let shareUrl: string | null = hasActiveShare
      ? `${window.location.origin}/share/${analysis.shareToken}`
      : null;

    let popup: Window | null = null;
    if (hasActiveShare) {
      const msg = getOutreach(shareUrl);
      if (!msg) {
        showToast('No questions to send.', 'info');
        return;
      }
      const url = buildWhatsAppUrl(msg.body);
      popup = window.open(url, '_blank');
      if (popup) popup.opener = null;

      const clipRes = await copyToClipboard(msg.body);
      const popupBlocked = !popup || popup.closed;
      if (clipRes.ok && !popupBlocked) {
        showToast('Message copied! WhatsApp is opening — paste the message and send it.', 'success');
        return;
      }
      if (clipRes.ok) {
        showToast('Message copied! Use Open WhatsApp below if your browser blocked the popup.', 'info');
      } else {
        showToast(
          popupBlocked
            ? 'Copy permission was denied and the popup was blocked. Use the buttons below.'
            : 'WhatsApp is opening, but automatic copy failed. Use Copy message below.',
          'info'
        );
      }
      setWhatsappModal({
        message: msg.body,
        url,
        shareUrl,
        clipboardOk: clipRes.ok,
        popupBlocked,
      });
      return;
    }

    // Open a blank tab synchronously during the user click so async share-link creation is not blocked.
    popup = window.open('', '_blank');
    if (popup) popup.opener = null;

    shareUrl = await ensureShareUrl();
    if (!shareUrl) {
      if (popup && !popup.closed) popup.close();
      showToast('Could not generate a client review link. Please try again.', 'error');
      return;
    }

    const msg = getOutreach(shareUrl);
    if (!msg) {
      if (popup && !popup.closed) popup.close();
      showToast('No questions to send.', 'info');
      return;
    }

    const url = buildWhatsAppUrl(msg.body);
    const clipRes = await copyToClipboard(msg.body);

    let popupBlocked = !popup || popup.closed;
    if (!popupBlocked && popup) {
      try {
        popup.location.href = url;
      } catch {
        popupBlocked = true;
      }
    }

    if (clipRes.ok && !popupBlocked) {
      showToast('Message copied! WhatsApp is opening — paste the message and send it.', 'success');
      return;
    }

    if (clipRes.ok) {
      showToast('Message copied! Use Open WhatsApp below if your browser blocked the popup.', 'info');
    } else {
      showToast(
        popupBlocked
          ? 'Copy permission was denied and the popup was blocked. Use the buttons below.'
          : 'WhatsApp is opening, but automatic copy failed. Use Copy message below.',
        'info'
      );
    }

    setWhatsappModal({
      message: msg.body,
      url,
      shareUrl,
      clipboardOk: clipRes.ok,
      popupBlocked,
    });
  };

  const openEdit = (q: ClientQuestion) => {
    setEditing(q);
    setEditText(q.text);
    setEditPriority(q.priority);
    setEditReason(q.reason);
    setEditAnswer(q.answer ?? '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !editText.trim()) return;
    await updateQuestion(editing.id, {
      text: editText.trim(),
      priority: editPriority,
      reason: editReason.trim(),
      answer: editAnswer.trim(),
      answered: editAnswer.trim().length > 0,
    });
    setEditing(null);
  };

  const renderGroup = (
    heading: string,
    bg: string,
    items: ClientQuestion[]
  ) => (
    <section className="br-card">
      <h2 style={{ margin: 0, padding: '8px 16px', fontSize: 18, background: bg }}>
        {heading} ({items.length})
      </h2>
      {items.length === 0 ? (
        <div style={{ padding: 16, borderTop: '2px solid #111', color: '#333' }}>
          No questions in this priority group.
        </div>
      ) : (
        items.map((q) => (
          <div
            key={q.id}
            style={{
              display: 'flex',
              gap: 12,
              alignItems: 'center',
              padding: '10px 16px',
              borderTop: '2px solid #111',
            }}
          >
            <div style={{ flex: 1 }}>
              <div>{q.text}</div>
              {q.reason && (
                <div style={{ fontSize: 13, color: '#333', marginTop: 2 }}>{q.reason}</div>
              )}
              {q.answered && q.answer && (
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    background: '#00E676',
                    border: '1px solid #111',
                    display: 'inline-block',
                    padding: '2px 8px',
                    marginTop: 6,
                  }}
                >
                  Answered: {q.answer}
                </div>
              )}
            </div>
            <button
              type="button"
              className="br-btn-link"
              aria-label={`Copy: ${q.text}`}
              onClick={() => void handleCopyOne(q.text)}
            >
              Copy
            </button>
            <button
              type="button"
              className="br-icon-btn"
              aria-label="Edit or delete question"
              onClick={() => openEdit(q)}
            >
              ⋯
            </button>
          </div>
        ))
      )}
    </section>
  );

  const activeShareUrl =
    analysis.shareToken && !analysis.shareRevoked
      ? `${window.location.origin}/share/${analysis.shareToken}`
      : null;

  const handleCopyShareLink = async () => {
    const token =
      analysis.shareToken && !analysis.shareRevoked
        ? analysis.shareToken
        : await createShareLink();
    if (!token) return;
    const url = `${window.location.origin}/share/${token}`;
    const res = await copyToClipboard(url);
    if (res.ok) showToast('Client review link copied.', 'success');
    else showToast(res.error || 'Copy failed.', 'error');
  };

  const clientResponses = analysis.clientResponses ?? [];
  const pendingResponses = clientResponses.filter((r) => r.status === 'PENDING_REVIEW');

  return (
    <WorkspaceLayout>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
          flexWrap: 'wrap',
        }}
      >
        <h1 style={{ margin: 0 }}>Questions for your client</h1>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="br-btn-secondary"
            style={!activeShareUrl ? { background: '#FFD23F' } : undefined}
            disabled={isSaving}
            onClick={() => void handleCopyShareLink()}
          >
            {activeShareUrl ? 'Copy review link' : 'Share for review'}
          </button>
          {!activeShareUrl && (
        <section
          className="br-card"
          style={{ padding: '10px 16px', background: '#FFF4E0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <span>
            <strong>Client collaboration:</strong> Generate a no-login review link so your client can view the brief and answer these questions directly.
          </span>
        </section>
      )}

      {activeShareUrl && (
            <button
              type="button"
              className="br-btn-secondary"
              style={{ background: '#FF8B7B' }}
              disabled={isSaving}
              onClick={() => void revokeShareLink()}
            >
              Revoke link
            </button>
          )}
          <button
            type="button"
            className="br-btn-secondary"
            onClick={() => void handleCopyOutreach()}
          >
            Copy client message
          </button>
          <button
            type="button"
            className="br-btn-secondary"
            disabled={isSaving}
            onClick={() => void handleSendEmail()}
          >
            Email
          </button>
          <button
            type="button"
            className="br-btn-secondary"
            disabled={isSaving}
            onClick={() => void handleSendWhatsApp()}
          >
            WhatsApp
          </button>
          <button
            type="button"
            className="br-btn-primary"
            onClick={() => void handleCopyAll()}
          >
            Copy all
          </button>
        </div>
      </div>

      {!activeShareUrl && (
        <section
          className="br-card"
          style={{ padding: '10px 16px', background: '#FFF4E0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}
        >
          <span>
            <strong>Client collaboration:</strong> Generate a no-login review link so your client can view the brief and answer these questions directly.
          </span>
        </section>
      )}

      {activeShareUrl && (
        <section className="br-card" style={{ padding: '12px 16px', background: '#FFF4E0' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong>Client review link active:</strong>{' '}
              <a href={activeShareUrl} target="_blank" rel="noreferrer" className="br-meta" style={{ wordBreak: 'break-all' }}>
                {activeShareUrl}
              </a>
            </div>
            <span className="br-badge" style={{ background: '#5CE08A', border: '1px solid #111', padding: '2px 8px' }}>
              {pendingResponses.length} pending review
            </span>
          </div>
        </section>
      )}

      {clientResponses.length > 0 && (
        <section className="br-card" aria-label="Client responses">
          <h2 style={{ margin: 0, padding: '8px 16px', fontSize: 18, background: '#FFD23F' }}>
            Client responses ({clientResponses.length})
          </h2>
          {clientResponses.map((resp) => (
            <div
              key={resp.id}
              style={{
                padding: '12px 16px',
                borderTop: '2px solid #111',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ flex: 1, minWidth: 220 }}>
                <div style={{ fontSize: 13, color: '#333' }}>
                  <strong>{resp.responderName}</strong> answered: <em>{resp.questionText}</em>
                </div>
                <div style={{ marginTop: 4, fontWeight: 600 }}>“{resp.answer}”</div>
                <div className="br-meta" style={{ fontSize: 12, marginTop: 4 }}>
                  {resp.status === 'PENDING_REVIEW'
                    ? 'Awaiting your review'
                    : resp.status === 'CLARIFICATION_REQUESTED'
                      ? 'Clarification requested'
                      : resp.status === 'ACCEPTED'
                        ? 'Accepted into brief'
                        : 'Declined'}{' '}
                  · Submitted {new Date(resp.submittedAt).toLocaleString()}
                </div>
              </div>
              {resp.status === 'PENDING_REVIEW' ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="br-btn-secondary"
                    style={{ background: '#5CE08A', minHeight: 38 }}
                    disabled={isSaving}
                    onClick={() => void acceptClientResponse(resp.id)}
                  >
                    Accept
                  </button>
                  <button
                    type="button"
                    className="br-btn-secondary"
                    style={{ background: '#FFC53D', minHeight: 38 }}
                    disabled={isSaving}
                    onClick={() =>
                      void requestClarification(
                        resp.id,
                        'Could you please provide more specific details?'
                      )
                    }
                  >
                    Request clarification
                  </button>
                  <button
                    type="button"
                    className="br-btn-secondary"
                    style={{ background: '#FF8B7B', minHeight: 38 }}
                    disabled={isSaving}
                    onClick={() => void rejectClientResponse(resp.id)}
                  >
                    Decline
                  </button>
                </div>
              ) : (
                <span
                  className="br-badge"
                  style={{
                    background:
                      resp.status === 'ACCEPTED'
                        ? '#5CE08A'
                        : resp.status === 'CLARIFICATION_REQUESTED'
                          ? '#FFC53D'
                          : '#FF8B7B',
                    border: '1px solid #111',
                    padding: '2px 8px',
                  }}
                >
                  {resp.status === 'ACCEPTED'
                    ? 'Accepted'
                    : resp.status === 'CLARIFICATION_REQUESTED'
                      ? 'Clarification requested'
                      : 'Declined'}
                </span>
              )}
            </div>
          ))}
        </section>
      )}

      {renderGroup('Critical', '#FF8B7B', critical)}
      {renderGroup('Important', '#FFC53D', important)}
      {renderGroup('Optional', '#FFFFFF', optional)}

      {editing && (
        <div className="br-modal-backdrop" role="dialog" aria-modal="true" aria-label="Edit question">
          <form className="br-modal" onSubmit={handleSaveEdit}>
            <h2 style={{ margin: 0, fontSize: 22 }}>Edit client question</h2>
            <label>
              <strong>Question</strong>
              <textarea
                className="br-textarea"
                rows={3}
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                required
              />
            </label>
            <label>
              <strong>Priority</strong>
              <select
                className="br-select"
                value={editPriority}
                onChange={(e) => setEditPriority(e.target.value as QuestionPriority)}
              >
                <option value="CRITICAL">Critical</option>
                <option value="IMPORTANT">Important</option>
                <option value="OPTIONAL">Optional</option>
              </select>
            </label>
            <label>
              <strong>Why it matters</strong>
              <input
                className="br-input"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
              />
            </label>
            <label>
              <strong>Client&apos;s answer (auto-updates Brief)</strong>
              <textarea
                className="br-textarea"
                rows={2}
                placeholder="Paste or type the client's reply here..."
                value={editAnswer}
                onChange={(e) => setEditAnswer(e.target.value)}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <button
                type="button"
                className="br-btn-secondary"
                style={{ background: '#FF8B7B' }}
                disabled={isSaving}
                onClick={async () => {
                  await deleteQuestion(editing.id);
                  setEditing(null);
                }}
              >
                Delete
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="br-btn-secondary"
                  onClick={() => setEditing(null)}
                >
                  Cancel
                </button>
                <button type="submit" className="br-btn-primary" disabled={isSaving}>
                  Save
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
      {emailModal && (
        <div className="br-modal-backdrop" role="dialog" aria-modal="true" aria-label="Email client outreach">
          <div className="br-modal">
            <h2 style={{ margin: 0, fontSize: 22 }}>Email client</h2>
            <p style={{ margin: 0, fontSize: 14, color: '#333' }}>
              Your browser was asked to open your default email app. If no email handler is
              configured, copy the email content or review link below.
            </p>
            <label>
              <strong>Recipient email (optional)</strong>
              <input
                type="email"
                className="br-input"
                placeholder="client@example.com"
                value={emailModal.recipient}
                onChange={(e) =>
                  setEmailModal((prev) => (prev ? { ...prev, recipient: e.target.value } : null))
                }
              />
            </label>
            <label>
              <strong>Subject</strong>
              <input className="br-input" value={emailModal.subject} readOnly />
            </label>
            <label>
              <strong>Email body</strong>
              <textarea className="br-textarea" rows={6} value={emailModal.body} readOnly />
            </label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="br-btn-secondary"
                  onClick={async () => {
                    const fullText = `Subject: ${emailModal.subject}\n\n${emailModal.body}`;
                    const res = await copyToClipboard(fullText);
                    if (res.ok) showToast('Email content copied.', 'success');
                    else showToast(res.error || 'Copy failed.', 'error');
                  }}
                >
                  Copy email content
                </button>
                {emailModal.shareUrl && (
                  <button
                    type="button"
                    className="br-btn-secondary"
                    onClick={async () => {
                      const res = await copyToClipboard(emailModal.shareUrl!);
                      if (res.ok) showToast('Review link copied.', 'success');
                      else showToast(res.error || 'Copy failed.', 'error');
                    }}
                  >
                    Copy review link
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a
                  className="br-btn-primary"
                  style={{ minHeight: 44, padding: '0 16px', fontSize: 15 }}
                  href={buildMailtoUrl({
                    recipient: emailModal.recipient,
                    subject: emailModal.subject,
                    body: emailModal.body,
                  })}
                >
                  Open email app
                </a>
                <button
                  type="button"
                  className="br-btn-secondary"
                  onClick={() => setEmailModal(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {whatsappModal && (
        <div className="br-modal-backdrop" role="dialog" aria-modal="true" aria-label="WhatsApp client outreach">
          <div className="br-modal">
            <h2 style={{ margin: 0, fontSize: 22 }}>Share via WhatsApp</h2>
            <p style={{ margin: 0, fontSize: 14, color: '#333' }}>
              {whatsappModal.popupBlocked && !whatsappModal.clipboardOk
                ? 'Your browser blocked the popup and clipboard access was unavailable. Copy the message below and click Open WhatsApp.'
                : whatsappModal.popupBlocked
                ? 'Your message was copied to the clipboard, but your browser blocked the WhatsApp popup. Click Open WhatsApp below to continue.'
                : 'WhatsApp was asked to open with your message, but automatic clipboard copy was unavailable. You can copy the message below.'}
            </p>
            <label>
              <strong>Prepared WhatsApp message</strong>
              <textarea
                className="br-textarea"
                rows={8}
                readOnly
                value={whatsappModal.message}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="br-btn-secondary"
                  onClick={async () => {
                    const res = await copyToClipboard(whatsappModal.message);
                    if (res.ok) {
                      setWhatsappModal((prev) => (prev ? { ...prev, clipboardOk: true } : null));
                      showToast('WhatsApp message copied.', 'success');
                    } else {
                      showToast(res.error || 'Copy failed.', 'error');
                    }
                  }}
                >
                  Copy message
                </button>
                {whatsappModal.shareUrl && (
                  <button
                    type="button"
                    className="br-btn-secondary"
                    onClick={async () => {
                      const res = await copyToClipboard(whatsappModal.shareUrl!);
                      if (res.ok) showToast('Review link copied.', 'success');
                      else showToast(res.error || 'Copy failed.', 'error');
                    }}
                  >
                    Copy review link
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a
                  className="br-btn-primary"
                  style={{ minHeight: 44, padding: '0 16px', fontSize: 15 }}
                  href={whatsappModal.url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open WhatsApp
                </a>
                <button
                  type="button"
                  className="br-btn-secondary"
                  onClick={() => setWhatsappModal(null)}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </WorkspaceLayout>
  );
};
