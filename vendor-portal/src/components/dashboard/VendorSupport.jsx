import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { authHeaders, fmtDateTime } from './serviceEntryShared';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const API = '/api/support/vendor';
const MAX_FILES = 5;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const FILE_TYPES = '.pdf,.png,.jpg,.jpeg';
const FILE_RE = /\.(pdf|png|jpe?g)$/i;

const msgOf = (err, fallback) => err?.response?.data?.error || err?.response?.data?.message || fallback;

// Where a status shows in the list: vendors see plain words, never times.
const STATUS_TONE = {
  open: 'bg-secondary',
  in_progress: 'bg-primary',
  waiting: 'bg-warning text-dark',
  resolved: 'bg-success',
  closed: 'bg-dark',
};

const StatusBadge = ({ status, label }) => (
  <span className={`badge ${STATUS_TONE[status] || 'bg-secondary'}`}>{label}</span>
);

/** Download an attachment with the login header (a plain link would not send it). */
const downloadFile = async (file) => {
  const res = await axios.get(`/api/support/files/${file.id}`, { ...authHeaders(), responseType: 'blob' });
  const url = URL.createObjectURL(res.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

const FileList = ({ files }) => (files && files.length ? (
  <div className="d-flex flex-wrap gap-2 mt-2">
    {files.map((f) => (
      <button key={f.id} type="button" className="btn btn-sm btn-outline-secondary" onClick={() => downloadFile(f).catch(() => {})}>
        <i className="fas fa-paperclip me-1" />{f.name}
      </button>
    ))}
  </div>
) : null);

/** A picker that enforces the same limits the server does, so the vendor hears about it before submitting. */
const FilePicker = ({ files, onChange, error }) => {
  const pick = (e) => {
    const picked = Array.from(e.target.files || []);
    const bad = picked.find((f) => !FILE_RE.test(f.name));
    if (bad) return onChange(files, `Only PDF and image files can be attached (${bad.name}).`);
    const big = picked.find((f) => f.size > MAX_FILE_BYTES);
    if (big) return onChange(files, `${big.name} is larger than 20 MB.`);
    if (picked.length > MAX_FILES) return onChange(files, `Attach at most ${MAX_FILES} files at a time.`);
    onChange(picked, '');
  };
  return (
    <div>
      <input className="form-control" type="file" multiple accept={FILE_TYPES} onChange={pick} />
      <small className="text-muted">PDF or images, up to {MAX_FILES} files, 20 MB each.</small>
      {files.length > 0 && <div className="small mt-1">{files.map((f) => f.name).join(', ')}</div>}
      {error && <div className="text-danger small mt-1">{error}</div>}
    </div>
  );
};

const RaiseForm = ({ options, onDone, onCancel }) => {
  const [requestTypeId, setRequestTypeId] = useState('');
  const [priorityId, setPriorityId] = useState('normal');
  const [referenceNumber, setReferenceNumber] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const type = options.requestTypes.find((r) => r.id === requestTypeId);
  const needsReference = !!(type && type.docType);

  const submit = async (e) => {
    e.preventDefault();
    if (fileError) return;
    setError('');
    setSaving(true);
    const form = new FormData();
    form.append('requestTypeId', requestTypeId);
    form.append('priorityId', priorityId);
    form.append('referenceNumber', needsReference ? referenceNumber : '');
    form.append('subject', subject);
    form.append('description', description);
    files.forEach((f) => form.append('files', f));
    try {
      const res = await axios.post(`${API}/tickets`, form, authHeaders());
      onDone(res.data, 'Ticket raised. We have told the team.');
    } catch (err) {
      setError(msgOf(err, 'Could not raise the ticket.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="card card-body">
      <h2 className="h5 mb-3">Raise a ticket</h2>
      <div className="mb-3">
        <label className="form-label fw-semibold">What is it about?</label>
        <select className="form-select" required value={requestTypeId} onChange={(e) => { setRequestTypeId(e.target.value); setReferenceNumber(''); }}>
          <option value="">Choose…</option>
          {options.requestTypes.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
      </div>
      {needsReference && (
        <div className="mb-3">
          <label className="form-label fw-semibold">Reference number</label>
          <input className="form-control" required maxLength={60} value={referenceNumber} onChange={(e) => setReferenceNumber(e.target.value)} placeholder="The PR, PO, invoice or GRN number" />
        </div>
      )}
      <div className="mb-3">
        <label className="form-label fw-semibold">Subject <span className="text-muted fw-normal">(optional)</span></label>
        <input className="form-control" maxLength={255} value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Filled in from the type and reference if left blank" />
      </div>
      <fieldset className="mb-3">
        <legend className="form-label fw-semibold fs-6">How is this affecting you?</legend>
        <div className="d-flex flex-column gap-2">
          {options.priorities.map((p) => (
            <label key={p.id} className="border rounded p-2 d-flex gap-2 align-items-start" style={{ cursor: 'pointer' }}>
              <input type="radio" name="priority" value={p.id} checked={priorityId === p.id} onChange={() => setPriorityId(p.id)} className="mt-1" />
              <span><span className="fw-semibold">{p.label}</span><br /><small className="text-muted">{p.impact}</small></span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="mb-3">
        <label className="form-label fw-semibold">Describe the problem</label>
        <textarea className="form-control" required minLength={5} maxLength={4000} rows={5} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What happened and what you need." />
      </div>
      <div className="mb-3">
        <label className="form-label fw-semibold">Pictures or documents <span className="text-muted fw-normal">(optional)</span></label>
        <FilePicker files={files} onChange={(list, err) => { setFiles(list); setFileError(err); }} error={fileError} />
      </div>
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <div className="d-flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={saving || !requestTypeId}>{saving ? 'Raising…' : 'Raise ticket'}</button>
        <button type="button" className="btn btn-outline-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
};

const TicketView = ({ id, onChanged, onBack, notify }) => {
  const [t, setT] = useState(null);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    axios.get(`${API}/tickets/${id}`, authHeaders())
      .then((res) => setT(res.data))
      .catch((err) => setError(msgOf(err, 'Could not load this ticket.')));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const act = async (fn, done) => {
    setBusy(true);
    setError('');
    try {
      const res = await fn();
      setT(res.data);
      setBody('');
      setFiles([]);
      if (done) notify(done);
      onChanged();
    } catch (err) {
      setError(msgOf(err, 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  };

  const reply = (e) => {
    e.preventDefault();
    if (fileError) return;
    const form = new FormData();
    form.append('body', body);
    files.forEach((f) => form.append('files', f));
    act(() => axios.post(`${API}/tickets/${id}/reply`, form, authHeaders()),
      t.status === 'resolved' ? 'Reopened. The team has your reply.' : 'Reply sent.');
  };

  if (!t) return error ? <div className="alert alert-danger">{error}</div> : <div className="text-muted">Loading…</div>;

  const canReply = t.status !== 'closed';
  return (
    <div className="d-flex flex-column gap-3">
      <div className="card card-body">
        <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap">
          <div>
            <div className="text-muted small">{t.ticketNo} · {t.requestType}{t.referenceNumber ? ` · ${t.referenceType?.toUpperCase()} ${t.referenceNumber}` : ''}</div>
            <h2 className="h5 mb-1">{t.subject}</h2>
            <div className="small text-muted">Raised {fmtDateTime(t.createdAt)} by {t.raisedBy} · {t.priority}</div>
          </div>
          <StatusBadge status={t.status} label={t.statusLabel} />
        </div>
        <p className="mt-3 mb-1" style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
      </div>

      {t.status === 'resolved' && (
        <div className="alert alert-success d-flex justify-content-between align-items-center flex-wrap gap-2 mb-0">
          <span>The team has marked this resolved. Is it fixed?</span>
          <div className="d-flex gap-2">
            <button className="btn btn-success btn-sm" disabled={busy} onClick={() => act(() => axios.post(`${API}/tickets/${id}/confirm`, null, authHeaders()), 'Ticket closed. Thank you.')}>Yes, it is fixed</button>
            <span className="small align-self-center text-muted">Not right? Reply below to reopen it.</span>
          </div>
        </div>
      )}

      <div className="card card-body">
        <h3 className="h6 mb-3">Timeline</h3>
        <ul className="list-unstyled mb-0 d-flex flex-column gap-3">
          {t.timeline.map((e) => (
            <li key={e.id} className={`border-start ps-3 ${e.role === 'vendor' ? 'border-primary' : e.role === 'staff' ? 'border-success' : 'border-secondary'}`}>
              <div className="small text-muted">{fmtDateTime(e.at)} · {e.by}{e.kind === 'resolution' ? ' · resolution' : ''}{e.kind === 'reopen' ? ' · reopened' : ''}</div>
              {e.body && <div style={{ whiteSpace: 'pre-wrap' }} className={e.role === 'system' ? 'fst-italic text-muted' : ''}>{e.body}</div>}
              <FileList files={e.files} />
            </li>
          ))}
        </ul>
      </div>

      {canReply && (
        <form onSubmit={reply} className="card card-body">
          <label className="form-label fw-semibold">Reply</label>
          <textarea className="form-control mb-2" rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add information or answer the team's question." />
          <div className="mb-2">
            <FilePicker files={files} onChange={(list, err) => { setFiles(list); setFileError(err); }} error={fileError} />
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy || (!body.trim() && files.length === 0)}>Send</button>
          </div>
        </form>
      )}
      {error && <div className="alert alert-danger py-2 mb-0">{error}</div>}
      <div><button className="btn btn-link px-0" onClick={onBack}>← All my tickets</button></div>
    </div>
  );
};

/** Vendor side of the support desk: raise a ticket, follow it, reply, and confirm the fix. */
const VendorSupport = ({ onBack }) => {
  const [tickets, setTickets] = useState(null);
  const [options, setOptions] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [raising, setRaising] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const dateFilter = useDateRangeFilter();

  const loadList = useCallback(() => {
    axios.get(`${API}/tickets`, authHeaders())
      .then((res) => setTickets(res.data))
      .catch((err) => { setTickets([]); setError(msgOf(err, 'Could not load your tickets.')); });
  }, []);

  useEffect(() => {
    loadList();
    axios.get(`${API}/options`, authHeaders()).then((res) => setOptions(res.data)).catch(() => setError('Could not load the support form.'));
  }, [loadList]);

  const notify = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  return (
    <div className="container-fluid py-3">
      <PageHeader
        title="Support"
        subtitle="Raise a ticket for anything that needs our team, and follow it until it is fixed."
        onBack={onBack}
        actions={!raising && !openId && options ? <button className="btn btn-primary" onClick={() => setRaising(true)}>Raise a ticket</button> : null}
      />
      {notice && <div className="alert alert-success py-2">{notice}</div>}
      {error && <div className="alert alert-danger py-2">{error}</div>}

      {raising && options && (
        <RaiseForm
          options={options}
          onCancel={() => setRaising(false)}
          onDone={(t, msg) => { setRaising(false); setOpenId(t.id); notify(msg); loadList(); }}
        />
      )}

      {openId && !raising && (
        <TicketView id={openId} notify={notify} onChanged={loadList} onBack={() => setOpenId(null)} />
      )}

      {!raising && !openId && (
        <div className="card">
          {tickets !== null && tickets.length > 0 && (
            <div className="card-body pb-0 d-flex justify-content-end">
              <DateRangeFilterControl {...dateFilter} />
            </div>
          )}
          {tickets === null ? (
            <div className="card-body text-muted">Loading…</div>
          ) : tickets.length === 0 ? (
            <div className="card-body text-center py-5">
              <div className="fw-semibold mb-1">No tickets yet</div>
              <div className="text-muted small">When something needs our team, raise a ticket and it will appear here.</div>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover mb-0 align-middle">
                <thead className="table-light">
                  <tr><th>Ticket</th><th>Subject</th><th>Reference</th><th>Status</th><th>Last update</th></tr>
                </thead>
                <tbody>
                  {sortByDateDesc(tickets.filter((t) => dateFilter.isWithinRange(t.updatedAt)), 'updatedAt').map((t) => (
                    <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(t.id)}>
                      <td className="fw-semibold">{t.ticketNo}</td>
                      <td>{t.subject}</td>
                      <td className="small text-muted">{t.referenceNumber || '—'}</td>
                      <td><StatusBadge status={t.status} label={t.statusLabel} /></td>
                      <td className="small text-muted">{fmtDateTime(t.updatedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default VendorSupport;
