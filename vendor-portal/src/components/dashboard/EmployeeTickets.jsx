import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { authHeaders, fmtDateTime } from './serviceEntryShared';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const API = '/api/employee-tickets';
const MAX_FILES = 5;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const FILE_TYPES = '.pdf,.png,.jpg,.jpeg';
const FILE_RE = /\.(pdf|png|jpe?g)$/i;

const msgOf = (err, fallback) => err?.response?.data?.error || err?.response?.data?.message || fallback;

const StatusBadge = ({ status, label }) => (
  <span className={`badge ${status === 'closed' ? 'bg-dark' : 'bg-secondary'}`}>{label}</span>
);

/** Download an attachment with the login header (a plain link would not send it). */
const downloadFile = async (file) => {
  const res = await axios.get(`${API}/files/${file.id}`, { ...authHeaders(), responseType: 'blob' });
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

/** A picker that enforces the same limits the server does, so the mistake is caught before submitting. */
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

const RaiseForm = ({ onDone, onCancel }) => {
  const [description, setDescription] = useState('');
  const [files, setFiles] = useState([]);
  const [fileError, setFileError] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    if (fileError) return;
    setError('');
    setSaving(true);
    const form = new FormData();
    form.append('description', description);
    files.forEach((f) => form.append('files', f));
    try {
      const res = await axios.post(API, form, authHeaders());
      onDone(res.data, 'Ticket raised. An admin has been told.');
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
        <label className="form-label fw-semibold">What's the issue?</label>
        <textarea className="form-control" required minLength={5} maxLength={4000} rows={6} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Describe what happened, what you expected, and anything that helps an admin understand it." />
      </div>
      <div className="mb-3">
        <label className="form-label fw-semibold">Pictures or documents <span className="text-muted fw-normal">(optional)</span></label>
        <FilePicker files={files} onChange={(list, err) => { setFiles(list); setFileError(err); }} error={fileError} />
      </div>
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <div className="d-flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={saving || description.trim().length < 5}>{saving ? 'Raising…' : 'Raise ticket'}</button>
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
    axios.get(`${API}/mine/${id}`, authHeaders())
      .then((res) => setT(res.data))
      .catch((err) => setError(msgOf(err, 'Could not load this ticket.')));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const reply = async (e) => {
    e.preventDefault();
    if (fileError) return;
    setBusy(true);
    setError('');
    const form = new FormData();
    form.append('body', body);
    files.forEach((f) => form.append('files', f));
    try {
      const res = await axios.post(`${API}/mine/${id}/reply`, form, authHeaders());
      setT(res.data);
      setBody('');
      setFiles([]);
      notify(t.status === 'closed' ? 'Reopened. The admins have your reply.' : 'Reply sent.');
      onChanged();
    } catch (err) {
      setError(msgOf(err, 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  };

  if (!t) return error ? <div className="alert alert-danger">{error}</div> : <div className="text-muted">Loading…</div>;

  return (
    <div className="d-flex flex-column gap-3">
      <div className="card card-body">
        <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap">
          <div>
            <div className="text-muted small">{t.ticketNo}</div>
            <h2 className="h5 mb-1">{t.subject}</h2>
            <div className="small text-muted">Raised {fmtDateTime(t.createdAt)}</div>
          </div>
          <StatusBadge status={t.status} label={t.statusLabel} />
        </div>
        <p className="mt-3 mb-1" style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
      </div>

      <div className="card card-body">
        <h3 className="h6 mb-3">Timeline</h3>
        <ul className="list-unstyled mb-0 d-flex flex-column gap-3">
          {t.timeline.map((e) => (
            <li key={e.id} className={`border-start ps-3 ${e.role === 'employee' ? 'border-primary' : e.role === 'admin' ? 'border-success' : 'border-secondary'}`}>
              <div className="small text-muted">{fmtDateTime(e.at)} · {e.by}{e.kind === 'reopen' ? ' · reopened' : ''}</div>
              {e.body && <div style={{ whiteSpace: 'pre-wrap' }} className={e.role === 'system' ? 'fst-italic text-muted' : ''}>{e.body}</div>}
              <FileList files={e.files} />
            </li>
          ))}
        </ul>
      </div>

      <form onSubmit={reply} className="card card-body">
        <label className="form-label fw-semibold">{t.status === 'closed' ? 'Reopen with a reply' : 'Reply'}</label>
        <textarea className="form-control mb-2" rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add more information or answer a question." />
        <div className="mb-2">
          <FilePicker files={files} onChange={(list, err) => { setFiles(list); setFileError(err); }} error={fileError} />
        </div>
        <div>
          <button type="submit" className="btn btn-primary" disabled={busy || (!body.trim() && files.length === 0)}>Send</button>
        </div>
      </form>
      {error && <div className="alert alert-danger py-2 mb-0">{error}</div>}
      <div><button className="btn btn-link px-0" onClick={onBack}>← All my tickets</button></div>
    </div>
  );
};

/** Employee side: raise an open-ended ticket to the admins, follow it, and reply. */
const EmployeeTickets = ({ onBack }) => {
  const [tickets, setTickets] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [raising, setRaising] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const dateFilter = useDateRangeFilter();

  const loadList = useCallback(() => {
    axios.get(`${API}/mine`, authHeaders())
      .then((res) => setTickets(res.data))
      .catch((err) => { setTickets([]); setError(msgOf(err, 'Could not load your tickets.')); });
  }, []);

  useEffect(() => { loadList(); }, [loadList]);

  const notify = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  return (
    <div className="container-fluid py-3">
      <PageHeader
        title="Raise a Ticket"
        subtitle="Tell the admins what's wrong, attach a picture or document if it helps, and follow the reply here."
        onBack={onBack}
        actions={!raising && !openId ? <button className="btn btn-primary" onClick={() => setRaising(true)}>Raise a ticket</button> : null}
      />
      {notice && <div className="alert alert-success py-2">{notice}</div>}
      {error && <div className="alert alert-danger py-2">{error}</div>}

      {raising && (
        <RaiseForm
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
              <div className="text-muted small">When something needs an admin, raise a ticket and it will appear here.</div>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover mb-0 align-middle">
                <thead className="table-light">
                  <tr><th>Ticket</th><th>Subject</th><th>Status</th><th>Last update</th></tr>
                </thead>
                <tbody>
                  {sortByDateDesc(tickets.filter((t) => dateFilter.isWithinRange(t.updatedAt)), 'updatedAt').map((t) => (
                    <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(t.id)}>
                      <td className="fw-semibold">{t.ticketNo}</td>
                      <td>{t.subject}</td>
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

export default EmployeeTickets;
