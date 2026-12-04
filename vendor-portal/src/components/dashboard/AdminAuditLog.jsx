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
  { value: 'VENDOR_TERMS_CREATED', label: 'Vendor terms created', badge: 'bg-success-subtle text-success' },
  { value: 'VENDOR_TERMS_UPDATED', label: 'Vendor terms updated', badge: 'bg-primary-subtle text-primary' },
  { value: 'BUDGET_UPLOADED', label: 'Budget uploaded', badge: 'bg-success-subtle text-success' },
  { value: 'DOCUMENT_VIEWED', label: 'Document viewed', badge: 'bg-secondary-subtle text-secondary' },
  { value: 'REVEAL_SENSITIVE_FIELD', label: 'Masked field revealed', badge: 'bg-warning-subtle text-warning' },
  { value: 'DATA_EXPORTED', label: 'Data exported', badge: 'bg-secondary-subtle text-secondary' },
  { value: 'PURCHASE_ROLE_CREATED', label: 'Purchase role created', badge: 'bg-success-subtle text-success' },
  { value: 'PURCHASE_ROLE_UPDATED', label: 'Purchase role updated', badge: 'bg-primary-subtle text-primary' },
  { value: 'PURCHASE_ROLE_DELETED', label: 'Purchase role deleted', badge: 'bg-danger-subtle text-danger' },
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

/* ============================================================
   PR Lifecycle — one PR's full journey: workflow approval, RFQ,
   quotations, PO, ASN, Gate Entry, Material Inward
   ============================================================ */

// Every raw event "stage" code that belongs to the shipping leg (ASN -> Gate Entry -> Material
// Inward, plus each leg's own SAP/FolderIt milestone) -- used below to keep the PO-root/service
// derivations in sync without repeating this list in three different filter conditions.
// MATERIAL_INWARD_PICKED_UP_BY_SAP doesn't exist as a real backend event yet (see Integration
// Events tab notes) -- it's reserved here on purpose, so this step is already in place, showing
// "Not reached yet" like any other un-reached stage, the moment that signal gets wired in.
const SHIPPING_STAGE_KEYS = [
  'ASN_SENT', 'ASN_SENT_TO_FOLDERIT', 'ASN_SEND_TO_FOLDERIT_FAILED',
  'GATE_ENTRY',
  'MATERIAL_INWARD',
  'MATERIAL_INWARD_SENT_TO_FOLDERIT', 'MATERIAL_INWARD_SEND_TO_FOLDERIT_FAILED',
  'MATERIAL_INWARD_PICKED_UP_BY_SAP',
];

// The stages the user actually cares about, in order — several raw event "stage" codes from the
// backend collapse into one of these (e.g. the workflow approval trail is 3 event types:
// submitted / each approver's action / resolved). SAP/FolderIt integration milestones
// (IntegrationEventService) each get their own step here rather than folding into the PR/PO
// action that triggered them, so "ASN send to FolderIT" is its own step after "ASN Sent", not a
// sub-row inside it. Invoice processing has no PR/PO-approval-flow equivalent of its own, so it's
// keyed off the best-effort poNumberEbeln match (see PrLifecycleService#buildPoEvents) — absent
// whenever that match fails, same as every other stage being absent just means "not reached yet".
const STAGE_GROUPS = [
  { label: 'PR Created', keys: ['PR_CREATED'] },
  { label: 'Workflow Approval', keys: ['WORKFLOW_SUBMITTED', 'WORKFLOW_ACTION', 'WORKFLOW_RESOLVED'] },
  { label: 'RFQ Sent', keys: ['RFQ_SENT'] },
  { label: 'Quotation Acknowledged', keys: ['QUOTATION_ACK'] },
  { label: 'Quotation Sent to Company', keys: ['QUOTATION_SUBMITTED'] },
  { label: 'Quotation Awarded', keys: ['QUOTATION_AWARDED'] },
  { label: 'PO Generated', keys: ['PO_GENERATED'] },
  { label: 'PO Acknowledged', keys: ['PO_ACK'] },
  { label: 'ASN Sent', keys: ['ASN_SENT'] },
  { label: 'ASN send to FolderIT', keys: ['ASN_SENT_TO_FOLDERIT', 'ASN_SEND_TO_FOLDERIT_FAILED'] },
  { label: 'Gate Entry Created', keys: ['GATE_ENTRY'] },
  { label: 'Material Inward', keys: ['MATERIAL_INWARD'] },
  { label: 'Material inward send to FolderIT', keys: ['MATERIAL_INWARD_SENT_TO_FOLDERIT', 'MATERIAL_INWARD_SEND_TO_FOLDERIT_FAILED'] },
  { label: 'Material inward picked by SAP', keys: ['MATERIAL_INWARD_PICKED_UP_BY_SAP'] },
  { label: 'Invoice Processed', keys: ['INVOICE_RECEIVED'] },
];

// A PO created directly with no PR (e.g. the SAP Master PO upload path) has no workflow
// approval/RFQ/quotation history to show — those stages didn't just "not happen yet", they never
// will, so they're left out of the stepper entirely rather than shown as "Not reached yet".
const PO_ROOT_STAGE_GROUPS = STAGE_GROUPS.filter((g) => g.keys.some((k) =>
  k.startsWith('PO_') || SHIPPING_STAGE_KEYS.includes(k) || k === 'INVOICE_RECEIVED'));

// A service PO has nothing to ship, so after "PO Acknowledged" its lifecycle is service entry
// sheets -- created, released, approved by the PR Approval Team (GRN + invoice posted) -- until
// approved sheets cover every line and the PO is complete. No ASN / gate entry / material inward.
const SERVICE_STAGE_GROUPS = [
  { label: 'Service Entry Created', keys: ['SES_CREATED'] },
  { label: 'Service Entry Released', keys: ['SES_RELEASED'] },
  { label: 'Approver Decisions', keys: ['SES_APPROVAL'] },
  { label: 'Service Entry Approved', keys: ['SES_DECIDED'] },
  { label: 'Service Completed', keys: ['PO_COMPLETED'] },
];
const SERVICE_ROOT_STAGE_GROUPS = [
  ...PO_ROOT_STAGE_GROUPS.filter((g) => g.keys.every((k) => k === 'PO_GENERATED' || k === 'PO_ACK')),
  ...SERVICE_STAGE_GROUPS,
  ...STAGE_GROUPS.filter((g) => g.keys.includes('INVOICE_RECEIVED')),
];
const SERVICE_PR_STAGE_GROUPS = [
  ...STAGE_GROUPS.filter((g) => !g.keys.some((k) => SHIPPING_STAGE_KEYS.includes(k))),
  ...SERVICE_STAGE_GROUPS,
];
const stageGroupsFor = (data) => {
  const service = data.flow === 'SERVICE';
  if (data.rootType === 'PO') return service ? SERVICE_ROOT_STAGE_GROUPS : PO_ROOT_STAGE_GROUPS;
  return service ? SERVICE_PR_STAGE_GROUPS : STAGE_GROUPS;
};

const stageDecisionMeta = (status) => {
  const s = (status || '').toUpperCase();
  if (['AWARDED', 'ACCEPTED', 'ACKNOWLEDGED', 'APPROVED', 'ALLOW', 'ACCEPT', 'COMPLETED', 'SUCCESS'].includes(s)) {
    return { badge: 'bg-success-subtle text-success border-success-subtle', card: 'border-success-subtle bg-success bg-opacity-10' };
  }
  if (['REJECTED', 'REJECT', 'HOLD', 'FAILURE'].includes(s)) {
    return { badge: 'bg-danger-subtle text-danger border-danger-subtle', card: 'border-light bg-light' };
  }
  return { badge: 'bg-secondary-subtle text-secondary border-secondary-subtle', card: 'border-light bg-white' };
};

// Renders one field of an event's "details" map. Line-item lists (arrays of objects) become a
// small table; everything else is a plain label/value row.
const formatScalar = (v) => {
  if (v === null || v === undefined || v === '') return <span className="text-muted">—</span>;
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return new Date(v).toLocaleString();
  return String(v);
};

const DetailRow = ({ label, value }) => {
  if (Array.isArray(value)) {
    if (value.length === 0) return null;
    const cols = Object.keys(value[0]);
    return (
      <div className="mb-3">
        <div className="fw-semibold text-muted text-uppercase" style={{ fontSize: 10.5, letterSpacing: 0.4 }}>{label}</div>
        <div className="table-responsive mt-1">
          <table className="table table-sm table-bordered mb-0" style={{ fontSize: 12 }}>
            <thead className="table-light">
              <tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {value.map((row, i) => (
                <tr key={i}>{cols.map((c) => <td key={c}>{formatScalar(row[c])}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
  return (
    <div className="d-flex justify-content-between gap-3 border-bottom py-1" style={{ fontSize: 12.5 }}>
      <span className="text-muted">{label}</span>
      <span className="text-end">{formatScalar(value)}</span>
    </div>
  );
};

// Full-detail popup for one event/chip — shows every field its underlying record carries
// (backend-assembled "details" map), not just the 6 summary fields shown inline.
const EventDetailModal = ({ event, onClose }) => {
  if (!event) return null;
  const details = event.details || {};
  const entries = Object.entries(details).filter(([, v]) => !(Array.isArray(v) && v.length === 0));
  const meta = stageDecisionMeta(event.status);

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: 'rgba(15, 20, 30, 0.5)', zIndex: 1050, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="bg-white rounded shadow-lg" style={{ width: '100%', maxWidth: 640, maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
        <div className="d-flex justify-content-between align-items-start p-3 border-bottom">
          <div>
            <div className="fw-bold" style={{ fontSize: 15 }}>{event.stageLabel}</div>
            {event.branchKey && event.branchKey !== '—' && <div className="text-muted" style={{ fontSize: 12.5 }}>{event.branchKey}</div>}
          </div>
          <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
        </div>
        <div className="p-3" style={{ overflowY: 'auto' }}>
          <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
            <span className="text-muted" style={{ fontSize: 12.5 }}>{event.timestamp ? new Date(event.timestamp).toLocaleString() : '—'}</span>
            {event.status && <Pill text={event.status} className={meta.badge} />}
            {event.actorName && <span className="text-muted" style={{ fontSize: 12.5 }}>by {event.actorName}</span>}
          </div>
          {entries.length === 0 && <p className="text-muted mb-0" style={{ fontSize: 13 }}>No further details recorded for this event.</p>}
          {entries.map(([label, value]) => <DetailRow key={label} label={label} value={value} />)}
        </div>
      </div>
    </div>
  );
};

const StageStep = ({ index, total, label, events, awardedVendor, onSelectEvent }) => {
  const done = events.length > 0;
  // Group same-stage events by branch (vendor / PO / etc.) so parallel activity (multiple RFQ
  // recipients, multiple quotations) shows as separate chips within this one step.
  const byBranch = useMemo(() => {
    const map = new Map();
    events.forEach((e) => {
      const key = e.branchKey || '—';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(e);
    });
    return [...map.entries()];
  }, [events]);

  return (
    <div className="d-flex gap-3" style={{ position: 'relative' }}>
      <div className="d-flex flex-column align-items-center" style={{ flexShrink: 0 }}>
        <div
          className="d-flex align-items-center justify-content-center fw-bold"
          style={{
            width: 36, height: 36, borderRadius: '50%',
            background: done ? 'var(--bs-success-bg-subtle, #d1e7dd)' : '#f1f2f6',
            border: `2px solid ${done ? '#198754' : '#ced4da'}`,
            color: done ? '#198754' : '#adb5bd',
            fontSize: 13,
          }}
        >
          {index + 1}
        </div>
        {index < total - 1 && (
          <div style={{ width: 2, flexGrow: 1, minHeight: 24, background: '#e2e5ea', marginTop: 4, marginBottom: 4 }} />
        )}
      </div>
      <div className="pb-4" style={{ flexGrow: 1, minWidth: 0 }}>
        <div className="fw-semibold" style={{ fontSize: 13.5, color: done ? '#212529' : '#adb5bd' }}>{label}</div>
        {!done && <div className="text-muted" style={{ fontSize: 12 }}>Not reached yet</div>}
        {done && (
          <div className="d-flex flex-column gap-2 mt-2">
            {byBranch.map(([branch, branchEvents]) => {
              const isAwardedBranch = awardedVendor && branch === awardedVendor;
              return (
                <div
                  key={branch}
                  className={`border rounded p-2 ${isAwardedBranch ? 'border-success-subtle bg-success bg-opacity-10' : 'border-light bg-light'}`}
                >
                  {branch !== '—' && <div className="fw-semibold" style={{ fontSize: 12 }}>{branch}</div>}
                  {branchEvents.map((e, i) => {
                    const meta = stageDecisionMeta(e.status);
                    return (
                      <div
                        key={i}
                        className="d-flex flex-wrap align-items-center gap-2 mt-1"
                        style={{ fontSize: 11.5, cursor: 'pointer' }}
                        onClick={() => onSelectEvent(e)}
                        title="Click for full details"
                      >
                        <span className="text-muted">{e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</span>
                        {e.status && <Pill text={e.status} className={meta.badge} />}
                        {e.actorName && <span className="text-muted">by {e.actorName}</span>}
                        {e.detail && <span className="text-muted">· {e.detail}</span>}
                        <span className="text-primary" style={{ fontSize: 11 }}>Details →</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

// Default (no PR picked) view — a live, paginated feed across every PR, same Load More pattern as
// the other three tabs, so this tab shows something the moment you open it instead of requiring a
// search first.
const PrLifecycleFeed = ({ onPick }) => {
  const [entries, setEntries] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(null);

  const load = (pageToLoad, replace) => {
    setLoading(true);
    setError('');
    axios.get('/api/admin/audit-log/pr-lifecycle/feed', { headers: authHeaders(), params: { page: pageToLoad, size: PAGE_SIZE } })
      .then((res) => {
        setEntries((prev) => (replace ? res.data.events : [...prev, ...res.data.events]));
        setPage(res.data.page);
        setTotalPages(res.data.totalPages);
      })
      .catch((err) => setError(errorMessage(err, 'Could not load the PR lifecycle feed.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(0, true); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {error && <p style={{ color: 'var(--iron)', fontSize: 13.5 }}>{error}</p>}

      <div className="table-responsive">
        <table className="table table-hover align-middle mb-0">
          <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
            <tr><th>Time</th><th>PR / PO Number</th><th>Stage</th><th>Branch</th><th>Vendor ID</th><th>Actor</th><th>Status</th><th>Detail</th></tr>
          </thead>
          <tbody style={{ fontSize: 13 }}>
            {entries.map((e, i) => {
              const meta = stageDecisionMeta(e.status);
              // Standalone-PO events (see backend PrLifecycleService.getFeed) carry poNumber
              // instead of prNumber — route to the right lookup either way.
              const number = e.prNumber || e.poNumber;
              const type = e.prNumber ? 'PR' : 'PO';
              return (
                <tr key={i} style={{ cursor: 'pointer' }} onClick={() => setSelectedEvent(e)} title="Click for full details">
                  <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</td>
                  <td>
                    <button type="button" className="btn btn-link btn-sm p-0" style={{ fontSize: 13 }} onClick={(ev) => { ev.stopPropagation(); onPick(number, type); }}>
                      {number}
                    </button>
                  </td>
                  <td>{e.stageLabel}</td>
                  <td>{e.branchKey || <span className="text-muted">—</span>}</td>
                  <td className="font-monospace" style={{ fontSize: 12 }}>{e.vendorId || <span className="text-muted">—</span>}</td>
                  <td>{e.actorName || <span className="text-muted">—</span>}</td>
                  <td>{e.status ? <Pill text={e.status} className={meta.badge} /> : <span className="text-muted">—</span>}</td>
                  <td style={{ fontSize: 12.5 }}>{e.detail || <span className="text-muted">—</span>}</td>
                </tr>
              );
            })}
            {!loading && entries.length === 0 && (
              <tr><td colSpan={8} className="text-center text-muted py-4">No PR/PO activity recorded yet.</td></tr>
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

      <EventDetailModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </>
  );
};

const PrLifecycleTab = ({ initialPick, onConsumeInitialPick }) => {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [rootNumber, setRootNumber] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(null);

  useEffect(() => {
    if (!query.trim() || query === rootNumber) { setSuggestions([]); return; }
    const t = setTimeout(() => {
      axios.get('/api/admin/audit-log/pr-lifecycle/search', { headers: authHeaders(), params: { q: query } })
        .then((res) => setSuggestions([
          ...(res.data.prNumbers || []).map((n) => ({ number: n, type: 'PR' })),
          ...(res.data.poNumbers || []).map((n) => ({ number: n, type: 'PO' })),
        ]))
        .catch(() => setSuggestions([]));
    }, 250);
    return () => clearTimeout(t);
  }, [query, rootNumber]);

  // type: 'PR' | 'PO' | undefined. undefined (raw Enter with no suggestion picked) tries PR
  // first, then falls back to PO — a Master PO number has no PR equivalent to guess from.
  const load = async (number, type) => {
    setRootNumber(number);
    setQuery(number);
    setSuggestions([]);
    setLoading(true);
    setError('');
    setData(null);
    const fetchAs = (t) => axios.get('/api/admin/audit-log/pr-lifecycle', {
      headers: authHeaders(),
      params: t === 'PO' ? { poNumber: number } : { prNumber: number },
    });
    try {
      const res = await fetchAs(type === 'PO' ? 'PO' : 'PR');
      setData(res.data);
    } catch (err) {
      if (!type && err.response?.status === 404) {
        try {
          const res2 = await fetchAs('PO');
          setData(res2.data);
        } catch (err2) {
          setError(errorMessage(err2, 'Could not find a PR or PO with that number.'));
        }
      } else {
        setError(errorMessage(err, 'Could not load this PR/PO.'));
      }
    } finally {
      setLoading(false);
    }
  };

  // Arriving here from the Activity Feed tab's row click (see AdminAuditLog's goToLifecycle) —
  // load whatever it picked, then tell the parent to clear it so switching tabs again doesn't
  // re-trigger the same load.
  useEffect(() => {
    if (!initialPick) return;
    load(initialPick.number, initialPick.type);
    onConsumeInitialPick?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPick]);

  const clear = () => {
    setRootNumber('');
    setQuery('');
    setData(null);
    setError('');
  };

  const awardedVendor = useMemo(() => {
    const awarded = (data?.events || []).find((e) => e.stage === 'QUOTATION_AWARDED');
    return awarded ? awarded.branchKey : null;
  }, [data]);

  return (
    <>
      <div className="d-flex justify-content-between align-items-center mb-3">
        {rootNumber ? (
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={clear}>← All activity</button>
        ) : <div />}
        <div style={{ position: 'relative', width: 280 }}>
          <input
            type="text"
            className="form-control form-control-sm"
            placeholder="Search PR or PO number…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && query.trim()) load(query.trim()); }}
          />
          {suggestions.length > 0 && (
            <div className="border rounded shadow-sm bg-white position-absolute w-100 mt-1" style={{ zIndex: 10 }}>
              {suggestions.map((s) => (
                <div key={`${s.type}-${s.number}`} className="px-2 py-1 d-flex justify-content-between" style={{ fontSize: 13, cursor: 'pointer' }}
                  onClick={() => load(s.number, s.type)}
                  onMouseDown={(e) => e.preventDefault()}>
                  <span>{s.number}</span>
                  <span className="text-muted" style={{ fontSize: 11 }}>{s.type}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {error && <p style={{ color: 'var(--iron)', fontSize: 13.5 }}>{error}</p>}
      {loading && <p className="text-muted text-center mt-3" style={{ fontSize: 13 }}>Loading…</p>}

      {!rootNumber && !loading && <PrLifecycleFeed onPick={load} />}

      {data && (
        <>
          <div className="mb-4">
            <div className="fw-bold" style={{ fontSize: 15 }}>{data.rootType === 'PO' ? data.poNumber : data.prNumber}</div>
            <div className="text-muted" style={{ fontSize: 12.5 }}>
              {data.requestedBy && <>Created by {data.requestedBy} · </>}
              Current status: {data.prStatus}
            </div>
          </div>

          <div className="mb-4">
            {stageGroupsFor(data).map((g, i, arr) => (
              <StageStep
                key={g.label}
                index={i}
                total={arr.length}
                label={g.label}
                events={(data.events || []).filter((e) => g.keys.includes(e.stage))}
                awardedVendor={awardedVendor}
                onSelectEvent={setSelectedEvent}
              />
            ))}
          </div>

          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
                <tr><th>Time</th><th>Stage</th><th>Branch</th><th>Vendor ID</th><th>Actor</th><th>Status</th><th>Detail</th></tr>
              </thead>
              <tbody style={{ fontSize: 13 }}>
                {(data.events || []).map((e, i) => {
                  const meta = stageDecisionMeta(e.status);
                  return (
                    <tr key={i} style={{ cursor: 'pointer' }} onClick={() => setSelectedEvent(e)} title="Click for full details">
                      <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{e.timestamp ? new Date(e.timestamp).toLocaleString() : '—'}</td>
                      <td>{e.stageLabel}</td>
                      <td>{e.branchKey || <span className="text-muted">—</span>}</td>
                      <td className="font-monospace" style={{ fontSize: 12 }}>{e.vendorId || <span className="text-muted">—</span>}</td>
                      <td>{e.actorName || <span className="text-muted">—</span>}</td>
                      <td>{e.status ? <Pill text={e.status} className={meta.badge} /> : <span className="text-muted">—</span>}</td>
                      <td style={{ fontSize: 12.5 }}>{e.detail || <span className="text-muted">—</span>}</td>
                    </tr>
                  );
                })}
                {(data.events || []).length === 0 && (
                  <tr><td colSpan={7} className="text-center text-muted py-4">No events recorded for this PR yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      <EventDetailModal event={selectedEvent} onClose={() => setSelectedEvent(null)} />
    </>
  );
};

/* ============================================================
   Integration Events — SAP/FolderIt milestone trail (material inward
   sent/picked up, invoice file provided/processed, etc.)
   ============================================================ */

const ENTITY_TYPE_LABELS = {
  MATERIAL_INWARD: 'Material Inward',
  ASN: 'ASN',
  INVOICES: 'Invoices',
  VENDOR_PAYMENTS: 'Vendor Payments',
  CREDIT_NOTES: 'Credit Notes',
  VENDOR_RETURNS: 'Vendor Returns',
  VENDOR_STOCK: 'Vendor Stock',
  MATERIALS: 'Materials',
};
const entityTypeLabel = (t) => ENTITY_TYPE_LABELS[t] || t;

const integrationStatusMeta = (status) => ({
  SUCCESS: { label: 'Success', badge: 'bg-success-subtle text-success' },
  FAILURE: { label: 'Failed', badge: 'bg-danger-subtle text-danger' },
  INFO: { label: 'Info', badge: 'bg-secondary-subtle text-secondary' },
}[status] || { label: status, badge: 'bg-secondary-subtle text-secondary' });

const IntegrationEventsTab = () => {
  const [entries, setEntries] = useState([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [entityTypeFilter, setEntityTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const dateFilter = useDateRangeFilter();

  const load = (pageToLoad, replace) => {
    setLoading(true);
    setError('');
    const params = { page: pageToLoad, size: PAGE_SIZE };
    if (entityTypeFilter) params.entityType = entityTypeFilter;
    if (search.trim()) params.q = search.trim();
    axios.get('/api/admin/audit-log/integration-events', { headers: authHeaders(), params })
      .then((res) => {
        setEntries((prev) => (replace ? res.data.entries : [...prev, ...res.data.entries]));
        setPage(res.data.page);
        setTotalPages(res.data.totalPages);
      })
      .catch((err) => setError(errorMessage(err, 'Could not load integration events.')))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(0, true); }, [entityTypeFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const visible = useMemo(() => sortByDateDesc(entries.filter((e) => dateFilter.isWithinRange(e.createdAt)), 'createdAt'), [entries, dateFilter.isWithinRange]);

  return (
    <>
      <div className="d-flex flex-wrap align-items-center justify-content-end gap-2 mb-3">
        <select className="form-select form-select-sm" style={{ width: 190 }} value={entityTypeFilter} onChange={(e) => setEntityTypeFilter(e.target.value)}>
          <option value="">All types</option>
          {Object.entries(ENTITY_TYPE_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
        <input type="text" className="form-control form-control-sm" style={{ width: 220 }}
          placeholder="Search file/document…" value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && load(0, true)}
          onBlur={() => load(0, true)} />
        <DateRangeFilterControl {...dateFilter} style={{ minWidth: 180 }} />
      </div>

      {error && <p style={{ color: 'var(--iron)', fontSize: 13.5 }}>{error}</p>}

      <div className="table-responsive">
        <table className="table table-hover align-middle mb-0">
          <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
            <tr><th>Time</th><th>Type</th><th>Reference</th><th>Milestone</th><th>Status</th></tr>
          </thead>
          <tbody style={{ fontSize: 13 }}>
            {visible.map((e) => {
              const meta = integrationStatusMeta(e.status);
              return (
                <tr key={e.id}>
                  <td className="text-muted" style={{ whiteSpace: 'nowrap', fontSize: 12 }}>{new Date(e.createdAt).toLocaleString()}</td>
                  <td><Pill text={entityTypeLabel(e.entityType)} className="bg-primary-subtle text-primary" /></td>
                  <td className="fw-semibold">{e.referenceLabel || '—'}</td>
                  <td>
                    {e.message}
                    {e.status === 'FAILURE' && e.errorMessage && (
                      <div className="text-danger" style={{ fontSize: 11.5 }}>{e.errorMessage}</div>
                    )}
                  </td>
                  <td><Pill text={meta.label} className={meta.badge} /></td>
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
   Main component — tabbed shell
   ============================================================ */

const TABS = [
  { key: 'accounts', label: 'Account Changes', render: () => <AccountChangesTab /> },
  { key: 'approvals', label: 'Approvals', render: () => <ApprovalsTab /> },
  { key: 'logins', label: 'Login Activity', render: () => <LoginActivityTab /> },
  {
    key: 'activity-feed', label: 'Activity Feed',
    render: (ctx) => <PrLifecycleFeed onPick={ctx.goToLifecycle} />,
  },
  {
    key: 'pr-lifecycle', label: 'PR Lifecycle',
    render: (ctx) => <PrLifecycleTab initialPick={ctx.pendingLifecyclePick} onConsumeInitialPick={ctx.consumePendingPick} />,
  },
  { key: 'integration-events', label: 'Integration Events', render: () => <IntegrationEventsTab /> },
];

const AdminAuditLog = () => {
  const [activeTab, setActiveTab] = useState('accounts');
  // Set by the Activity Feed tab's row click — switches to PR Lifecycle and tells it what to
  // load. Cleared once PrLifecycleTab has consumed it, so re-rendering doesn't re-trigger the load.
  const [pendingLifecyclePick, setPendingLifecyclePick] = useState(null);

  const goToLifecycle = (number, type) => {
    setPendingLifecyclePick({ number, type });
    setActiveTab('pr-lifecycle');
  };
  const consumePendingPick = () => setPendingLifecyclePick(null);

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

          {TABS.find((t) => t.key === activeTab)?.render({ pendingLifecyclePick, goToLifecycle, consumePendingPick })}
        </div>
      </section>
    </div>
  );
};

export default AdminAuditLog;
