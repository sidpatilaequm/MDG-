import React, { useState, useEffect } from 'react';
import axios from 'axios';
import Button from '../common/Button';
import PageHeader from '../common/PageHeader';
import Masked from './Masked';

const CATEGORY_LABELS = {
  PRODUCT: 'Product',
  SERVICE: 'Service',
  SCHEDULING_AGREEMENT: 'Scheduling agreement',
  SUBCONTRACTING: 'Sub-contracting'
};

// Replaces the old comma-joined vendorCategory string with the 4 independent flags now on
// SupplierRegistration — used for both the category filter dropdown and the badges below.
const vendorBusinessTypes = (s) => [
  s.vendorTypeProduct && 'PRODUCT',
  s.vendorTypeService && 'SERVICE',
  s.vendorTypeSubcontracting && 'SUBCONTRACTING',
  s.vendorTypeSchedulingAgreement && 'SCHEDULING_AGREEMENT',
].filter(Boolean);

const AdminApprovedSuppliers = ({ onBack }) => {
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [selectedSupplier, setSelectedSupplier] = useState(null);
  const [tdsApplicable, setTdsApplicable] = useState(false);
  const [tdsSection, setTdsSection] = useState('');
  const [tdsRate, setTdsRate] = useState('');
  const [tdsSaving, setTdsSaving] = useState(false);
  const [tdsError, setTdsError] = useState('');

  const fetchSuppliers = () => {
    setLoading(true);
    setLoadError('');
    const token = localStorage.getItem('auth_token');
    axios.get('/api/supplier-registration/approved-suppliers', {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => {
        setSuppliers(res.data?.data?.suppliers || []);
      })
      .catch(err => {
        console.error('Failed to load approved suppliers.', err);
        setLoadError(err.response?.status === 403
          ? 'Your session does not have admin access to this list.'
          : 'Could not load approved suppliers. Try again.');
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchSuppliers();
  }, []);

  const filteredSuppliers = suppliers.filter(s => {
    const q = searchQuery.toLowerCase();
    const matchesSearch = !q
      || (s.vendorName || '').toLowerCase().includes(q)
      || (s.email || '').toLowerCase().includes(q)
      || (s.vendorCode || '').toLowerCase().includes(q)
      || (s.gstNumber || '').toLowerCase().includes(q);
    const matchesCategory = categoryFilter === 'ALL' || vendorBusinessTypes(s).includes(categoryFilter);
    return matchesSearch && matchesCategory;
  });

  const saveTds = () => {
    if (!selectedSupplier) return;
    setTdsSaving(true);
    setTdsError('');
    const token = localStorage.getItem('auth_token');
    axios.put(`/api/supplier-registration/approved-suppliers/${selectedSupplier.companyId}/tds`, {
      tdsApplicable,
      tdsSection: tdsApplicable ? tdsSection : null,
      tdsRate: tdsApplicable ? tdsRate : null,
    }, { headers: { Authorization: `Bearer ${token}` } })
      .then(() => {
        setSuppliers((prev) => prev.map((s) => s.companyId === selectedSupplier.companyId
          ? { ...s, tdsApplicable, tdsSection: tdsApplicable ? tdsSection : null, tdsRate: tdsApplicable ? tdsRate : null }
          : s));
        setSelectedSupplier((s) => s && { ...s, tdsApplicable, tdsSection, tdsRate });
      })
      .catch((err) => setTdsError(err.response?.data?.statusMsg || 'Could not save TDS applicability.'))
      .finally(() => setTdsSaving(false));
  };

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Approved Suppliers"
        actions={(
          <>
          <Button onClick={fetchSuppliers} className="btn-light border btn-sm">
            <i className="fas fa-sync-alt me-1"></i> Refresh
          </Button>
          </>
        )}
      />

      <div className="card border-0 shadow-sm mb-4">
        <div className="card-body p-3">
          <div className="row g-2 align-items-center">
            <div className="col-md-6 text-start">
              <div className="input-group">
                <span className="input-group-text bg-white border-end-0 text-muted">
                  <i className="fas fa-search"></i>
                </span>
                <input
                  type="text"
                  className="form-control border-start-0 ps-0"
                  placeholder="Search by name, email, vendor code, or GSTIN..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ fontSize: '13px' }}
                />
              </div>
            </div>
            <div className="col-md-4">
              <select
                className="form-select"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                style={{ fontSize: '13px' }}
              >
                <option value="ALL">All Vendor Types</option>
                {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      <div className="card border-0 shadow-sm">
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
                <tr>
                  <th scope="col" className="ps-4 py-3">Vendor Name</th>
                  <th scope="col">Vendor Code</th>
                  <th scope="col">Contact Info</th>
                  <th scope="col">GSTIN / PAN</th>
                  <th scope="col">Vendor Type</th>
                  <th scope="col">Approved</th>
                  <th scope="col" className="text-end pe-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="7" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                      Loading approved suppliers...
                    </td>
                  </tr>
                ) : loadError ? (
                  <tr>
                    <td colSpan="7" className="text-center py-5 text-muted">
                      <i className="fas fa-triangle-exclamation fa-2x mb-2 d-block opacity-50"></i>
                      {loadError}
                      <div className="mt-2">
                        <Button onClick={fetchSuppliers} className="btn-light border btn-sm">Try again</Button>
                      </div>
                    </td>
                  </tr>
                ) : filteredSuppliers.length > 0 ? (
                  filteredSuppliers.map((s) => (
                    <tr key={s.id}>
                      <td className="ps-4">
                        <div className="fw-bold text-dark" style={{ fontSize: '13.5px' }}>{s.vendorName || '—'}</div>
                        <small className="text-muted d-block">{s.companyType || ''}</small>
                      </td>
                      <td>
                        <div className="small font-monospace">{s.vendorCode || '—'}</div>
                      </td>
                      <td>
                        <div className="small"><Masked entity="company_details" id={s.companyId} field="email" value={s.email} /></div>
                        <div className="text-muted small" style={{ fontSize: '11px' }}><Masked entity="company_details" id={s.companyId} field="phone" value={s.phone} /></div>
                      </td>
                      <td>
                        <div className="small font-monospace">{s.gstNumber || '—'}</div>
                        <div className="text-muted small font-monospace" style={{ fontSize: '11px' }}>PAN: <Masked entity="company_details" id={s.companyId} field="panNumber" value={s.panNumber} /></div>
                      </td>
                      <td>
                        {vendorBusinessTypes(s).length > 0 ? (
                          <div className="d-flex flex-wrap gap-1">
                            {vendorBusinessTypes(s).map((c) => (
                              <span key={c} className="badge bg-secondary-subtle text-secondary border border-secondary-subtle px-2.5 py-1 rounded-pill">
                                {CATEGORY_LABELS[c] || c}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted small">Not classified</span>
                        )}
                      </td>
                      <td>
                        <div className="text-muted small">{s.approvedDate ? new Date(s.approvedDate).toLocaleDateString() : '—'}</div>
                      </td>
                      <td className="text-end pe-4">
                        <button
                          className="btn btn-light btn-sm border px-2 py-1"
                          onClick={() => {
                            setSelectedSupplier(s);
                            setTdsApplicable(!!s.tdsApplicable);
                            setTdsSection(s.tdsSection || '');
                            setTdsRate(s.tdsRate != null ? String(s.tdsRate) : '');
                            setTdsError('');
                          }}
                          title="View Details"
                        >
                          <i className="fas fa-eye text-primary"></i>
                        </button>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="text-center py-5 text-muted">
                      <i className="fas fa-box-open fa-2x mb-2 d-block opacity-50"></i>
                      No approved suppliers matched your query.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {selectedSupplier && (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content" style={{ maxWidth: '600px' }}>
            <div className="custom-modal-header bg-success bg-opacity-5">
              <h5 className="custom-modal-title fw-bold text-success">
                <i className="fas fa-building me-2"></i>Supplier Detail
              </h5>
              <button className="custom-modal-close-btn" onClick={() => setSelectedSupplier(null)}>&times;</button>
            </div>
            <div className="custom-modal-body p-4 text-start">
              <div className="row g-3">
                <div className="col-12">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Company Legal Name</label>
                  <div className="fw-bold fs-5 text-dark">{selectedSupplier.vendorName || '—'}</div>
                </div>
                <div className="col-sm-6">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Vendor Code</label>
                  <div className="small fw-semibold font-monospace">{selectedSupplier.vendorCode || '—'}</div>
                </div>
                <div className="col-sm-6">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Vendor Type</label>
                  <div className="small fw-semibold">
                    {vendorBusinessTypes(selectedSupplier).length > 0
                      ? vendorBusinessTypes(selectedSupplier).map((c) => CATEGORY_LABELS[c] || c).join(', ')
                      : 'Not classified'}
                  </div>
                </div>
                <div className="col-sm-6">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Contact Email</label>
                  <div className="small fw-semibold"><Masked entity="company_details" id={selectedSupplier.companyId} field="email" value={selectedSupplier.email} /></div>
                </div>
                <div className="col-sm-6">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Contact Phone</label>
                  <div className="small fw-semibold"><Masked entity="company_details" id={selectedSupplier.companyId} field="phone" value={selectedSupplier.phone} /></div>
                </div>
                <div className="col-sm-6">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>GSTIN Number</label>
                  <div className="small font-monospace fw-bold">{selectedSupplier.gstNumber || '—'}</div>
                </div>
                <div className="col-sm-6">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>PAN Number</label>
                  <div className="small font-monospace fw-bold"><Masked entity="company_details" id={selectedSupplier.companyId} field="panNumber" value={selectedSupplier.panNumber} /></div>
                </div>
                <div className="col-sm-6">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Company Type</label>
                  <div className="small fw-semibold">{selectedSupplier.companyType || '—'}</div>
                </div>
                <div className="col-sm-6">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Approved</label>
                  <div className="small fw-semibold">
                    {selectedSupplier.approvedDate ? new Date(selectedSupplier.approvedDate).toLocaleString() : '—'}
                    {selectedSupplier.approvedBy ? ` · ${selectedSupplier.approvedBy}` : ''}
                  </div>
                </div>
                <div className="col-12">
                  <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Registered Address</label>
                  <div className="small fw-semibold">{selectedSupplier.address || '—'}</div>
                </div>

                <div className="col-12">
                  <hr className="my-2" />
                  <label className="text-muted text-uppercase fw-bold d-block mb-2" style={{ fontSize: '10px' }}>TDS Applicability</label>
                  <div className="d-flex align-items-center gap-3 mb-2">
                    <div className="form-check form-switch mb-0">
                      <input
                        className="form-check-input" type="checkbox" id="tdsApplicable" role="switch"
                        checked={tdsApplicable} onChange={(e) => setTdsApplicable(e.target.checked)}
                      />
                      <label className="form-check-label small" htmlFor="tdsApplicable">
                        {tdsApplicable ? 'TDS applicable' : 'TDS not applicable'}
                      </label>
                    </div>
                  </div>
                  {tdsApplicable && (
                    <div className="row g-2 mb-2">
                      <div className="col-sm-6">
                        <label className="text-muted small">Section (e.g. 194C, 194J)</label>
                        <input
                          type="text" className="form-control form-control-sm"
                          value={tdsSection} onChange={(e) => setTdsSection(e.target.value)}
                        />
                      </div>
                      <div className="col-sm-6">
                        <label className="text-muted small">Rate (%)</label>
                        <input
                          type="number" step="0.01" className="form-control form-control-sm"
                          value={tdsRate} onChange={(e) => setTdsRate(e.target.value)}
                        />
                      </div>
                    </div>
                  )}
                  {tdsError && <div className="text-danger small mb-2">{tdsError}</div>}
                  <button className="btn btn-success btn-sm px-3" disabled={tdsSaving} onClick={saveTds}>
                    {tdsSaving ? 'Saving…' : 'Save TDS Applicability'}
                  </button>
                </div>
              </div>
            </div>
            <div className="custom-modal-footer">
              <button className="btn btn-outline-secondary px-4 fw-semibold" onClick={() => setSelectedSupplier(null)} style={{ borderRadius: '8px', fontSize: '12px' }}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminApprovedSuppliers;
