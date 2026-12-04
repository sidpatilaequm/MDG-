import { useCallback, useEffect, useState } from "react";
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

/* ================================================================
 * Self-contained report, same shape as VendorStockImportReport. Reads
 * vendor_returns directly -- populated by backend_java's FolderIt
 * sync from vendors' own SAP returns export. Cross-vendor, no bp_no
 * scoping.
 * ================================================================ */

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const qty = (n) => (Number(n) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });

const fmtDate = (d) =>
  d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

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
              <h3 className="fw-bold mb-1" style={{ color: k.color || '#111827' }}>{k.value}</h3>
              <p className="text-muted small fw-medium text-uppercase mb-0" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>{k.label}</p>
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
      <tr><td colSpan={colSpan} className="text-center py-5">
        <div className="spinner-border text-success" role="status"></div>
        <p className="mt-2 text-muted">Loading...</p>
      </td></tr>
    );
  if (error)
    return (
      <tr><td colSpan={colSpan} className="text-center py-5 text-danger">
        <i className="fas fa-exclamation-circle me-2"></i>Could not load this report. {error}
      </td></tr>
    );
  if (empty)
    return (<tr><td colSpan={colSpan} className="text-center py-5 text-muted">{emptyText}</td></tr>);
  return null;
}

function downloadCsv(filename, header, rows) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const body = rows.map((r) => r.map(esc).join(","));
  const blob = new Blob([[header.map(esc).join(","), ...body].join("\n")], { type: "text/csv;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

/**
 * Vendor Returns — materials returned to a vendor against a PO/GRN, imported via FolderIt Sync.
 * Cross-vendor, point-in-time, no period filter.
 */
export default function VendorReturnsImportReport({ onBack }) {
  const [q, setQ] = useState("");
  const dateFilter = useDateRangeFilter();

  const { data, error, loading } = useReport("/api/reports/vendor-returns-import", { q });

  const allRows = data?.rows ?? [];
  const rows = sortByDateDesc(allRows.filter((r) => dateFilter.isWithinRange(r.returnDate)), 'returnDate');
  const t = data?.totals ?? {};

  const kpis = [
    { label: "Line items", value: String(t.lineItems ?? 0), color: "#111827" },
    { label: "Vendors involved", value: String(t.vendorCount ?? 0), color: "#3b82f6" },
    { label: "Total return value", value: inr(t.totalReturnValue), color: "#C81017" },
  ];

  const exportCsv = () =>
    downloadCsv(
      "vendor-returns.csv",
      ["Vendor code", "Vendor name", "Original PO", "Material code", "Material description", "Return qty", "UOM", "Return value (excl GST)", "Return date"],
      rows.map((r) => [
        r.vendorNo, r.vendorName, r.originalPoNo, r.materialCode, r.materialDescription,
        r.returnQuantity, r.uom, r.returnValueExclGst, r.returnDate || "",
      ])
    );

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Vendor returns"
        actions={(
          <button onClick={exportCsv} className="btn btn-sm text-white shadow-sm px-4 fw-bold" style={{ backgroundColor: '#293383', borderRadius: '6px', height: '31px' }}>
            Export CSV
          </button>
        )}
      />

      <KpiRow items={kpis} />

      <div className="d-flex flex-column flex-md-row gap-3 mb-4">
        <SearchBox value={q} onChange={setQ} placeholder="Search vendor, PO or material" />
        <DateRangeFilterControl {...dateFilter} />
      </div>

      <div className="card border-0 shadow-sm" style={{ borderRadius: '12px', overflow: 'hidden' }}>
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 text-start">
              <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>
                <tr>
                  <th className="py-3 ps-4">Vendor</th>
                  <th>Material</th>
                  <th>Original PO</th>
                  <th className="text-end">Return qty</th>
                  <th className="text-end">Return value</th>
                  <th className="pe-4">Return date</th>
                </tr>
              </thead>
              <tbody>
                <StateRow colSpan={6} loading={loading} error={error} empty={!loading && !error && rows.length === 0} emptyText="No vendor returns on file yet." />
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
                    <td className="font-monospace text-muted" style={{ fontSize: '12px' }}>{r.originalPoNo || '—'}</td>
                    <td className="text-end font-monospace fw-bold text-dark" style={{ fontSize: '13px' }}>{qty(r.returnQuantity)} {r.uom || ''}</td>
                    <td className="text-end font-monospace text-dark" style={{ fontSize: '13px' }}>{inr(r.returnValueExclGst)}</td>
                    <td className="pe-4 text-muted" style={{ fontSize: '12px' }}>{fmtDate(r.returnDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className="mt-3 text-muted text-end" style={{ fontSize: '11px' }}>
        Figures are from each vendor's own SAP returns export, imported via FolderIt Sync.
      </p>
    </div>
  );
}
