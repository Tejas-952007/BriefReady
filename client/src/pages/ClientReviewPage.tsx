import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { analysisApi, extractApiError } from '../services/api';
import type { PublicReviewData } from '../types/analysis';

function highlightClientEvidence(text: string): React.ReactNode {
  const parts = text.split(/(To be confirmed\.?|\[Client-provided\])/gi);
  return parts.map((part, idx) => {
    if (/^to be confirmed\.?$/i.test(part)) {
      return (
        <em key={idx} className="brief-tbc">
          {part}
        </em>
      );
    }
    if (/^\[client-provided\]$/i.test(part)) {
      return (
        <span
          key={idx}
          className="br-badge"
          style={{
            background: '#5CE08A',
            border: '1px solid #111',
            padding: '1px 6px',
            marginLeft: 4,
          }}
        >
          Client-provided
        </span>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export const ClientReviewPage: React.FC = () => {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<PublicReviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [responderName, setResponderName] = useState('');
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitBanner, setSubmitBanner] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!token) {
        setError('Review link is missing.');
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await analysisApi.getPublicReview(token);
        if (active) setData(res);
      } catch (err) {
        if (active) setError(extractApiError(err));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !data || submitting) return;

    const answers = Object.entries(draftAnswers)
      .map(([questionId, answer]) => ({ questionId, answer: answer.trim() }))
      .filter((a) => a.answer.length > 0);

    if (answers.length === 0) {
      setSubmitBanner('Please enter an answer for at least one open question.');
      return;
    }

    setSubmitting(true);
    setSubmitBanner(null);
    try {
      const updated = await analysisApi.submitPublicResponse(
        token,
        responderName.trim() || 'Client',
        answers
      );
      setData(updated);
      setDraftAnswers({});
      setSubmitBanner('Thank you! Your answers were submitted for project owner review.');
    } catch (err) {
      setSubmitBanner(extractApiError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh', background: '#FFF4E0', color: '#111', padding: '16px 16px 48px' }}>
      <div style={{ maxWidth: 920, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 24 }}>
        <header
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            paddingBottom: 12,
            borderBottom: '3px solid #111',
            flexWrap: 'wrap',
          }}
        >
          <Link to="/" aria-label="BriefReady Home">
            <img
              src="/assets/briefready-logo.webp"
              alt="BriefReady"
              style={{ height: 42, width: 'auto', maxWidth: 220, objectFit: 'contain' }}
            />
          </Link>
          <span
            className="br-badge"
            style={{ background: '#FFD23F', border: '2px solid #111', padding: '4px 10px' }}
          >
            CLIENT REVIEW · NO ACCOUNT REQUIRED
          </span>
        </header>

        {loading && (
          <div className="br-card" style={{ padding: 32 }}>
            <strong>Loading shared project brief…</strong>
          </div>
        )}

        {!loading && error && (
          <div className="br-card" style={{ padding: 32, background: '#FF8B7B' }} role="alert">
            <h1 style={{ margin: '0 0 8px' }}>Review link unavailable</h1>
            <p style={{ margin: 0 }}>{error}</p>
          </div>
        )}

        {!loading && data && (
          <>
            <section className="br-card" style={{ padding: '24px 28px', display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <span className="br-badge" style={{ background: '#EEF0FA', border: '1px solid #111', padding: '2px 8px' }}>
                  {data.brief.statusLabel} · {data.brief.dateLabel}
                </span>
                <span className="br-meta">Category: {data.projectType}</span>
              </div>
              <h1 style={{ margin: 0 }}>{data.brief.title}</h1>
              <div className="br-meta">
                Client: <strong>{data.brief.clientName}</strong>
              </div>

              {data.brief.sections.map((sec) => (
                <div key={sec.id} style={{ borderTop: '2px solid #111', paddingTop: 12 }}>
                  <h2 style={{ margin: '0 0 6px', fontSize: 17 }}>{sec.heading}</h2>
                  <p style={{ margin: 0, lineHeight: 1.6 }}>{highlightClientEvidence(sec.content)}</p>
                </div>
              ))}
            </section>

            <section className="br-card" style={{ padding: '24px 28px' }}>
              <h2 style={{ margin: '0 0 8px' }}>Open Questions & Pending Scope Decisions</h2>
              <p style={{ margin: '0 0 16px', color: '#333' }}>
                Your answers are recorded verbatim for the project owner to review and accept into the brief.
              </p>

              {submitBanner && (
                <div
                  role="status"
                  style={{
                    marginBottom: 16,
                    padding: '10px 14px',
                    border: '2px solid #111',
                    background: submitBanner.startsWith('Thank you') ? '#5CE08A' : '#FFC53D',
                    fontWeight: 600,
                  }}
                >
                  {submitBanner}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <label>
                  <strong>Your name or role</strong>
                  <input
                    className="br-input"
                    value={responderName}
                    onChange={(e) => setResponderName(e.target.value)}
                    placeholder="e.g. Sarah (Client)"
                    style={{ marginTop: 4 }}
                  />
                </label>

                {data.questions.length === 0 ? (
                  <p style={{ margin: 0 }}>All questions have been resolved.</p>
                ) : (
                  data.questions.map((q) => {
                    const existingResp = [...data.clientResponses]
                      .reverse()
                      .find((r) => r.questionId === q.id);
                    return (
                      <div
                        key={q.id}
                        style={{
                          border: '2px solid #111',
                          padding: 14,
                          background: '#FFF4E0',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 8,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                          <strong>{q.text}</strong>
                          <span
                            className="br-badge"
                            style={{
                              background:
                                q.priority === 'CRITICAL'
                                  ? '#FF8B7B'
                                  : q.priority === 'IMPORTANT'
                                    ? '#FFC53D'
                                    : '#fff',
                              border: '1px solid #111',
                              padding: '1px 6px',
                            }}
                          >
                            {q.priority}
                          </span>
                        </div>
                        {q.reason && <div style={{ fontSize: 13, color: '#333' }}>{q.reason}</div>}

                        {q.answered && q.answer && (
                          <div style={{ background: '#5CE08A', border: '1px solid #111', padding: '6px 10px', fontSize: 14 }}>
                            <strong>Accepted answer:</strong> {q.answer}
                          </div>
                        )}

                        {existingResp && existingResp.status === 'PENDING_REVIEW' && (
                          <div style={{ background: '#FFC53D', border: '1px solid #111', padding: '6px 10px', fontSize: 14 }}>
                            <span
                              className="br-badge"
                              style={{ background: '#fff', border: '1px solid #111', padding: '1px 6px', marginRight: 8 }}
                            >
                              Awaiting Review
                            </span>
                            “{existingResp.answer}”
                          </div>
                        )}

                        {existingResp && existingResp.status === 'REJECTED' && (
                          <div style={{ background: '#FF8B7B', border: '1px solid #111', padding: '6px 10px', fontSize: 14 }}>
                            <span
                              className="br-badge"
                              style={{ background: '#fff', border: '1px solid #111', padding: '1px 6px', marginRight: 8 }}
                            >
                              Declined
                            </span>
                            <span>Please submit a revised answer below.</span>
                            <span style={{ display: 'block', marginTop: 4 }}>
                              Previous answer: “{existingResp.answer}”
                            </span>
                          </div>
                        )}

                        {existingResp && existingResp.status === 'CLARIFICATION_REQUESTED' && (
                          <div style={{ background: '#FF8B7B', border: '1px solid #111', padding: '6px 10px', fontSize: 14 }}>
                            <strong>Clarification requested:</strong>{' '}
                            {existingResp.clarificationNote || 'Please provide more detail.'}{' '}
                            <span style={{ display: 'block', marginTop: 2 }}>
                              Previous answer: “{existingResp.answer}”
                            </span>
                          </div>
                        )}

                        <textarea
                          className="br-textarea"
                          rows={2}
                          aria-label={`Answer for: ${q.text}`}
                          placeholder="Type your answer here…"
                          value={draftAnswers[q.id] ?? ''}
                          onChange={(e) =>
                            setDraftAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                        />
                      </div>
                    );
                  })
                )}

                {data.questions.length > 0 && (
                  <div>
                    <button type="submit" className="br-btn-primary" disabled={submitting}>
                      {submitting ? 'Submitting…' : 'Submit answers for review'}
                    </button>
                  </div>
                )}
              </form>
            </section>
          </>
        )}
      </div>
    </div>
  );
};
