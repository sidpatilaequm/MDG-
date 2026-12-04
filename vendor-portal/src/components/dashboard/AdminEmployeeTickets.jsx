import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { authHeaders, fmtDateTime } from './serviceEntryShared';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const API = '/api/employee-tickets';
const msgOf = (err, fallback) => err?.response?.data?.error || err?.response?.data?.message || fallback;

const STATUSES = [['', 'All'], ['open', 'Open'], ['closed', 'Closed']];

const StatusBadge = ({ status, label }) => (
  <span className={`badge ${status === 'closed' ? 'bg-dark' : 'bg-secondary'}`}>{label}</span>
);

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

/** Delegate to one person or to a group -- mirrors the vendor support desk's own reassign/transfer. */
const DelegateForm = ({ id, people, groups, onDone, notify }) => {
  const [mode, setMode] = useState('user');
  const [assigneeUserId, setAssigneeUserId] = useState('');
  const [groupId, setGroupId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = mode === 'user'
        ? await axios.post(`${API}/admin/${id}/assign-user`, null, { ...authHeaders(), params: { assigneeUserId, note } })
        : await axios.post(`${API}/admin/${id}/assign-group`, null, { ...authHeaders(), params: { groupId, note } });
      setNote('');
      notify('Delegated.');
      onDone(res.data);
    } catch (err) {
      setError(msgOf(err, 'Could not delegate this ticket.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card card-body">
      <h3 className="h6 mb-3">Delegate</h3>
      <div className="btn-group mb-3">
        <button type="button" className={`btn btn-sm ${mode === 'user' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setMode('user')}>To a person</button>
        <button type="button" className={`btn btn-sm ${mode === 'group' ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setMode('group')}>To a group</button>
      </div>
      {mode === 'user' ? (
        <select className="form-select mb-2" value={assigneeUserId} onChange={(e) => setAssigneeUserId(e.target.value)} required>
          <option value="">Choose a person…</option>
          {people.map((p) => <option key={p.userId} value={p.userId}>{p.name}{p.away ? ' (away)' : ''}</option>)}
        </select>
      ) : (
        <select className="form-select mb-2" value={groupId} onChange={(e) => setGroupId(e.target.value)} required>
          <option value="">Choose a group…</option>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      )}
      <textarea className="form-control mb-2" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Say why, so they know what to do with it." required />
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <div>
        <button type="submit" className="btn btn-outline-primary" disabled={busy || (mode === 'user' ? !assigneeUserId : !groupId) || !note.trim()}>
          {busy ? 'Delegating…' : 'Delegate'}
        </button>
      </div>
    </form>
  );
};

const TicketDetail = ({ id, onChanged, onBack, notify }) => {
  const [t, setT] = useState(null);
  const [error, setError] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [delegating, setDelegating] = useState(false);
  const [people, setPeople] = useState([]);
  const [groups, setGroups] = useState([]);

  const load = useCallback(() => {
    axios.get(`${API}/admin/${id}`, authHeaders())
      .then((res) => setT(res.data))
      .catch((err) => setError(msgOf(err, 'Could not load this ticket.')));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    axios.get('/api/support/admin/people', authHeaders()).then((res) => setPeople(res.data)).catch(() => {});
    axios.get(`${API}/admin/groups`, authHeaders()).then((res) => setGroups(res.data)).catch(() => {});
  }, []);

  const reply = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    const form = new FormData();
    form.append('body', body);
    files.forEach((f) => form.append('files', f));
    try {
      const res = await axios.post(`${API}/admin/${id}/reply`, form, authHeaders());
      setT(res.data);
      setBody('');
      setFiles([]);
      notify('Reply sent.');
      onChanged();
    } catch (err) {
      setError(msgOf(err, 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  };

  const close = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await axios.post(`${API}/admin/${id}/close`, null, authHeaders());
      setT(res.data);
      notify('Ticket closed.');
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
            <div className="small text-muted">Raised {fmtDateTime(t.createdAt)} by {t.raisedBy}</div>
          </div>
          <div className="d-flex align-items-center gap-2">
            <StatusBadge status={t.status} label={t.statusLabel} />
            {t.status !== 'closed' && (
              <button className="btn btn-outline-primary btn-sm" disabled={busy} onClick={() => setDelegating((v) => !v)}>
                {delegating ? 'Cancel' : 'Delegate'}
              </button>
            )}
            {t.status !== 'closed' && (
              <button className="btn btn-outline-dark btn-sm" disabled={busy} onClick={close}>Close ticket</button>
            )}
          </div>
        </div>
        {(t.assignee || t.group) && (
          <div className="small text-muted mt-2">
            Delegated to {t.assignee ? <span className="fw-semibold text-dark">{t.assignee}</span> : <span className="fw-semibold text-dark">{t.group}</span>}
            {t.group && !t.assignee ? ' (group)' : ''}
          </div>
        )}
        <p className="mt-3 mb-1" style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
      </div>

      {delegating && t.status !== 'closed' && (
        <DelegateForm id={id} people={people} groups={groups} notify={notify}
          onDone={(updated) => { setT(updated); setDelegating(false); onChanged(); }} />
      )}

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

      {t.status !== 'closed' && (
        <form onSubmit={reply} className="card card-body">
          <label className="form-label fw-semibold">Reply</label>
          <textarea className="form-control mb-2" rows={3} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Answer or ask for more detail." />
          <div className="mb-2">
            <input className="form-control" type="file" multiple accept=".pdf,.png,.jpg,.jpeg" onChange={(e) => setFiles(Array.from(e.target.files || []))} />
            <small className="text-muted">PDF or images, up to 5 files, 20 MB each.</small>
          </div>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy || (!body.trim() && files.length === 0)}>Send</button>
          </div>
        </form>
      )}
      {error && <div className="alert alert-danger py-2 mb-0">{error}</div>}
      <div><button className="btn btn-link px-0" onClick={onBack}>← All tickets</button></div>
    </div>
  );
};

/** Admin inbox for the open-ended employee ticket line: every ticket, reply, close. */
const AdminEmployeeTickets = ({ onBack }) => {
  const [tickets, setTickets] = useState(null);
  const [status, setStatus] = useState('open');
  const [openId, setOpenId] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const dateFilter = useDateRangeFilter();

  const loadList = useCallback(() => {
    axios.get(`${API}/admin`, { ...authHeaders(), params: status ? { status } : {} })
      .then((res) => setTickets(res.data))
      .catch((err) => { setTickets([]); setError(msgOf(err, 'Could not load tickets.')); });
  }, [status]);

  useEffect(() => { loadList(); }, [loadList]);

  const notify = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  return (
    <div className="container-fluid py-3">
      <PageHeader title="Employee Tickets" subtitle="Open-ended queries employees have raised. Reply here, or close when done." onBack={onBack} />
      {notice && <div className="alert alert-success py-2">{notice}</div>}
      {error && <div className="alert alert-danger py-2">{error}</div>}

      {openId ? (
        <TicketDetail id={openId} notify={notify} onChanged={loadList} onBack={() => setOpenId(null)} />
      ) : (
        <>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <div className="btn-group">
              {STATUSES.map(([val, label]) => (
                <button key={val} type="button" className={`btn btn-sm ${status === val ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setStatus(val)}>{label}</button>
              ))}
            </div>
            {tickets !== null && tickets.length > 0 && <DateRangeFilterControl {...dateFilter} />}
          </div>
          <div className="card">
            {tickets === null ? (
              <div className="card-body text-muted">Loading…</div>
            ) : tickets.length === 0 ? (
              <div className="card-body text-center py-5">
                <div className="fw-semibold mb-1">Nothing here</div>
                <div className="text-muted small">No tickets match this filter.</div>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover mb-0 align-middle">
                  <thead className="table-light">
                    <tr><th>Ticket</th><th>Subject</th><th>Raised by</th><th>Delegated to</th><th>Status</th><th>Last update</th></tr>
                  </thead>
                  <tbody>
                    {sortByDateDesc(tickets.filter((t) => dateFilter.isWithinRange(t.updatedAt)), 'updatedAt').map((t) => (
                      <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(t.id)}>
                        <td className="fw-semibold">{t.ticketNo}</td>
                        <td>{t.subject}</td>
                        <td>{t.raisedBy}</td>
                        <td className="small">{t.assignee || (t.group ? `${t.group} (group)` : <span className="text-muted">—</span>)}</td>
                        <td><StatusBadge status={t.status} label={t.statusLabel} /></td>
                        <td className="small text-muted">{fmtDateTime(t.updatedAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

export default AdminEmployeeTickets;
