import React, { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';

/* ================================================================
 * document_type / document_type_company_code -- SAP purchasing document
 * types (4-char codes) used for vendor-registration classification and
 * the PO/PR/ASN Product/Service/Subcontracting/Scheduling tabs. Backed
 * by backend_java's new DocumentTypeController -- neither table had any
 * admin screen or write path before this. A type is only usable where
 * it has a company-code assignment row, so this screen manages both.
 * ================================================================ */

const API = '/api/admin/document-types';
const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });
const msgOf = (err, fallback) => err?.response?.data?.message || fallback;

const StatusBadge = ({ active }) => (
  <span className={`badge ${active ? 'bg-success bg-opacity-10 text-success' : 'bg-secondary bg-opacity-10 text-secondary'}`}>
    {active ? 'Active' : 'Inactive'}
  </span>
);

const AddAssignmentForm = ({ code, onAdded, notify }) => {
  const [companyCode, setCompanyCode] = useState('');
  const [defaultPurchGroup, setDefaultPurchGroup] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await axios.post(`${API}/${code}/company-codes`, {
        companyCode, defaultPurchGroup: defaultPurchGroup || null,
      }, { headers: authHeaders() });
      setCompanyCode('');
      setDefaultPurchGroup('');
      notify('Assignment added.');
      onAdded(res.data);
    } catch (err) {
      setError(msgOf(err, 'Could not add that assignment.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="d-flex gap-2 align-items-start flex-wrap mt-2">
      <input className="form-control form-control-sm" style={{ width: '110px' }} placeholder="Company code"
        value={companyCode} onChange={(e) => setCompanyCode(e.target.value)} maxLength={4} required />
      <input className="form-control form-control-sm" style={{ width: '130px' }} placeholder="Purch. group (optional)"
        value={defaultPurchGroup} onChange={(e) => setDefaultPurchGroup(e.target.value)} maxLength={3} />
      <button type="submit" className="btn btn-sm btn-outline-primary" disabled={busy || !companyCode.trim()}>Add</button>
      {error && <div className="text-danger small w-100">{error}</div>}
    </form>
  );
};

const DocTypeDetail = ({ code, onChanged, onBack, notify }) => {
  const [dt, setDt] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [description, setDescription] = useState('');
  const [docCategory, setDocCategory] = useState('');
  const [classification, setClassification] = useState('');

  const load = useCallback(() => {
    axios.get(API, { headers: authHeaders() })
      .then((res) => {
        const found = res.data.documentTypes.find((d) => d.code === code);
        if (!found) { setError('That document type no longer exists.'); return; }
        setDt(found);
        setDescription(found.description);
        setDocCategory(found.docCategory);
        setClassification(found.classification);
      })
      .catch((err) => setError(msgOf(err, 'Could not load this document type.')));
  }, [code]);

  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await axios.put(`${API}/${code}`, { description, docCategory, classification }, { headers: authHeaders() });
      setDt((d) => ({ ...d, ...res.data }));
      notify('Saved.');
      onChanged();
    } catch (err) {
      setError(msgOf(err, 'Could not save.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async () => {
    setSaving(true);
    setError('');
    try {
      const res = await axios.put(`${API}/${code}`, { isActive: String(!dt.isActive) }, { headers: authHeaders() });
      setDt((d) => ({ ...d, ...res.data }));
      notify(res.data.isActive ? 'Reactivated.' : 'Deactivated.');
      onChanged();
    } catch (err) {
      setError(msgOf(err, 'Could not change status.'));
    } finally {
      setSaving(false);
    }
  };

  const removeAssignment = async (companyCode) => {
    setSaving(true);
    setError('');
    try {
      await axios.delete(`${API}/${code}/company-codes/${companyCode}`, { headers: authHeaders() });
      setDt((d) => ({ ...d, companyCodes: d.companyCodes.filter((a) => a.companyCode !== companyCode) }));
      notify('Assignment removed.');
      onChanged();
    } catch (err) {
      setError(msgOf(err, 'Could not remove that assignment.'));
    } finally {
      setSaving(false);
    }
  };

  const deleteType = async () => {
    setSaving(true);
    setError('');
    try {
      await axios.delete(`${API}/${code}`, { headers: authHeaders() });
      notify('Document type deleted.');
      onChanged();
      onBack();
    } catch (err) {
      setError(msgOf(err, 'Could not delete this document type.'));
    } finally {
      setSaving(false);
    }
  };

  if (!dt) return error ? <div className="alert alert-danger">{error}</div> : <div className="text-muted">Loading…</div>;

  return (
    <div className="d-flex flex-column gap-3">
      <div className="card card-body">
        <div className="d-flex justify-content-between align-items-start gap-2 flex-wrap">
          <div>
            <div className="text-muted small font-monospace">{dt.code} · source: {dt.source}</div>
            <h2 className="h5 mb-0">{dt.description}</h2>
          </div>
          <div className="d-flex align-items-center gap-2">
            <StatusBadge active={dt.isActive} />
            <button className="btn btn-outline-secondary btn-sm" disabled={saving} onClick={toggleActive}>
              {dt.isActive ? 'Deactivate' : 'Reactivate'}
            </button>
          </div>
        </div>

        <form onSubmit={save} className="mt-3 d-flex flex-column gap-2" style={{ maxWidth: '480px' }}>
          <label className="form-label fw-semibold mb-0">Description</label>
          <input className="form-control" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={80} required />
          <div className="d-flex gap-2">
            <div style={{ width: '120px' }}>
              <label className="form-label fw-semibold mb-0">Doc category</label>
              <input className="form-control" value={docCategory} onChange={(e) => setDocCategory(e.target.value)} maxLength={1} required />
            </div>
            <div className="flex-grow-1">
              <label className="form-label fw-semibold mb-0">Classification</label>
              <input className="form-control" value={classification} onChange={(e) => setClassification(e.target.value)} maxLength={20} required />
            </div>
          </div>
          <div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>Save changes</button>
          </div>
        </form>
      </div>

      <div className="card card-body">
        <h3 className="h6 mb-2">Company codes this type is usable in</h3>
        <p className="text-muted small">A document type only shows up where it has an assignment here.</p>
        {dt.companyCodes.length === 0 ? (
          <div className="text-muted small fst-italic">Not assigned to any company code yet.</div>
        ) : (
          <table className="table table-sm mb-0">
            <thead><tr><th>Company</th><th>Default purch. group</th><th>Doc volume (2y)</th><th /></tr></thead>
            <tbody>
              {dt.companyCodes.map((a) => (
                <tr key={a.companyCode}>
                  <td className="font-monospace">{a.companyCode}</td>
                  <td>{a.defaultPurchGroup || '—'}</td>
                  <td>{a.docVolume2y}</td>
                  <td className="text-end">
                    <button className="btn btn-sm btn-outline-danger" disabled={saving} onClick={() => removeAssignment(a.companyCode)}>Remove</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <AddAssignmentForm code={code} notify={notify} onAdded={(row) => setDt((d) => ({ ...d, companyCodes: [...d.companyCodes.filter((a) => a.companyCode !== row.companyCode), row] }))} />
      </div>

      {error && <div className="alert alert-danger py-2 mb-0">{error}</div>}
      <div className="d-flex justify-content-between align-items-center">
        <button className="btn btn-link px-0" onClick={onBack}>← All document types</button>
        <button className="btn btn-outline-danger btn-sm" disabled={saving} onClick={deleteType}>Delete this document type</button>
      </div>
    </div>
  );
};

const AddForm = ({ onDone, onCancel, notify }) => {
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [docCategory, setDocCategory] = useState('');
  const [classification, setClassification] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const res = await axios.post(API, { code, description, docCategory, classification }, { headers: authHeaders() });
      notify(`${res.data.code} created.`);
      onDone();
    } catch (err) {
      setError(msgOf(err, 'Could not create that document type.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="card card-body">
      <h3 className="h6 mb-3">New document type</h3>
      <div className="d-flex gap-2 flex-wrap">
        <div style={{ width: '100px' }}>
          <label className="form-label fw-semibold mb-0">Code</label>
          <input className="form-control" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={4} required />
        </div>
        <div className="flex-grow-1" style={{ minWidth: '220px' }}>
          <label className="form-label fw-semibold mb-0">Description</label>
          <input className="form-control" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={80} required />
        </div>
        <div style={{ width: '110px' }}>
          <label className="form-label fw-semibold mb-0">Doc category</label>
          <input className="form-control" value={docCategory} onChange={(e) => setDocCategory(e.target.value)} maxLength={1} required />
        </div>
        <div style={{ width: '160px' }}>
          <label className="form-label fw-semibold mb-0">Classification</label>
          <input className="form-control" value={classification} onChange={(e) => setClassification(e.target.value)} maxLength={20} required />
        </div>
      </div>
      {error && <div className="alert alert-danger py-2 mt-2 mb-0">{error}</div>}
      <div className="d-flex gap-2 mt-3">
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create'}</button>
        <button type="button" className="btn btn-outline-secondary" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
};

/** Admin screen for document_type/document_type_company_code -- view, create, edit, deactivate,
 *  delete, and manage which company codes each type is assigned to. */
const AdminDocumentTypes = ({ onBack }) => {
  const [docTypes, setDocTypes] = useState(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [showInactive, setShowInactive] = useState(true);
  const [adding, setAdding] = useState(false);
  const [openCode, setOpenCode] = useState(null);
  const [notice, setNotice] = useState('');

  const loadList = useCallback(() => {
    axios.get(API, { headers: authHeaders() })
      .then((res) => setDocTypes(res.data.documentTypes))
      .catch((err) => { setDocTypes([]); setError(msgOf(err, 'Could not load document types.')); });
  }, []);

  useEffect(() => { loadList(); }, [loadList]);

  const notify = (msg) => { setNotice(msg); setTimeout(() => setNotice(''), 4000); };

  const visible = (docTypes || []).filter((d) => {
    if (!showInactive && !d.isActive) return false;
    if (!q.trim()) return true;
    const needle = q.trim().toLowerCase();
    return d.code.toLowerCase().includes(needle) || d.description.toLowerCase().includes(needle);
  });

  return (
    <div className="container-fluid py-3">
      <PageHeader
        title="Document Types"
        subtitle="SAP purchasing document types used for vendor classification and the PO/PR/ASN tabs."
        onBack={onBack}
        actions={!adding && !openCode ? <button className="btn btn-primary" onClick={() => setAdding(true)}>New document type</button> : null}
      />
      {notice && <div className="alert alert-success py-2">{notice}</div>}
      {error && <div className="alert alert-danger py-2">{error}</div>}

      {adding && (
        <AddForm notify={notify} onCancel={() => setAdding(false)} onDone={() => { setAdding(false); loadList(); }} />
      )}

      {openCode && !adding && (
        <DocTypeDetail code={openCode} notify={notify} onChanged={loadList} onBack={() => setOpenCode(null)} />
      )}

      {!adding && !openCode && (
        <>
          <div className="d-flex gap-3 mb-3 flex-wrap align-items-center">
            <input className="form-control" style={{ maxWidth: '280px' }} placeholder="Search code or description"
              value={q} onChange={(e) => setQ(e.target.value)} />
            <label className="form-check-label small d-flex align-items-center gap-2">
              <input type="checkbox" className="form-check-input" checked={showInactive} onChange={(e) => setShowInactive(e.target.checked)} />
              Show inactive
            </label>
          </div>
          <div className="card">
            {docTypes === null ? (
              <div className="card-body text-muted">Loading…</div>
            ) : visible.length === 0 ? (
              <div className="card-body text-center py-5">
                <div className="fw-semibold mb-1">Nothing here</div>
                <div className="text-muted small">No document types match this filter.</div>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="table table-hover mb-0 align-middle">
                  <thead className="table-light">
                    <tr><th>Code</th><th>Description</th><th>Category</th><th>Classification</th><th>Companies</th><th>Source</th><th>Status</th></tr>
                  </thead>
                  <tbody>
                    {visible.map((d) => (
                      <tr key={d.code} style={{ cursor: 'pointer' }} onClick={() => setOpenCode(d.code)}>
                        <td className="fw-semibold font-monospace">{d.code}</td>
                        <td>{d.description}</td>
                        <td>{d.docCategory}</td>
                        <td>{d.classification}</td>
                        <td>{d.companyCodes.length}</td>
                        <td className="small text-muted">{d.source}</td>
                        <td><StatusBadge active={d.isActive} /></td>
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

export default AdminDocumentTypes;
