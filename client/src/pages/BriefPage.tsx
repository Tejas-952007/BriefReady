import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnalysisEmptyState } from '../components/AnalysisEmptyState';
import { BriefDocument } from '../components/brief/BriefDocument';
import { DownloadDropdown } from '../components/brief/DownloadDropdown';
import { WorkspaceLayout } from '../components/WorkspaceLayout';
import { briefToMarkdownString } from '../exporters/MarkdownExporter';
import { useAnalysisStore } from '../store/useAnalysisStore';
import type { BriefSection, BriefVersionSource } from '../types/analysis';
import { buildStructuredBrief } from '../utils/briefDocumentBuilder';
import { copyToClipboard } from '../utils/clipboard';

const SOURCE_LABELS: Record<BriefVersionSource, string> = {
  INITIAL: 'Initial AI',
  MANUAL_EDIT: 'Manual edit',
  AUTO_SYNC: 'Auto-sync',
  STATUS_CHANGE: 'Status',
  RESET: 'Reset',
  RESTORE: 'Restored',
};

export const BriefPage: React.FC = () => {
  const {
    analysis,
    isSaving,
    saveBrief,
    resetBrief,
    restoreBriefVersion,
    createShareLink,
    showToast,
  } = useAnalysisStore();

  const [title, setTitle] = useState('');
  const [clientName, setClientName] = useState('To be confirmed');
  const [sections, setSections] = useState<BriefSection[]>([]);
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [activeSectionId, setActiveSectionId] = useState<string>('s1');
  const [confirmReset, setConfirmReset] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState<'versions' | 'activity'>('versions');
  const [expandedDiffVersion, setExpandedDiffVersion] = useState<number | null>(null);
  const [previewVersionNumber, setPreviewVersionNumber] = useState<number | null>(null);

  useEffect(() => {
    if (!analysis) return;
    setTitle(analysis.brief.title);
    setClientName(analysis.brief.clientName);
    setSections(analysis.brief.sections);
    if (analysis.brief.sections[0]) {
      setActiveSectionId(analysis.brief.sections[0].id);
    }
  }, [analysis]);

  const structuredDoc = useMemo(() => {
    if (!analysis) return null;
    return buildStructuredBrief(analysis, title, clientName, sections);
  }, [analysis, title, clientName, sections]);

  const hasUnsavedChanges = useMemo(() => {
    if (!analysis) return false;
    if (title !== analysis.brief.title) return true;
    if (clientName !== analysis.brief.clientName) return true;
    if (sections.length !== analysis.brief.sections.length) return true;
    return sections.some((s, idx) => {
      const orig = analysis.brief.sections[idx];
      return !orig || s.heading !== orig.heading || s.content !== orig.content;
    });
  }, [analysis, title, clientName, sections]);

  if (!analysis || !structuredDoc) {
    return (
      <AnalysisEmptyState
        title="No project brief yet"
        description="Analyze a client message first to compile a structured project brief."
      />
    );
  }

  const isApproved = analysis.brief.statusLabel === 'APPROVED';

  const handleToggleStatus = async () => {
    const nextStatus = isApproved ? 'DRAFT' : 'APPROVED';
    await saveBrief({
      title: title.trim() || 'Project Brief',
      clientName: clientName.trim() || 'To be confirmed',
      statusLabel: nextStatus,
      sections,
    });
  };

  const handleSave = async () => {
    await saveBrief({
      title: title.trim() || 'Project Brief',
      clientName: clientName.trim() || 'To be confirmed',
      sections,
    });
    setEditingSectionId(null);
  };

  const handleCopyBrief = async () => {
    const md = briefToMarkdownString(structuredDoc);
    const res = await copyToClipboard(md);
    if (res.ok) {
      showToast('Complete brief copied to clipboard.', 'success');
    } else {
      showToast(res.error || 'Copy failed.', 'error');
    }
  };

  const handleScrollToSection = (id: string) => {
    setActiveSectionId(id);
    const el = document.getElementById(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSaveSectionEdit = async (id: string, heading: string, content: string) => {
    const nextSections = sections.map((s) =>
      s.id === id ? { ...s, heading, content, edited: true } : s
    );
    setSections(nextSections);
    setEditingSectionId(null);
    await saveBrief({
      title: title.trim() || 'Project Brief',
      clientName: clientName.trim() || 'To be confirmed',
      sections: nextSections,
    });
  };

  const handleRemoveSection = async (id: string) => {
    if (sections.length <= 1) return;
    const nextSections = sections.filter((s) => s.id !== id);
    setSections(nextSections);
    setEditingSectionId(null);
    await saveBrief({
      title: title.trim() || 'Project Brief',
      clientName: clientName.trim() || 'To be confirmed',
      sections: nextSections,
    });
  };

  const handleAddSection = () => {
    const nextNum = sections.length + 1;
    const newSec: BriefSection = {
      id: `s-${Date.now()}`,
      key: `custom_${Date.now()}`,
      heading: `${nextNum}. Additional notes`,
      content: 'To be confirmed.',
    };
    setSections((prev) => [...prev, newSec]);
    setEditingSectionId(newSec.id);
    setActiveSectionId(newSec.id);
  };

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

  const changeHistory = analysis.changeHistory ?? [];
  const briefVersions = analysis.briefVersions ?? [];
  const latestVersion = briefVersions.length > 0 ? briefVersions[briefVersions.length - 1].version : 1;
  const previewVersion =
    previewVersionNumber !== null
      ? briefVersions.find((v) => v.version === previewVersionNumber) ?? null
      : null;

  const handleExportVersionPdf = async (ver: (typeof briefVersions)[number]) => {
    try {
      const versionDoc = buildStructuredBrief(
        analysis,
        ver.brief.title,
        ver.brief.clientName,
        ver.brief.sections
      );
      const { exportBriefToPdf } = await import('../exporters/PdfExporter');
      const filename = await exportBriefToPdf(versionDoc);
      showToast(`Downloaded v${ver.version} (${filename})`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to export PDF.', 'error');
    }
  };

  return (
    <WorkspaceLayout>
      <div className="brief-page-grid">
        {/* MIDDLE COLUMN: Title, Outstanding Box, Contents Navigation */}
        <aside className="brief-middle-col">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.15 }}>Your project brief</h1>
            <span
              className="br-badge"
              style={{ background: '#FFD23F', border: '2px solid #111', fontWeight: 800, padding: '2px 8px' }}
              title="Current brief version"
            >
              v{latestVersion}
            </span>
          </div>

          <div className="brief-open-box">
            <strong style={{ fontSize: 17 }}>
              {structuredDoc.openItemsCount} items still open
            </strong>
            <br />
            <Link
              to="/questions"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 36,
                color: '#111',
                fontWeight: 700,
                marginTop: 4,
              }}
            >
              See client questions →
            </Link>
          </div>

          <nav aria-label="Brief sections" className="brief-contents-nav">
            <strong style={{ marginBottom: 6 }}>Contents</strong>
            {structuredDoc.sections.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className={`brief-contents-link${activeSectionId === sec.id ? ' active' : ''}`}
                onClick={(e) => {
                  e.preventDefault();
                  handleScrollToSection(sec.id);
                }}
              >
                {sec.numberLabel.replace(/\.0$/, '')}. {sec.heading}
              </a>
            ))}
          </nav>
        </aside>

        {/* RIGHT COLUMN: Action Bar + Project Requirements Report */}
        <div className="brief-right-col">
          <div className="brief-action-bar">
            <button
              type="button"
              className="br-btn-secondary"
              onClick={() => void handleCopyShareLink()}
              disabled={isSaving}
            >
              {analysis.shareToken && !analysis.shareRevoked ? 'Copy review link' : 'Share for review'}
            </button>

            <button
              type="button"
              className="br-btn-secondary"
              style={isApproved ? { background: '#00E676' } : undefined}
              onClick={() => void handleToggleStatus()}
              disabled={isSaving}
              title="Toggle brief status between DRAFT and APPROVED"
            >
              {isApproved ? '✓ Approved' : 'Mark Approved'}
            </button>

            <button
              type="button"
              className="br-btn-secondary"
              onClick={() => setConfirmReset(true)}
              disabled={isSaving}
            >
              Reset
            </button>

            <DownloadDropdown
              doc={structuredDoc}
              onSuccess={(msg) => showToast(msg, 'success')}
              onError={(msg) => showToast(msg, 'error')}
            />

            <button
              type="button"
              className="br-btn-secondary"
              style={hasUnsavedChanges ? { background: '#FFC53D' } : undefined}
              onClick={() => void handleSave()}
              disabled={isSaving}
            >
              {isSaving ? 'Saving…' : hasUnsavedChanges ? 'Save • Unsaved' : 'Save'}
            </button>

            <button
              type="button"
              className="br-btn-primary"
              style={{ minHeight: 44, padding: '0 20px', fontSize: 15 }}
              onClick={() => void handleCopyBrief()}
            >
              Copy brief
            </button>

            <div style={{ position: 'relative' }}>
              <button
                type="button"
                className="br-btn-secondary"
                aria-label="History and audit menu"
                aria-expanded={moreMenuOpen}
                style={{ minHeight: 44, minWidth: 40, padding: '0 10px', fontSize: 20, fontWeight: 900, lineHeight: 1 }}
                onClick={() => setMoreMenuOpen((o) => !o)}
              >
                ⋮
              </button>

              {moreMenuOpen && (
                <>
                  <div
                    style={{ position: 'fixed', inset: 0, zIndex: 40 }}
                    onClick={() => setMoreMenuOpen(false)}
                  />
                  <div
                    role="menu"
                    style={{
                      position: 'absolute',
                      right: 0,
                      top: 'calc(100% + 6px)',
                      minWidth: 205,
                      background: '#FFFFFF',
                      border: '2px solid #111',
                      boxShadow: '4px 4px 0 #111',
                      zIndex: 50,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setPreviewVersionNumber(null);
                        setHistoryTab('versions');
                        setHistoryOpen(true);
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '10px 14px',
                        background: 'transparent',
                        border: 'none',
                        borderBottom: '1px solid #E4E4E7',
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: 14,
                      }}
                    >
                      Brief versions (v{latestVersion})
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMoreMenuOpen(false);
                        setPreviewVersionNumber(null);
                        setHistoryTab('activity');
                        setHistoryOpen(true);
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '10px 14px',
                        background: 'transparent',
                        border: 'none',
                        cursor: 'pointer',
                        fontWeight: 600,
                        fontSize: 14,
                      }}
                    >
                      Audit &amp; activity log ({changeHistory.length})
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          <BriefDocument
            doc={structuredDoc}
            rawSections={sections}
            editingSectionId={editingSectionId}
            onTitleChange={setTitle}
            onClientNameChange={setClientName}
            onStartEditSection={(id) => {
              setEditingSectionId(id);
              setActiveSectionId(id);
            }}
            onSaveEditSection={(id, heading, content) =>
              void handleSaveSectionEdit(id, heading, content)
            }
            onCancelEditSection={() => setEditingSectionId(null)}
            onRemoveSection={(id) => void handleRemoveSection(id)}
            onAddSection={handleAddSection}
          />

          {historyOpen && (
            <div
              className="br-modal-backdrop"
              role="dialog"
              aria-modal="true"
              aria-label="Brief version and activity history"
            >
              <div className="br-modal" style={{ maxWidth: 680, maxHeight: '85vh', overflowY: 'auto' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                  <div>
                    <h2 style={{ margin: 0, fontSize: 20 }}>History &amp; audit</h2>
                    <span className="br-meta" style={{ fontSize: 12 }}>
                      Current: v{latestVersion} · {briefVersions.length} version{briefVersions.length === 1 ? '' : 's'} · {changeHistory.length} event{changeHistory.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="br-btn-secondary"
                    style={{ minHeight: 32, padding: '4px 12px', fontSize: 13 }}
                    onClick={() => setHistoryOpen(false)}
                  >
                    Close
                  </button>
                </div>

                <div style={{ display: 'flex', gap: 8, borderBottom: '2px solid #111', paddingBottom: 8 }}>
                  <button
                    type="button"
                    className="br-btn-secondary"
                    style={{
                      minHeight: 30,
                      padding: '3px 12px',
                      fontSize: 13,
                      background: historyTab === 'versions' ? '#FFD23F' : '#FFFFFF',
                      fontWeight: historyTab === 'versions' ? 700 : 500,
                    }}
                    onClick={() => setHistoryTab('versions')}
                  >
                    Versions ({briefVersions.length})
                  </button>
                  <button
                    type="button"
                    className="br-btn-secondary"
                    style={{
                      minHeight: 30,
                      padding: '3px 12px',
                      fontSize: 13,
                      background: historyTab === 'activity' ? '#FFD23F' : '#FFFFFF',
                      fontWeight: historyTab === 'activity' ? 700 : 500,
                    }}
                    onClick={() => setHistoryTab('activity')}
                  >
                    Activity log ({changeHistory.length})
                  </button>
                </div>

                {historyTab === 'versions' && previewVersion && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="br-btn-secondary"
                        style={{ minHeight: 30, padding: '3px 10px', fontSize: 13 }}
                        onClick={() => setPreviewVersionNumber(null)}
                      >
                        ← Back to versions
                      </button>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="br-btn-secondary"
                          style={{ minHeight: 30, padding: '3px 10px', fontSize: 13 }}
                          onClick={() => void handleExportVersionPdf(previewVersion)}
                        >
                          Export v{previewVersion.version} PDF
                        </button>
                        {previewVersion.version !== latestVersion && (
                          <button
                            type="button"
                            className="br-btn-primary"
                            style={{ minHeight: 30, padding: '3px 12px', fontSize: 13 }}
                            disabled={isSaving}
                            onClick={() => {
                              void restoreBriefVersion(previewVersion.version);
                              setPreviewVersionNumber(null);
                            }}
                          >
                            Restore v{previewVersion.version}
                          </button>
                        )}
                      </div>
                    </div>

                    <div style={{ border: '2px solid #111', padding: 14, background: '#FFFDF7' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                        <strong style={{ fontSize: 17 }}>{previewVersion.brief.title}</strong>
                        <span className="br-badge" style={{ background: '#FFD23F', border: '1px solid #111', padding: '1px 8px', fontWeight: 800 }}>
                          v{previewVersion.version} · {previewVersion.brief.statusLabel}
                        </span>
                      </div>
                      <div className="br-meta" style={{ fontSize: 12, marginBottom: 12 }}>
                        Client: {previewVersion.brief.clientName} · {previewVersion.actor} · {new Date(previewVersion.createdAt).toLocaleString()}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {previewVersion.brief.sections.map((sec) => (
                          <div key={sec.id || sec.key} style={{ borderTop: '1px solid #E4E4E7', paddingTop: 8 }}>
                            <strong style={{ fontSize: 14, display: 'block', marginBottom: 3 }}>{sec.heading}</strong>
                            <div style={{ fontSize: 13, whiteSpace: 'pre-wrap' }}>{sec.content}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {historyTab === 'versions' && !previewVersion && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {briefVersions.length === 0 ? (
                      <span className="br-meta" style={{ fontSize: 13 }}>No saved versions yet.</span>
                    ) : (
                      [...briefVersions].reverse().map((ver) => {
                        const prevVer = briefVersions.find((v) => v.version === ver.version - 1);
                        const isLatest = ver.version === latestVersion;
                        const isExpanded = expandedDiffVersion === ver.version;
                        const prevByKey = new Map(
                          (prevVer?.brief.sections ?? []).map((s) => [s.id || s.key, s])
                        );
                        const changedSectionPairs = prevVer
                          ? ver.brief.sections
                              .map((sec) => ({
                                sec,
                                oldSec: prevByKey.get(sec.id || sec.key),
                              }))
                              .filter(
                                ({ sec, oldSec }) =>
                                  !oldSec ||
                                  oldSec.heading !== sec.heading ||
                                  oldSec.content !== sec.content
                              )
                          : [];

                        return (
                          <div key={ver.version} style={{ borderTop: '1px solid #E4E4E7', paddingTop: 8, fontSize: 13 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span
                                  className="br-badge"
                                  style={{
                                    background: isLatest ? '#FFD23F' : '#F4F4F5',
                                    border: '1.5px solid #111',
                                    fontWeight: 800,
                                    padding: '1px 6px',
                                  }}
                                >
                                  v{ver.version}
                                </span>
                                <span className="br-meta" style={{ fontSize: 12 }}>
                                  [{SOURCE_LABELS[ver.source]}]
                                </span>
                                <strong>{ver.summary}</strong>
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                                <span className="br-meta" style={{ fontSize: 12 }}>
                                  {ver.actor} · {new Date(ver.createdAt).toLocaleString()}
                                </span>
                                <button
                                  type="button"
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    textDecoration: 'underline',
                                    fontWeight: 700,
                                    fontSize: 12,
                                  }}
                                  onClick={() => setPreviewVersionNumber(ver.version)}
                                >
                                  Open
                                </button>
                                <button
                                  type="button"
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    textDecoration: 'underline',
                                    fontWeight: 700,
                                    fontSize: 12,
                                  }}
                                  onClick={() => void handleExportVersionPdf(ver)}
                                >
                                  PDF
                                </button>
                                {prevVer && (
                                  <button
                                    type="button"
                                    style={{
                                      background: 'none',
                                      border: 'none',
                                      padding: 0,
                                      cursor: 'pointer',
                                      textDecoration: 'underline',
                                      fontWeight: 700,
                                      fontSize: 12,
                                    }}
                                    onClick={() =>
                                      setExpandedDiffVersion(isExpanded ? null : ver.version)
                                    }
                                  >
                                    {isExpanded ? 'Hide diff' : 'Diff'}
                                  </button>
                                )}
                                {!isLatest && (
                                  <button
                                    type="button"
                                    style={{
                                      background: 'none',
                                      border: 'none',
                                      padding: 0,
                                      cursor: 'pointer',
                                      textDecoration: 'underline',
                                      fontWeight: 700,
                                      fontSize: 12,
                                    }}
                                    disabled={isSaving}
                                    onClick={() => void restoreBriefVersion(ver.version)}
                                  >
                                    Restore
                                  </button>
                                )}
                              </div>
                            </div>

                            {ver.changedSections.length > 0 && (
                              <div className="br-meta" style={{ fontSize: 12, marginTop: 2 }}>
                                Changed: {ver.changedSections.join(', ')}
                                {ver.shareTokenSnapshot ? ' · Shared link active' : ''}
                              </div>
                            )}

                            {isExpanded && prevVer && (
                              <div
                                style={{
                                  marginTop: 8,
                                  padding: 10,
                                  background: '#FAFAFA',
                                  border: '1.5px solid #111',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 8,
                                }}
                              >
                                {prevVer.brief.statusLabel !== ver.brief.statusLabel && (
                                  <div style={{ fontSize: 12 }}>
                                    <strong>Status:</strong>{' '}
                                    <span style={{ background: '#FEE2E2', padding: '1px 4px' }}>
                                      {prevVer.brief.statusLabel}
                                    </span>{' '}
                                    →{' '}
                                    <span style={{ background: '#DCFCE7', padding: '1px 4px' }}>
                                      {ver.brief.statusLabel}
                                    </span>
                                  </div>
                                )}
                                {changedSectionPairs.length === 0 &&
                                prevVer.brief.statusLabel === ver.brief.statusLabel ? (
                                  <span className="br-meta" style={{ fontSize: 12 }}>
                                    Metadata updated.
                                  </span>
                                ) : (
                                  changedSectionPairs.map(({ sec, oldSec }) => (
                                    <div key={sec.id || sec.key} style={{ fontSize: 12 }}>
                                      <strong style={{ display: 'block', marginBottom: 4 }}>
                                        {sec.heading}
                                      </strong>
                                      {oldSec && (
                                        <div
                                          style={{
                                            background: '#FEE2E2',
                                            padding: '4px 8px',
                                            borderLeft: '3px solid #DC2626',
                                            marginBottom: 4,
                                            whiteSpace: 'pre-wrap',
                                          }}
                                        >
                                          − {oldSec.content}
                                        </div>
                                      )}
                                      <div
                                        style={{
                                          background: '#DCFCE7',
                                          padding: '4px 8px',
                                          borderLeft: '3px solid #16A34A',
                                          whiteSpace: 'pre-wrap',
                                        }}
                                      >
                                        + {sec.content}
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {historyTab === 'activity' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    {changeHistory.length === 0 ? (
                      <span className="br-meta" style={{ fontSize: 13 }}>No activity logged yet.</span>
                    ) : (
                      [...changeHistory].reverse().map((entry) => (
                        <div key={entry.id} style={{ borderTop: '1px solid #E4E4E7', paddingTop: 8, fontSize: 13 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              {entry.version && (
                                <span
                                  className="br-badge"
                                  style={{ background: '#FFD23F', border: '1px solid #111', padding: '0 6px', fontSize: 11, fontWeight: 800 }}
                                >
                                  v{entry.version}
                                </span>
                              )}
                              {entry.shareToken && (
                                <span
                                  className="br-badge"
                                  style={{ background: '#E0F2FE', border: '1px solid #111', padding: '0 6px', fontSize: 11 }}
                                >
                                  Review link
                                </span>
                              )}
                              <strong>{entry.summary}</strong>
                            </div>
                            <span className="br-meta" style={{ fontSize: 12 }}>
                              {entry.actor} · {new Date(entry.timestamp).toLocaleString()}
                            </span>
                          </div>
                          {entry.clientQuote && (
                            <div style={{ marginTop: 4 }}>
                              Client quote: “{entry.clientQuote}”{' '}
                              <span
                                className="br-badge"
                                style={{ background: '#5CE08A', border: '1px solid #111', padding: '1px 6px' }}
                              >
                                Client-provided
                              </span>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {confirmReset && (
        <div
          className="br-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm brief reset"
        >
          <div className="br-modal">
            <h2 style={{ margin: 0, fontSize: 22 }}>Reset project brief?</h2>
            <p style={{ margin: 0 }}>
              This will discard manual brief edits and restore the last generated version from your
              current requirements.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="br-btn-secondary"
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="br-btn-primary"
                onClick={async () => {
                  await resetBrief();
                  setEditingSectionId(null);
                  setConfirmReset(false);
                }}
              >
                Confirm reset
              </button>
            </div>
          </div>
        </div>
      )}
    </WorkspaceLayout>
  );
};
