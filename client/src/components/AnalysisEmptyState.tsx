import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAnalysisStore } from '../store/useAnalysisStore';
import { WorkspaceLayout } from './WorkspaceLayout';

interface AnalysisEmptyStateProps {
  title: string;
  description: string;
}

export const AnalysisEmptyState: React.FC<AnalysisEmptyStateProps> = ({ title, description }) => {
  const navigate = useNavigate();
  const { isLoadingAnalysis, loadError, loadAnalysis } = useAnalysisStore();

  if (isLoadingAnalysis) {
    return (
      <WorkspaceLayout>
        <div className="br-card" style={{ padding: 32, maxWidth: 640 }} role="status">
          <h1 style={{ margin: '0 0 12px', fontSize: 28 }}>Loading saved analysis…</h1>
          <p style={{ margin: 0 }}>Fetching your requirements and brief from BriefReady.</p>
        </div>
      </WorkspaceLayout>
    );
  }

  if (loadError) {
    return (
      <WorkspaceLayout>
        <div className="br-card" style={{ padding: 32, maxWidth: 640, background: '#FF8B7B' }} role="alert">
          <h1 style={{ margin: '0 0 12px', fontSize: 28 }}>Could not load analysis</h1>
          <p style={{ margin: '0 0 20px' }}>{loadError}</p>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="br-btn-primary"
              onClick={() => void loadAnalysis()}
            >
              Retry
            </button>
            <button
              type="button"
              className="br-btn-secondary"
              onClick={() => navigate('/analyze')}
            >
              Start a new analysis
            </button>
          </div>
        </div>
      </WorkspaceLayout>
    );
  }

  return (
    <WorkspaceLayout>
      <div className="br-card" style={{ padding: 32, maxWidth: 640 }}>
        <h1 style={{ margin: '0 0 12px', fontSize: 28 }}>{title}</h1>
        <p style={{ margin: '0 0 20px' }}>{description}</p>
        <button
          type="button"
          className="br-btn-primary"
          onClick={() => navigate('/analyze')}
        >
          Go to New analysis →
        </button>
      </div>
    </WorkspaceLayout>
  );
};
