import React, { useEffect, useState } from 'react';
import axios from 'axios';

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });
const errorMessage = (err, fallback) => err.response?.data?.detail || fallback;
// /api/mm/* returns { companies: [...] } (or nested under .data), never a bare array — trusting
// res.data itself crashed the company/plant/purchOrg <select>s' .map() the moment they rendered.
const arrayFrom = (resData, key) => {
  const data = resData?.[key] || resData?.data?.[key] || [];
  return Array.isArray(data) ? data : (Array.isArray(resData) ? resData : []);
};

const ROLES = [
  { value: 'ADMINISTRATOR', label: 'Administrator' },
  { value: 'EMPLOYEE', label: 'Employee' },
];

/* ============================================================
   Google Workspace directory sync — same shape as AdminDirectorySync (Azure), but "Connect" is
   a form (service account email + private key + admin to impersonate) instead of a redirect,
   because Google's domain-wide delegation has no consent-redirect equivalent. See
   GoogleDirectoryController's javadoc for the Google Cloud / Workspace admin console steps this
   depends on.
   ============================================================ */
const AdminGoogleDirectorySync = () => {
  const [status, setStatus] = useState(null);
  const [statusError, setStatusError] = useState('');
  const [connecting, setConnecting] = useState(false);
  const [form, setForm] = useState({ serviceAccountEmail: '', privateKey: '', adminEmail: '' });

  const [users, setUsers] = useState(null);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState('');

  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState({});
  const [role, setRole] = useState('EMPLOYEE');
  const [companyCode, setCompanyCode] = useState('');
  const [plantCode, setPlantCode] = useState('');
  const [purchOrgCode, setPurchOrgCode] = useState('');
  const [companies, setCompanies] = useState([]);
  const [plants, setPlants] = useState([]);
  const [purchOrgs, setPurchOrgs] = useState([]);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState(null);

  const loadStatus = () => {
    setStatusError('');
    axios.get('/api/admin/google-directory/status', { headers: authHeaders() })
      .then((res) => setStatus(res.data))
      .catch((err) => setStatusError(errorMessage(err, 'Could not load connection status.')));
  };

  useEffect(() => {
    loadStatus();
    axios.get('/api/mm/companies', { headers: authHeaders() }).then((res) => setCompanies(arrayFrom(res.data, 'companies'))).catch(() => {});
    axios.get('/api/mm/plants', { headers: authHeaders() }).then((res) => setPlants(arrayFrom(res.data, 'plants'))).catch(() => {});
    axios.get('/api/mm/purchasing-orgs', { headers: authHeaders() }).then((res) => setPurchOrgs(arrayFrom(res.data, 'purchasingOrgs'))).catch(() => {});
  }, []);

  const submitConnect = (e) => {
    e.preventDefault();
    setConnecting(true);
    setStatusError('');
    axios.post('/api/admin/google-directory/connect', form, { headers: authHeaders() })
      .then((res) => { setStatus(res.data); setForm({ serviceAccountEmail: '', privateKey: '', adminEmail: '' }); })
      .catch((err) => setStatusError(errorMessage(err, 'Could not connect to Google Workspace.')))
      .finally(() => setConnecting(false));
  };

  const disconnect = () => {
    if (!window.confirm('Disconnect Google Workspace directory sync? You can reconnect any time.')) return;
    axios.post('/api/admin/google-directory/disconnect', {}, { headers: authHeaders() })
      .then(() => { setUsers(null); loadStatus(); });
  };

  const fetchUsers = () => {
    setFetching(true);
    setFetchError('');
    setImportSummary(null);
    axios.get('/api/admin/google-directory/users', { headers: authHeaders() })
      .then((res) => { setUsers(res.data.users || []); setStatus(res.data.status); setSelected({}); })
      .catch((err) => setFetchError(errorMessage(err, 'Could not fetch users from Google Workspace.')))
      .finally(() => setFetching(false));
  };

  const filtered = (users || []).filter((u) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return u.displayName?.toLowerCase().includes(s) || u.email?.toLowerCase().includes(s);
  });
  const selectable = filtered.filter((u) => !u.alreadyAdded);
  const allSelected = selectable.length > 0 && selectable.every((u) => selected[u.email]);

  const toggleAll = () => {
    const next = { ...selected };
    if (allSelected) selectable.forEach((u) => delete next[u.email]);
    else selectable.forEach((u) => { next[u.email] = true; });
    setSelected(next);
  };

  const selectedUsers = (users || []).filter((u) => selected[u.email]);

  const runImport = () => {
    if (selectedUsers.length === 0) return;
    setImporting(true);
    setImportSummary(null);
    axios.post('/api/admin/google-directory/import', {
      users: selectedUsers.map((u) => ({ displayName: u.displayName, email: u.email })),
      role, companyCode, plantCode, purchOrgCode,
    }, { headers: authHeaders() })
      .then((res) => {
        const results = res.data.results || [];
        setImportSummary(results);
        const succeededEmails = new Set(results.filter((r) => r.success).map((r) => r.email));
        setUsers((prev) => (prev || []).map((u) => succeededEmails.has(u.email) ? { ...u, alreadyAdded: true } : u));
        setSelected({});
      })
      .catch((err) => setFetchError(errorMessage(err, 'Import failed.')))
      .finally(() => setImporting(false));
  };

  return (
    <div className="cfg">
      <div className="card border-0 shadow-sm mb-3">
        <div className="card-body">
          <div className="d-flex align-items-center justify-content-between flex-wrap gap-3">
            <div className="d-flex align-items-center gap-3">
              <i className="fab fa-google fa-2x text-danger"></i>
              <div>
                <div className="fw-bold" style={{ fontSize: 16 }}>Google Workspace</div>
                {status?.connected ? (
                  <>
                    <div className="text-muted" style={{ fontSize: 12.5 }}>Connected as: {status.connectedAs}</div>
                    <div className="text-muted" style={{ fontSize: 12.5 }}>
                      Last synced: {status.lastSyncedAt ? new Date(status.lastSyncedAt).toLocaleString() : 'never'}
                    </div>
                  </>
                ) : (
                  <div className="text-muted" style={{ fontSize: 12.5 }}>Not connected yet.</div>
                )}
              </div>
            </div>
            {status?.connected && (
              <div className="d-flex gap-2">
                <button className="btn btn-sm btn-primary" disabled={fetching} onClick={fetchUsers}>
                  <i className="fas fa-users me-1"></i> {fetching ? 'Fetching…' : 'Fetch Users'}
                </button>
                <button className="btn btn-sm btn-outline-danger" onClick={disconnect}>
                  <i className="fas fa-unlink me-1"></i> Disconnect
                </button>
              </div>
            )}
          </div>

          {!status?.connected && (
            <form onSubmit={submitConnect} className="mt-3 pt-3 border-top">
              <div className="row g-2">
                <div className="col-md-6">
                  <label className="text-muted text-uppercase fw-bold d-block" style={{ fontSize: 10 }}>Service Account Email</label>
                  <input className="form-control form-control-sm" required placeholder="directory-sync@your-project.iam.gserviceaccount.com"
                    value={form.serviceAccountEmail} onChange={(e) => setForm((f) => ({ ...f, serviceAccountEmail: e.target.value }))} />
                </div>
                <div className="col-md-6">
                  <label className="text-muted text-uppercase fw-bold d-block" style={{ fontSize: 10 }}>Admin Email to Impersonate</label>
                  <input className="form-control form-control-sm" required placeholder="a Workspace super admin's email"
                    value={form.adminEmail} onChange={(e) => setForm((f) => ({ ...f, adminEmail: e.target.value }))} />
                </div>
                <div className="col-12">
                  <label className="text-muted text-uppercase fw-bold d-block" style={{ fontSize: 10 }}>Private Key (from the service account's JSON key file)</label>
                  <textarea className="form-control form-control-sm" required rows={4} style={{ fontFamily: 'monospace', fontSize: 11 }}
                    placeholder="-----BEGIN PRIVATE KEY-----&#10;...&#10;-----END PRIVATE KEY-----"
                    value={form.privateKey} onChange={(e) => setForm((f) => ({ ...f, privateKey: e.target.value }))} />
                </div>
              </div>
              <button type="submit" className="btn btn-sm btn-primary mt-2" disabled={connecting}>
                {connecting ? 'Connecting…' : 'Connect'}
              </button>
            </form>
          )}
        </div>
      </div>

      {statusError && <div className="alert alert-danger py-2" style={{ fontSize: 13 }}>{statusError}</div>}
      {fetchError && <div className="alert alert-danger py-2" style={{ fontSize: 13 }}>{fetchError}</div>}

      {users && (
        <div className="card border-0 shadow-sm">
          <div className="card-body">
            <div className="fw-bold mb-3" style={{ fontSize: 16 }}>Directory Users</div>

            <div className="d-flex flex-wrap gap-3 align-items-end mb-3">
              <div style={{ flex: '1 1 260px' }}>
                <input className="form-control form-control-sm" placeholder="Search users…"
                  value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
              <div>
                <label className="text-muted text-uppercase fw-bold d-block" style={{ fontSize: 10 }}>Role</label>
                <select className="form-select form-select-sm" value={role} onChange={(e) => setRole(e.target.value)}>
                  {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                </select>
              </div>
              <div>
                <label className="text-muted text-uppercase fw-bold d-block" style={{ fontSize: 10 }}>Company</label>
                <select className="form-select form-select-sm" value={companyCode} onChange={(e) => setCompanyCode(e.target.value)}>
                  <option value="">—</option>
                  {companies.map((c) => <option key={c.companyCode} value={c.companyCode}>{c.companyCode}</option>)}
                </select>
              </div>
              <div>
                <label className="text-muted text-uppercase fw-bold d-block" style={{ fontSize: 10 }}>Plant</label>
                <select className="form-select form-select-sm" value={plantCode} onChange={(e) => setPlantCode(e.target.value)}>
                  <option value="">—</option>
                  {plants.map((p) => <option key={p.plantCode} value={p.plantCode}>{p.plantCode}</option>)}
                </select>
              </div>
              <div>
                <label className="text-muted text-uppercase fw-bold d-block" style={{ fontSize: 10 }}>Purch. Org</label>
                <select className="form-select form-select-sm" value={purchOrgCode} onChange={(e) => setPurchOrgCode(e.target.value)}>
                  <option value="">—</option>
                  {purchOrgs.map((p) => <option key={p.purchOrgCode} value={p.purchOrgCode}>{p.purchOrgCode}</option>)}
                </select>
              </div>
            </div>

            {importSummary && (
              <div className="alert alert-info py-2" style={{ fontSize: 13 }}>
                {importSummary.filter((r) => r.success).length} added,{' '}
                {importSummary.filter((r) => !r.success).length} skipped/failed.
                {importSummary.some((r) => !r.success) && (
                  <ul className="mb-0 mt-1">
                    {importSummary.filter((r) => !r.success).map((r) => <li key={r.email}>{r.email}: {r.detail}</li>)}
                  </ul>
                )}
              </div>
            )}

            <div className="d-flex align-items-center justify-content-between mb-2">
              <div className="form-check">
                <input className="form-check-input" type="checkbox" id="selectAllGoogleDirUsers"
                  checked={allSelected} onChange={toggleAll} disabled={selectable.length === 0} />
                <label className="form-check-label fw-semibold" htmlFor="selectAllGoogleDirUsers">Select All</label>
              </div>
              <button className="btn btn-sm btn-success" disabled={selectedUsers.length === 0 || importing} onClick={runImport}>
                {importing ? 'Adding…' : `Add Selected (${selectedUsers.length})`}
              </button>
            </div>

            <div style={{ maxHeight: 420, overflowY: 'auto' }} className="border rounded">
              {filtered.length === 0 && <p className="text-muted text-center py-4 mb-0">No users match.</p>}
              {filtered.map((u) => (
                <div key={u.email} className="d-flex align-items-center gap-3 px-3 py-2 border-bottom">
                  <input type="checkbox" className="form-check-input" checked={!!selected[u.email]}
                    disabled={u.alreadyAdded} onChange={() => setSelected((s) => ({ ...s, [u.email]: !s[u.email] }))} />
                  <div className="flex-grow-1">
                    <div className="d-flex align-items-center gap-2">
                      <span className="fw-semibold" style={{ fontSize: 14 }}>{u.displayName}</span>
                      {u.alreadyAdded && <span className="badge bg-success-subtle text-success" style={{ fontSize: 10.5 }}>Already Added</span>}
                    </div>
                    <div className="text-muted" style={{ fontSize: 12 }}>
                      {u.email}{u.department ? ` · ${u.department}` : ''}{u.jobTitle ? ` · ${u.jobTitle}` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminGoogleDirectorySync;
