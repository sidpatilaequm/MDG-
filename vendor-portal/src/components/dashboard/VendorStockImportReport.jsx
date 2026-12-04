import { useCallback, useEffect, useState } from "react";
import axios from 'axios';
import PageHeader from '../common/PageHeader';

/* ================================================================
 * Self-contained report, same visual shape as its siblings in this
 * folder (MaterialStockReport, VendorPaymentReport, ...), but NOT
 * their data-fetching pattern: those call an absolute ":8001" URL
 * that nothing on this server actually listens on, and even the
 * vendor-portal-api proxy would route "/api/reports/*" to
 * backend_java's (currently stubbed) ReportController before it ever
 * reached WorkFlow. This one calls backend_java directly over a
 * relative, authenticated axios request -- the path that's actually
 * reachable in production -- at ReportController's new real
 * /api/reports/vendor-stock-import endpoint (ReportService reads
 * current_stock, populated by FolderIt Sync from vendors' SAP stock
 * exports). Cross-vendor, so there's no bp_no scoping.
 * ================================================================ */

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

const qty = (n) =>
  (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const fmtDateTime = (d) =>
  d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

function useReport(path, params) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const key = JSON.stringify(params);

  const load = useCallback((signal) => {
    setLoading(true);
    setError(null);
    axios.get(path, { params, headers: authHeaders(), signal })
      .then((res) => setData(res.data))
      .catch((e) => {
        if (e.name !== "CanceledError") setError(e.response?.data?.message || e.message);
      })
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, key]);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => load(ctrl.signal), 250);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [load]);

  return { data, error, loading };
}

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="flex-grow-1 position-relative text-start mb-4" style={{ minWidth: '250px' }}>
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="form-control border-light-subtle bg-white shadow-sm ps-3 text-start"
        style={{ borderRadius: '8px', padding: '10px 16px' }}
      />
    </div>
  );
}

function KpiRow({ items }) {
  return (
    <div className="row g-3 mb-4">
      {items.map((k) => (
        <div key={k.label} className="col">
          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>
            <div className="card-body p-4 text-center">
              <h3 className="fw-bold mb-1" style={{ color: k.color || '#111827' }}>
                {k.value}
              </h3>
              <p className="text-muted small fw-medium text-uppercase mb-0" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>
                {k.label}
              </p>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function StateRow({ colSpan, loading, error, empty, emptyText }) {
  if (loading)
    return (
      <tr>
        <td colSpan={colSpan} className="text-center py-5">
          <div className="spinner-border text-success" role="status"></div>
          <p className="mt-2 text-muted">Loading...</p>
        </td>
      </tr>
    );
  if (error)
    return (
      <tr>
        <td colSpan={colSpan} className="text-center py-5 text-danger">
          <i className="fas fa-exclamation-circle me-2"></i>Could not load this report. {error}
        </td>
      </tr>
    );
  if (empty)
    return (
      <tr>
        <td colSpan={colSpan} className="text-center py-5 text-muted">
          {emptyText}
        </td>
      </tr>
    );
  return null;
}

function downloadCsv(filename, header, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const body = rows.map((r) => r.map(esc).join(","));
  const blob = new Blob([[header.map(esc).join(","), ...body].join("\n")], {
    type: "text/csv;charset=utf-8",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Vendor Stock — what each vendor has reported as their own stock-on-hand, imported straight
 * from their SAP export via FolderIt Sync. Cross-vendor, point-in-time, no period filter.
 */
export default function VendorStockImportReport({ onBack }) {
  const [q, setQ] = useState("");

  const { data, error, loading } = useReport("/api/reports/vendor-stock-import", { q });

  const rows = data?.rows ?? [];
  const t = data?.totals ?? {};

  const kpis = [
    { label: "Line items", value: String(t.lineItems ?? 0), color: "#111827" },
    { label: "Vendors reporting", value: String(t.vendorCount ?? 0), color: "#3b82f6" },
    { label: "Total quantity", value: qty(t.totalQuantity), color: "#0E7C86" },
  ];

  const exportCsv = () =>
    downloadCsv(
      "vendor-stock.csv",
      ["Vendor code", "Vendor name", "Material code", "Material description", "Plant", "UOM", "Total quantity", "Last updated"],
      rows.map((r) => [
        r.vendorNo, r.vendorName, r.materialCode, r.materialDescription, r.plant, r.uom, r.totalStockQuantity, r.updatedAt || "",
      ])
    );

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Vendor stock"
        actions={(
          <button
            onClick={exportCsv}
            className="btn btn-sm text-white shadow-sm px-4 fw-bold"
            style={{ backgroundColor: '#293383', borderRadius: '6px', height: '31px' }}
          >
            Export CSV
          </button>
        )}
      />

      <KpiRow items={kpis} />

      <div className="d-flex flex-column flex-md-row gap-3 mb-4">
        <SearchBox value={q} onChange={setQ} placeholder="Search vendor or material name/code" />
      </div>

      <div className="card border-0 shadow-sm" style={{ borderRadius: '12px', overflow: 'hidden' }}>
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 text-start">
              <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>
                <tr>
                  <th className="py-3 ps-4">Vendor</th>
                  <th>Material</th>
                  <th>Plant</th>
                  <th>UOM</th>
                  <th className="text-end">Total quantity</th>
                  <th className="pe-4">Last updated</th>
                </tr>
              </thead>
              <tbody>
                <StateRow
                  colSpan={6}
                  loading={loading}
                  error={error}
                  empty={!loading && !error && rows.length === 0}
                  emptyText="No vendor-reported stock on file yet."
                />

                {!loading && !error && rows.map((r, i) => (
                  <tr key={`${r.vendorNo}-${r.materialCode}-${i}`}>
                    <td className="py-3 ps-4">
                      <div className="fw-bold text-dark" style={{ fontSize: '14px' }}>{r.vendorName || '—'}</div>
                      <div className="font-monospace text-muted" style={{ fontSize: '11px' }}>{r.vendorNo}</div>
                    </td>
                    <td>
                      <div className="fw-semibold text-dark" style={{ fontSize: '13px' }}>{r.materialDescription || '—'}</div>
                      <div className="font-monospace text-muted" style={{ fontSize: '11px' }}>{r.materialCode}</div>
                    </td>
                    <td className="text-muted" style={{ fontSize: '12px' }}>{r.plant || '—'}</td>
                    <td className="text-muted" style={{ fontSize: '12px' }}>{r.uom || '—'}</td>
                    <td className="text-end font-monospace fw-bold text-dark" style={{ fontSize: '13px' }}>
                      {qty(r.totalStockQuantity)}
                    </td>
                    <td className="pe-4 text-muted" style={{ fontSize: '12px' }}>{fmtDateTime(r.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className="mt-3 text-muted text-end" style={{ fontSize: '11px' }}>
        Figures are each vendor's own reported stock-on-hand from their SAP export, imported via FolderIt Sync — not this company's internal inventory.
      </p>
    </div>
  );
}
