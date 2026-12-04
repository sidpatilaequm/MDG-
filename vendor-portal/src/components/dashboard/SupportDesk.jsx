import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { authHeaders, fmtDateTime } from './serviceEntryShared';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const API = '/api/support/staff';
const MAX_FILES = 5;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const FILE_TYPES = '.pdf,.png,.jpg,.jpeg';
const FILE_RE = /\.(pdf|png|jpe?g)$/i;

const msgOf = (err, fallback) => err?.response?.data?.error || err?.response?.data?.message || fallback;

const STATUS_TONE = {
  open: 'bg-secondary',
  in_progress: 'bg-primary',
  waiting: 'bg-warning text-dark',
  resolved: 'bg-success',
  closed: 'bg-dark',
};
const SLA_TONE = { ok: 'bg-light text-dark border', risk: 'bg-warning text-dark', breach: 'bg-danger', done: 'bg-success' };
const SLA_WORD = { ok: 'On track', risk: 'At risk', breach: 'Breached', done: 'Met' };

const StatusBadge = ({ status, label }) => <span className={`badge ${STATUS_TONE[status] || 'bg-secondary'}`}>{label}</span>;

const leftText = (min) => {
  if (min == null) return '';
  const abs = Math.abs(min);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const span = h ? `${h}h ${m}m` : `${m}m`;
  return min < 0 ? `${span} over` : `${span} left`;
};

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
      <input className="form-control form-control-sm" type="file" multiple accept={FILE_TYPES} onChange={pick} />
      {files.length > 0 && <div className="small mt-1">{files.map((f) => f.name).join(', ')}</div>}
      {error && <div className="text-danger small mt-1">{error}</div>}
    </div>
  );
};

/** One action in the work panel. Each posts, then the parent replaces the ticket with the server's copy. */
const ActionForm = ({ title, children, submitLabel, disabled, onSubmit, tone }) => (
  <form
    className="border rounded p-3"
    onSubmit={(e) => { e.preventDefault(); onSubmit(); }}
  >
    <div className="fw-semibold mb-2">{title}</div>
    {children}
    <button type="submit" className={`btn btn-sm mt-2 ${tone || 'btn-primary'}`} disabled={disabled}>{submitLabel}</button>
  </form>
);

const TicketWork = ({ id, me, groups, people, onChanged, onBack, notify }) => {
  const [t, setT] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState('');
  const [askVendor, setAskVendor] = useState(false);
  const [replyFiles, setReplyFiles] = useState([]);
  const [replyFileErr, setReplyFileErr] = useState('');
  const [note, setNote] = useState('');
  const [noteFiles, setNoteFiles] = useState([]);
  const [noteFileErr, setNoteFileErr] = useState('');
  const [resolution, setResolution] = useState('');
  const [toGroup, setToGroup] = useState('');
  const [transferWhy, setTransferWhy] = useState('');
  const [assignee, setAssignee] = useState('');
  const [assignWhy, setAssignWhy] = useState('');
  const [escalateWhy, setEscalateWhy] = useState('');

  const load = useCallback(() => {
    axios.get(`${API}/tickets/${id}`, authHeaders())
      .then((res) => setT(res.data))
      .catch((err) => setError(msgOf(err, 'Could not load this ticket.')));
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const act = async (fn, done, reset) => {
    setBusy(true);
    setError('');
    try {
      const res = await fn();
      setT(res.data);
      if (reset) reset();
      notify(done);
      onChanged();
    } catch (err) {
      setError(msgOf(err, 'Something went wrong.'));
    } finally {
      setBusy(false);
    }
  };

  const sendReply = () => {
    const form = new FormData();
    form.append('body', reply);
    form.append('askVendor', askVendor ? 'true' : 'false');
    replyFiles.forEach((f) => form.append('files', f));
    act(() => axios.post(`${API}/tickets/${id}/reply`, form, authHeaders()),
      askVendor ? 'Sent. Waiting on the vendor; the SLA clock is paused.' : 'Reply sent to the vendor.',
      () => { setReply(''); setAskVendor(false); setReplyFiles([]); });
  };

  const sendNote = () => {
    const form = new FormData();
    form.append('body', note);
    noteFiles.forEach((f) => form.append('files', f));
    act(() => axios.post(`${API}/tickets/${id}/note`, form, authHeaders()), 'Note added. The vendor cannot see it.',
      () => { setNote(''); setNoteFiles([]); });
  };

  if (!t) return error ? <div className="alert alert-danger">{error}</div> : <div className="text-muted">Loading…</div>;

  const mine = t.assigneeUserId === me.userId;
  const closed = t.status === 'closed';
  // Before routing, its own default group is still a valid destination (the manager is
  // confirming it, not necessarily moving it) -- only excluded once it's already there.
  const otherGroups = t.routed ? groups.filter((g) => g.id !== t.groupId) : groups;
  const groupPeople = (groups.find((g) => g.id === t.groupId)?.members) || [];
  // Falls back to every employee when the ticket's own group has nobody in it yet.
  const assignablePeople = groupPeople.length > 0 ? groupPeople : people;
  const canWork = !closed && (mine || !t.assigneeUserId);

  // A manager's job here is to read and route, not necessarily do the work -- these two go
  // first for a manager, after the usual reply/note/resolve work for anyone else (who can still
  // hand a ticket to another group, just not reassign it to a specific person).
  const groupAction = otherGroups.length > 0 ? (
    <ActionForm
      title={t.routed ? 'Send to another group' : 'Assign to a group'}
      submitLabel={t.routed ? 'Transfer' : 'Assign'}
      tone="btn-outline-primary"
      disabled={busy || !toGroup || transferWhy.trim() === ''}
      onSubmit={() => act(() => axios.post(`${API}/tickets/${id}/transfer`, null, { ...authHeaders(), params: { toGroupId: toGroup, reason: transferWhy } }), 'Sent to the other group.', () => { setToGroup(''); setTransferWhy(''); })}
    >
      <div className="row g-2">
        <div className="col-md-4">
          <select className="form-select form-select-sm" value={toGroup} onChange={(e) => setToGroup(e.target.value)}>
            <option value="">Choose group…</option>
            {otherGroups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        </div>
        <div className="col-md-8">
          <input className="form-control form-control-sm" maxLength={500} value={transferWhy} onChange={(e) => setTransferWhy(e.target.value)} placeholder="Why, so the next team does not have to ask" />
        </div>
      </div>
    </ActionForm>
  ) : null;

  const reassignAction = me.manager ? (
    <ActionForm
      title="Reassign (manager)"
      submitLabel="Reassign"
      tone="btn-outline-dark"
      disabled={busy || assignWhy.trim() === ''}
      onSubmit={() => act(() => axios.post(`${API}/tickets/${id}/reassign`, null, { ...authHeaders(), params: { ...(assignee ? { assigneeUserId: assignee } : {}), reason: assignWhy } }), assignee ? 'Reassigned.' : 'Put back in the queue.', () => { setAssignee(''); setAssignWhy(''); })}
    >
      <div className="row g-2">
        <div className="col-md-4">
          <select className="form-select form-select-sm" value={assignee} onChange={(e) => setAssignee(e.target.value)}>
            <option value="">Back in the queue</option>
            {assignablePeople.map((p) => <option key={p.userId} value={p.userId}>{p.name}{p.away ? ' (away)' : ''}</option>)}
          </select>
        </div>
        <div className="col-md-8">
          <input className="form-control form-control-sm" maxLength={500} value={assignWhy} onChange={(e) => setAssignWhy(e.target.value)} placeholder="Why it is being reassigned" />
        </div>
      </div>
    </ActionForm>
  ) : null;

  // Staff can't send a ticket straight to another group -- only a manager assigns a group, so
  // a group that decides a ticket isn't theirs sends it back to her to re-route instead.
  const escalateAction = !me.manager ? (
    <ActionForm
      title="Send back to the manager"
      submitLabel="Send back"
      tone="btn-outline-primary"
      disabled={busy || escalateWhy.trim() === ''}
      onSubmit={() => act(() => axios.post(`${API}/tickets/${id}/escalate`, null, { ...authHeaders(), params: { reason: escalateWhy } }), 'Sent back to the manager.', () => setEscalateWhy(''))}
    >
      <input className="form-control form-control-sm" maxLength={500} value={escalateWhy} onChange={(e) => setEscalateWhy(e.target.value)} placeholder="Why this needs a different group" />
    </ActionForm>
  ) : null;

  return (
    <div className="d-flex flex-column gap-3">
      <div className="card card-body">
        <div className="d-flex justify-content-between flex-wrap gap-2 align-items-start">
          <div>
            <div className="text-muted small">{t.ticketNo} · {t.group} · {t.requestType}{t.referenceNumber ? ` · ${t.referenceType?.toUpperCase()} ${t.referenceNumber}` : ''}</div>
            <h2 className="h5 mb-1">{t.subject}</h2>
            <div className="small text-muted">{t.raisedBy} · {t.priority} · raised {fmtDateTime(t.createdAt)}</div>
            <div className="small text-muted">Assigned to: {t.assignee || 'nobody (in the queue)'}</div>
            {!t.routed && <div className="small fw-semibold text-danger mt-1"><i className="fas fa-eye-slash me-1" />Not yet routed — only managers can see this</div>}
          </div>
          <div className="d-flex flex-column align-items-end gap-1">
            <StatusBadge status={t.status} label={t.statusLabel} />
            <div className="d-flex gap-1 flex-wrap">
              <span className={`badge ${SLA_TONE[t.sla.responseState]}`}>Response: {t.sla.responseState === 'done' ? 'Met' : SLA_WORD[t.sla.responseState]}</span>
              <span className={`badge ${SLA_TONE[t.sla.resolveState]}`}>Resolve: {t.sla.resolveState === 'done' ? 'Met' : `${SLA_WORD[t.sla.resolveState]}${t.sla.resolveLeftMin != null && t.sla.resolveState !== 'done' ? ` · ${leftText(t.sla.resolveLeftMin)}` : ''}`}</span>
              {t.sla.paused && <span className="badge bg-warning text-dark">Clock paused</span>}
            </div>
          </div>
        </div>
        <p className="mt-3 mb-1" style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>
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

      {error && <div className="alert alert-danger py-2 mb-0">{error}</div>}

      {!closed && (
        <div className="card card-body">
          <div className="d-flex flex-wrap gap-2 mb-3">
            {!me.manager && !mine && !t.assigneeUserId && (
              <button className="btn btn-success btn-sm" disabled={busy} onClick={() => act(() => axios.post(`${API}/tickets/${id}/take`, null, authHeaders()), 'It is yours.')}>Take this ticket</button>
            )}
            {!mine && t.assigneeUserId && <span className="small text-muted align-self-center">Taken by {t.assignee}.</span>}
          </div>

          {canWork && (
            <div className="d-flex flex-column gap-3">
              {me.manager && (
                <>
                  {reassignAction}
                  {groupAction}
                </>
              )}

              <ActionForm
                title="Reply to the vendor"
                submitLabel="Send reply"
                disabled={busy || (!reply.trim() && replyFiles.length === 0) || !!replyFileErr}
                onSubmit={sendReply}
              >
                <textarea className="form-control form-control-sm" rows={3} maxLength={4000} value={reply} onChange={(e) => setReply(e.target.value)} />
                <div className="form-check mt-2">
                  <input className="form-check-input" type="checkbox" id="ask" checked={askVendor} onChange={(e) => setAskVendor(e.target.checked)} />
                  <label className="form-check-label small" htmlFor="ask">Ask the vendor for more information (pauses the SLA clock)</label>
                </div>
                <div className="mt-2"><FilePicker files={replyFiles} onChange={(l, err) => { setReplyFiles(l); setReplyFileErr(err); }} error={replyFileErr} /></div>
              </ActionForm>

              <ActionForm title="Internal note" submitLabel="Add note" tone="btn-outline-secondary" disabled={busy || (!note.trim() && noteFiles.length === 0) || !!noteFileErr} onSubmit={sendNote}>
                <textarea className="form-control form-control-sm" rows={2} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Only the support team sees this." />
                <div className="mt-2"><FilePicker files={noteFiles} onChange={(l, err) => { setNoteFiles(l); setNoteFileErr(err); }} error={noteFileErr} /></div>
              </ActionForm>

              <ActionForm
                title="Resolve"
                submitLabel="Mark resolved"
                tone="btn-success"
                disabled={busy || resolution.trim().length < 5}
                onSubmit={() => act(() => axios.post(`${API}/tickets/${id}/resolve`, null, { ...authHeaders(), params: { resolution } }), 'Resolved. The vendor has been emailed.', () => setResolution(''))}
              >
                <textarea className="form-control form-control-sm" rows={2} maxLength={4000} value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="What was done. The vendor sees this." />
              </ActionForm>

              {escalateAction}
            </div>
          )}

          {closed && <div className="text-muted small">This ticket is closed.</div>}
        </div>
      )}

      {!closed && t.status === 'resolved' && (
        <div className="d-flex gap-2">
          <button className="btn btn-outline-dark btn-sm" disabled={busy} onClick={() => act(() => axios.post(`${API}/tickets/${id}/close`, null, authHeaders()), 'Closed.')}>Close ticket</button>
        </div>
      )}
      {!closed && t.status !== 'resolved' && mine && (
        <div className="d-flex gap-2">
          <button className="btn btn-outline-dark btn-sm" disabled={busy} onClick={() => act(() => axios.post(`${API}/tickets/${id}/close`, null, authHeaders()), 'Closed.')}>Close without resolving</button>
        </div>
      )}

      <div><button className="btn btn-link px-0" onClick={onBack}>← Back to the list</button></div>
    </div>
  );
};

/** Support staff side: the queue, what is theirs, and everything in their groups. */
const SupportDesk = ({ onBack }) => {
  const [me, setMe] = useState(null);
  const [groups, setGroups] = useState([]);
  const [people, setPeople] = useState([]);
  const [tab, setTab] = useState('queue');
  const [rows, setRows] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const dateFilter = useDateRangeFilter();

  const loadGroups = useCallback(() => {
    axios.get(`${API}/groups`, authHeaders()).then((res) => setGroups(res.data)).catch(() => {});
  }, []);

  const loadPeople = useCallback(() => {
    axios.get(`${API}/people`, authHeaders()).then((res) => setPeople(res.data)).catch(() => {});
  }, []);

  const loadRows = useCallback(() => {
    const path = tab === 'queue' ? 'queue' : tab === 'mine' ? 'mine' : 'tickets';
    setRows(null);
    axios.get(`${API}/${path}`, authHeaders())
      .then((res) => setRows(res.data))
      .catch((err) => { setRows([]); setError(msgOf(err, 'Could not load tickets.')); });
  }, [tab]);

  useEffect(() => {
    axios.get(`${API}/me`, authHeaders()).then((res) => setMe(res.data)).catch((err) => setError(msgOf(err, 'Could not load the support desk.')));
    loadGroups();
    loadPeople();
  }, [loadGroups, loadPeople]);

  useEffect(() => { if (!openId) loadRows(); }, [loadRows, openId]);

  const notify = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  const toggleAway = async () => {
    try {
      await axios.post(`${API}/away`, null, { ...authHeaders(), params: { away: !me.away } });
      setMe({ ...me, away: !me.away });
      loadGroups();
    } catch (err) {
      setError(msgOf(err, 'Could not change your status.'));
    }
  };

  const tabs = [['queue', 'In the queue'], ['mine', 'Mine'], ['all', 'All in my groups']];

  return (
    <div className="container-fluid py-3">
      <PageHeader
        title="Support Desk"
        subtitle="Tickets from vendors, worked by the group they belong to."
        onBack={onBack}
        actions={me ? (
          <button className={`btn btn-sm ${me.away ? 'btn-warning' : 'btn-outline-success'}`} onClick={toggleAway}>
            {me.away ? 'You are away: click to return' : 'Mark me as away'}
          </button>
        ) : null}
      />
      {notice && <div className="alert alert-success py-2">{notice}</div>}
      {error && <div className="alert alert-danger py-2">{error}</div>}

      {!openId && groups.length > 0 && (
        <div className="row g-3 mb-3">
          {groups.map((g) => (
            <div className="col-md-6 col-xl-4" key={g.id}>
              <div className="card card-body h-100">
                <div className="d-flex align-items-center gap-2 mb-1">
                  <span style={{ width: 10, height: 10, borderRadius: 2, background: g.color, display: 'inline-block' }} />
                  <span className="fw-semibold">{g.name}</span>
                </div>
                <div className="small text-muted mb-2">{g.covers}</div>
                <div className="small">
                  {g.members.length === 0 ? <span className="text-muted">No one is in this group yet.</span> : g.members.map((p) => (
                    <span key={p.userId} className={`badge me-1 mb-1 ${p.away ? 'bg-warning text-dark' : 'bg-light text-dark border'}`}>{p.name}{p.away ? ' · away' : ''}</span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {openId && me ? (
        <TicketWork id={openId} me={me} groups={groups} people={people} notify={notify} onChanged={loadGroups} onBack={() => setOpenId(null)} />
      ) : (
        <>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
            <ul className="nav nav-pills mb-0">
              {tabs.map(([key, label]) => (
                <li className="nav-item" key={key}>
                  <button className={`nav-link ${tab === key ? 'active' : ''}`} onClick={() => setTab(key)}>{label}</button>
                </li>
              ))}
            </ul>
            {rows !== null && rows.length > 0 && <DateRangeFilterControl {...dateFilter} />}
          </div>
          <div className="card">
            {rows === null ? (
              <div className="card-body text-muted">Loading…</div>
            ) : rows.length === 0 ? (
              <div className="card-body text-center py-5 text-muted">
                {tab === 'queue' ? 'Nothing waiting in your groups.' : tab === 'mine' ? 'Nothing assigned to you.' : 'No tickets in your groups yet.'}
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover mb-0 align-middle">
                  <thead className="table-light">
                    <tr><th>Ticket</th><th>Subject</th><th>Group</th><th>Priority</th><th>Assigned</th><th>Status</th><th>SLA</th></tr>
                  </thead>
                  <tbody>
                    {sortByDateDesc(rows.filter((t) => dateFilter.isWithinRange(t.createdAt)), 'createdAt').map((t) => (
                      <tr key={t.id} style={{ cursor: 'pointer' }} onClick={() => setOpenId(t.id)}>
                        <td className="fw-semibold">{t.ticketNo}</td>
                        <td>{t.subject}<div className="small text-muted">{t.raisedBy}</div></td>
                        <td className="small">{t.group}</td>
                        <td className="small">{t.priority}</td>
                        <td className="small">{t.assignee || <span className="text-muted">—</span>}</td>
                        <td>
                          <StatusBadge status={t.status} label={t.statusLabel} />
                          {!t.routed && <div className="small fw-semibold text-danger mt-1">Needs routing</div>}
                        </td>
                        <td>
                          <span className={`badge ${SLA_TONE[t.sla.resolveState]}`}>{t.sla.resolveState === 'done' ? 'Met' : SLA_WORD[t.sla.resolveState]}</span>
                          {t.sla.resolveState !== 'done' && t.sla.resolveLeftMin != null && <div className="small text-muted">{leftText(t.sla.resolveLeftMin)}</div>}
                        </td>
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

export default SupportDesk;
