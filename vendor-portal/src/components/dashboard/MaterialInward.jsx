import React, { useState, useEffect, useRef } from 'react';
import Button from '../common/Button';
import MaterialInwardVerification from './MaterialInwardVerification';
import { useAccess } from '../../access/useAccess';
import PageHeader from '../common/PageHeader';
import { formatAsnNumber } from '../../utils/formatters';

const MaterialInward = ({ onBack }) => {
  const access = useAccess();
  // Opening a row is what starts the verify-and-receive flow, so that's the action gated here.
  const canVerify = access.can('material-inward', 'verify');
  const [selectedGateEntryId, setSelectedGateEntryId] = useState(null);
  
  // Main list states
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('pending');
  const [showKpis, setShowKpis] = useState(false);
  
  const [workQueue, setWorkQueue] = useState([]);
  const [loading, setLoading] = useState(true);

  // Focus ref for main queue search
  const searchInputRef = useRef(null);

  useEffect(() => {
    if (!selectedGateEntryId) {
      const timer = setTimeout(() => {
        searchInputRef.current?.focus();
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [selectedGateEntryId]);

  const formatGateIn = (rawTime) => {
    if (!rawTime) return { date: '-', time: '' };
    try {
      const d = new Date(rawTime);
      if (isNaN(d.getTime())) {
        const parts = String(rawTime).split('T');
        return { date: parts[0] || rawTime, time: (parts[1] || '').split('.')[0] };
      }
      const dateStr = d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
      const timeStr = d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
      return { date: dateStr, time: timeStr };
    } catch (e) {
      const parts = String(rawTime).split('T');
      return { date: parts[0] || rawTime, time: (parts[1] || '').split('.')[0] };
    }
  };

  const fetchQueue = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/employee/material-inward/queue');
      if (response.ok) {
        const data = await response.json();
        const mappedQueue = data.map(item => ({
          gate_entry_id: item.gateEntryId,
          gate_entry_no: item.gateEntryNo,
          asn_no: formatAsnNumber(item.asnNo || item.asnNumber || item.asnId || ''),
          po_reference: item.poReference,
          vendor: item.vendorName,
          vehicle: item.vehicleNo,
          gate_in: item.gateInTime,
          status: item.status || 'PENDING',
          status_slug: item.status ? item.status.toLowerCase().replace(/\s+/g, '-') : 'pending',
          status_badge: (item.status && item.status.toLowerCase() === 'completed') ? 'success' : 'warning',
          boxes: item.noOfBoxes || 0
        }));

        mappedQueue.sort((a, b) => {
          const tA = new Date(a.gate_in || 0).getTime();
          const tB = new Date(b.gate_in || 0).getTime();
          if (!isNaN(tA) && !isNaN(tB) && tA !== tB) {
            return tB - tA;
          }
          return (b.gate_entry_id || 0) - (a.gate_entry_id || 0);
        });

        setWorkQueue(mappedQueue);
      } else {
        console.error("Failed to fetch queue data");
      }
    } catch (error) {
      console.error("Error fetching queue:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!selectedGateEntryId) {
      fetchQueue();
    }
  }, [selectedGateEntryId]);

  if (selectedGateEntryId) {
    return <MaterialInwardVerification gateEntryId={selectedGateEntryId} onBack={() => setSelectedGateEntryId(null)} />;
  }

  const filteredQueue = workQueue.filter((item) => {
    const matchesFilter = filter === 'all' || item.status_slug === filter;
    const searchLower = (search || '').toLowerCase();
    const matchesSearch =
      (item.gate_entry_no || '').toLowerCase().includes(searchLower) ||
      (item.asn_no || '').toLowerCase().includes(searchLower) ||
      (item.po_reference || '').toLowerCase().includes(searchLower) ||
      (item.vendor || '').toLowerCase().includes(searchLower);
    return matchesFilter && matchesSearch;
  });

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Material Inward Queue"
      />

      {/* Search & Filter Bar */}
      <div className="d-flex flex-column flex-md-row gap-3 mb-4">
        <div className="flex-grow-1 position-relative text-start">
          <span className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted">
            <i className="fas fa-search"></i>
          </span>
          <input
            ref={searchInputRef}
            type="text"
            className="form-control border-light-subtle bg-white shadow-sm ps-5"
            placeholder="Search Gate Entry, ASN, PO number, Vendor..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ borderRadius: '8px', padding: '10px 16px' }}
          />
        </div>
        
        <select
          className="form-select border-light-subtle shadow-sm fs-12"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          style={{ width: '200px', borderRadius: '8px', padding: '10px 16px' }}
        >
          <option value="all">Status: All</option>
          <option value="pending">Pending</option>
          <option value="in-progress">In Progress</option>
          <option value="on-hold">On Hold</option>
          <option value="completed">Completed</option>
        </select>

        <button
          className="btn btn-light text-secondary border shadow-sm d-flex align-items-center justify-content-center"
          style={{ borderRadius: '8px', padding: '10px 16px', minWidth: '48px', backgroundColor: showKpis ? '#f8f9fa' : '#ffffff' }}
          onClick={() => setShowKpis(!showKpis)}
          title={showKpis ? 'Hide Stats' : 'Show Stats'}
        >
          <i className={`fas fa-chart-bar fs-15 ${showKpis ? 'text-primary' : ''}`}></i>
        </button>
      </div>

      {/* Statistics Cards */}
      <div className="row g-3 mb-4 text-start" style={{ display: showKpis ? 'flex' : 'none' }}>
        <div className="col-md col-6">
          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>
            <div className="card-body p-3">
              <p className="text-muted text-uppercase fw-bold mb-2" style={{ fontSize: '11px' }}>Total Items</p>
              <h3 className="fw-bold mb-0 text-dark">{workQueue.length}</h3>
              <p className="text-muted small mb-0">All statuses</p>
            </div>
          </div>
        </div>
        <div className="col-md col-6">
          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>
            <div className="card-body p-3">
              <p className="text-muted text-uppercase fw-bold mb-2" style={{ fontSize: '11px', color: '#8B4B4D' }}>Pending</p>
              <h3 className="fw-bold text-warning mb-0">{workQueue.filter(w => w.status_slug === 'pending').length}</h3>
              <p className="text-muted small mb-0">Awaiting action</p>
            </div>
          </div>
        </div>
        <div className="col-md col-6">
          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>
            <div className="card-body p-3">
              <p className="text-muted text-uppercase fw-bold mb-2" style={{ fontSize: '11px', color: '#293383' }}>In Progress</p>
              <h3 className="fw-bold text-info mb-0">{workQueue.filter(w => w.status_slug === 'in-progress').length}</h3>
              <p className="text-muted small mb-0">Being verified</p>
            </div>
          </div>
        </div>
        <div className="col-md col-6">
          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>
            <div className="card-body p-3">
              <p className="text-muted text-uppercase fw-bold mb-2" style={{ fontSize: '11px', color: '#0E7C86' }}>Completed</p>
              <h3 className="fw-bold text-success mb-0">{workQueue.filter(w => w.status_slug === 'completed').length}</h3>
              <p className="text-muted small mb-0">Finished</p>
            </div>
          </div>
        </div>
      </div>

      {/* Queue Table */}
      <div className="card border-0 shadow-sm mb-5" style={{ borderRadius: '12px', overflow: 'hidden' }}>
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 text-start" style={{ minWidth: '1000px', fontSize: '13px' }}>
              <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
                <tr className="text-muted text-uppercase fw-bold" style={{ fontSize: '11px' }}>
                  <th className="ps-4 py-3">Gate Entry No</th>
                  <th>ASN No</th>
                  <th>PO Reference</th>
                  <th>Vendor</th>
                  <th>Vehicle</th>
                  <th>Gate In Time</th>
                  <th className="text-center">Boxes</th>
                  <th className="text-center">Status</th>
                  <th className="pe-3"></th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="9" className="text-center py-5">
                      <div className="spinner-border text-primary" role="status">
                        <span className="visually-hidden">Loading...</span>
                      </div>
                      <div className="mt-2 text-muted fs-14">Loading queue...</div>
                    </td>
                  </tr>
                ) : filteredQueue.length > 0 ? (
                    filteredQueue.map((item, idx) => (
                      <tr key={item.gate_entry_id || item.gate_entry_no || idx} className={canVerify ? 'cursor-pointer' : ''} onClick={canVerify && item.gate_entry_id ? () => setSelectedGateEntryId(item.gate_entry_id) : undefined}>
                        <td className="ps-4">
                          <div className="fw-bold text-success">{item.gate_entry_no || 'N/A'}</div>
                        </td>
                        <td>
                          <div className="fw-bold text-dark font-monospace">{item.asn_no || '-'}</div>
                        </td>
                        <td>
                          <div className="fw-bold text-dark">{item.po_reference || '-'}</div>
                        </td>
                        <td>{item.vendor || '-'}</td>
                        <td>{item.vehicle || '-'}</td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {(() => {
                            const { date, time } = formatGateIn(item.gate_in);
                            return (
                              <div className="d-flex align-items-center">
                                <span className="fw-medium text-dark">{date}</span>
                                {time && (
                                  <span className="text-muted ms-3 px-2 py-0.5 rounded bg-light border border-light-subtle" style={{ fontSize: '11px' }}>
                                    {time}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="text-center fw-bold">{item.boxes || 0}</td>
                        <td className="text-center">
                          <span className={`badge bg-soft-${item.status_badge || 'secondary'} text-${item.status_badge || 'secondary'} rounded-pill px-3 py-2 text-uppercase fw-bold`} style={{ fontSize: '10px' }}>
                            ● {item.status || 'Pending'}
                          </span>
                        </td>
                        <td className="pe-3 text-end"><i className="fas fa-chevron-right text-muted fs-6"></i></td>
                      </tr>
                    ))
                ) : (
                  <tr>
                    <td colSpan="9" className="text-center py-5 text-muted">
                      <i className="fas fa-inbox fs-3 mb-3 d-block text-light-subtle"></i>
                      No gate entries found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MaterialInward;
