import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import SecureDocumentViewer from '../common/SecureDocumentViewer';
import {
  authHeaders, errMessage, fmtMoney, fmtDate, fmtDateTime, StatusPill, SapNumbers, LinesTable, FileLinks,
} from './serviceEntryShared';
import PageHeader from '../common/PageHeader';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const API = '/api/vendor/service-entry';

// Replaces the Services tile's old "Acceptance" link (which used to open the generic PO list,
// filtered to services, with nothing about entry sheets on it at all). This is the vendor's own
// record of what the PR Approval Team has decided: the entry sheet's decision plus the GRN and
// invoice numbers SAP posted on approval.
export default function ServiceAcceptance({ onBack }) {
  const [sheets, setSheets] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [viewerFile, setViewerFile] = useState(null);
  const [search, setSearch] = useState('');
  const dateFilter = useDateRangeFilter();

  useEffect(() => {
    axios.get(`${API}/sheets`, authHeaders())
      .then((res) => setSheets(res.data || []))
      .catch((err) => { setSheets([]); setLoadError(errMessage(err, 'Could not load your service entry sheets.')); });
  }, []);

  const allDecided = (sheets || []).filter((s) => s.status === 'APPROVED' || s.status === 'REJECTED');
  const decided = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByDateDesc(allDecided.filter((s) =>
      (!q || s.number?.toLowerCase().includes(q) || s.poNumber?.toLowerCase().includes(q)) &&
      dateFilter.isWithinRange(s.fromDate)), 'fromDate');
  }, [allDecided, search, dateFilter.isWithinRange]);
  const selected = decided.find((s) => s.id === selectedId) || null;

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Service Entry Acceptance"
        subtitle="Once the PR Approval Team decides a released entry sheet, its outcome shows up here — the invoice for an approved sheet once SAP has posted it, or the comment for a returned one."
      />

      {loadError && <div className="alert alert-danger py-2 small">{loadError}</div>}

      <div className="card border-0 shadow-sm">
        <div className="card-body">
          {allDecided.length > 0 && (
            <div className="d-flex justify-content-end gap-2 mb-2">
              <input type="search" className="form-control form-control-sm" style={{ maxWidth: 260 }}
                placeholder="Search entry or order…" value={search} onChange={(e) => setSearch(e.target.value)} />
              <DateRangeFilterControl {...dateFilter} style={{ minWidth: 180 }} />
            </div>
          )}
          {sheets === null ? (
            <div className="text-muted small">Loading…</div>
          ) : allDecided.length === 0 ? (
            <div className="text-muted small">Nothing decided yet — released sheets are waiting on the PR Approval Team.</div>
          ) : decided.length === 0 ? (
            <div className="text-muted small">No entries match "{search}".</div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover align-middle mb-0">
                <thead><tr className="text-muted small"><th>Sheet</th><th>Order</th><th className="text-end">Value</th><th>Decided</th><th>Outcome</th></tr></thead>
                <tbody>
                  {decided.map((s) => (
                    <tr key={s.id} style={{ cursor: 'pointer' }} className={selectedId === s.id ? 'table-active' : ''} onClick={() => setSelectedId(s.id)}>
                      <td className="fw-semibold">{s.number}<div className="text-muted small">{fmtDate(s.fromDate)} – {fmtDate(s.toDate)}</div></td>
                      <td>{s.poNumber}</td>
                      <td className="text-end">{fmtMoney(s.total, s.currency)}</td>
                      <td>{fmtDateTime(s.decidedAt)}</td>
                      <td><StatusPill status={s.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div className="card border-0 shadow-sm mt-3">
          <div className="card-body">
            <h5 className="fw-bold mb-3">Sheet {selected.number} · order {selected.poNumber}</h5>
            <dl className="row small mb-3">
              <dt className="col-sm-3 text-muted fw-normal">Service period</dt><dd className="col-sm-9 fw-semibold">{fmtDate(selected.fromDate)} – {fmtDate(selected.toDate)}</dd>
              <dt className="col-sm-3 text-muted fw-normal">Invoice number</dt><dd className="col-sm-9 fw-semibold">{selected.invoiceNumber || '—'}</dd>
              <dt className="col-sm-3 text-muted fw-normal">Total</dt><dd className="col-sm-9 fw-semibold">{fmtMoney(selected.total, selected.currency)}</dd>
              <dt className="col-sm-3 text-muted fw-normal">Outcome</dt><dd className="col-sm-9"><StatusPill status={selected.status} /></dd>
            </dl>
            <LinesTable lines={selected.lines} currency={selected.currency} />
            {selected.status === 'APPROVED' && (
              <div className="alert alert-success py-2 small mt-3 mb-0"><SapNumbers sheet={selected} /></div>
            )}
            {selected.status === 'REJECTED' && (
              <div className="alert alert-warning py-2 small mt-3 mb-0">
                Sent back: {selected.rejectComment}
              </div>
            )}
            <FileLinks files={selected.files} onView={setViewerFile} />
          </div>
        </div>
      )}

      <SecureDocumentViewer show={!!viewerFile} fetchUrl={viewerFile ? `/api/service-entry/files/${viewerFile.id}` : null} title={viewerFile?.filename} onClose={() => setViewerFile(null)} />
    </div>
  );
}
