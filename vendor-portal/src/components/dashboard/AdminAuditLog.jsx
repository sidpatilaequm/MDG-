import React, { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

const errorMessage = (err, fallback) =>
  err.response?.data?.detail || err.response?.data?.statusMsg || err.response?.data?.message || fallback;

const PAGE_SIZE = 50;

const Pill = ({ text, className }) => (
  <span className={`badge ${className} px-2.5 py-1 rounded fw-semibold`} style={{ fontSize: '11px' }}>{text}</span>
);

/* ============================================================
   Account Changes — who changed what on employee/admin accounts
   ============================================================ */

const ACTIONS = [
  { value: 'USER_CREATED', label: 'Created', badge: 'bg-success-subtle text-success' },
  { value: 'ROLE_ASSIGNED', label: 'Role assigned', badge: 'bg-info-subtle text-info' },
  { value: 'USER_UPDATED', label: 'Updated', badge: 'bg-primary-subtle text-primary' },
  { value: 'USER_DEACTIVATED', label: 'Deactivated', badge: 'bg-danger-subtle text-danger' },
  { value: 'PLATFORM_CREDENTIAL_UPDATED', label: 'Credential updated', badge: 'bg-warning-subtle text-warning' },
  { value: 'ROLE_PERMISSIONS_UPDATED', label: 'Role permissions updated', badge: 'bg-info-subtle text-info' },
  { value: 'VENDOR_PERMISSIONS_UPDATED', label: 'Vendor permissions updated', badge: 'bg-info-subtle text-info' },
  { value: 'DOCUMENT_VIEWED', label: 'Document viewed', badge: 'bg-secondary-subtle text-secondary' },
  { value: 'REVEAL_SENSITIVE_FIELD', label: 'Masked field revealed', badge: 'bg-warning-subtle text-warning' },
  { value: 'DATA_EXPORTED', label: 'Data exported', badge: 'bg-secondary-subtle text-secondary' },
];

const actionMeta = (value) => ACTIONS.find((a) => a.value === value) || { label: value, badge: 'bg-secondary-subtle text-secondary' };

const FIELD_LABELS = {
  email: 'Email', role: 'Role', firstName: 'First name', lastName: 'Last name',
  phoneNumber: 'Phone', isActive: 'Active',
  permissionsUpdated: 'Permissions changed', fiscalYear: 'Fiscal year', totalAmount: 'Total amount',
  paymentTermsFile: 'Payment terms file', incotermsFile: 'Incoterms file', deliveryTermsFile: 'Delivery terms file',
  'azure.tenant_id': 'Azure tenant ID', 'azure.client_id': 'Azure client ID', 'azure.client_secret': 'Azure client secret',
  'google.client_id': 'Google client ID', 'google.client_secret': 'Google client secret', 'google.hosted_domain': 'Google Workspace domain',
  'folderit.client_id': 'FolderIt client ID', 'folderit.client_secret': 'FolderIt client secret', 'folderit.account_uid': 'FolderIt account UID',
  'microvista.token_id': 'Microvista token ID', 'microvista.token_secret': 'Microvista token secret',
  panNumber: 'PAN', accountNumber: 'Bank account number', foreignAcctNo: 'Foreign bank account number',
  contact1Email: 'Primary contact email', contact1Phone: 'Primary contact phone',
  contact2Email: 'Secondary contact email', contact2Phone: 'Secondary contact phone',
};
const fieldLabel = (f) => FIELD_LABELS[f] || f;

const AccountChangesTab = () => {
  const [entries, setEntries] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [search, setSearch] = useState('');
  const dateFilter = useDateRangeFilter();

  const load = (pageToLoad, replace) => {
    setLoading(true);
    setError('');
    const params = { page: pageToLoad, size: PAGE_SIZE };
    if (actionFilter) params.action = actionFilter;
    axios.get('/api/admin/audit-log', { headers: authHeaders(), params })
      .then((res) => {
        setEntries((prev) => (replace ? res.data.entries : [...prev, ...res.data.entries]));
        setPage(res.data.page);
        setTotalPages(res.data.totalPages);
      })
      .catch((err) => setError(errorMessage(err, 'Could not load the audit log.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(0, true); }, [actionFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByDateDesc(entries.filter((e) =>
      (!q || [e.actorName, e.actorEmail, e.targetName, e.targetEmail].some((v) => (v || '').toLowerCase().includes(q))) &&
      dateFilter.isWithinRange(e.createdAt)), 'createdAt');
  }, [entries, search, dateFilter.isWithinRange]);

  return (
    <>
      <div className="d-flex flex-wrap align-items-center justify-content-end gap-2 mb-3">
        <select className="form-select form-select-sm" style={{ width: 170 }} value={actionFilter} onChange={(e) => setActionFilter(e.target.value)}>
          <option value="">All actions</option>
          {ACTIONS.map((a) => <option key={a.value} value={a.value}>{a.label}</option>)}
        </select>
        <input type="text" className="form-control form-control-sm" style={{ width: 220 }}
          placeholder="Search actor or target…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <DateRangeFilterControl {...dateFilter} style={{ minWidth: 180 }} />
      </div>

      {error && <p style={{ color: 'var(--iron)', fontSize: 13.5 }}>{error}</p>}

      <div className="table-responsive">
        <table className="table table-hover align-middle mb-0">
          <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
            <tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>What changed</th></tr>
          </thead>
          <tbody style={{ fontSize: 13 }}>
            {visible.map((e) => {
              const meta = actionMeta(e.action);
              let changes = [];
              try { changes = e.fieldChanges ? JSON.parse(e.fieldChanges) : []; } catch { changes = []; }
              return (
                <tr key={e.id}>
                  <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{new Date(e.createdAt).toLocaleString()}</td>
                  <td>
                    <div className="fw-semibold">{e.actorName || '—'}</div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>{e.actorEmail}</div>
                  </td>
                  <td><Pill text={meta.label} className={meta.badge} /></td>
                  <td>
                    <div className="fw-semibold">{e.targetName || '—'}</div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>{e.targetEmail}</div>
                    {e.actorEmail && e.targetEmail && e.actorEmail.toLowerCase() === e.targetEmail.toLowerCase() && (
                      <Pill text="Own account" className="bg-info-subtle text-info" />
                    )}
                  </td>
                  <td>
                    {changes.map((c, i) => (
                      c.oldValue == null && c.newValue == null ? (
                        <div key={i} style={{ fontSize: 12 }}>
                          <span className="fw-semibold">{fieldLabel(c.field)}</span> <span className="text-muted">changed</span>
                        </div>
                      ) : (
                        <div key={i} style={{ fontSize: 12 }}>
                          <span className="text-muted">{fieldLabel(c.field)}:</span>{' '}
                          {c.oldValue ? <><span className="text-muted">{c.oldValue}</span> {'→'} </> : null}
                          <span className="fw-semibold">{c.newValue}</span>
                        </div>
                      )
                    ))}
                    {e.passwordReset && <Pill text="Password reset" className="bg-warning-subtle text-warning" />}
                    {changes.length === 0 && !e.passwordReset && <span className="text-muted">—</span>}
                  </td>
                </tr>
              );
            })}
            {!loading && visible.length === 0 && (
              <tr><td colSpan={5} className="text-center text-muted py-4">No matching entries.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {loading && <p className="text-muted text-center mt-3" style={{ fontSize: 13 }}>Loading…</p>}
      {!loading && page + 1 < totalPages && (
        <div className="text-center mt-3">
          <button className="btn btn-sm btn-outline-secondary" onClick={() => load(page + 1, false)}>Load more</button>
        </div>
      )}
    </>
  );
};

/* ============================================================
   Approvals — surfaced from WorkFlow's approval_actions (read-only)
   ============================================================ */

const decisionMeta = (value) => ({
  approved: { label: 'Approved', badge: 'bg-success-subtle text-success' },
  rejected: { label: 'Rejected', badge: 'bg-danger-subtle text-danger' },
  delegated: { label: 'Delegated', badge: 'bg-info-subtle text-info' },
}[value] || { label: value, badge: 'bg-secondary-subtle text-secondary' });

const ApprovalsTab = () => {
  const [entries, setEntries] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const dateFilter = useDateRangeFilter();

  const load = (pageToLoad, replace) => {
    setLoading(true);
    setError('');
    axios.get('/api/admin/audit-log/approvals', { headers: authHeaders(), params: { page: pageToLoad, size: PAGE_SIZE } })
      .then((res) => {
        setEntries((prev) => (replace ? res.data.entries : [...prev, ...res.data.entries]));
        setPage(res.data.page);
        setTotalPages(res.data.totalPages);
      })
      .catch((err) => setError(errorMessage(err, 'Could not load approvals.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(0, true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByDateDesc(entries.filter((e) =>
      (!q || [e.approverName, e.approverEmail, e.requestTitle, e.workflowName].some((v) => (v || '').toLowerCase().includes(q))) &&
      dateFilter.isWithinRange(e.actedAt)), 'actedAt');
  }, [entries, search, dateFilter.isWithinRange]);

  return (
    <>
      <div className="d-flex justify-content-end gap-2 mb-3">
        <input type="text" className="form-control form-control-sm" style={{ width: 240 }}
          placeholder="Search approver or request…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <DateRangeFilterControl {...dateFilter} style={{ minWidth: 180 }} />
      </div>

      {error && <p style={{ color: 'var(--iron)', fontSize: 13.5 }}>{error}</p>}

      <div className="table-responsive">
        <table className="table table-hover align-middle mb-0">
          <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
            <tr><th>Time</th><th>Approver</th><th>Decision</th><th>Request</th><th>Comment</th></tr>
          </thead>
          <tbody style={{ fontSize: 13 }}>
            {visible.map((e, i) => {
              const meta = decisionMeta(e.decision);
              return (
                <tr key={i}>
                  <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{new Date(e.actedAt).toLocaleString()}</td>
                  <td>
                    <div className="fw-semibold">{e.approverName || '—'}</div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>{e.approverEmail}</div>
                    {e.delegatedToName && <div className="text-muted" style={{ fontSize: 11 }}>→ delegated to {e.delegatedToName}</div>}
                  </td>
                  <td><Pill text={meta.label} className={meta.badge} /></td>
                  <td>
                    <div className="fw-semibold">{e.requestTitle || '—'}</div>
                    <div className="text-muted" style={{ fontSize: 11.5 }}>
                      {[e.workflowName, e.requestType, e.department].filter(Boolean).join(' · ')}
                      {e.amount != null && ` · ₹${e.amount.toLocaleString()}`}
                    </div>
                  </td>
                  <td style={{ fontSize: 12.5 }}>{e.comment || <span className="text-muted">—</span>}</td>
                </tr>
              );
            })}
            {!loading && visible.length === 0 && (
              <tr><td colSpan={5} className="text-center text-muted py-4">No matching entries.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {loading && <p className="text-muted text-center mt-3" style={{ fontSize: 13 }}>Loading…</p>}
      {!loading && page + 1 < totalPages && (
        <div className="text-center mt-3">
          <button className="btn btn-sm btn-outline-secondary" onClick={() => load(page + 1, false)}>Load more</button>
        </div>
      )}
    </>
  );
};

/* ============================================================
   Login Activity — password, Microsoft, Google sign-in attempts
   ============================================================ */

const METHOD_META = {
  PASSWORD: { label: 'Password', icon: 'fa-key' },
  MICROSOFT: { label: 'Microsoft', icon: 'fa-brands fa-microsoft' },
  GOOGLE: { label: 'Google', icon: 'fa-brands fa-google' },
};

const REASON_LABELS = {
  bad_credentials: 'Wrong password',
  account_disabled: 'Account deactivated',
  no_account: 'No matching account',
  cancelled: 'Sign-in cancelled',
  exchange_failed: 'Provider rejected sign-in',
};

const LoginActivityTab = () => {
  const [entries, setEntries] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [resultFilter, setResultFilter] = useState('');
  const [methodFilter, setMethodFilter] = useState('');
  const [search, setSearch] = useState('');
  const dateFilter = useDateRangeFilter();

  const load = (pageToLoad, replace) => {
    setLoading(true);
    setError('');
    const params = { page: pageToLoad, size: PAGE_SIZE };
    if (resultFilter) params.success = resultFilter === 'success';
    if (methodFilter) params.method = methodFilter;
    axios.get('/api/admin/audit-log/logins', { headers: authHeaders(), params })
      .then((res) => {
        setEntries((prev) => (replace ? res.data.entries : [...prev, ...res.data.entries]));
        setPage(res.data.page);
        setTotalPages(res.data.totalPages);
      })
      .catch((err) => setError(errorMessage(err, 'Could not load login activity.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(0, true); }, [resultFilter, methodFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByDateDesc(entries.filter((e) => (!q || (e.email || '').toLowerCase().includes(q)) && dateFilter.isWithinRange(e.createdAt)), 'createdAt');
  }, [entries, search, dateFilter.isWithinRange]);

  return (
    <>
      <div className="d-flex flex-wrap align-items-center justify-content-end gap-2 mb-3">
        <select className="form-select form-select-sm" style={{ width: 130 }} value={resultFilter} onChange={(e) => setResultFilter(e.target.value)}>
          <option value="">All results</option>
          <option value="success">Success</option>
          <option value="failure">Failed</option>
        </select>
        <select className="form-select form-select-sm" style={{ width: 140 }} value={methodFilter} onChange={(e) => setMethodFilter(e.target.value)}>
          <option value="">All methods</option>
          <option value="PASSWORD">Password</option>
          <option value="MICROSOFT">Microsoft</option>
          <option value="GOOGLE">Google</option>
        </select>
        <input type="text" className="form-control form-control-sm" style={{ width: 200 }}
          placeholder="Search email…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <DateRangeFilterControl {...dateFilter} style={{ minWidth: 180 }} />
      </div>

      {error && <p style={{ color: 'var(--iron)', fontSize: 13.5 }}>{error}</p>}

      <div className="table-responsive">
        <table className="table table-hover align-middle mb-0">
          <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
            <tr><th>Time</th><th>Email</th><th>Method</th><th>Result</th><th>Reason</th></tr>
          </thead>
          <tbody style={{ fontSize: 13 }}>
            {visible.map((e) => {
              const method = METHOD_META[e.method] || { label: e.method, icon: 'fa-question' };
              return (
                <tr key={e.id}>
                  <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{new Date(e.createdAt).toLocaleString()}</td>
                  <td>{e.email}</td>
                  <td><i className={`fa ${method.icon} me-1 text-muted`}></i>{method.label}</td>
                  <td>{e.success
                    ? <Pill text="Success" className="bg-success-subtle text-success" />
                    : <Pill text="Failed" className="bg-danger-subtle text-danger" />}
                  </td>
                  <td className="text-muted" style={{ fontSize: 12.5 }}>{REASON_LABELS[e.failureReason] || e.failureReason || '—'}</td>
                </tr>
              );
            })}
            {!loading && visible.length === 0 && (
              <tr><td colSpan={5} className="text-center text-muted py-4">No matching entries.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {loading && <p className="text-muted text-center mt-3" style={{ fontSize: 13 }}>Loading…</p>}
      {!loading && page + 1 < totalPages && (
        <div className="text-center mt-3">
          <button className="btn btn-sm btn-outline-secondary" onClick={() => load(page + 1, false)}>Load more</button>
        </div>
      )}
    </>
  );
};

// One searchable list of what happened to customers or materials (from WorkFlow's history tables).
const HistoryTab = ({ kind }) => {
  const [entries, setEntries] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const isCustomer = kind === 'customers';

  const load = (pageToLoad, replace) => {
    setLoading(true);
    setError('');
    axios.get(`/api/mdg-history/${kind}`, { headers: authHeaders(), params: { page: pageToLoad, size: PAGE_SIZE, q: search.trim() || undefined } })
      .then((res) => {
        setEntries((prev) => (replace ? res.data.entries : [...prev, ...res.data.entries]));
        setPage(res.data.page);
        setTotalPages(res.data.totalPages);
      })
      .catch((err) => setError(errorMessage(err, 'Could not load the history.')))
      .finally(() => setLoading(false));
  };
  useEffect(() => { load(0, true); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  const detailText = (d) => {
    if (!d) return '';
    if (typeof d === 'string') {
      try { d = JSON.parse(d); } catch { return d; }
    }
    if (typeof d !== 'object') return String(d);
    return Object.entries(d).filter(([, v]) => v !== null && v !== '').map(([k, v]) => `${k.replace(/_/g, ' ')}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(' · ');
  };

  return (
    <>
      <form className="d-flex gap-2 mb-3" onSubmit={(e) => { e.preventDefault(); load(0, true); }}>
        <input className="form-control form-control-sm" style={{ maxWidth: 360 }} value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder={isCustomer ? 'Search request number, customer, person or action' : 'Search material number, name, person or action'} />
        <button type="submit" className="btn btn-sm btn-outline-secondary">Search</button>
      </form>
      {error && <div className="alert alert-danger py-2 small">{error}</div>}
      <div className="table-responsive">
        <table className="table table-sm align-middle small">
          <thead className="table-light">
            <tr><th>When</th><th>{isCustomer ? 'Customer' : 'Material'}</th><th>What happened</th><th>By</th><th>Details</th></tr>
          </thead>
          <tbody>
            {entries.map((e) => (
              <tr key={e.id}>
                <td className="text-nowrap">{e.created_at ? new Date(e.created_at).toLocaleString() : '—'}</td>
                <td>{isCustomer ? <><div className="fw-semibold">{e.request_no}</div><div className="text-muted">{e.customer || '—'}</div></>
                  : <><div className="fw-semibold">{e.matnr}</div><div className="text-muted">{e.material || '—'}</div></>}</td>
                <td><Pill text={String(e.action || '').replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())} className="bg-secondary-subtle text-secondary" />{e.view_id && <span className="text-muted ms-1">{e.view_id}</span>}</td>
                <td>{e.actor || '—'}</td>
                <td className="text-muted" style={{ maxWidth: 480, overflowWrap: 'anywhere' }}>{detailText(e.detail)}</td>
              </tr>
            ))}
            {!loading && entries.length === 0 && <tr><td colSpan={5} className="text-center text-muted py-4">Nothing recorded yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {loading && <div className="text-muted small">Loading…</div>}
      {!loading && page + 1 < totalPages && <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => load(page + 1, false)}>Load more</button>}
    </>
  );
};

const TABS = [
  { key: 'customers', label: 'Customers', render: () => <HistoryTab kind="customers" /> },
  { key: 'materials', label: 'Materials', render: () => <HistoryTab kind="materials" /> },
  { key: 'approvals', label: 'Approvals', render: () => <ApprovalsTab /> },
  { key: 'accounts', label: 'Account Changes', render: () => <AccountChangesTab /> },
  { key: 'logins', label: 'Login Activity', render: () => <LoginActivityTab /> },
];

const AdminAuditLog = () => {
  const [activeTab, setActiveTab] = useState('customers');

  return (
    <div className="cfg">
      <section className="card">
        <div className="card-body">
          <ul className="nav nav-tabs mb-3">
            {TABS.map((t) => (
              <li className="nav-item" key={t.key}>
                <button
                  className={`nav-link ${activeTab === t.key ? 'active' : ''}`}
                  onClick={() => setActiveTab(t.key)}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>

          {TABS.find((t) => t.key === activeTab)?.render()}
        </div>
      </section>
    </div>
  );
};

export default AdminAuditLog;
