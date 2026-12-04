import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import Button from '../common/Button';
import SecureDocumentViewer from '../common/SecureDocumentViewer';
import { useAccess } from '../../access/useAccess';
import {
  authHeaders, errMessage, fmtMoney, fmtDate, fmtDateTime, StatusPill, SapNumbers, LinesTable, FileLinks,
} from './serviceEntryShared';
import PageHeader from '../common/PageHeader';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const API = '/api/service-entry';

// Employee side of service entry sheets: released sheets wait here. Approving has SAP post the
// goods receipt and create the invoice (the vendor then sees both on their entry); rejecting sends
// the sheet back to the vendor with a comment.
export default function ServiceEntryApprovals({ onBack }) {
  const access = useAccess();
  const canDecide = access.can('service-entry', 'approve');

  const [sheets, setSheets] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [viewerFile, setViewerFile] = useState(null);
  const [search, setSearch] = useState('');
  const dateFilter = useDateRangeFilter();

  const load = () => {
    setLoadError('');
    return axios.get(`${API}/sheets`, authHeaders())
      .then((res) => setSheets(res.data || []))
      .catch((err) => { setSheets([]); setLoadError(errMessage(err, 'Could not load service entry sheets.')); });
  };
  useEffect(() => { load(); }, []);

  const matches = (s, q) => !q ||
    s.number?.toLowerCase().includes(q) ||
    s.poNumber?.toLowerCase().includes(q) ||
    s.vendorName?.toLowerCase().includes(q);

  const pending = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByDateDesc((sheets || []).filter((s) => s.status === 'RELEASED' && matches(s, q) && dateFilter.isWithinRange(s.fromDate)), 'fromDate');
  }, [sheets, search, dateFilter.isWithinRange]);
  const history = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByDateDesc((sheets || []).filter((s) => s.status !== 'RELEASED' && matches(s, q) && dateFilter.isWithinRange(s.fromDate)), 'fromDate');
  }, [sheets, search, dateFilter.isWithinRange]);
  const selected = (sheets || []).find((s) => s.id === selectedId && s.status === 'RELEASED') || null;

  const open = (s) => {
    setSelectedId(s.id);
    setComment('');
    setError('');
    setNotice(null);
  };

  const decide = (kind) => {
    if (kind === 'reject' && comment.trim().length < 3) {
      setError('Tell the vendor what to change before rejecting.');
      return;
    }
    setBusy(true);
    setError('');
    const request = kind === 'approve'
      ? axios.post(`${API}/sheets/${selected.id}/approve`, null, authHeaders())
      : axios.post(`${API}/sheets/${selected.id}/reject`, { comment: comment.trim() }, authHeaders());
    request
      .then((res) => {
        const s = res.data;
        setNotice(kind === 'approve'
          ? { type: 'success', text: `Sheet ${s.number} approved. The entry sheet has been sent to SAP; the invoice will show here once SAP posts it.` }
          : { type: 'warning', text: `Sheet ${s.number} sent back to the vendor with your comment.` });
        setSelectedId(null);
        return load();
      })
      .catch((err) => {
        setError(errMessage(err, 'That did not go through.'));
        load();   // the sheet may already have been decided by someone else
      })
      .finally(() => setBusy(false));
  };

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Service Entry Sheets"
        subtitle="Sheets released by vendors wait here. Each one is also sent to the PR Approval Team's normal workflow queue — deciding it there sends the entry sheet to SAP the same way approving here does. Use the buttons below only if that's not the right path for a particular sheet; approving sends the entry sheet to SAP for posting, and rejecting sends the sheet back to the vendor with your comment."
      />

      {notice && <div className={`alert alert-${notice.type} py-2 small`}>{notice.text}</div>}
      {loadError && <div className="alert alert-danger py-2 small">{loadError}</div>}

      {sheets !== null && sheets.length > 0 && (
        <div className="mb-3 d-flex gap-2 flex-wrap">
          <input type="search" className="form-control form-control-sm" style={{ maxWidth: 320 }}
            placeholder="Search sheet, order or vendor…" value={search} onChange={(e) => setSearch(e.target.value)} />
          <DateRangeFilterControl {...dateFilter} style={{ minWidth: 180 }} />
        </div>
      )}

      <div className="card border-0 shadow-sm mb-3">
        <div className="card-body">
          <div className="fw-bold small text-uppercase text-muted mb-2">Waiting for approval</div>
          {sheets === null ? (
            <div className="text-muted small">Loading…</div>
          ) : pending.length === 0 ? (
            <div className="text-muted small">{search.trim() ? `No pending sheets match "${search}".` : 'Nothing to approve right now.'}</div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead><tr className="text-muted small"><th>Sheet</th><th>Vendor</th><th>Order</th><th className="text-end">Value</th><th>Released</th></tr></thead>
                <tbody>
                  {pending.map((s) => (
                    <tr key={s.id} style={{ cursor: 'pointer' }} className={selectedId === s.id ? 'table-active' : ''} onClick={() => open(s)}>
                      <td className="fw-semibold">{s.number}<div className="text-muted small">{fmtDate(s.fromDate)} – {fmtDate(s.toDate)}</div></td>
                      <td>{s.vendorName || '—'}</td>
                      <td>{s.poNumber}</td>
                      <td className="text-end">{fmtMoney(s.total, s.currency)}</td>
                      <td>{fmtDateTime(s.releasedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div className="card border-0 shadow-sm mb-3">
          <div className="card-body">
            <h5 className="fw-bold mb-3">Sheet {selected.number} · order {selected.poNumber}</h5>
            <dl className="row small mb-3">
              <dt className="col-sm-3 text-muted fw-normal">Vendor</dt><dd className="col-sm-9 fw-semibold">{selected.vendorName || '—'}</dd>
              <dt className="col-sm-3 text-muted fw-normal">Service period</dt><dd className="col-sm-9 fw-semibold">{fmtDate(selected.fromDate)} – {fmtDate(selected.toDate)}</dd>
              <dt className="col-sm-3 text-muted fw-normal">Invoice number</dt><dd className="col-sm-9 fw-semibold">{selected.invoiceNumber || '—'}</dd>
              <dt className="col-sm-3 text-muted fw-normal">Total</dt><dd className="col-sm-9 fw-semibold">{fmtMoney(selected.total, selected.currency)}</dd>
            </dl>
            <LinesTable lines={selected.lines} currency={selected.currency} />
            {selected.note && <p className="small text-muted mt-3 mb-0">Note from the vendor: {selected.note}</p>}
            <FileLinks files={selected.files} onView={setViewerFile} />

            {canDecide ? (
              <>
                <div className="mt-3">
                  <label className="form-label fw-bold small text-muted mb-1">Comment to the vendor <span className="fw-normal">(required if you reject)</span></label>
                  <textarea className="form-control" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)}
                    placeholder="e.g. Pest control visits: only 3 done in August, not 4. Attach the signed log." />
                </div>
                {error && <div className="alert alert-danger py-2 small mt-3 mb-0">{error}</div>}
                <div className="d-flex justify-content-end gap-2 mt-3">
                  <button type="button" className="btn btn-outline-secondary" disabled={busy} onClick={() => setSelectedId(null)}>Close</button>
                  <Button className="btn-outline-danger" loading={busy} onClick={() => decide('reject')}>Reject and send back</Button>
                  <Button className="btn-success" loading={busy} onClick={() => decide('approve')}>Approve and post to SAP</Button>
                </div>
              </>
            ) : (
              <div className="alert alert-secondary py-2 small mt-3 mb-0">You can review this sheet, but your role doesn't include approving or rejecting.</div>
            )}
          </div>
        </div>
      )}

      <div className="card border-0 shadow-sm">
        <div className="card-body">
          <div className="fw-bold small text-uppercase text-muted mb-2">History</div>
          {sheets === null ? null : history.length === 0 ? (
            <div className="text-muted small">{search.trim() ? `No decided sheets match "${search}".` : 'No decisions yet.'}</div>
          ) : (
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead><tr className="text-muted small"><th>Sheet</th><th>Vendor</th><th>Order</th><th className="text-end">Value</th><th>Status</th><th>Result</th></tr></thead>
                <tbody>
                  {history.map((s) => (
                    <tr key={s.id}>
                      <td className="fw-semibold">{s.number}<div className="text-muted small">{fmtDateTime(s.decidedAt)}</div></td>
                      <td>{s.vendorName || '—'}</td>
                      <td>{s.poNumber}</td>
                      <td className="text-end">{fmtMoney(s.total, s.currency)}</td>
                      <td><StatusPill status={s.status} /></td>
                      <td>{s.status === 'APPROVED' ? <SapNumbers sheet={s} /> : <span className="small text-muted">{s.rejectComment}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <SecureDocumentViewer show={!!viewerFile} fetchUrl={viewerFile ? `${API}/files/${viewerFile.id}` : null} title={viewerFile?.filename} onClose={() => setViewerFile(null)} />
    </div>
  );
}
