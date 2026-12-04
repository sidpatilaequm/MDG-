import React, { useEffect, useState } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { sortByDateDesc } from '../common/DateRangeFilter';

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

const errorMessage = (err, fallback) =>
  err.response?.data?.detail || err.response?.data?.statusMsg || err.response?.data?.message || fallback;

/**
 * Reports published to the "vendor" role in Report Designer — the vendor-side mirror of
 * EmployeeDashboards.jsx, one role value over. The report creator decides who sees a given
 * report entirely inside Report Designer's own Publish dropdown (ticking Employee/Vendor/Admin
 * independently, any combination, including none); this component doesn't add any audience
 * logic of its own, it just gives vendors the same discovery path employees already have.
 */
const VendorAnalytics = ({ onBack }) => {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openReport, setOpenReport] = useState(null);

  useEffect(() => {
    axios.get('/api/vendor/reports', { headers: authHeaders() })
      .then((res) => setReports(res.data.reports || []))
      .catch((err) => setError(errorMessage(err, 'Could not load reports.')))
      .finally(() => setLoading(false));
  }, []);

  const open = (report) => {
    setOpenReport(report);
    axios.post(`/api/vendor/reports/${encodeURIComponent(report.key)}/view`, {}, { headers: authHeaders() })
      .catch(() => {}); // best-effort audit log — never blocks viewing
  };

  if (openReport) {
    return (
      <div className="screen fade-in-slide">
        <PageHeader onBack={() => setOpenReport(null)} backLabel="all reports" title={openReport.name} />
        <iframe
          title={openReport.name}
          src={openReport.url}
          style={{ width: '100%', height: 'calc(100vh - 160px)', border: 'none', borderRadius: 8 }}
        />
      </div>
    );
  }

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title=""
      />

      {error && <p className="small" style={{ color: '#dc2626', fontFamily: "'Poppins', sans-serif" }}>{error}</p>}
      {loading && <p className="small" style={{ color: 'var(--text-muted)', fontFamily: "'Poppins', sans-serif" }}>Loading…</p>}

      {!loading && !error && reports.length === 0 && (
        <p className="small" style={{ color: 'var(--text-muted)', fontFamily: "'Poppins', sans-serif" }}>
          No reports have been published to you yet.
        </p>
      )}

      <div className="row g-4">
        {sortByDateDesc(reports, 'updatedAt').map((report) => (
          <div key={report.key} className="col-12 col-sm-6 col-md-4 col-lg-3">
            <div className="card h-100 shadow-sm border-0" style={{ borderRadius: '12px', backgroundColor: 'var(--card-bg)' }}>
              <div className="card-body text-center p-4 d-flex flex-column align-items-center">
                <div
                  className="rounded-circle d-flex align-items-center justify-content-center mb-3"
                  style={{ width: '60px', height: '60px', backgroundColor: 'var(--accent-light)', color: 'var(--accent-color)' }}
                >
                  <i className="fas fa-chart-pie fs-4"></i>
                </div>
                <h5 className="fw-bold mb-2" style={{ fontFamily: "'Inter', sans-serif", color: 'var(--text-dark)' }}>
                  {report.name}
                </h5>
                {report.updatedAt && (
                  <p className="small mb-4" style={{ fontFamily: "'Poppins', sans-serif", color: 'var(--text-muted)' }}>
                    Updated {new Date(report.updatedAt).toLocaleDateString()}
                  </p>
                )}
                <button
                  className="btn w-100 mt-auto rounded-pill fw-medium"
                  onClick={() => open(report)}
                  style={{
                    fontSize: '14px',
                    fontFamily: "'Poppins', sans-serif",
                    color: 'var(--accent-color)',
                    border: '2px solid var(--accent-color)',
                    backgroundColor: 'transparent',
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = 'var(--accent-color)'; e.currentTarget.style.color = '#fff'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = 'transparent'; e.currentTarget.style.color = 'var(--accent-color)'; }}
                >
                  Open <i className="fas fa-arrow-right ms-1"></i>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default VendorAnalytics;
