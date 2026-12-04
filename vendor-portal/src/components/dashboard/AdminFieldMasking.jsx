import React, { useState, useEffect } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { authHeaders, fmtDateTime } from './serviceEntryShared';

const API = '/api/security/admin/masked-fields';
const msgOf = (err, fallback) => err?.response?.data?.error || fallback;

/** Which fields show masked by default on vendor screens, toggleable without a redeploy. */
const AdminFieldMasking = ({ onBack }) => {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = () => {
    axios.get(API, authHeaders())
      .then((res) => setRows(res.data))
      .catch((err) => { setRows([]); setError(msgOf(err, 'Could not load this.')); });
  };

  useEffect(() => { load(); }, []);

  const toggle = async (row) => {
    setBusyId(row.id);
    setError('');
    try {
      const res = await axios.post(`${API}/${row.id}`, null, { ...authHeaders(), params: { masked: !row.masked } });
      setRows((list) => list.map((r) => (r.id === row.id ? { ...r, masked: res.data.masked, updatedAt: new Date().toISOString() } : r)));
    } catch (err) {
      setError(msgOf(err, 'Could not change this.'));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="container-fluid py-3">
      <PageHeader
        title="Sensitive Field Masking"
        subtitle="Which fields show masked by default on vendor screens, until someone verifies with an emailed code. Turning one off removes the mask everywhere it's shown."
        onBack={onBack}
      />
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <div className="card">
        {rows === null ? (
          <div className="card-body text-muted">Loading…</div>
        ) : rows.length === 0 ? (
          <div className="card-body text-center py-5 text-muted">Nothing configured yet.</div>
        ) : (
          <div className="table-responsive">
            <table className="table table-hover mb-0 align-middle">
              <thead className="table-light">
                <tr><th>Field</th><th>Where</th><th>Masked</th><th>Last changed</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="fw-semibold">{r.fieldLabel}</td>
                    <td className="small text-muted">{r.entityLabel}</td>
                    <td>
                      <div className="form-check form-switch mb-0">
                        <input
                          className="form-check-input" type="checkbox" role="switch"
                          checked={r.masked} disabled={busyId === r.id} onChange={() => toggle(r)}
                        />
                      </div>
                    </td>
                    <td className="small text-muted">{r.updatedAt ? `${fmtDateTime(r.updatedAt)}${r.updatedBy ? ' · ' + r.updatedBy : ''}` : '—'}</td>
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

export default AdminFieldMasking;
