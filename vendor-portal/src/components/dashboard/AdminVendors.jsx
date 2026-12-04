import React, { useState, useEffect } from 'react';
import axios from 'axios';
import Button from '../common/Button';
import SecureDocumentViewer from '../common/SecureDocumentViewer';
import { useAccess } from '../../access/useAccess';
import PageHeader from '../common/PageHeader';
import Masked from './Masked';
import SupplierRegistrationPage from '../supplier/SupplierRegistrationPage';

// Same simplification as the approver's Document Types picker (AdminWorkflows.jsx): Raw Material
// and Capital Expenditure never surface as their own names, since neither has a dedicated tile on
// the vendor dashboard — both fold into Product (Capital Expenditure is a product-side concept,
// e.g. equipment purchases, not a service).
// Replaces the old comma-joined vendorCategory string with the 4 independent flags now on
// SupplierRegistration — used for both the category filter dropdown and the list-table badges.
const vendorBusinessTypes = (v) => [
  v.vendorTypeProduct && 'PRODUCT',
  v.vendorTypeService && 'SERVICE',
  v.vendorTypeSubcontracting && 'SUBCONTRACTING',
  v.vendorTypeSchedulingAgreement && 'SCHEDULING_AGREEMENT',
].filter(Boolean);

const VENDOR_TYPE_LABELS = {
  PRODUCTS: 'Product',
  SUBCONTRACTING: 'Subcontracting',
  SCHEDULING_AGREEMENT: 'Scheduling Agreement',
  SERVICE: 'Service',
};
const DISPLAY_GROUPS_FOR_CLASSIFICATION = {
  PRODUCTS: ['PRODUCTS'],
  SERVICE: ['SERVICE'],
  SUBCONTRACTING: ['SUBCONTRACTING'],
  SCHEDULING_AGREEMENT: ['SCHEDULING_AGREEMENT'],
  RAW_MATERIAL: ['PRODUCTS'],
  CAPITAL_EXPENDITURE: ['PRODUCTS'],
};
const displayGroupsFor = (classification) => DISPLAY_GROUPS_FOR_CLASSIFICATION[classification] || (classification ? [classification] : []);

const AdminVendors = ({ onBack }) => {
  const access = useAccess();
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [companyNames, setCompanyNames] = useState({}); // companyCode -> companyName
  const [showBecomeSupplier, setShowBecomeSupplier] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('auth_token');
    axios.get('/api/mm/companies', { headers: { Authorization: `Bearer ${token}` } })
      .then(({ data }) => {
        const names = {};
        for (const c of (data?.companies || [])) names[c.companyCode] = c.companyName;
        setCompanyNames(names);
      })
      .catch(() => {});
  }, []);
  const companyLabel = (cc) => companyNames[cc] || cc;
  
  // Modals state
  const [selectedVendor, setSelectedVendor] = useState(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showKycModal, setShowKycModal] = useState(false);
  const [kycRemarks, setKycRemarks] = useState('');
  const [kycSuccessMsg, setKycSuccessMsg] = useState('');

  // Full profile — fetched on demand when the details modal opens, since the list row only
  // carries a handful of summary fields (see fetchVendors), not the full application.
  const [vendorDetail, setVendorDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState('');

  const openVendorDetails = (vendor) => {
    setSelectedVendor(vendor);
    setShowDetailsModal(true);
    setVendorDetail(null);
    setDetailError('');
    if (!vendor.registrationId) {
      setDetailError('No linked application on file for this vendor.');
      return;
    }
    setLoadingDetail(true);
    const token = localStorage.getItem('auth_token');
    axios.get(`/api/supplier-registration/${vendor.registrationId}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((res) => setVendorDetail(res.data?.data?.result || null))
      .catch((err) => setDetailError(err.response?.data?.statusMsg || 'Could not load the full profile.'))
      .finally(() => setLoadingDetail(false));
  };

  // Fallback mock vendor list if backend returns empty or errors
  const mockVendors = [];

  const fetchVendors = () => {
    setLoading(true);
    setLoadError('');
    const token = localStorage.getItem('auth_token');
    axios.get('/api/vendors/all', {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    .then(res => {
      let data = [];
      if (res.data) {
        if (Array.isArray(res.data)) {
          data = res.data;
        } else if (res.data.vendors) {
          data = res.data.vendors;
        } else if (res.data.data && res.data.data.vendors) {
          data = res.data.data.vendors;
        } else if (res.data.data && Array.isArray(res.data.data)) {
          data = res.data.data;
        }
      }
      if (data && data.length > 0) {
        // Normalize fields for AdminVendors UI — backend_java's /api/vendors/all returns
        // camelCase keys (Jackson default), not the snake_case this used to assume back when
        // this call was silently misrouted to a different (Python/snake_case) backend and
        // falling back to mock data on every real request. See vite.config.js.
        const mapped = data.map(v => ({
          ...v,
          id: v.vendorId || v.companyId || v.id,
          gstin: v.gstNumber || v.gstin || '',
          pan: v.pan || '',
          phone: v.phoneNumber || v.phone || '',
          contactPerson: v.contactPerson || [v.firstName, v.lastName].filter(Boolean).join(' '),
          kycStatus: v.kycStatus || 'VERIFIED',
          status: v.status || 'ACTIVE',
          location: v.cityName || v.location || 'Location not specified'
        }));
        setVendors(mapped);
      } else {
        setVendors([]);
      }
    })
    .catch(err => {
      console.error('Failed to load vendors.', err);
      setVendors([]);
      setLoadError(
        err.response?.data?.statusMsg
        || (err.response?.status === 403 ? 'Your session does not have access to the vendor list.' : 'Could not load vendors. Try again.')
      );
    })
    .finally(() => {
      setLoading(false);
    });
  };

  useEffect(() => {
    fetchVendors();
  }, []);

  const handleVerifyKyc = (status) => {
    setKycSuccessMsg('');
    const token = localStorage.getItem('auth_token');
    // Call the verification API
    axios.post(`/api/verification/kyc/submit`, {
      vendorId: selectedVendor.id,
      status: status,
      remarks: kycRemarks
    }, {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    .then(res => {
      setKycSuccessMsg(`KYC successfully ${status === 'APPROVED' ? 'Verified' : 'Rejected'}!`);
      // Update vendor state locally
      setVendors(vendors.map(v => v.id === selectedVendor.id ? { 
        ...v, 
        kycStatus: status === 'APPROVED' ? 'VERIFIED' : 'REJECTED',
        status: status === 'APPROVED' ? 'ACTIVE' : 'PENDING_KYC'
      } : v));
      setTimeout(() => {
        setShowKycModal(false);
        setKycSuccessMsg('');
        setKycRemarks('');
      }, 1500);
    })
    .catch(err => {
      console.error('KYC update error:', err);
      setKycSuccessMsg(`Error completing KYC update: ${err.response?.data?.error || err.message}`);
    });
  };

  const handleDeactivate = (vendorId) => {
    if (window.confirm("Are you sure you want to deactivate this vendor?")) {
      setVendors(vendors.map(v => v.id === vendorId ? { ...v, status: 'INACTIVE' } : v));
    }
  };

  // Filters
  const filteredVendors = vendors.filter(v => {
    const matchesSearch = v.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                          v.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
                          v.gstin.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'ALL' || v.status === statusFilter;
    const matchesCategory = categoryFilter === 'ALL' || vendorBusinessTypes(v).includes(categoryFilter);
    return matchesSearch && matchesStatus && matchesCategory;
  });

  const CATEGORY_LABELS = {
    PRODUCT: 'Product',
    SERVICE: 'Service',
    SCHEDULING_AGREEMENT: 'Scheduling agreement',
    SUBCONTRACTING: 'Sub-contracting'
  };

  if (showBecomeSupplier) {
    return (
      <div className="screen fade-in-slide bg-white rounded-3 shadow-sm p-0 overflow-hidden">
        <SupplierRegistrationPage onBack={() => {
          setShowBecomeSupplier(false);
          fetchVendors();
        }} />
      </div>
    );
  }

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Vendors"
        actions={(
          <div className="d-flex align-items-center gap-2 flex-nowrap">
            <button
              type="button"
              onClick={() => setShowBecomeSupplier(true)}
              className="btn btn-primary d-inline-flex align-items-center gap-2 shadow-sm text-nowrap"
              style={{
                height: 38,
                padding: '0 16px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                backgroundColor: '#0d6efd',
                borderColor: '#0d6efd'
              }}
            >
              <i className="fas fa-user-plus"></i> Become a Supplier
            </button>
            <button
              type="button"
              onClick={fetchVendors}
              disabled={loading}
              className="btn btn-light border d-inline-flex align-items-center gap-2 shadow-sm text-nowrap"
              style={{
                height: 38,
                padding: '0 16px',
                borderRadius: 8,
                fontSize: 13.5,
                fontWeight: 600,
                whiteSpace: 'nowrap',
                backgroundColor: '#1e293b',
                borderColor: '#1e293b',
                color: '#ffffff'
              }}
            >
              <i className={`fas fa-sync-alt ${loading ? 'fa-spin' : ''}`}></i> Refresh
            </button>
          </div>
        )}
      />

      {/* Filter and Search Bar */}
      <div className="card border-0 shadow-sm mb-4">
        <div className="card-body p-3">
          <div className="row g-2 align-items-center">
            <div className="col-md-5 text-start">
              <div className="input-group">
                <span className="input-group-text bg-white border-end-0 text-muted">
                  <i className="fas fa-search"></i>
                </span>
                <input 
                  type="text" 
                  className="form-control border-start-0 ps-0"
                  placeholder="Search by vendor name, email, or GSTIN..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ fontSize: '13px' }}
                />
              </div>
            </div>
            <div className="col-md-4 d-flex gap-2">
              <select 
                className="form-select"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                style={{ fontSize: '13px' }}
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE">Active Vendors</option>
                <option value="PENDING_KYC">Pending KYC</option>
                <option value="INACTIVE">Inactive</option>
              </select>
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

      {loadError && (
        <div className="alert alert-danger d-flex align-items-center justify-content-between">
          <span>{loadError}</span>
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={fetchVendors}>Retry</button>
        </div>
      )}

      {/* Vendors Table */}
      <div className="card border-0 shadow-sm">
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light text-muted fw-bold" style={{ fontSize: '11px' }}>
                <tr>
                  <th scope="col" className="ps-4 py-3">Vendor Name</th>
                  <th scope="col">Contact Info</th>
                  <th scope="col">GSTIN / PAN</th>
                  <th scope="col">Vendor Type</th>
                  <th scope="col">Compliance Status</th>
                  <th scope="col">Account Status</th>
                  <th scope="col" className="text-end pe-4">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="7" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                      Loading vendors...
                    </td>
                  </tr>
                ) : filteredVendors.length > 0 ? (
                  filteredVendors.map((vendor) => (
                    <tr key={vendor.id}>
                      <td className="ps-4">
                        <div className="fw-bold text-dark" style={{ fontSize: '13.5px' }}>{vendor.name}</div>
                        <small className="text-muted d-block">{vendor.location || 'Location not specified'}</small>
                      </td>
                      <td>
                        <div className="small">{vendor.email}</div>
                        <div className="text-muted small" style={{ fontSize: '11px' }}>{vendor.phone}</div>
                      </td>
                      <td>
                        <div className="small font-monospace">{vendor.gstin}</div>
                        <div className="text-muted small font-monospace" style={{ fontSize: '11px' }}>PAN: {vendor.pan}</div>
                      </td>
                      <td>
                        {vendor.documentTypeSelections && vendor.documentTypeSelections.length > 0 ? (
                          <div className="d-flex flex-column gap-1">
                            {Object.entries(
                              vendor.documentTypeSelections.reduce((byCompany, s) => {
                                (byCompany[s.companyCode] = byCompany[s.companyCode] || []).push(s);
                                return byCompany;
                              }, {})
                            ).map(([cc, picks]) => (
                              <div key={cc}>
                                <div className="text-muted" style={{ fontSize: '10px' }}>{companyLabel(cc)}</div>
                                <div className="d-flex flex-wrap gap-1">
                                  {[...new Set(picks.flatMap((s) => displayGroupsFor(s.classification)))].map((g) => (
                                    <span key={g} className="badge bg-secondary-subtle text-secondary border border-secondary-subtle px-2 py-1 rounded-pill" style={{ fontSize: '10.5px' }}>
                                      {VENDOR_TYPE_LABELS[g] || g}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : vendorBusinessTypes(vendor).length > 0 ? (
                          <div className="d-flex flex-wrap gap-1">
                            {vendorBusinessTypes(vendor).map((c) => (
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
                        {vendor.kycStatus === 'VERIFIED' ? (
                          <span className="badge bg-success-subtle text-success border border-success-subtle px-2.5 py-1 rounded-pill">KYC Verified</span>
                        ) : (
                          <span className="badge bg-warning-subtle text-warning border border-warning-subtle px-2.5 py-1 rounded-pill">Pending Audit</span>
                        )}
                      </td>
                      <td>
                        {vendor.status === 'ACTIVE' ? (
                          <span className="badge bg-success text-white px-2 py-0.5" style={{ fontSize: '10px', borderRadius: '4px' }}>Active</span>
                        ) : vendor.status === 'PENDING_KYC' ? (
                          <span className="badge bg-warning text-dark px-2 py-0.5" style={{ fontSize: '10px', borderRadius: '4px' }}>Pending KYC</span>
                        ) : (
                          <span className="badge bg-danger text-white px-2 py-0.5" style={{ fontSize: '10px', borderRadius: '4px' }}>Inactive</span>
                        )}
                      </td>
                      <td className="text-end pe-4">
                        <div className="btn-group gap-1">
                          <button
                            className="btn btn-light btn-sm border px-2 py-1"
                            onClick={() => openVendorDetails(vendor)}
                            title="View Profile Details"
                          >
                            <i className="fas fa-eye text-primary"></i>
                          </button>
                          {access.can('vendorList', 'documents') && <button 
                            className="btn btn-light btn-sm border px-2 py-1"
                            onClick={() => {
                              setSelectedVendor(vendor);
                              setKycRemarks('');
                              setShowKycModal(true);
                            }}
                            title="Audit Documents"
                          >
                            <i className="fas fa-file-signature text-warning"></i>
                          </button>}
                          {vendor.status === 'ACTIVE' && access.can('vendorList', 'deactivate') && (
                            <button 
                              className="btn btn-light btn-sm border px-2 py-1"
                              onClick={() => handleDeactivate(vendor.id)}
                              title="Deactivate Account"
                            >
                              <i className="fas fa-user-slash text-danger"></i>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan="7" className="text-center py-5 text-muted">
                      <i className="fas fa-box-open fa-2x mb-2 d-block opacity-50"></i>
                      No vendors matched your query.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Details Modal */}
      {showDetailsModal && selectedVendor && (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content" style={{ maxWidth: '760px' }}>
            <div className="custom-modal-header bg-success bg-opacity-5">
              <h5 className="custom-modal-title fw-bold text-success">
                <i className="fas fa-building me-2"></i>Supplier Profile Detail
              </h5>
              <button className="custom-modal-close-btn" onClick={() => setShowDetailsModal(false)}>&times;</button>
            </div>
            <div className="custom-modal-body p-4 text-start" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
              {loadingDetail && <div className="text-muted small">Loading full profile…</div>}
              {!loadingDetail && detailError && <div className="text-danger small">{detailError}</div>}
              {!loadingDetail && vendorDetail && (
                <VendorFullProfile
                  detail={vendorDetail}
                  vendor={selectedVendor}
                  companyLabel={companyLabel}
                  companies={companyNames}
                  onCompanyBusinessTypesSaved={(companyCode, patch) =>
                    setVendorDetail((d) => {
                      const list = d.companyBusinessTypes || [];
                      // Upsert, not just update — adding a brand-new company (one with no prior
                      // business-type row) needs an entry created here, not silently dropped by a
                      // .map() that only ever touches rows already in the list.
                      const exists = list.some((c) => c.companyCode === companyCode);
                      return {
                        ...d,
                        companyBusinessTypes: exists
                          ? list.map((c) => (c.companyCode === companyCode ? { ...c, ...patch } : c))
                          : [...list, { companyCode, ...patch }],
                      };
                    })
                  }
                />
              )}
            </div>
            <div className="custom-modal-footer">
              <button className="btn btn-outline-secondary px-4 fw-semibold" onClick={() => setShowDetailsModal(false)} style={{ borderRadius: '8px', fontSize: '12px' }}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* KYC / Audit Modal */}
      {showKycModal && selectedVendor && (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content" style={{ maxWidth: '500px' }}>
            <div className="custom-modal-header bg-success bg-opacity-5">
              <h5 className="custom-modal-title fw-bold text-success">
                <i className="fas fa-file-contract me-2"></i>Audit KYC Documents
              </h5>
              <button className="custom-modal-close-btn" onClick={() => setShowKycModal(false)}>&times;</button>
            </div>
            <div className="custom-modal-body p-4 text-start">
              <p className="text-muted small">Perform audit compliance check on <strong>{selectedVendor.name}</strong> files.</p>
              
              <div className="p-3 border rounded bg-light mb-3">
                <div className="d-flex align-items-center justify-content-between mb-2">
                  <span className="small fw-bold">GSTIN Certificate (PDF)</span>
                  <a href="#" className="btn btn-link btn-sm text-success p-0 small" onClick={(e) => { e.preventDefault(); alert('Downloading GST Certificate...'); }}><i className="fas fa-download"></i> View File</a>
                </div>
                <div className="d-flex align-items-center justify-content-between">
                  <span className="small fw-bold">PAN Card Copy (PDF)</span>
                  <a href="#" className="btn btn-link btn-sm text-success p-0 small" onClick={(e) => { e.preventDefault(); alert('Downloading PAN Card Copy...'); }}><i className="fas fa-download"></i> View File</a>
                </div>
              </div>

              <div className="mb-3">
                <label htmlFor="kycRemarks" className="form-label fw-bold text-muted text-uppercase" style={{ fontSize: '10px' }}>Audit Verification Remarks</label>
                <textarea 
                  className="form-control" 
                  id="kycRemarks" 
                  rows="3" 
                  placeholder="Enter compliance details or rejection reasons..."
                  value={kycRemarks}
                  onChange={(e) => setKycRemarks(e.target.value)}
                  style={{ fontSize: '12px' }}
                />
              </div>

              {kycSuccessMsg && (
                <div className={`alert ${kycSuccessMsg.includes('Error') ? 'alert-danger' : 'alert-success'} py-2 mb-0`} style={{ fontSize: '12px' }}>
                  {kycSuccessMsg}
                </div>
              )}
            </div>
            <div className="custom-modal-footer gap-2">
              <button 
                className="btn btn-outline-danger px-4 fw-semibold" 
                onClick={() => handleVerifyKyc('REJECTED')}
                style={{ borderRadius: '8px', fontSize: '12px' }}
              >
                Reject KYC
              </button>
              <button 
                className="btn btn-success px-4 fw-bold shadow-sm" 
                onClick={() => handleVerifyKyc('APPROVED')}
                style={{ backgroundColor: '#293383', borderColor: '#293383', borderRadius: '8px', fontSize: '12px' }}
              >
                Approve & Activate
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ── Full profile shown in the "View Profile Details" modal ────────────────
// Everything on file for this vendor's application — not just the summary
// columns the list view shows. Fed by GET /api/supplier-registration/{id},
// the same detail SupplierRegistrationService builds for the approver's
// review screen (backend_java's buildRegistrationDetail).

const Field = ({ label, value, mono }) => (
  <div className="col-sm-6">
    <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>{label}</label>
    <div className={`small fw-semibold ${mono ? 'font-monospace' : ''}`}>{value || '—'}</div>
  </div>
);

// A table-type questionnaire answer (e.g. "list your bank accounts") — was collapsed to a bare
// "N row(s)" count; the backend already sends columnLabels + rows (each row keyed by column
// label, see QuestionnaireService.getAnswersForReview), so render the actual table instead.
const AnswerTable = ({ answer }) => {
  const cols = answer.columnLabels || [];
  const rows = answer.rows || [];
  if (!rows.length) return <span className="text-muted">—</span>;
  return (
    <div className="table-responsive">
      <table className="table table-sm table-bordered mb-0" style={{ fontSize: 12 }}>
        <thead className="table-light">
          <tr>{cols.map((c) => <th key={c}>{c}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>{cols.map((c) => <td key={c}>{row[c] || '—'}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const Section = ({ title, children }) => (
  <div className="mb-4">
    <div className="fw-bold text-success text-uppercase mb-2" style={{ fontSize: '11px', letterSpacing: '0.04em' }}>{title}</div>
    <div className="row g-3">{children}</div>
  </div>
);

// The vendor's own portal login account (name/phone/password, deactivate) — moved here from the
// old "Vendors" tab on the User Management screen (System Settings), which just duplicated this
// same list with nothing vendor-specific on top of it. Matched to a UserDetail row by email since
// the supplier-registration profile has no direct user id of its own.
function VendorAccountSection({ vendor }) {
  const access = useAccess();
  const canEditAccount = access.can('vendorList', 'edit');
  // vendor (the selected row from the Master Data vendor list) already carries userId, email,
  // firstName, lastName, phoneNumber and isActive straight from VendorService.getAllVendors()
  // (it puts UserDetail's own fields on every row) -- no separate fetch/match needed.
  const [user, setUser] = useState(vendor || null);
  const [firstName, setFirstName] = useState(vendor?.firstName || '');
  const [lastName, setLastName] = useState(vendor?.lastName || '');
  const [phone, setPhone] = useState(vendor?.phoneNumber || '');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [alert, setAlert] = useState(null);

  useEffect(() => {
    setUser(vendor || null);
    setFirstName(vendor?.firstName || '');
    setLastName(vendor?.lastName || '');
    setPhone(vendor?.phoneNumber || '');
    setPassword('');
    setAlert(null);
  }, [vendor?.userId]);

  const save = () => {
    if (!user?.userId) return;
    setSaving(true);
    setAlert(null);
    const token = localStorage.getItem('auth_token');
    const payload = { firstName, lastName, phoneNumber: phone };
    if (password) payload.password = password;
    axios.put(`/api/users/${user.userId}`, payload, {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    })
      .then(() => {
        setAlert({ type: 'success', message: password ? 'Saved — the user was emailed their new password.' : 'Saved.' });
        setPassword('');
        setUser((u) => ({ ...u, firstName, lastName, phoneNumber: phone }));
      })
      .catch((err) => setAlert({ type: 'danger', message: err.response?.data?.statusMsg || 'Could not save changes.' }))
      .finally(() => setSaving(false));
  };

  const toggleActive = () => {
    if (!user?.userId) return;
    const activating = user.isActive === false;
    const name = `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email;
    if (!activating && !window.confirm(`Deactivate ${name} (${user.email})? They will no longer be able to sign in.`)) return;
    const token = localStorage.getItem('auth_token');
    if (activating) {
      // No reactivate endpoint exists yet on backend_java's user API — only deactivate
      // (DELETE) is wired up, matching what the old Vendors tab on User Management offered.
      setAlert({ type: 'danger', message: 'Reactivating a deactivated account isn’t supported yet — ask an admin to do this via the database.' });
      return;
    }
    axios.delete(`/api/users/${user.userId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(() => setUser((u) => ({ ...u, isActive: false })))
      .catch((err) => setAlert({ type: 'danger', message: err.response?.data?.statusMsg || 'Could not deactivate this account.' }));
  };

  return (
    <Section title="Portal Login Account">
      {!user?.userId && <div className="col-12 text-muted small">No portal login account linked to this vendor.</div>}
      {user?.userId && (
        <>
          <div className="col-12">
            {alert && <div className={`alert alert-${alert.type} py-1.5 mb-2 small`}>{alert.message}</div>}
          </div>
          <div className="col-sm-6">
            <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Login Email</label>
            <div className="small fw-semibold">{user.email}</div>
          </div>
          <div className="col-sm-6">
            <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Status</label>
            <div>
              <span className={`badge ${user.isActive === false ? 'bg-secondary-subtle text-secondary' : 'bg-success-subtle text-success'} px-2 py-1 rounded fw-semibold`} style={{ fontSize: 11 }}>
                {user.isActive === false ? 'Deactivated' : 'Active'}
              </span>
            </div>
          </div>
          <div className="col-sm-6">
            <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>First Name</label>
            <input className="form-control form-control-sm" value={firstName} readOnly={!canEditAccount} onChange={(e) => setFirstName(e.target.value)} />
          </div>
          <div className="col-sm-6">
            <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Last Name</label>
            <input className="form-control form-control-sm" value={lastName} readOnly={!canEditAccount} onChange={(e) => setLastName(e.target.value)} />
          </div>
          <div className="col-sm-6">
            <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Phone Number</label>
            <input className="form-control form-control-sm" maxLength={10} value={phone} readOnly={!canEditAccount} onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))} />
          </div>
          {canEditAccount && <div className="col-sm-6">
            <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Reset Password</label>
            <div className="input-group input-group-sm">
              <input type={showPassword ? 'text' : 'password'} className="form-control" minLength={8} placeholder="Leave blank to keep current" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" className="btn btn-outline-secondary" onClick={() => setShowPassword(!showPassword)}>
                <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
              </button>
            </div>
          </div>}
          <div className="col-12 d-flex gap-2">
            {canEditAccount && <Button onClick={save} loading={saving} className="btn-success px-3" style={{ fontSize: 12 }}>Save Account Changes</Button>}
            {access.can('vendorList', 'deactivate') && <button className="btn btn-outline-danger btn-sm" onClick={toggleActive} disabled={user.isActive === false}>
              <i className="fas fa-user-minus me-1"></i>Deactivate
            </button>}
          </div>
        </>
      )}
    </Section>
  );
}

const BUSINESS_TYPE_FIELDS = [
  { key: 'vendorTypeProduct', bodyKey: 'product', label: 'Product' },
  { key: 'vendorTypeService', bodyKey: 'service', label: 'Service' },
  { key: 'vendorTypeSubcontracting', bodyKey: 'subcontracting', label: 'Subcontracting' },
  { key: 'vendorTypeSchedulingAgreement', bodyKey: 'schedulingAgreement', label: 'Scheduling Agreement' },
];

function VendorFullProfile({ detail, vendor, companyLabel, companies, onCompanyBusinessTypesSaved }) {
  const access = useAccess();
  const reg = detail.registration || {};
  const currentProfile = detail.currentProfile;
  const documents = detail.documents || [];
  const attachments = detail.attachments || [];
  const dynamicAnswers = detail.dynamicAnswers || [];
  const documentTypeSelections = detail.documentTypeSelections || [];
  const companyBusinessTypes = detail.companyBusinessTypes || [];
  const [viewerDoc, setViewerDoc] = useState(null);
  const [savingCompanyType, setSavingCompanyType] = useState(null);
  const [newCompanyCode, setNewCompanyCode] = useState('');

  const hasSecondContact = reg.contact2Name || reg.contact2Email || reg.contact2Phone;

  const answerText = (a) => {
    if (a.selectedLabels && a.selectedLabels.length) return a.selectedLabels.join(', ');
    return a.textValue || '—';
  };

  // Which companies this vendor is actually scoped to. Originally just the companies with a
  // document-type pick (same source AdminWorkflows.jsx's picker uses) — extended to also include
  // any company that already has a business-type row of its own, since "Add company" below can
  // create one with no document-type pick behind it at all.
  const vendorCompanyCodes = [...new Set([
    ...documentTypeSelections.map((s) => s.companyCode),
    ...companyBusinessTypes.map((c) => c.companyCode),
  ])];

  // Companies the admin can still add — every company in the master list this vendor doesn't
  // already have a row for.
  const addableCompanies = Object.entries(companies || {})
    .filter(([code]) => !vendorCompanyCodes.includes(code))
    .sort((a, b) => a[1].localeCompare(b[1]));

  const toggleCompanyBusinessType = (companyCode, field, checked) => {
    setSavingCompanyType(`${companyCode}:${field.key}`);
    const current = companyBusinessTypes.find((c) => c.companyCode === companyCode) || {};
    const nextValues = { companyCode };
    BUSINESS_TYPE_FIELDS.forEach((f) => { nextValues[f.bodyKey] = f.key === field.key ? checked : !!current[f.bodyKey]; });
    const token = localStorage.getItem('auth_token');
    axios.patch(`/api/supplier-registration/${reg.id}/company-business-types`, nextValues, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(() => onCompanyBusinessTypesSaved?.(companyCode, { [field.bodyKey]: checked }))
      .catch((err) => alert('Failed to save: ' + (err.response?.data?.statusMsg || err.message)))
      .finally(() => setSavingCompanyType(null));
  };

  // Adds a company with every business type off — the admin then ticks the ones that apply using
  // the checkboxes that appear once it's added. Without this, a vendor could only ever act on the
  // company code(s) they happened to get document-type picks for at approval time; there was no
  // way to bring a brand-new company (e.g. a second legal entity like Ankit Aerospace) onto a
  // vendor's account at all.
  const addCompany = () => {
    if (!newCompanyCode) return;
    const companyCode = newCompanyCode;
    setSavingCompanyType(`${companyCode}:add`);
    const nextValues = { companyCode };
    BUSINESS_TYPE_FIELDS.forEach((f) => { nextValues[f.bodyKey] = false; });
    const token = localStorage.getItem('auth_token');
    axios.patch(`/api/supplier-registration/${reg.id}/company-business-types`, nextValues, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(() => {
        onCompanyBusinessTypesSaved?.(companyCode, Object.fromEntries(BUSINESS_TYPE_FIELDS.map((f) => [f.bodyKey, false])));
        setNewCompanyCode('');
      })
      .catch((err) => alert('Failed to add company: ' + (err.response?.data?.statusMsg || err.message)))
      .finally(() => setSavingCompanyType(null));
  };

  return (
    <>
      <VendorAccountSection vendor={vendor} />

      <Section title="Company">
        <div className="col-12">
          <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Company Legal Name</label>
          <div className="fw-bold fs-5 text-dark">{reg.vendorName || '—'}</div>
        </div>
        <Field label="Address" value={currentProfile?.address || reg.address} />
        <Field label="Company Type" value={reg.companyType} />
        <div className="col-12">
          <label className="text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>Vendor Type</label>
          {vendorCompanyCodes.length > 0 ? (
            <div className="d-flex flex-column gap-2 mt-1">
              {vendorCompanyCodes.map((companyCode) => {
                const current = companyBusinessTypes.find((c) => c.companyCode === companyCode) || {};
                return (
                  <div key={companyCode} className="border rounded p-2 bg-light bg-opacity-50">
                    <div className="fw-bold text-dark" style={{ fontSize: '12px' }}>{companyLabel ? companyLabel(companyCode) : companyCode}</div>
                    <div className="d-flex flex-wrap gap-3 mt-1">
                      {BUSINESS_TYPE_FIELDS.map((f) => (
                        <div className="form-check" key={f.key}>
                          <input
                            className="form-check-input"
                            type="checkbox"
                            id={`vt-${companyCode}-${f.key}`}
                            checked={!!current[f.bodyKey]}
                            disabled={savingCompanyType === `${companyCode}:${f.key}` || !access.can('vendorList', 'types')}
                            onChange={(e) => toggleCompanyBusinessType(companyCode, f, e.target.checked)}
                          />
                          <label className="form-check-label" htmlFor={`vt-${companyCode}-${f.key}`}>{f.label}</label>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-muted fst-italic" style={{ fontSize: '12px' }}>
              No company added yet — add one below.
            </div>
          )}
          {access.can('vendorList', 'types') && (
            <div className="d-flex align-items-center gap-2 mt-2">
              <select
                className="form-select form-select-sm"
                style={{ maxWidth: '260px' }}
                value={newCompanyCode}
                onChange={(e) => setNewCompanyCode(e.target.value)}
                disabled={savingCompanyType === `${newCompanyCode}:add`}
              >
                <option value="">Add a company…</option>
                {addableCompanies.map(([code, name]) => (
                  <option key={code} value={code}>{name} ({code})</option>
                ))}
              </select>
              <button
                type="button"
                className="btn btn-sm btn-outline-primary"
                disabled={!newCompanyCode || savingCompanyType === `${newCompanyCode}:add`}
                onClick={addCompany}
              >
                {savingCompanyType === `${newCompanyCode}:add` ? 'Adding…' : 'Add'}
              </button>
            </div>
          )}
        </div>
        <Field label="Business Type(s)" value={reg.businessTypes} />
        <Field label="Business Scope" value={reg.businessScope} />
        <Field label="Status" value={reg.status} />
        <Field label="Vendor Code" value={reg.vendorCode} mono />
      </Section>

      <Section title="Primary Contact">
        <Field label="Name" value={reg.contact1Name} />
        <Field label="Designation" value={reg.contact1Role} />
        <Field label="Email" value={<Masked entity="supplier_registration" id={reg.id} field="contact1Email" value={reg.contact1Email} />} />
        <Field label="Phone" value={<Masked entity="supplier_registration" id={reg.id} field="contact1Phone" value={reg.contact1Phone} />} />
      </Section>

      {hasSecondContact && (
        <Section title="Secondary Contact">
          <Field label="Name" value={reg.contact2Name} />
          <Field label="Designation" value={reg.contact2Role} />
          <Field label="Email" value={<Masked entity="supplier_registration" id={reg.id} field="contact2Email" value={reg.contact2Email} />} />
          <Field label="Phone" value={<Masked entity="supplier_registration" id={reg.id} field="contact2Phone" value={reg.contact2Phone} />} />
        </Section>
      )}

      <Section title="Registration Numbers">
        <Field label="GSTIN" value={reg.gstNumber} mono />
        <Field label="PAN" value={<Masked entity="supplier_registration" id={reg.id} field="panNumber" value={reg.panNumber} mono />} />
        <Field label="CIN / LLPIN" value={reg.cinNumber} mono />
        <Field label="Udyam / MSME Number" value={reg.msmeNumber} mono />
      </Section>

      <Section title="Certifications">
        <Field label="ISO 9001 — Certificate No." value={reg.isoCertificateNo} mono />
        <Field label="ISO 9001 — Certifying Body" value={reg.isoCertifyingBody} />
        <Field label="ISO 9001 — Valid To" value={reg.isoExpiry} />
        <Field label="ISO 14001 — Certificate No." value={reg.iso14001CertificateNo} mono />
        <Field label="ISO 14001 — Certifying Body" value={reg.iso14001CertifyingBody} />
        <Field label="ISO 14001 — Valid To" value={reg.iso14001Expiry} />
        <Field label="ISO 45001 — Certificate No." value={reg.iso45001CertificateNo} mono />
        <Field label="ISO 45001 — Certifying Body" value={reg.iso45001CertifyingBody} />
        <Field label="ISO 45001 — Valid To" value={reg.iso45001Expiry} />
        <Field label="ISO 27001 — Certificate No." value={reg.iso27001CertificateNo} mono />
        <Field label="ISO 27001 — Certifying Body" value={reg.iso27001CertifyingBody} />
        <Field label="ISO 27001 — Valid To" value={reg.iso27001Expiry} />
        <Field label="AS9100D — Certificate No." value={reg.as9100dCertificateNo} mono />
        <Field label="AS9100D — Certifying Body" value={reg.as9100dCertifyingBody} />
        <Field label="AS9100D — Valid To" value={reg.as9100dExpiry} />
        <Field label="NADCAP — Certificate No." value={reg.nadcapCertificateNo} mono />
        <Field label="NADCAP — Expiration Date" value={reg.nadcapExpiry} />
      </Section>

      <Section title="Bank Details">
        <Field label="Beneficiary Name" value={reg.beneficiaryName} />
        <Field label="Account Number" value={<Masked entity="supplier_registration" id={reg.id} field="accountNumber" value={reg.accountNumber} mono />} />
        <Field label="IFSC Code" value={reg.ifscCode} mono />
        <Field label="Bank Name" value={reg.bankName} />
      </Section>

      <Section title="Business Details">
        <Field label="Telephone" value={reg.telephone} />
        <Field label="Fax" value={reg.fax} />
        <Field label="Weekly Off Day" value={reg.weeklyOff} />
        <Field label="Annual Turnover" value={reg.annualTurnover} />
        <Field label="Turnover Year" value={reg.turnoverYear} />
        <Field label="Regulatory Acts" value={reg.regulatoryActs} />
      </Section>

      <Section title="Manpower & Capacity">
        <Field label="Office Staff" value={reg.manpowerOffice} />
        <Field label="Supervisors" value={reg.manpowerSupervisor} />
        <Field label="Workmen" value={reg.manpowerWorkmen} />
        <Field label="Shifts / Day" value={reg.shiftsPerDay} />
        <Field label="Spare Capacity" value={reg.spareCapacity} />
        <Field label="Floor Space" value={reg.floorSpace} />
        <Field label="Equipment / Facilities" value={reg.equipmentFacilities} />
      </Section>

      {documents.length > 0 && (
        <Section title="Documents on File">
          <div className="col-12">
            <table className="table table-sm">
              <thead><tr><th>Document</th><th>File</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {documents.map((d) => (
                  <tr key={d.id}>
                    <td className="small">{d.docName}</td>
                    <td className="small">{d.fileName || '—'}</td>
                    <td className="small text-capitalize">{d.verifyStatus || 'read'}</td>
                    <td className="text-end">
                      {d.previewUrl && (
                        <button type="button" className="btn btn-light btn-sm border text-success fw-bold" style={{ fontSize: '11px' }}
                          onClick={() => setViewerDoc(d)}>
                          View
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {attachments.length > 0 && (
        <Section title="Additional Attachments">
          <div className="col-12 d-flex flex-column gap-2">
            {attachments.map((a) => (
              <div key={a.id} className="d-flex justify-content-between align-items-center">
                <span className="small">{a.fileName}</span>
                {a.previewUrl && (
                  <button type="button" className="btn btn-light btn-sm border text-success fw-bold" style={{ fontSize: '11px' }}
                    onClick={() => setViewerDoc(a)}>
                    View
                  </button>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      <SecureDocumentViewer
        show={!!viewerDoc}
        fetchUrl={viewerDoc?.previewUrl}
        title={viewerDoc?.docName || viewerDoc?.fileName}
        onClose={() => setViewerDoc(null)}
      />

      {dynamicAnswers.length > 0 && (
        <Section title="Additional Questions">
          <div className="col-12">
            {dynamicAnswers.map((a) => (
              <div key={a.questionId} className="mb-2">
                <label className="text-muted text-uppercase fw-bold d-block" style={{ fontSize: '10px' }}>{a.prompt}</label>
                {a.questionType === 'table' ? (
                  <AnswerTable answer={a} />
                ) : a.previewUrl ? (
                  <div className="d-flex align-items-center gap-2">
                    <span className="small fw-semibold">{answerText(a)}</span>
                    <button type="button" className="btn btn-light btn-sm border text-success fw-bold" style={{ fontSize: '11px' }}
                      onClick={() => setViewerDoc({ previewUrl: a.previewUrl, docName: a.prompt })}>
                      View
                    </button>
                  </div>
                ) : (
                  <div className="small fw-semibold">{answerText(a)}</div>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}

export default AdminVendors;
