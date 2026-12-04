import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { authHeaders, fmtDateTime } from './serviceEntryShared';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const API = '/api/support/admin';
const msgOf = (err, fallback) => err?.response?.data?.error || err?.response?.data?.message || fallback;

const STATUS_TONE = {
  open: 'bg-secondary', in_progress: 'bg-primary', waiting: 'bg-warning text-dark',
  resolved: 'bg-success', closed: 'bg-dark',
};
const STATUSES = [
  ['', 'All'], ['open', 'In the queue'], ['in_progress', 'Being worked'],
  ['waiting', 'Waiting on vendor'], ['resolved', 'Resolved'], ['closed', 'Closed'],
];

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

/** Who is in each group, and who is a manager — both changed in place, no form/modal. */
const PeopleAndGroups = ({ notify }) => {
  const [people, setPeople] = useState(null);
  const [groups, setGroups] = useState([]);
  const [error, setError] = useState('');
  const [busyKey, setBusyKey] = useState('');

  const load = useCallback(() => {
    Promise.all([
      axios.get(`${API}/people`, authHeaders()),
      axios.get(`${API}/groups`, authHeaders()),
    ]).then(([p, g]) => { setPeople(p.data); setGroups(g.data); })
      .catch((err) => setError(msgOf(err, 'Could not load people and groups.')));
  }, []);

  useEffect(() => { load(); }, [load]);

  const toggleMember = async (person, group) => {
    const key = `${person.userId}-${group.id}`;
    const inGroup = person.groupIds.includes(group.id);
    setBusyKey(key);
    setError('');
    try {
      if (inGroup) await axios.delete(`${API}/groups/${group.id}/members/${person.userId}`, authHeaders());
      else await axios.post(`${API}/groups/${group.id}/members/${person.userId}`, null, authHeaders());
      setPeople((list) => list.map((p) => p.userId !== person.userId ? p : {
        ...p, groupIds: inGroup ? p.groupIds.filter((g) => g !== group.id) : [...p.groupIds, group.id],
      }));
    } catch (err) {
      setError(msgOf(err, 'Could not change group membership.'));
    } finally {
      setBusyKey('');
    }
  };

  const toggleManager = async (person) => {
    const key = `mgr-${person.userId}`;
    const next = !person.isManager;
    setBusyKey(key);
    setError('');
    try {
      await axios.post(`${API}/people/${person.userId}/manager`, null, { ...authHeaders(), params: { isManager: next } });
      setPeople((list) => list.map((p) => p.userId === person.userId ? { ...p, isManager: next } : p));
      notify(next ? `${person.name} is now a manager.` : `${person.name} is no longer a manager.`);
    } catch (err) {
      setError(msgOf(err, 'Could not change manager status.'));
    } finally {
      setBusyKey('');
    }
  };

  if (error) return <div className="alert alert-danger">{error}</div>;
  if (people === null) return <div className="text-muted">Loading…</div>;

  return (
    <div className="card">
      <div className="table-responsive">
        <table className="table table-hover mb-0 align-middle">
          <thead className="table-light">
            <tr>
              <th>Name</th><th>Email</th><th>Away</th><th>Manager</th>
              {groups.map((g) => <th key={g.id} className="text-center">{g.name}</th>)}
            </tr>
          </thead>
          <tbody>
            {people.map((p) => (
              <tr key={p.userId}>
                <td className="fw-semibold">{p.name}</td>
                <td className="small text-muted">{p.email}</td>
                <td>{p.away ? <span className="badge bg-warning text-dark">Away</span> : <span className="text-muted small">—</span>}</td>
                <td>
                  <div className="form-check form-switch mb-0">
                    <input
                      className="form-check-input" type="checkbox" role="switch"
                      checked={p.isManager} disabled={busyKey === `mgr-${p.userId}`}
                      onChange={() => toggleManager(p)}
                    />
                  </div>
                </td>
                {groups.map((g) => {
                  const key = `${p.userId}-${g.id}`;
                  const inGroup = p.groupIds.includes(g.id);
                  return (
                    <td key={g.id} className="text-center">
                      <button
                        type="button"
                        className={`btn btn-sm ${inGroup ? 'btn-success' : 'btn-outline-secondary'}`}
                        style={{ width: 32 }}
                        disabled={busyKey === key}
                        onClick={() => toggleMember(p, g)}
                        title={inGroup ? `Remove from ${g.name}` : `Add to ${g.name}`}
                      >
                        {inGroup ? <i className="fas fa-check" /> : ''}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

const TicketDetail = ({ id, onBack }) => {
  const [t, setT] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    axios.get(`${API}/tickets/${id}`, authHeaders())
      .then((res) => setT(res.data))
      .catch((err) => setError(msgOf(err, 'Could not load this ticket.')));
  }, [id]);

  if (error) return <div className="alert alert-danger">{error}</div>;
  if (!t) return <div className="text-muted">Loading…</div>;

  return (
    <div className="d-flex flex-column gap-3">
      <div className="card card-body">
        <div className="d-flex justify-content-between flex-wrap gap-2 align-items-start">
          <div>
            <div className="text-muted small">{t.ticketNo} · {t.group} · {t.requestType}{t.referenceNumber ? ` · ${t.referenceType?.toUpperCase()} ${t.referenceNumber}` : ''}</div>
            <h2 className="h5 mb-1">{t.subject}</h2>
            <div className="small text-muted">Raised by {t.raisedBy} · {t.priority} · {fmtDateTime(t.createdAt)}</div>
            <div className="small text-muted">Assigned to: {t.assignee || 'nobody (in the queue)'}</div>
          </div>
          <span className={`badge ${STATUS_TONE[t.status] || 'bg-secondary'}`}>{t.statusLabel}</span>
        </div>
        <p className="mt-3 mb-0" style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
      </div>
      <div className="card card-body">
        <h3 className="h6 mb-3">Timeline</h3>
        <ul className="list-unstyled mb-0 d-flex flex-column gap-3">
          {t.timeline.map((e) => (
            <li key={e.id} className={`border-start border-3 ps-3 ${e.kind === 'note' ? 'border-warning bg-warning bg-opacity-10 py-1' : e.role === 'vendor' ? 'border-primary' : e.role === 'staff' ? 'border-success' : 'border-secondary'}`}>
              <div className="small text-muted">
                {fmtDateTime(e.at)} · {e.by}
                {e.kind === 'note' ? ' · internal note' : ''}
                {e.kind === 'resolution' ? ' · resolution' : ''}
                {e.kind === 'reopen' ? ' · reopened' : ''}
              </div>
              {e.body && <div style={{ whiteSpace: 'pre-wrap' }} className={e.role === 'system' ? 'fst-italic text-muted' : ''}>{e.body}</div>}
              <FileList files={e.files} />
            </li>
          ))}
        </ul>
      </div>
      <div><button className="btn btn-link px-0" onClick={onBack}>← All tickets</button></div>
    </div>
  );
};

const AllTickets = () => {
  const [status, setStatus] = useState('');
  const [rows, setRows] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [error, setError] = useState('');
  const dateFilter = useDateRangeFilter();

  const load = useCallback(() => {
    setRows(null);
    axios.get(API + '/tickets', { ...authHeaders(), params: status ? { status } : {} })
      .then((res) => setRows(res.data))
      .catch((err) => { setRows([]); setError(msgOf(err, 'Could not load tickets.')); });
  }, [status]);

  useEffect(() => { if (!openId) load(); }, [load, openId]);

  if (openId) return <TicketDetail id={openId} onBack={() => setOpenId(null)} />;

  const visible = sortByDateDesc((rows || []).filter((t) => dateFilter.isWithinRange(t.createdAt)), 'createdAt');

  return (
    <div>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div className="d-flex flex-wrap gap-2">
          {STATUSES.map(([key, label]) => (
            <button key={key || 'all'} className={`btn btn-sm ${status === key ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => setStatus(key)}>{label}</button>
          ))}
        </div>
        {rows !== null && rows.length > 0 && <DateRangeFilterControl {...dateFilter} />}
      </div>
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <div className="card">
        {rows === null ? (
          <div className="card-body text-muted">Loading…</div>
        ) : visible.length === 0 ? (
          <div className="card-body text-center py-5 text-muted">No tickets here.</div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr><th>Ticket</th><th>Subject</th><th>Vendor</th><th>Group</th><th>Priority</th><th>Assigned</th><th>Status</th><th>Raised</th></tr>
              </thead>
              <tbody>
                {visible.map((t) => (
                  <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(t.id)}>
                    <td className="fw-semibold">{t.ticketNo}</td>
                    <td>{t.subject}</td>
                    <td className="small">{t.raisedBy}</td>
                    <td className="small">{t.group}</td>
                    <td className="small">{t.priority}</td>
                    <td className="small">{t.assignee || <span className="text-muted">—</span>}</td>
                    <td>
                      <span className={`badge ${STATUS_TONE[t.status] || 'bg-secondary'}`}>{t.statusLabel}</span>
                      {!t.routed && <div className="small fw-semibold text-danger mt-1">Needs routing</div>}
                    </td>
                    <td className="small text-muted">{fmtDateTime(t.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

/** Admin oversight of the support desk: who is in which group, who is a manager, and every ticket. */
const AdminSupportDesk = ({ onBack }) => {
  const [tab, setTab] = useState('people');
  const [notice, setNotice] = useState('');
  const notify = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  return (
    <div className="container-fluid py-3">
      <PageHeader
        title="Support Desk (Admin)"
        subtitle="Who works which group, who can reassign tickets, and every ticket raised so far."
        onBack={onBack}
      />
      {notice && <div className="alert alert-success py-2">{notice}</div>}
      <ul className="nav nav-pills mb-3">
        <li className="nav-item"><button className={`nav-link ${tab === 'people' ? 'active' : ''}`} onClick={() => setTab('people')}>People &amp; groups</button></li>
        <li className="nav-item"><button className={`nav-link ${tab === 'tickets' ? 'active' : ''}`} onClick={() => setTab('tickets')}>All tickets</button></li>
      </ul>
      {tab === 'people' ? <PeopleAndGroups notify={notify} /> : <AllTickets />}
    </div>
  );
};

export default AdminSupportDesk;
