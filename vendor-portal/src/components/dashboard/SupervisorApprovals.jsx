import React, { useState, useEffect, useMemo, useRef } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import Button from '../common/Button';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

export default function SupervisorApprovals({ onBack }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);

  // Filters & Search
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const dateFilter = useDateRangeFilter();

  // Selected Detail Modal / Panel
  const [selectedGateEntryId, setSelectedGateEntryId] = useState(null);
  const [detailData, setDetailData] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Decision Modal States
  const [actionModal, setActionModal] = useState(null); // 'approve' | 'reject' | 'cancel' | null
  const [decisionRemarks, setDecisionRemarks] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [modalError, setModalError] = useState('');

  // Fetch approval requests
  const fetchRequests = async () => {
    setLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('auth_token');
      const params = {};
      if (statusFilter && statusFilter !== 'ALL') params.status = statusFilter;

      const res = await axios.get('/api/employee/gate-entry/supervisor/approvals', {
        headers: { Authorization: `Bearer ${token}` },
        params
      });

      if (res.data?.status === 'success') {
        setRequests(res.data?.data?.requests || []);
      } else {
        setError(res.data?.statusMsg || 'Failed to load approval requests.');
      }
    } catch (err) {
      console.error(err);
      setError('Could not connect to server to fetch approval requests.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchRequests();
  }, [statusFilter]);

  // Fetch specific request details
  const openDetail = async (gateEntryId) => {
    setSelectedGateEntryId(gateEntryId);
    setLoadingDetail(true);
    setDetailData(null);
    setModalError('');
    try {
      const token = localStorage.getItem('auth_token');
      const res = await axios.get(`/api/employee/gate-entry/supervisor/approvals/${gateEntryId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data?.status === 'success') {
        setDetailData(res.data?.data?.detail);
      } else {
        setModalError(res.data?.statusMsg || 'Failed to load details.');
      }
    } catch (err) {
      console.error(err);
      setModalError('Error loading consignment details from server.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const closeDetail = () => {
    setSelectedGateEntryId(null);
    setDetailData(null);
    setActionModal(null);
    setDecisionRemarks('');
    setModalError('');
  };

  // Filtered requests based on search and date filter
  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (requests || []).filter(item => {
      const matchSearch = !q ||
        (item.poNumber && item.poNumber.toLowerCase().includes(q)) ||
        (item.asnNumber && item.asnNumber.toLowerCase().includes(q)) ||
        (item.vehicleNumber && item.vehicleNumber.toLowerCase().includes(q)) ||
        (item.supplier && item.supplier.toLowerCase().includes(q)) ||
        (item.gateEntryNumber && item.gateEntryNumber.toLowerCase().includes(q)) ||
        (item.requestedBy && item.requestedBy.toLowerCase().includes(q));

      const matchDate = dateFilter.isWithinRange(item.gateEntryDate);
      return matchSearch && matchDate;
    });
  }, [requests, search, dateFilter.isWithinRange]);

  // Handle Approve / Reject / Cancel Submission
  const handleDecisionSubmit = async () => {
    if (!actionModal || !selectedGateEntryId) return;

    if ((actionModal === 'reject' || actionModal === 'cancel') && (!decisionRemarks || decisionRemarks.trim().length < 3)) {
      setModalError(`Please provide mandatory remarks/reason (minimum 3 characters) to ${actionModal}.`);
      return;
    }

    setSubmittingDecision(true);
    setModalError('');
    try {
      const token = localStorage.getItem('auth_token');
      const endpoint = `/api/employee/gate-entry/supervisor/approvals/${selectedGateEntryId}/${actionModal}`;
      const payload = {
        remarks: decisionRemarks.trim(),
        reason: decisionRemarks.trim()
      };

      const res = await axios.post(endpoint, payload, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.data?.status === 'success') {
        const actionLabel = actionModal === 'approve' ? 'Approved' : (actionModal === 'reject' ? 'Rejected' : 'Cancelled');
        setNotice({
          type: actionModal === 'approve' ? 'success' : 'warning',
          text: `Gate Entry ${actionLabel} successfully. ${res.data?.statusMsg || ''}`
        });
        closeDetail();
        fetchRequests();
      } else {
        setModalError(res.data?.statusMsg || `Failed to ${actionModal} request.`);
      }
    } catch (err) {
      console.error(err);
      setModalError(err.response?.data?.statusMsg || `Error while submitting ${actionModal} decision.`);
    } finally {
      setSubmittingDecision(false);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'PENDING_SUPERVISOR_APPROVAL':
        return <span className="badge bg-warning text-dark px-2 py-1"><i className="fas fa-hourglass-half me-1"></i>Pending Review</span>;
      case 'APPROVED':
        return <span className="badge bg-success px-2 py-1"><i className="fas fa-check-circle me-1"></i>Approved</span>;
      case 'REJECTED':
        return <span className="badge bg-danger px-2 py-1"><i className="fas fa-times-circle me-1"></i>Rejected & Archived</span>;
      case 'CANCELLED':
        return <span className="badge bg-secondary px-2 py-1"><i className="fas fa-ban me-1"></i>Cancelled</span>;
      default:
        return <span className="badge bg-light text-dark px-2 py-1">{status || 'Unknown'}</span>;
    }
  };

  return (
    <div className="container-fluid py-3 px-4 fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Supervisor Approvals"
        subtitle="Review and decide on gate entries held by security or system due to count discrepancies or mandatory checks."
      />

      {notice && (
        <div className={`alert alert-${notice.type} alert-dismissible fade show shadow-sm py-2 px-3 small`} role="alert">
          <i className={`fas fa-${notice.type === 'success' ? 'check-circle' : 'exclamation-circle'} me-2`}></i>
          {notice.text}
          <button type="button" className="btn-close py-2" onClick={() => setNotice(null)}></button>
        </div>
      )}

      {error && (
        <div className="alert alert-danger py-2 px-3 small shadow-sm mb-3">
          <i className="fas fa-exclamation-triangle me-2"></i>{error}
        </div>
      )}

      {/* KPI Summary Cards */}
      <div className="row g-3 mb-4">
        <div className="col-12 col-sm-6 col-md-3">
          <div className="card border-0 shadow-sm rounded-3 p-3" style={{ borderLeft: '4px solid #f59e0b' }}>
            <span className="text-muted small fw-bold text-uppercase">Pending Approval</span>
            <div className="d-flex justify-content-between align-items-center mt-2">
              <span className="fs-3 fw-bold text-warning">
                {requests.filter(r => r.status === 'PENDING_SUPERVISOR_APPROVAL').length}
              </span>
              <div className="bg-warning-subtle text-warning p-2 rounded-circle">
                <i className="fas fa-hourglass-half fs-5"></i>
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-md-3">
          <div className="card border-0 shadow-sm rounded-3 p-3" style={{ borderLeft: '4px solid #10b981' }}>
            <span className="text-muted small fw-bold text-uppercase">Approved Consignments</span>
            <div className="d-flex justify-content-between align-items-center mt-2">
              <span className="fs-3 fw-bold text-success">
                {requests.filter(r => r.status === 'APPROVED').length}
              </span>
              <div className="bg-success-subtle text-success p-2 rounded-circle">
                <i className="fas fa-check-circle fs-5"></i>
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-md-3">
          <div className="card border-0 shadow-sm rounded-3 p-3" style={{ borderLeft: '4px solid #ef4444' }}>
            <span className="text-muted small fw-bold text-uppercase">Rejected & Archived</span>
            <div className="d-flex justify-content-between align-items-center mt-2">
              <span className="fs-3 fw-bold text-danger">
                {requests.filter(r => r.status === 'REJECTED').length}
              </span>
              <div className="bg-danger-subtle text-danger p-2 rounded-circle">
                <i className="fas fa-times-circle fs-5"></i>
              </div>
            </div>
          </div>
        </div>

        <div className="col-12 col-sm-6 col-md-3">
          <div className="card border-0 shadow-sm rounded-3 p-3" style={{ borderLeft: '4px solid #6b7280' }}>
            <span className="text-muted small fw-bold text-uppercase">Total Requests</span>
            <div className="d-flex justify-content-between align-items-center mt-2">
              <span className="fs-3 fw-bold text-secondary">
                {requests.length}
              </span>
              <div className="bg-secondary-subtle text-secondary p-2 rounded-circle">
                <i className="fas fa-clipboard-list fs-5"></i>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card border-0 shadow-sm rounded-3 mb-4">
        <div className="card-body p-3">
          <div className="row g-2 align-items-center">
            <div className="col-12 col-md-4">
              <div className="input-group input-group-sm">
                <span className="input-group-text bg-white border-end-0">
                  <i className="fas fa-search text-muted"></i>
                </span>
                <input
                  type="search"
                  className="form-control border-start-0"
                  placeholder="Search PO, ASN, Vehicle, Supplier..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div className="col-6 col-md-3">
              <select
                className="form-select form-select-sm"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="ALL">Status: All Requests</option>
                <option value="PENDING">Status: Pending Approval</option>
                <option value="APPROVED">Status: Approved</option>
                <option value="REJECTED">Status: Rejected</option>
                <option value="CANCELLED">Status: Cancelled</option>
              </select>
            </div>

            <div className="col-6 col-md-3">
              <DateRangeFilterControl {...dateFilter} />
            </div>

            <div className="col-12 col-md-2 text-end">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary w-100 d-flex align-items-center justify-content-center gap-2"
                onClick={fetchRequests}
                disabled={loading}
              >
                <i className={`fas fa-sync-alt ${loading ? 'fa-spin' : ''}`}></i>
                <span>Refresh</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Requests Table */}
      <div className="card border-0 shadow-sm rounded-3">
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
              <thead className="table-light">
                <tr className="text-muted small text-uppercase" style={{ letterSpacing: '0.5px' }}>
                  <th style={{ width: '90px' }}>Request ID</th>
                  <th>Gate Entry #</th>
                  <th>ASN Number</th>
                  <th>PO Number</th>
                  <th>Supplier</th>
                  <th>Vehicle</th>
                  <th>Gate In Time</th>
                  <th className="text-center">Packages</th>
                  <th className="text-center">Materials</th>
                  <th>Requested By</th>
                  <th>Status</th>
                  <th className="text-end" style={{ minWidth: '120px' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="12" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-primary me-2" role="status"></div>
                      Loading approval requests...
                    </td>
                  </tr>
                ) : filteredRequests.length === 0 ? (
                  <tr>
                    <td colSpan="12" className="text-center py-5 text-muted">
                      <i className="fas fa-inbox fs-2 d-block mb-2 text-secondary opacity-50"></i>
                      No approval requests found matching your filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredRequests.map((req) => (
                    <tr key={req.gateEntryId}>
                      <td className="fw-bold font-monospace text-secondary">
                        #{req.requestId || req.gateEntryId}
                      </td>
                      <td className="font-monospace fw-semibold text-primary">
                        {req.gateEntryNumber || `GE-${req.gateEntryId}`}
                      </td>
                      <td className="font-monospace fw-bold text-dark">
                        {req.asnNumber}
                      </td>
                      <td className="font-monospace">
                        {req.poNumber || '—'}
                      </td>
                      <td>
                        <div className="fw-semibold text-dark text-truncate" style={{ maxWidth: '180px' }} title={req.supplier}>
                          {req.supplier || '—'}
                        </div>
                        {req.supplierCode && (
                          <div className="text-muted small" style={{ fontSize: '11px' }}>Code: {req.supplierCode}</div>
                        )}
                      </td>
                      <td className="font-monospace fw-bold text-dark">
                        {req.vehicleNumber || '—'}
                      </td>
                      <td className="text-muted small">
                        {req.gateEntryDate ? new Date(req.gateEntryDate).toLocaleString('en-IN', {
                          day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
                        }) : '—'}
                      </td>
                      <td className="text-center">
                        <span className={`badge ${req.declaredPackages !== req.countedPackages ? 'bg-danger-subtle text-danger' : 'bg-light text-dark'} border font-monospace px-2 py-1`}>
                          {req.packageCount || `${req.countedPackages || 0} / ${req.declaredPackages || 0}`}
                        </span>
                      </td>
                      <td className="text-center font-monospace">
                        {req.materialCount || 0}
                      </td>
                      <td className="text-muted small">
                        {req.requestedBy || 'Gate Operator'}
                      </td>
                      <td>
                        {getStatusBadge(req.status)}
                      </td>
                      <td className="text-end">
                        <button
                          type="button"
                          className="btn btn-sm btn-outline-primary fw-semibold px-2 py-1 shadow-sm"
                          onClick={() => openDetail(req.gateEntryId)}
                        >
                          <i className="fas fa-eye me-1"></i>View Details
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* DETAIL MODAL / DRAWER */}
      {selectedGateEntryId && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(3px)', zIndex: 1055 }}>
          <div className="modal-dialog modal-xl modal-dialog-scrollable">
            <div className="modal-content border-0 shadow-lg rounded-3">
              <div className="modal-header border-bottom py-3 px-4 bg-light">
                <div className="d-flex align-items-center gap-3">
                  <div className="bg-primary text-white p-2 rounded-circle d-flex align-items-center justify-content-center" style={{ width: '38px', height: '38px' }}>
                    <i className="fas fa-shield-alt fs-5"></i>
                  </div>
                  <div>
                    <h5 className="modal-title fw-bold text-dark mb-0">
                      Supervisor Review — Gate Entry {detailData?.gateEntryNumber || `GE-${selectedGateEntryId}`}
                    </h5>
                    <span className="text-muted small">
                      Consignment for ASN: <b className="text-dark font-monospace">{detailData?.asnNumber}</b> | PO: <b className="text-dark font-monospace">{detailData?.poDetails?.poNumber || '—'}</b>
                    </span>
                  </div>
                </div>
                <div className="d-flex align-items-center gap-2">
                  {detailData && getStatusBadge(detailData.status)}
                  <button type="button" className="btn-close ms-2" onClick={closeDetail}></button>
                </div>
              </div>

              <div className="modal-body p-4">
                {loadingDetail ? (
                  <div className="text-center py-5 text-muted">
                    <div className="spinner-border text-primary me-2" role="status"></div>
                    Loading complete consignment and verification details...
                  </div>
                ) : modalError ? (
                  <div className="alert alert-danger py-2 px-3 small">{modalError}</div>
                ) : detailData ? (
                  <div>
                    {/* Hold Reason Alert */}
                    {detailData.holdReason && (
                      <div className="alert alert-warning border-warning shadow-sm py-2 px-3 mb-4 rounded-3 d-flex align-items-start gap-2">
                        <i className="fas fa-exclamation-triangle text-warning fs-5 mt-1"></i>
                        <div>
                          <b className="d-block text-dark">Consignment Hold Reason:</b>
                          <span className="small text-muted">{detailData.holdReason}</span>
                        </div>
                      </div>
                    )}

                    {/* Section Grid: PO & ASN Summary */}
                    <div className="row g-3 mb-4">
                      {/* A. Purchase Order Details */}
                      <div className="col-12 col-md-6">
                        <div className="card h-100 border shadow-sm rounded-3">
                          <div className="card-header bg-white border-bottom py-2 px-3 fw-bold small text-uppercase text-secondary d-flex justify-content-between align-items-center">
                            <span><i className="fas fa-file-contract text-primary me-2"></i>A. Purchase Order Details</span>
                            <span className="badge bg-light text-dark border font-monospace">{detailData.poDetails?.poType || 'ZFNB'}</span>
                          </div>
                          <div className="card-body p-3" style={{ fontSize: '13px' }}>
                            <div className="row g-2">
                              <div className="col-6"><span className="text-muted">PO Number:</span> <div className="fw-bold font-monospace">{detailData.poDetails?.poNumber || '—'}</div></div>
                              <div className="col-6"><span className="text-muted">PO Date:</span> <div className="fw-semibold">{detailData.poDetails?.poDate || '—'}</div></div>
                              <div className="col-6"><span className="text-muted">Supplier Name:</span> <div className="fw-semibold text-truncate">{detailData.poDetails?.supplierName || '—'}</div></div>
                              <div className="col-6"><span className="text-muted">Supplier Code:</span> <div className="fw-semibold font-monospace">{detailData.poDetails?.supplierCode || '—'}</div></div>
                              <div className="col-6"><span className="text-muted">Plant:</span> <div className="fw-semibold">{detailData.poDetails?.plant || '2100'}</div></div>
                              <div className="col-6"><span className="text-muted">Receiving Warehouse:</span> <div className="fw-semibold">{detailData.poDetails?.warehouse || '304'}</div></div>
                              {detailData.poDetails?.grandTotal != null && (
                                <div className="col-12 border-top pt-2 mt-2">
                                  <span className="text-muted">PO Total Value:</span> <span className="fw-bold text-success ms-1">{detailData.poDetails.currency || '₹'} {detailData.poDetails.grandTotal?.toLocaleString('en-IN')}</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* C. Vehicle and Gate Entry Details */}
                      <div className="col-12 col-md-6">
                        <div className="card h-100 border shadow-sm rounded-3">
                          <div className="card-header bg-white border-bottom py-2 px-3 fw-bold small text-uppercase text-secondary">
                            <i className="fas fa-truck text-primary me-2"></i>C. Vehicle & Gate Verification Details
                          </div>
                          <div className="card-body p-3" style={{ fontSize: '13px' }}>
                            <div className="row g-2">
                              <div className="col-6"><span className="text-muted">Vehicle Number:</span> <div className="fw-bold font-monospace text-dark">{detailData.vehicleGateDetails?.vehicleNumber || '—'}</div></div>
                              <div className="col-6"><span className="text-muted">Transporter:</span> <div className="fw-semibold">{detailData.vehicleGateDetails?.transporter || 'Direct Road'}</div></div>
                              <div className="col-6"><span className="text-muted">LR / GR Number:</span> <div className="fw-semibold font-monospace">{detailData.vehicleGateDetails?.lrNumber || '—'}</div></div>
                              <div className="col-6"><span className="text-muted">Gate In Time:</span> <div className="fw-semibold">{detailData.vehicleGateDetails?.inTime ? new Date(detailData.vehicleGateDetails.inTime).toLocaleString('en-IN') : '—'}</div></div>
                              <div className="col-6">
                                <span className="text-muted">Packages Count:</span>
                                <div className="fw-bold">
                                  Counted: <span className="text-primary font-monospace">{detailData.vehicleGateDetails?.countedPackages ?? '0'}</span> vs Declared: <span className="text-secondary font-monospace">{detailData.vehicleGateDetails?.declaredPackages ?? '0'}</span>
                                </div>
                              </div>
                              <div className="col-6"><span className="text-muted">Package Remark:</span> <div className="text-muted small">{detailData.vehicleGateDetails?.packageRemark || 'No package remarks'}</div></div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* B. ASN Details & Material Line Items */}
                    <div className="card border shadow-sm rounded-3 mb-4">
                      <div className="card-header bg-white border-bottom py-2 px-3 fw-bold small text-uppercase text-secondary d-flex justify-content-between align-items-center">
                        <span><i className="fas fa-boxes text-primary me-2"></i>B. ASN & Material Verification Details</span>
                        <span className="small text-muted font-monospace">{detailData.asnDetails?.lines?.length || 0} Material Lines</span>
                      </div>
                      <div className="card-body p-0">
                        <div className="table-responsive">
                          <table className="table table-sm table-striped align-middle mb-0" style={{ fontSize: '12px' }}>
                            <thead className="table-light">
                              <tr className="text-muted small text-uppercase">
                                <th style={{ width: '60px' }}>Line</th>
                                <th>Material Code</th>
                                <th>Description</th>
                                <th>Batch No</th>
                                <th className="text-end">Ordered Qty</th>
                                <th className="text-end">Shipped Qty</th>
                                <th>UOM</th>
                                <th>Plant / SLoc</th>
                              </tr>
                            </thead>
                            <tbody>
                              {detailData.asnDetails?.lines && detailData.asnDetails.lines.length > 0 ? (
                                detailData.asnDetails.lines.map((ln, idx) => (
                                  <tr key={idx}>
                                    <td className="text-muted font-monospace">{ln.lineNo || idx + 1}</td>
                                    <td className="font-monospace fw-bold text-dark">{ln.materialCode}</td>
                                    <td>
                                      <div className="text-truncate" style={{ maxWidth: '280px' }} title={ln.description}>
                                        {ln.description || '—'}
                                      </div>
                                    </td>
                                    <td className="font-monospace fw-bold text-primary">
                                      {ln.batchNo || '—'}
                                    </td>
                                    <td className="text-end font-monospace">{ln.orderedQty ?? '—'}</td>
                                    <td className="text-end font-monospace fw-bold text-success">{ln.shippedQty ?? '—'}</td>
                                    <td className="font-monospace">{ln.uom || 'EA'}</td>
                                    <td className="text-muted">{ln.plant || '2100'} / {ln.sloc || ln.warehouse || 'RM01'}</td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td colSpan="8" className="text-center py-3 text-muted">No material line items recorded.</td>
                                </tr>
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    </div>

                    {/* D. Supporting Documents */}
                    <div className="card border shadow-sm rounded-3 mb-4">
                      <div className="card-header bg-white border-bottom py-2 px-3 fw-bold small text-uppercase text-secondary">
                        <i className="fas fa-file-invoice text-primary me-2"></i>D. Supporting Consignment Documents
                      </div>
                      <div className="card-body p-3">
                        <div className="d-flex flex-wrap gap-2">
                          {detailData.supportingDocuments?.taxInvoiceUrl ? (
                            <a
                              href={detailData.supportingDocuments.taxInvoiceUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-outline-danger d-flex align-items-center gap-2 px-3 py-2 rounded-3 shadow-sm"
                            >
                              <i className="fas fa-file-pdf fs-5"></i>
                              <div>
                                <b className="d-block" style={{ fontSize: '12px' }}>Tax Invoice</b>
                                <span className="small text-muted" style={{ fontSize: '11px' }}>Click to view document</span>
                              </div>
                            </a>
                          ) : (
                            <div className="badge bg-light text-muted border p-2">Tax Invoice: Not Uploaded</div>
                          )}

                          {detailData.supportingDocuments?.ewayBillUrl && (
                            <a
                              href={detailData.supportingDocuments.ewayBillUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-outline-primary d-flex align-items-center gap-2 px-3 py-2 rounded-3 shadow-sm"
                            >
                              <i className="fas fa-receipt fs-5"></i>
                              <div>
                                <b className="d-block" style={{ fontSize: '12px' }}>e-Way Bill</b>
                                <span className="small text-muted" style={{ fontSize: '11px' }}>Click to view document</span>
                              </div>
                            </a>
                          )}

                          {detailData.supportingDocuments?.packingListUrl && (
                            <a
                              href={detailData.supportingDocuments.packingListUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-outline-secondary d-flex align-items-center gap-2 px-3 py-2 rounded-3 shadow-sm"
                            >
                              <i className="fas fa-boxes fs-5"></i>
                              <div>
                                <b className="d-block" style={{ fontSize: '12px' }}>Packing List</b>
                                <span className="small text-muted" style={{ fontSize: '11px' }}>Click to view document</span>
                              </div>
                            </a>
                          )}

                          {detailData.supportingDocuments?.pdirUrl && (
                            <a
                              href={detailData.supportingDocuments.pdirUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="btn btn-sm btn-outline-info d-flex align-items-center gap-2 px-3 py-2 rounded-3 shadow-sm"
                            >
                              <i className="fas fa-certificate fs-5"></i>
                              <div>
                                <b className="d-block" style={{ fontSize: '12px' }}>PDIR / Test Cert</b>
                                <span className="small text-muted" style={{ fontSize: '11px' }}>Inspection report</span>
                              </div>
                            </a>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Audit Trail / History */}
                    {detailData.auditTrail && detailData.auditTrail.length > 0 && (
                      <div className="card border shadow-sm rounded-3 mb-2">
                        <div className="card-header bg-white border-bottom py-2 px-3 fw-bold small text-uppercase text-secondary">
                          <i className="fas fa-history text-secondary me-2"></i>Workflow Audit Trail & Decision History
                        </div>
                        <div className="card-body p-3">
                          <div className="list-group list-group-flush">
                            {detailData.auditTrail.map((at, i) => (
                              <div key={i} className="list-group-item px-0 py-2 border-0 border-bottom d-flex justify-content-between align-items-center">
                                <div>
                                  <div className="d-flex align-items-center gap-2">
                                    <span className={`badge ${at.decision === 'APPROVED' ? 'bg-success' : (at.decision === 'REJECTED' ? 'bg-danger' : 'bg-warning text-dark')}`}>
                                      {at.decision}
                                    </span>
                                    <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
                                      {at.remarks || 'No remarks recorded'}
                                    </span>
                                  </div>
                                  <div className="text-muted small mt-1" style={{ fontSize: '11px' }}>
                                    Acted by: <b>{at.supervisorId || at.requestedBy || 'User'}</b>
                                  </div>
                                </div>
                                <div className="text-muted small font-monospace" style={{ fontSize: '11px' }}>
                                  {at.decisionAt ? new Date(at.decisionAt).toLocaleString('en-IN') : (at.requestedAt ? new Date(at.requestedAt).toLocaleString('en-IN') : '—')}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}
              </div>

              {/* ACTION FOOTER */}
              <div className="modal-footer border-top py-3 px-4 bg-light d-flex justify-content-between align-items-center">
                <button type="button" className="btn btn-outline-secondary btn-sm px-3" onClick={closeDetail}>
                  Close Window
                </button>

                {detailData && (detailData.status === 'PENDING_SUPERVISOR_APPROVAL' || detailData.status === 'HOLD') && (
                  <div className="d-flex gap-2">
                    <button
                      type="button"
                      className="btn btn-outline-danger btn-sm px-3 fw-bold"
                      onClick={() => {
                        setActionModal('reject');
                        setDecisionRemarks('');
                        setModalError('');
                      }}
                    >
                      <i className="fas fa-times me-1"></i> Reject Consignment
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm px-3 fw-bold"
                      onClick={() => {
                        setActionModal('cancel');
                        setDecisionRemarks('');
                        setModalError('');
                      }}
                    >
                      <i className="fas fa-ban me-1"></i> Cancel Request
                    </button>
                    <button
                      type="button"
                      className="btn btn-success btn-sm px-4 fw-bold shadow-sm"
                      onClick={() => {
                        setActionModal('approve');
                        setDecisionRemarks('Approved by supervisor after inspection');
                        setModalError('');
                      }}
                    >
                      <i className="fas fa-check me-1"></i> Approve & Unlock Inward
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION / REMARKS DIALOG */}
      {actionModal && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(15, 23, 42, 0.75)', zIndex: 1060 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-3">
              <div className={`modal-header border-bottom py-3 px-4 ${actionModal === 'approve' ? 'bg-success text-white' : (actionModal === 'reject' ? 'bg-danger text-white' : 'bg-secondary text-white')}`}>
                <h6 className="modal-title fw-bold mb-0">
                  <i className={`fas fa-${actionModal === 'approve' ? 'check-circle' : (actionModal === 'reject' ? 'exclamation-circle' : 'ban')} me-2`}></i>
                  {actionModal === 'approve' ? 'Confirm Supervisor Approval' : (actionModal === 'reject' ? 'Confirm Consignment Rejection' : 'Cancel Approval Request')}
                </h6>
                <button type="button" className="btn-close btn-close-white" onClick={() => setActionModal(null)}></button>
              </div>

              <div className="modal-body p-4">
                {modalError && (
                  <div className="alert alert-danger py-2 px-3 small mb-3">{modalError}</div>
                )}

                {actionModal === 'approve' && (
                  <p className="text-muted small mb-3">
                    Approving this consignment will generate the official Gate Pass, update ASN status to <b>APPROVED</b>, and immediately unlock the goods for <b>Material Inward</b> verification in stores.
                  </p>
                )}

                {actionModal === 'reject' && (
                  <div className="alert alert-danger py-2 px-3 small mb-3">
                    <i className="fas fa-exclamation-triangle me-1"></i>
                    <b>Important Business Rule:</b> Rejecting will mark the ASN as <b>ARCHIVED</b> (retaining full audit records) and immediately release the PO quantity balance so the vendor can issue a new ASN.
                  </div>
                )}

                {actionModal === 'cancel' && (
                  <p className="text-muted small mb-3">
                    Cancelling this approval request will mark the workflow as <b>CANCELLED</b>, archive the associated ASN, and release the PO quantity.
                  </p>
                )}

                <label className="form-label fw-bold small text-dark">
                  {actionModal === 'approve' ? 'Approval Remarks (Optional):' : 'Reason / Remarks (Mandatory):'}
                  {(actionModal === 'reject' || actionModal === 'cancel') && <span className="text-danger ms-1">*</span>}
                </label>
                <textarea
                  className="form-control"
                  rows="3"
                  placeholder={actionModal === 'approve' ? 'Enter supervisor verification comments...' : 'Specify the reason for rejection or count discrepancy...'}
                  value={decisionRemarks}
                  onChange={(e) => setDecisionRemarks(e.target.value)}
                  autoFocus
                ></textarea>
              </div>

              <div className="modal-footer border-top py-2 px-4 bg-light">
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm"
                  onClick={() => setActionModal(null)}
                  disabled={submittingDecision}
                >
                  Back
                </button>
                <button
                  type="button"
                  className={`btn btn-sm px-3 fw-bold text-white ${actionModal === 'approve' ? 'btn-success' : (actionModal === 'reject' ? 'btn-danger' : 'btn-secondary')}`}
                  onClick={handleDecisionSubmit}
                  disabled={submittingDecision}
                >
                  {submittingDecision ? (
                    <>
                      <span className="spinner-border spinner-border-sm me-1" role="status"></span>
                      Processing...
                    </>
                  ) : (
                    actionModal === 'approve' ? 'Confirm Approval' : (actionModal === 'reject' ? 'Reject Consignment' : 'Cancel Request')
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

