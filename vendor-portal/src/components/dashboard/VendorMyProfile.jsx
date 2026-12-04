import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import SecureDocumentViewer from '../common/SecureDocumentViewer';
import { getDocs } from '../supplier/data';
import './questionnaire-studio.css';
import PageHeader from '../common/PageHeader';

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

const CHIP = {
  PENDING: 'chip--draft',
  APPROVED: 'chip--published',
  REJECTED: 'chip--closed',
  ESCALATED: 'chip--draft',
  CANCELLED: 'chip--closed',
};

function StatusChip({ status }) {
  return <span className={`chip ${CHIP[status] || 'chip--closed'}`}>{status}</span>;
}

// Compact re-implementation of the change editor for one dynamic-questionnaire answer — driven
// off the same {questionId, textValue?/optionIds?/rows?} shape DynamicQuestionsSection.jsx (the
// original applicant-facing form) uses, since that's what QuestionnaireService.updateSingleAnswer
// expects on the way back in. Kept self-contained rather than sharing that component because this
// only ever edits one already-known question at a time, not a whole questionnaire. Styled to match
// the qstudio "Fill in" tab (.choices/.choice, .table-scroll/.data-grid) this same CSS defines.
function AnswerEditor({ question, initialAnswer, value, onChange }) {
  const answer = value || initialAnswer || {};
  const selected = answer.optionIds || [];

  const setPatch = (patch) => onChange({ ...answer, ...patch });

  const toggleOption = (optionId) => {
    if (question.questionType === 'single_choice') {
      setPatch({ optionIds: [optionId] });
      return;
    }
    const has = selected.includes(optionId);
    setPatch({ optionIds: has ? selected.filter((id) => id !== optionId) : [...selected, optionId] });
  };

  const blankRow = () => Object.fromEntries(question.columns.map((c) => [String(c.columnId), '']));
  const rows = answer.rows && answer.rows.length ? answer.rows : [blankRow()];
  const setCell = (rowIndex, columnId, val) => {
    setPatch({ rows: rows.map((row, i) => (i === rowIndex ? { ...row, [columnId]: val } : row)) });
  };
  const addRow = () => setPatch({ rows: [...rows, blankRow()] });
  const removeRow = (rowIndex) => setPatch({ rows: rows.filter((_, i) => i !== rowIndex) || [blankRow()] });

  if (question.questionType === 'short_text' || question.questionType === 'counter') {
    return (
      <input
        className="input"
        value={answer.textValue ?? ''}
        onChange={(e) => setPatch({ textValue: e.target.value })}
      />
    );
  }

  if (question.questionType === 'file_upload') {
    // Re-uploading a replacement file isn't wired up in this flow yet — contact support is the
    // honest answer for now rather than silently rendering nothing (the fallback below) or
    // pretending a text field can stand in for a file.
    return <p className="qs-muted">Changing an uploaded file isn't supported here yet — contact support to replace this document.</p>;
  }

  if (question.questionType === 'single_choice' || question.questionType === 'multi_choice') {
    const inputType = question.questionType === 'single_choice' ? 'radio' : 'checkbox';
    return (
      <div className="choices">
        {question.options.map((o) => (
          <label key={o.optionId} className="choice">
            <input
              type={inputType}
              name={`q_${question.questionId}`}
              checked={selected.includes(o.optionId)}
              onChange={() => toggleOption(o.optionId)}
            />
            {o.label}
          </label>
        ))}
      </div>
    );
  }

  if (question.questionType === 'table') {
    return (
      <div>
        <div className="table-scroll">
          <table className="data-grid">
            <thead>
              <tr>
                {question.columns.map((c) => <th key={c.columnId}>{c.label}</th>)}
                <th style={{ width: 1 }} />
              </tr>
            </thead>
            <tbody>
              {rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {question.columns.map((c) => (
                    <td key={c.columnId}>
                      {c.columnType === 'dropdown' ? (
                        <select
                          className="input input--cell"
                          value={row[String(c.columnId)] ?? ''}
                          onChange={(e) => setCell(rowIndex, String(c.columnId), e.target.value)}
                        >
                          <option value="">—</option>
                          {(c.options ?? []).map((o) => (
                            <option key={o.optionId} value={o.label}>{o.label}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          className="input input--cell"
                          type={c.columnType === 'number' ? 'number' : c.columnType === 'date' ? 'date' : 'text'}
                          value={row[String(c.columnId)] ?? ''}
                          onChange={(e) => setCell(rowIndex, String(c.columnId), e.target.value)}
                        />
                      )}
                    </td>
                  ))}
                  <td>
                    <button type="button" className="icon-btn icon-btn--danger" onClick={() => removeRow(rowIndex)} disabled={rows.length <= 1}>
                      &times;
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <button type="button" className="btn btn--tiny" style={{ marginTop: 8 }} onClick={addRow}>+ Add row</button>
      </div>
    );
  }

  return null;
}

const answerDisplay = (a) => {
  if (a.questionType === 'table') return null; // rendered as an actual table below, not text
  if (a.selectedLabels && a.selectedLabels.length) return a.selectedLabels.join(', ');
  return a.textValue || null;
};

// A table-type answer's real content (e.g. "list your bank accounts") — was collapsed to a bare
// "N row(s)" count; the backend already sends columnLabels + rows (each row keyed by column
// label, see QuestionnaireService.getAnswersForReview), so render the actual table.
const AnswerTable = ({ answer }) => {
  const cols = answer.columnLabels || [];
  const rows = answer.rows || [];
  if (!rows.length) return <p className="tile-preview qs-muted">(not answered)</p>;
  return (
    <div className="table-scroll">
      <table className="data-grid">
        <thead>
          <tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>{cols.map((c) => <td key={c}>{row[c] || '—'}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

/**
 * The real vendor-facing "My Profile" page for an approved supplier — everything shown here
 * comes from the vendor's own registration (documents, extra attachments, dynamic-questionnaire
 * answers), resolved server-side from the JWT login email so a vendor can never see anyone
 * else's data. Every item has a "Request a change" action; nothing is edited directly — a
 * request is submitted into the same approval team/flow that reviewed the original application
 * (see VendorChangeRequestService on the backend) and only takes effect once approved. Styled
 * with the same "Questionnaire Studio" (.qstudio) design system as the admin questionnaire
 * builder, since this page is essentially a read + request-a-change view over the same kind of
 * data (documents, answers) that builder edits.
 */
export default function VendorMyProfile({ onBack }) {
  const [profile, setProfile] = useState(null);
  const [questionnaire, setQuestionnaire] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [changeModal, setChangeModal] = useState(null);
  const [toast, setToast] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    axios.get('/api/supplier-registration/my-profile', { headers: authHeaders() })
      .then((profileRes) => {
        const result = profileRes.data?.data?.result || null;
        setProfile(result);
        // The exact questionnaire this vendor answered, not whatever's active now — a later
        // admin swap to a different process must not orphan an existing vendor's "request a
        // change" on their own answers. See getQuestionnaireForResponse on the backend.
        setQuestionnaire(result?.myQuestionnaire?.sections ? result.myQuestionnaire : null);
        setError(null);
      })
      .catch((e) => setError(e?.response?.data?.errorMessage || e?.response?.data?.statusMsg || 'Could not load your profile.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  if (loading) {
    return (
      <div className="qstudio">
        <div className="qs-page"><p className="qs-muted">Loading your profile…</p></div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="qstudio">
        <div className="qs-page">
          <p className="qs-alert">{error || 'No supplier profile found for this account.'}</p>
        </div>
      </div>
    );
  }

  const reg = profile.registration || {};
  const DOCS = getDocs(reg.vendorType);
  const docsByType = Object.fromEntries((profile.documents || []).map((d) => [d.docType, d]));
  const pendingByKey = new Set(
    (profile.changeRequests || [])
      .filter((cr) => cr.status === 'PENDING')
      .map((cr) => `${cr.itemType}:${cr.itemKey}`)
  );

  const openChangeModal = (itemType, itemKey, label, extra = {}) => {
    setChangeModal({ itemType, itemKey, label, reason: '', file: null, answer: {}, verifyStatus: null, ...extra });
  };

  // Same live check Become-a-Supplier runs while a vendor is filling out the original form — OCR
  // + Microvista, against the replacement file itself rather than a form field, so it fires the
  // moment a file is picked instead of on a field edit. Read-only: nothing is saved until the
  // vendor actually submits (see submit(), which independently re-derives and persists its own
  // copy server-side rather than trusting this preview).
  const checkReplacementDocument = (file, itemKey) => {
    if (!file) return;
    const form = new FormData();
    form.append('itemKey', String(itemKey));
    form.append('file', file);
    axios.post('/api/supplier-registration/change-requests/preview-verify', form, {
      headers: { ...authHeaders(), 'Content-Type': 'multipart/form-data' },
    })
      .then((res) => {
        const result = res.data?.data?.result || {};
        setChangeModal((m) => (m && m.file === file ? {
          ...m,
          verifyStatus: result.verified ? 'verified' : 'error',
          verifyMessage: result.message,
          verifyDetails: result.details || [],
          duplicate: result.duplicate || null,
          duplicateMessage: result.duplicateMessage || null,
        } : m));
      })
      .catch((e) => {
        setChangeModal((m) => (m && m.file === file ? {
          ...m,
          verifyStatus: 'error',
          verifyMessage: e?.response?.data?.statusMsg || e?.response?.data?.errorMessage || 'Could not check this document.',
          verifyDetails: [],
        } : m));
      });
  };

  const submitChange = () => {
    if (!changeModal) return;
    if (!changeModal.reason || !changeModal.reason.trim()) {
      setToast({ type: 'error', text: 'Tell us why you need this changed.' });
      return;
    }
    const form = new FormData();
    form.append('itemType', changeModal.itemType);
    form.append('itemKey', String(changeModal.itemKey));
    form.append('reason', changeModal.reason.trim());
    if (changeModal.itemType === 'answer') {
      form.append('newAnswerJson', JSON.stringify(changeModal.answer || {}));
    } else {
      if (!changeModal.file) {
        setToast({ type: 'error', text: 'Attach the replacement file.' });
        return;
      }
      form.append('file', changeModal.file);
    }
    setChangeModal((m) => ({ ...m, submitting: true }));
    axios.post('/api/supplier-registration/change-requests', form, {
      headers: { ...authHeaders(), 'Content-Type': 'multipart/form-data' },
    })
      .then(() => {
        setToast({ type: 'ok', text: 'Change request submitted for review.' });
        setChangeModal(null);
        load();
      })
      .catch((e) => {
        setToast({ type: 'error', text: e?.response?.data?.statusMsg || e?.response?.data?.errorMessage || 'Could not submit the change request.' });
        setChangeModal((m) => ({ ...m, submitting: false }));
      });
  };

  const findQuestion = (questionId) => {
    if (!questionnaire?.sections) return null;
    for (const s of questionnaire.sections) {
      const q = (s.questions || []).find((q) => String(q.questionId) === String(questionId));
      if (q) return q;
    }
    return null;
  };

  return (
    <div className="qstudio">
      <div className="qs-page">
        <div className="qs-stack">
          <PageHeader
            onBack={onBack}
            title={reg.vendorName || reg.contactName || 'Your profile'}
            subtitle={(
              <>
                {reg.vendorCode && <>Vendor code <span className="qs-code">{reg.vendorCode}</span> · </>}
                {reg.email}
              </>
            )}
            actions={<span className="chip chip--published">{reg.status}</span>}
          />

          {toast && <p className={toast.type === 'ok' ? 'qs-muted' : 'qs-alert'}>{toast.text}</p>}

          {/* Documents */}
          <div className="qs-stack" style={{ gap: 6 }}>
            <p className="qs-eyebrow" style={{ margin: 0 }}>Documents</p>
            <ul className="tile-grid">
              {DOCS.map((docDef) => {
                const d = docsByType[docDef.id];
                const pending = pendingByKey.has(`document:${docDef.id}`);
                return (
                  <li key={docDef.id} className={`tile-card${docDef.req ? ' tile-card--required' : ''}`}>
                    <div className="tile-top">
                      <span className="type-tag">DOC</span>
                      {docDef.req ? <span className="stamp">Required</span> : <span className="stamp stamp--optional">Optional</span>}
                    </div>
                    <p className="tile-prompt">{docDef.name}</p>
                    <p className="tile-preview">
                      {d ? d.fileName : <span className="qs-muted">Not uploaded</span>}
                    </p>
                    {pending && <StatusChip status="PENDING" />}
                    <div className="tile-actions">
                      {d?.previewUrl && (
                        <button className="btn btn--tiny" onClick={() => setViewer({ url: d.previewUrl, title: docDef.name })}>View</button>
                      )}
                      <button
                        className="btn btn--tiny btn--primary"
                        disabled={pending}
                        onClick={() => openChangeModal('document', docDef.id, docDef.name)}
                      >
                        {pending ? 'Pending review' : 'Request a change'}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Extra attachments */}
          {(profile.attachments || []).length > 0 && (
            <div className="qs-stack" style={{ gap: 6 }}>
              <p className="qs-eyebrow" style={{ margin: 0 }}>Other documents</p>
              <ul className="tile-grid">
                {profile.attachments.map((a) => {
                  const pending = pendingByKey.has(`attachment:${a.id}`);
                  return (
                    <li key={a.id} className="tile-card">
                      <div className="tile-top">
                        <span className="type-tag">FILE</span>
                      </div>
                      <p className="tile-prompt">{a.fileName}</p>
                      {pending && <StatusChip status="PENDING" />}
                      <div className="tile-actions">
                        {a.previewUrl && (
                          <button className="btn btn--tiny" onClick={() => setViewer({ url: a.previewUrl, title: a.fileName })}>View</button>
                        )}
                        <button
                          className="btn btn--tiny btn--primary"
                          disabled={pending}
                          onClick={() => openChangeModal('attachment', a.id, a.fileName)}
                        >
                          {pending ? 'Pending review' : 'Request a change'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Answers */}
          {(profile.dynamicAnswers || []).length > 0 && (
            <div className="qs-stack" style={{ gap: 6 }}>
              <p className="qs-eyebrow" style={{ margin: 0 }}>Additional questions</p>
              <ul className="tile-grid">
                {profile.dynamicAnswers.map((a) => {
                  const pending = pendingByKey.has(`answer:${a.questionId}`);
                  const display = answerDisplay(a);
                  return (
                    <li key={a.questionId} className="tile-card">
                      <div className="tile-top">
                        <span className="type-tag">{a.questionType?.replace('_', ' ')}</span>
                      </div>
                      <p className="tile-prompt">{a.prompt}</p>
                      {a.questionType === 'table'
                        ? <AnswerTable answer={a} />
                        : (display ? <p className="tile-preview">{display}</p> : <p className="tile-preview qs-muted">(not answered)</p>)}
                      {pending && <StatusChip status="PENDING" />}
                      <div className="tile-actions">
                        <button
                          className="btn btn--tiny btn--primary"
                          disabled={pending || !findQuestion(a.questionId)}
                          onClick={() => openChangeModal('answer', a.questionId, a.prompt, {
                            question: findQuestion(a.questionId),
                            answer: { textValue: a.textValue, rows: a.rows },
                          })}
                        >
                          {pending ? 'Pending review' : 'Request a change'}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {/* Change request history */}
          {(profile.changeRequests || []).length > 0 && (
            <div className="qs-stack" style={{ gap: 6 }}>
              <p className="qs-eyebrow" style={{ margin: 0 }}>Your change requests</p>
              <div className="card" style={{ padding: 0 }}>
                <table className="qs-list-table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Reason</th>
                      <th>Submitted</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {profile.changeRequests.map((cr) => (
                      <tr key={cr.id}>
                        <td>
                          {cr.itemType === 'document' ? (DOCS.find((d) => d.id === cr.itemKey)?.name || cr.itemKey)
                            : cr.itemType === 'answer' ? (findQuestion(cr.itemKey)?.prompt || `Question ${cr.itemKey}`)
                            : 'Other document'}
                        </td>
                        <td className="qs-muted">{cr.reason}</td>
                        <td className="qs-muted">{cr.createdDate ? new Date(cr.createdDate).toLocaleDateString() : ''}</td>
                        <td><StatusChip status={cr.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <SecureDocumentViewer
        show={!!viewer}
        fetchUrl={viewer?.url}
        title={viewer?.title}
        onClose={() => setViewer(null)}
      />

      {/* Request-a-change modal */}
      {changeModal && (
        <div
          className="qstudio"
          style={{ position: 'fixed', inset: 0, background: 'rgba(21,34,46,.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: 20 }}
          onClick={() => setChangeModal(null)}
        >
          <div className="card" style={{ width: 520, maxWidth: '90vw', maxHeight: '85vh', overflowY: 'auto' }} onClick={(e) => e.stopPropagation()}>
            <p className="qs-eyebrow">Request a change</p>
            <h2 className="qs-display qs-display--sm" style={{ marginBottom: 14 }}>{changeModal.label}</h2>

            <label className="field">
              <span className="label">Reason for this change</span>
              <textarea
                className="textarea"
                rows={3}
                value={changeModal.reason}
                onChange={(e) => setChangeModal((m) => ({ ...m, reason: e.target.value }))}
                placeholder="Tell the approval team why this needs to change..."
              />
            </label>

            {changeModal.itemType === 'answer' ? (
              changeModal.question ? (
                <label className="field">
                  <span className="label">New answer</span>
                  <AnswerEditor
                    question={changeModal.question}
                    initialAnswer={changeModal.answer}
                    value={changeModal.answer}
                    onChange={(answer) => setChangeModal((m) => ({ ...m, answer }))}
                  />
                </label>
              ) : (
                <p className="qs-muted">Could not find this question on your original application — contact support if this looks wrong.</p>
              )
            ) : (
              <label className="field">
                <span className="label">Replacement file</span>
                <input
                  type="file"
                  className="input"
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={(e) => {
                    const file = e.target.files?.[0] || null;
                    const isDocument = changeModal.itemType === 'document';
                    setChangeModal((m) => ({
                      ...m,
                      file,
                      verifyStatus: file && isDocument ? 'checking' : null,
                      verifyMessage: null,
                      verifyDetails: [],
                      duplicate: null,
                      duplicateMessage: null,
                    }));
                    if (file && isDocument) checkReplacementDocument(file, changeModal.itemKey);
                  }}
                />
              </label>
            )}

            {changeModal.itemType === 'document' && changeModal.duplicate && (
              <div role="alert" style={{ marginTop: 8, fontSize: 13, padding: '8px 12px', borderRadius: 6, background: '#fff8e1', border: '1px solid #f0d98a', color: '#6b5200' }}>
                <strong>{changeModal.duplicate === 'IDENTICAL_FILE' ? 'Same file uploaded again. ' : 'Same document uploaded again. '}</strong>
                {changeModal.duplicateMessage} Choose a different file if you meant to replace it.
              </div>
            )}

            {changeModal.itemType === 'document' && changeModal.verifyStatus && (
              <div className="qs-muted" style={{ marginTop: 8, fontSize: 13 }}>
                {changeModal.verifyStatus === 'checking' && (
                  <span><span className="spinner-border spinner-border-sm" style={{ width: 13, height: 13, marginRight: 6 }}></span>Checking against the official record…</span>
                )}
                {changeModal.verifyStatus === 'verified' && (
                  <>
                    <span className="chip chip--published">Verified — {changeModal.verifyMessage}</span>
                    {!!changeModal.verifyDetails?.length && (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 16px', marginTop: 8 }}>
                        {changeModal.verifyDetails.map((d) => (
                          <div key={d.label}>
                            <div style={{ fontWeight: 600 }}>{d.label}</div>
                            <div>{d.value || '—'}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
                {changeModal.verifyStatus === 'error' && (
                  <span className="chip chip--closed">Could not verify — {changeModal.verifyMessage}</span>
                )}
              </div>
            )}

            <div className="row-actions" style={{ marginTop: 8 }}>
              <button className="btn btn--primary" disabled={changeModal.submitting} onClick={submitChange}>
                {changeModal.submitting ? 'Submitting…' : 'Submit for review'}
              </button>
              <button className="btn btn--ghost" onClick={() => setChangeModal(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
