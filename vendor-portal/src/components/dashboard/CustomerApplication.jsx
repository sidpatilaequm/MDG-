import React, { useState } from 'react';
import axios from 'axios';
import { errText, openFile } from '../../utils/portalApi';

const when = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');

/** What the customer answered on the Become a Customer page. Read-only: these are their words, not ours. */
export function CustomerAnswers({ request }) {
  const app = request.application;
  const [open, setOpen] = useState(0);
  const sections = app.answers || [];
  return (
    <div>
      <h5 className="fw-bold mb-1 text-dark">The customer&apos;s answers</h5>
      <p className="text-muted small mb-3">Sent by the customer on {when(app.submitted_at)}. Questions they left empty are not shown.</p>
      {sections.length === 0 && <div className="text-muted small">No answers.</div>}
      {sections.map((s, i) => (
        <div className="border rounded-3 mb-2" key={s.title}>
          <button type="button" className="btn w-100 d-flex justify-content-between align-items-center px-3 py-2 text-start" aria-expanded={open === i} onClick={() => setOpen(open === i ? -1 : i)}>
            <span className="fw-semibold text-dark">{s.title}</span>
            <span className="small text-muted">{s.items.length} answered<i className={`fas fa-chevron-${open === i ? 'up' : 'down'} ms-3`}></i></span>
          </button>
          {open === i && (
            <div className="border-top px-3 py-3"><dl className="row small mb-0">
              {s.items.map((x, j) => (
                <React.Fragment key={j}>
                  <dt className="col-md-5 text-muted fw-normal mb-2">{x.q}</dt>
                  <dd className="col-md-7 text-dark mb-2" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                    {x.files ? x.files.map((f) => (
                      <button key={f.id} type="button" className="btn btn-link btn-sm p-0 me-2 text-decoration-none" onClick={() => openFile(`/api/customer-master/requests/${request.id}/documents/${f.id}/file`)}><i className="fas fa-file-alt me-1"></i>{f.name}</button>
                    )) : x.rows ? (
                      <div className="table-responsive">
                        <table className="table table-sm table-bordered mb-0">
                          <thead className="table-light"><tr>{x.columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
                          <tbody>{x.rows.map((r, n) => <tr key={n}>{x.columns.map((c) => <td key={c}>{r[c] || ''}</td>)}</tr>)}</tbody>
                        </table>
                      </div>
                    ) : x.a}
                  </dd>
                </React.Fragment>
              ))}
            </dl></div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Shown above the tabs: where the application stands, and whether we may already know this customer. */
export function ApplicationBanner({ request, onOpen }) {
  const app = request.application;
  return (
    <>
      {request.status === 'REVIEW' && (
        <div className="alert alert-info py-2 small">The customer applied online. Check the documents and answers, complete the other tabs, then approve or reject in the last step.</div>
      )}
      {app.decided_at && (
        <div className={`alert py-2 small ${request.status === 'REJECTED' ? 'alert-danger' : 'alert-success'}`}>
          {request.status === 'REJECTED' ? 'Rejected' : 'Approved'} by {app.decided_by} on {when(app.decided_at)}. The customer was told by email.{app.reason && ` Reason: ${app.reason}`}
        </div>
      )}
      {(app.duplicates || []).length > 0 && (
        <div className="alert alert-warning py-2 small">
          Possible duplicate: the same GSTIN or PAN is also in{' '}
          {app.duplicates.map((d, i) => (
            <React.Fragment key={d.id}>{i > 0 && ', '}<button type="button" className="btn btn-link btn-sm p-0 align-baseline" onClick={() => onOpen(d.id)}>{d.request_no}</button> ({d.name1 || 'no name'}, {d.status.toLowerCase().replaceAll('_', ' ')})</React.Fragment>
          ))}.
        </div>
      )}
    </>
  );
}

/** Approve or reject, in the last step. The server checks that the user is in the approver group. */
export function ApplicationDecision({ request, issues, beforeSend, onDecided }) {
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const send = async (decision) => {
    if (decision === 'approved' && !window.confirm('Approve this customer? They will be told by email.')) return;
    setBusy(true);
    setError('');
    try {
      if (!(await beforeSend())) return;
      await axios.post(`/api/customer-master/requests/${request.id}/decision`, { decision, reason: decision === 'rejected' ? reason : '' });
      onDecided();
    } catch (err) {
      setError(errText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border rounded-3 p-3 mb-4">
      <h6 className="fw-bold text-dark mb-2">Decision</h6>
      {error && <div className="alert alert-danger py-2 small">{error}</div>}
      {rejecting ? (
        <>
          <label className="form-label small fw-semibold" htmlFor="reject-reason">Reason for the customer</label>
          <textarea id="reject-reason" className="form-control mb-2" rows={3} maxLength={2000} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
          <div className="form-text mb-3">This text is sent to {request.email}.</div>
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-danger px-4" disabled={busy || !reason.trim()} onClick={() => send('rejected')}>{busy ? 'Sending…' : 'Reject and tell the customer'}</button>
            <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={() => { setRejecting(false); setError(''); }}>Cancel</button>
          </div>
        </>
      ) : (
        <>
          <div className="d-flex gap-2">
            <button type="button" className="btn btn-success px-4" disabled={busy || issues > 0} onClick={() => send('approved')}><i className="fas fa-check me-1"></i>{busy ? 'Saving…' : 'Approve'}</button>
            <button type="button" className="btn btn-outline-danger px-4" disabled={busy} onClick={() => setRejecting(true)}><i className="fas fa-times me-1"></i>Reject</button>
          </div>
          {issues > 0 && <div className="small text-muted mt-2">Resolve the {issues} {issues === 1 ? 'item' : 'items'} above to approve.</div>}
        </>
      )}
    </div>
  );
}
