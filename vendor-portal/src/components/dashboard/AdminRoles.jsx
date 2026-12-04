import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import Button from '../common/Button';
import { ACCESS_CATALOG, PRIMARY_TYPES, permKey, companyKey, splitPermissions } from '../../access/catalog';
import PageHeader from '../common/PageHeader';

const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });
const errMessage = (err, fallback) => err.response?.data?.message || fallback;

// Admin screen for dynamic access roles: pick a primary type, define a role under it, and tick
// which screens and actions that role can see. UI-only — see src/access/catalog.js.
export default function AdminRoles({ onBack }) {
  const [primaryType, setPrimaryType] = useState('EMPLOYEE');
  const [roles, setRoles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [selectedId, setSelectedId] = useState(null); // null = nothing open, 'new' = creating
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [perms, setPerms] = useState(new Set());
  const [roleCompanies, setRoleCompanies] = useState(new Set());   // empty = all companies
  const [companies, setCompanies] = useState([]);
  const [companiesError, setCompaniesError] = useState('');
  const [saving, setSaving] = useState(false);
  const [alert, setAlert] = useState(null);
  const [users, setUsers] = useState([]);
  const [usersError, setUsersError] = useState('');
  const [memberIds, setMemberIds] = useState(new Set());   // who should hold this role after saving
  const [memberSearch, setMemberSearch] = useState('');

  const catalog = ACCESS_CATALOG[primaryType] || [];
  const typeRoles = useMemo(() => roles.filter((r) => r.primaryType === primaryType), [roles, primaryType]);

  const loadRoles = () => {
    setLoading(true);
    setLoadError('');
    axios.get('/api/admin/access-roles', authHeaders())
      .then((res) => setRoles(res.data?.roles || []))
      .catch((err) => setLoadError(errMessage(err, 'Could not load roles. The access-role tables may not be set up yet.')))
      .finally(() => setLoading(false));
  };
  useEffect(loadRoles, []);

  useEffect(() => {
    axios.get('/api/mm/companies', authHeaders())
      .then((res) => setCompanies(res.data?.companies || []))
      .catch(() => setCompaniesError('Could not load the company list.'));
  }, []);

  const loadUsers = () => {
    axios.get('/api/users/list', authHeaders())
      .then((res) => { setUsers(res.data?.data?.users || []); setUsersError(''); })
      .catch(() => setUsersError('Could not load the people list.'));
  };
  useEffect(loadUsers, []);

  // People who hold the open role right now (before any unsaved changes).
  const originalMemberIds = useMemo(
    () => new Set(users.filter((u) => selectedId !== 'new' && selectedId !== null && u.accessRoleId === selectedId).map((u) => u.userId)),
    [users, selectedId]);
  useEffect(() => { setMemberIds(new Set(originalMemberIds)); setMemberSearch(''); }, [originalMemberIds]);

  const candidates = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return users
      .filter((u) => u.role === primaryType)
      .filter((u) => !q || `${u.firstName || ''} ${u.lastName || ''} ${u.email || ''}`.toLowerCase().includes(q))
      .sort((a, b) => `${a.firstName || ''}${a.lastName || ''}`.localeCompare(`${b.firstName || ''}${b.lastName || ''}`));
  }, [users, primaryType, memberSearch]);

  const toggleMember = (userId, on) => {
    setMemberIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(userId); else next.delete(userId);
      return next;
    });
  };

  const openNew = () => {
    setSelectedId('new');
    setName('');
    setDescription('');
    setPerms(new Set());
    setRoleCompanies(new Set());
    setMemberIds(new Set());
    setMemberSearch('');
    setAlert(null);
  };

  const openRole = (role) => {
    setSelectedId(role.id);
    setName(role.name);
    setDescription(role.description || '');
    const split = splitPermissions(role.permissions || []);
    setPerms(new Set(split.perms));
    setRoleCompanies(new Set(split.companies));
    setAlert(null);
  };

  const switchType = (type) => {
    setPrimaryType(type);
    setSelectedId(null);
    setAlert(null);
  };

  const toggleScreen = (screen, on) => {
    setPerms((prev) => {
      const next = new Set(prev);
      screen.actions.forEach((a) => {
        if (on && a.key === 'view') next.add(permKey(screen.key, a.key));
        if (!on) next.delete(permKey(screen.key, a.key));
      });
      return next;
    });
  };

  // Any action needs the screen to be viewable, so turning one on turns "view" on with it.
  const toggleAction = (screen, action, on) => {
    setPerms((prev) => {
      const next = new Set(prev);
      if (on) {
        next.add(permKey(screen.key, action.key));
        next.add(permKey(screen.key, 'view'));
      } else {
        next.delete(permKey(screen.key, action.key));
      }
      return next;
    });
  };

  const toggleCompany = (code, on) => {
    setRoleCompanies((prev) => {
      const next = new Set(prev);
      if (on) next.add(code); else next.delete(code);
      return next;
    });
  };

  const setAll = (on) => {
    setPerms(on ? new Set(catalog.flatMap((s) => s.actions.map((a) => permKey(s.key, a.key)))) : new Set());
  };

  const save = () => {
    if (!name.trim()) {
      setAlert({ type: 'danger', message: 'Give the role a name.' });
      return;
    }
    setSaving(true);
    setAlert(null);
    const body = { name: name.trim(), description: description.trim(), permissions: [...perms, ...[...roleCompanies].map(companyKey)] };
    const request = selectedId === 'new'
      ? axios.post('/api/admin/access-roles', { ...body, primaryType }, authHeaders())
      : axios.put(`/api/admin/access-roles/${selectedId}`, body, authHeaders());
    request
      .then(async (res) => {
        const roleId = res.data.id;
        const toAdd = [...memberIds].filter((id) => !originalMemberIds.has(id));
        const toRemove = [...originalMemberIds].filter((id) => !memberIds.has(id));
        const results = await Promise.allSettled([
          ...toAdd.map((id) => axios.put(`/api/admin/access-roles/assign/${id}`, { roleId }, authHeaders())),
          ...toRemove.map((id) => axios.put(`/api/admin/access-roles/assign/${id}`, { roleId: null }, authHeaders())),
        ]);
        const failed = results.filter((r) => r.status === 'rejected').length;
        setAlert(failed
          ? { type: 'warning', message: `Role saved, but ${failed} ${failed === 1 ? 'person' : 'people'} could not be updated. Try again.` }
          : { type: 'success', message: selectedId === 'new' ? 'Role created.' : 'Role saved. People with it see the change the next time they open the portal.' });
        setSelectedId(roleId);
        loadRoles();
        loadUsers();
      })
      .catch((err) => setAlert({ type: 'danger', message: errMessage(err, 'Could not save the role.') }))
      .finally(() => setSaving(false));
  };

  const remove = () => {
    if (!window.confirm(`Delete the role "${name}"?`)) return;
    axios.delete(`/api/admin/access-roles/${selectedId}`, authHeaders())
      .then(() => {
        setSelectedId(null);
        loadRoles();
      })
      .catch((err) => setAlert({ type: 'danger', message: errMessage(err, 'Could not delete the role.') }));
  };

  const screensOn = catalog.filter((s) => perms.has(permKey(s.key, 'view'))).length;
  const selectedRole = roles.find((r) => r.id === selectedId);

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Roles & Access"
        subtitle="Create a role under an account type and choose which screens and actions it can see. Anything left unticked is hidden from the person. A person with no role assigned sees everything, as before."
      />

      <ul className="nav nav-pills mb-3 gap-1">
        {PRIMARY_TYPES.map((t) => (
          <li className="nav-item" key={t.key}>
            <button
              type="button"
              className={`nav-link py-1 px-3 ${primaryType === t.key ? 'active' : ''}`}
              disabled={!t.available}
              onClick={() => switchType(t.key)}
              title={t.available ? '' : 'Coming soon'}
            >
              {t.label}{!t.available && <span className="ms-1 small">(soon)</span>}
            </button>
          </li>
        ))}
      </ul>

      {loadError && <div className="alert alert-danger py-2 small">{loadError}</div>}

      <div className="row g-3">
        <div className="col-lg-4">
          <div className="card border-0 shadow-sm">
            <div className="card-body">
              <div className="d-flex justify-content-between align-items-center mb-2">
                <div className="fw-bold small text-uppercase text-muted">{primaryType.toLowerCase()} roles</div>
                <Button className="btn-success btn-sm" onClick={openNew}>+ New role</Button>
              </div>
              {loading ? (
                <div className="text-muted small">Loading…</div>
              ) : typeRoles.length === 0 ? (
                <div className="text-muted small">No roles yet. Create one to start.</div>
              ) : (
                <div className="list-group list-group-flush">
                  {typeRoles.map((r) => (
                    <button
                      type="button"
                      key={r.id}
                      className={`list-group-item list-group-item-action d-flex justify-content-between align-items-center px-2 ${selectedId === r.id ? 'active' : ''}`}
                      onClick={() => openRole(r)}
                    >
                      <span>
                        <span className="fw-semibold">{r.name}</span>
                        <span className="d-block small opacity-75">
                          {new Set((r.permissions || []).filter((p) => p.endsWith('.view'))).size} screens
                          {' · '}
                          {splitPermissions(r.permissions || []).companies.join(', ') || 'all companies'}
                        </span>
                      </span>
                      <span className="badge bg-light text-dark border">{r.userCount} {r.userCount === 1 ? 'person' : 'people'}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="col-lg-8">
          {selectedId === null ? (
            <div className="card border-0 shadow-sm">
              <div className="card-body text-muted small">Pick a role on the left, or create a new one.</div>
            </div>
          ) : (
            <div className="card border-0 shadow-sm">
              <div className="card-body">
                {alert && <div className={`alert alert-${alert.type} py-2 small`}>{alert.message}</div>}

                <div className="row g-2 mb-3">
                  <div className="col-md-5">
                    <label className="form-label fw-bold text-muted small mb-1">Role name</label>
                    <input className="form-control form-control-sm" maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Purchase, Store, Finance" />
                  </div>
                  <div className="col-md-7">
                    <label className="form-label fw-bold text-muted small mb-1">Description (optional)</label>
                    <input className="form-control form-control-sm" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
                  </div>
                </div>

                <div className="border rounded p-2 mb-3">
                  <div className="fw-bold small text-uppercase text-muted mb-1">
                    Companies <span className="fw-normal text-lowercase">({roleCompanies.size === 0 ? 'all companies' : `${roleCompanies.size} selected`})</span>
                  </div>
                  {companiesError && <div className="small text-danger">{companiesError}</div>}
                  <div className="d-flex flex-wrap gap-3">
                    {companies.map((c) => (
                      <div className="form-check" key={c.companyCode}>
                        <input
                          className="form-check-input" type="checkbox" id={`co-${c.companyCode}`}
                          checked={roleCompanies.has(c.companyCode)}
                          onChange={(e) => toggleCompany(c.companyCode, e.target.checked)}
                        />
                        <label className="form-check-label" htmlFor={`co-${c.companyCode}`}>{c.companyCode} - {c.companyName}</label>
                      </div>
                    ))}
                  </div>
                  <div className="small text-muted mt-1">
                    Tick the companies these permissions apply to. Leave all unticked for every company.
                    People with this role only see these companies' purchase requisitions, purchase orders, ASNs, gate entries and material inward records, and can only pick these companies when creating a requisition. Records with no company on them stay visible.
                  </div>
                </div>

                <div className="d-flex justify-content-between align-items-center mb-2">
                  <div className="fw-bold small text-uppercase text-muted">
                    What this role can see <span className="fw-normal text-lowercase">({screensOn} of {catalog.length} screens)</span>
                  </div>
                  <div className="small">
                    <button type="button" className="btn btn-link btn-sm p-0 me-3" onClick={() => setAll(true)}>Allow everything</button>
                    <button type="button" className="btn btn-link btn-sm p-0 text-secondary" onClick={() => setAll(false)}>Clear all</button>
                  </div>
                </div>

                {catalog.map((screen) => {
                  const viewOn = perms.has(permKey(screen.key, 'view'));
                  const extras = screen.actions.filter((a) => a.key !== 'view');
                  return (
                    <div key={screen.key} className={`border rounded p-2 mb-2 ${viewOn ? '' : 'bg-light'}`}>
                      <div className="form-check">
                        <input
                          className="form-check-input"
                          type="checkbox"
                          id={`screen-${screen.key}`}
                          checked={viewOn}
                          onChange={(e) => toggleScreen(screen, e.target.checked)}
                        />
                        <label className="form-check-label fw-semibold" htmlFor={`screen-${screen.key}`}>{screen.label}</label>
                        <span className="text-muted small ms-2">{screen.desc}</span>
                      </div>
                      {extras.length > 0 && (
                        <div className="d-flex flex-wrap gap-3 mt-1 ms-4">
                          {extras.map((a) => (
                            <div className="form-check" key={a.key}>
                              <input
                                className="form-check-input"
                                type="checkbox"
                                id={`act-${screen.key}-${a.key}`}
                                checked={perms.has(permKey(screen.key, a.key))}
                                disabled={!viewOn}
                                onChange={(e) => toggleAction(screen, a, e.target.checked)}
                              />
                              <label className="form-check-label small" htmlFor={`act-${screen.key}-${a.key}`}>{a.label}</label>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}

                {primaryType !== 'VENDOR' && (
                  <div className="border rounded p-2 mt-3">
                    <div className="d-flex justify-content-between align-items-center mb-1">
                      <div className="fw-bold small text-uppercase text-muted">
                        People with this role <span className="fw-normal text-lowercase">({memberIds.size} selected)</span>
                      </div>
                      <input
                        type="search" className="form-control form-control-sm" style={{ maxWidth: 240 }}
                        placeholder="Search people…" value={memberSearch} onChange={(e) => setMemberSearch(e.target.value)}
                      />
                    </div>
                    {usersError && <div className="small text-danger">{usersError}</div>}
                    <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                      {candidates.length === 0 && <div className="small text-muted py-2">No {primaryType.toLowerCase()} accounts found.</div>}
                      {candidates.map((u) => {
                        const inOtherRole = u.accessRoleId != null && u.accessRoleId !== selectedId;
                        const checked = memberIds.has(u.userId);
                        return (
                          <div className="form-check py-1" key={u.userId}>
                            <input className="form-check-input" type="checkbox" id={`member-${u.userId}`} checked={checked}
                              onChange={(e) => toggleMember(u.userId, e.target.checked)} />
                            <label className="form-check-label small" htmlFor={`member-${u.userId}`}>
                              <span className="fw-semibold">{`${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email}</span>
                              <span className="text-muted ms-2">{u.email}</span>
                              {inOtherRole && checked && <span className="text-warning-emphasis ms-2">moves from {u.accessRoleName}</span>}
                              {inOtherRole && !checked && <span className="text-muted ms-2">({u.accessRoleName})</span>}
                            </label>
                          </div>
                        );
                      })}
                    </div>
                    <div className="small text-muted mt-1">
                      A person holds one role at a time, so adding someone who already has another role moves them here.
                      Changes apply when you {selectedId === 'new' ? 'create the role' : 'save changes'}.
                    </div>
                  </div>
                )}

                <div className="d-flex gap-2 mt-3">
                  <Button className="btn-success px-4" loading={saving} onClick={save}>
                    {selectedId === 'new' ? 'Create role' : 'Save changes'}
                  </Button>
                  {selectedId !== 'new' && (
                    <button type="button" className="btn btn-outline-danger btn-sm" onClick={remove}>Delete role</button>
                  )}
                  {selectedRole && selectedRole.userCount > 0 && (
                    <span className="small text-muted align-self-center">
                      {selectedRole.userCount} {selectedRole.userCount === 1 ? 'person has' : 'people have'} this role
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
