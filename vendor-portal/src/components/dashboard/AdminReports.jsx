import React, { useEffect, useState } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { sortByDateDesc } from '../common/DateRangeFilter';

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

const errorMessage = (err, fallback) =>
  err.response?.data?.detail || err.response?.data?.statusMsg || err.response?.data?.message || fallback;

/**
 * The admin panel's Analytics tile: every report published to the admin audience in Report
 * Designer, fetched through backend_java's own authenticated endpoint (AdminReportsController),
 * never straight from the analytics service. Opening one embeds the link that endpoint already
 * resolved server-side.
 */
export default function AdminReports({ onBack }) {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [openReport, setOpenReport] = useState(null);

  useEffect(() => {
    axios.get('/api/admin/reports', { headers: authHeaders() })
      .then((res) => setReports(res.data.reports || []))
      .catch((err) => setError(errorMessage(err, 'Could not load reports.')))
      .finally(() => setLoading(false));
  }, []);

  const open = (report) => {
    setOpenReport(report);
    axios.post(`/api/admin/reports/${encodeURIComponent(report.key)}/view`, {}, { headers: authHeaders() })
      .catch(() => {}); // best-effort audit log, never blocks viewing
  };

  if (openReport) {
    return (
      <div>
        <PageHeader onBack={() => setOpenReport(null)} backLabel="All reports" title={openReport.name} />
        <iframe
          title={openReport.name}
          src={openReport.url}
          style={{ display: 'block', width: '100%', height: 'calc(100vh - 260px)', minHeight: 560, border: '1px solid var(--line, #e5e7eb)', borderRadius: 8, background: '#fff' }}
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader onBack={onBack} title="Analytics" subtitle="The reports published to admins in Report Designer." />
      {error && <div className="alert alert-danger py-2 small">{error}</div>}
      {loading && <p className="small text-muted mb-0">Loading…</p>}
      {!loading && !error && reports.length === 0 && (
        <p className="small text-muted mb-0">
          No reports are published to admins yet. Publish one to the admin audience in Report Designer and it will appear here.
        </p>
      )}
      <div className="row g-3">
        {sortByDateDesc(reports, 'updatedAt').map((report) => (
          <div key={report.key} className="col-12 col-sm-6 col-lg-4">
            <div className="card h-100 shadow-sm border-0" style={{ borderRadius: 12 }}>
              <div className="card-body text-center p-4 d-flex flex-column align-items-center">
                <div className="rounded-circle bg-light d-flex align-items-center justify-content-center mb-3 text-info" style={{ width: 60, height: 60 }}>
                  <i className="fas fa-chart-pie fs-4"></i>
                </div>
                <h5 className="fw-bold mb-2 text-dark">{report.name}</h5>
                {report.updatedAt && (
                  <p className="text-muted small mb-4">Updated {new Date(report.updatedAt).toLocaleDateString()}</p>
                )}
                <button type="button" className="btn btn-outline-info w-100 mt-auto rounded-pill fw-medium" style={{ fontSize: 14 }} onClick={() => open(report)}>
                  Open <i className="fas fa-arrow-right ms-1"></i>
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
