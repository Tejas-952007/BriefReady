import React, { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { getCategorySample } from '../constants/sampleRequests';
import { useVoiceDictation } from '../hooks/useVoiceDictation';
import { MAX_REQUEST_CHARS, useAnalysisStore } from '../store/useAnalysisStore';
import type { ProjectType } from '../types/analysis';

const PROJECT_TYPE_META: Record<ProjectType, { label: string; description: string }> = {
  website: {
    label: 'Website',
    description: 'Marketing sites, portfolios, and informational pages.',
  },
  ecommerce: {
    label: 'E-commerce',
    description: 'Online stores, product catalogs, checkout, and payments.',
  },
  mobile: {
    label: 'Mobile App',
    description: 'iOS, Android, or cross-platform mobile applications.',
  },
  saas: {
    label: 'SaaS',
    description: 'Multi-tenant web apps, subscriptions, roles, SSO, and billing.',
  },
  branding: {
    label: 'Branding',
    description: 'Brand identity, logos, colour palette, typography, and guidelines.',
  },
  uiux: {
    label: 'UI/UX Design',
    description: 'Wireframes, Figma prototypes, and design systems.',
  },
  software: {
    label: 'Software Development',
    description: 'Custom internal tools, APIs, dashboards, and systems.',
  },
  general: {
    label: 'General Project',
    description: 'Events, consulting, or multi-disciplinary client work.',
  },
};

export const AnalyzePage: React.FC = () => {
  const navigate = useNavigate();
  const {
    draftRequest,
    projectType,
    isAnalyzing,
    error,
    setDraftRequest,
    setProjectType,
    insertCategorySample,
    clearDraft,
    analyzeRequest,
    showToast,
  } = useAnalysisStore();

  const categorySample = getCategorySample(projectType);

  const handleVoiceText = useCallback(
    (nextText: string) => {
      setDraftRequest(nextText.slice(0, MAX_REQUEST_CHARS));
    },
    [setDraftRequest]
  );

  const {
    isSupported: isVoiceSupported,
    isListening,
    toggle: toggleVoice,
    stop: stopVoice,
  } = useVoiceDictation({
    getText: () => useAnalysisStore.getState().draftRequest,
    onTextChange: handleVoiceText,
    onError: (msg) => showToast(msg, 'error'),
  });

  const handleAnalyze = async () => {
    stopVoice();
    const result = await analyzeRequest();
    if (result) {
      navigate('/results');
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleAnalyze();
    }
  };

  return (
    <WorkspaceLayout>
      <div
        style={{
          maxWidth: 780,
          width: '100%',
          alignSelf: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h1 style={{ margin: 0 }}>New analysis</h1>
        </div>

        {error && (
          <div
            role="alert"
            style={{
              background: '#FF8B7B',
              border: '2px solid #111',
              padding: '12px 16px',
              fontWeight: 600,
            }}
          >
            {error}
          </div>
        )}

        <section className="br-card">
          <label
            htmlFor="client-request-input"
            style={{
              display: 'block',
              padding: '16px 24px',
              fontFamily: 'var(--font-display)',
              fontSize: 17,
              fontWeight: 600,
              letterSpacing: '-0.015em',
              borderBottom: '2px solid #111',
            }}
          >
            Step 1: Paste the client’s message exactly as received
          </label>

          <div style={{ padding: '8px 24px 0' }}>
            <button
              type="button"
              className="br-btn-link"
              aria-label={categorySample.ariaLabel}
              onClick={() => insertCategorySample(projectType)}
            >
              {categorySample.label}
            </button>
          </div>

          <div style={{ padding: '16px 24px 24px' }}>
            <div style={{ position: 'relative' }}>
              <textarea
                id="client-request-input"
                value={draftRequest}
                onChange={(e) => setDraftRequest(e.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={MAX_REQUEST_CHARS}
                placeholder="Example: I need a modern website for my restaurant with online ordering…"
                style={{
                  width: '100%',
                  height: 200,
                  padding: '16px 48px 42px 16px',
                  border: '2px solid #111',
                  borderRadius: 0,
                  font: "400 16px/1.55 var(--font-body)",
                  resize: 'vertical',
                }}
              />
              {isVoiceSupported && (
                <button
                  type="button"
                  aria-pressed={isListening}
                  aria-label={isListening ? 'Stop voice dictation' : 'Voice to text'}
                  title={isListening ? 'Listening… click to stop' : 'Voice to text'}
                  onClick={toggleVoice}
                  disabled={isAnalyzing}
                  style={{
                    position: 'absolute',
                    right: 12,
                    bottom: 14,
                    width: 28,
                    height: 28,
                    padding: 0,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: isListening ? '#FFD23F' : '#FFFDF7',
                    color: '#111',
                    border: isListening ? '1.5px solid #111' : '1px solid rgba(17,17,17,0.28)',
                    cursor: isAnalyzing ? 'not-allowed' : 'pointer',
                  }}
                >
                  {isListening ? (
                    <span className="br-voice-bars" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : (
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
                      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                      <line x1="12" x2="12" y1="19" y2="22" />
                    </svg>
                  )}
                </button>
              )}
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 12,
                alignItems: 'center',
                marginTop: 8,
                flexWrap: 'wrap',
              }}
            >
              <span className="br-meta">
                Only paste what you may share. Deterministic quote verification runs locally.
              </span>
              <span
                className="br-badge"
                style={{
                  background: '#FFF4E0',
                  border: '1px solid #111',
                  padding: '2px 8px',
                }}
              >
                {draftRequest.length.toLocaleString()} / {MAX_REQUEST_CHARS.toLocaleString()}
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
              padding: '16px 24px',
              borderTop: '2px solid #111',
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                <span>Project type</span>
                <select
                  aria-label="Project type"
                  value={projectType}
                  onChange={(e) => setProjectType(e.target.value as ProjectType)}
                  className="br-select"
                  style={{ width: 'auto', minHeight: 44, fontWeight: 600 }}
                >
                  {(Object.keys(PROJECT_TYPE_META) as ProjectType[]).map((key) => (
                    <option key={key} value={key}>
                      {PROJECT_TYPE_META[key].label}
                    </option>
                  ))}
                </select>
              </label>
              <span className="br-meta" style={{ fontSize: 12 }}>
                {PROJECT_TYPE_META[projectType].description}
              </span>
            </div>

            <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="br-btn-secondary"
                onClick={clearDraft}
                disabled={isAnalyzing || draftRequest.length === 0}
              >
                Clear
              </button>
              <button
                type="button"
                className="br-btn-primary"
                onClick={() => void handleAnalyze()}
                disabled={isAnalyzing}
              >
                {isAnalyzing ? 'Analyzing & verifying quotes…' : 'Analyze request'}
              </button>
            </div>
          </div>
        </section>

        <p style={{ margin: 0, textAlign: 'center', color: '#333' }}>
          Tip: include what they need, key features, any deadline and who provides what. (Ctrl+Enter
          to analyze)
        </p>
      </div>
    </WorkspaceLayout>
  );
};
