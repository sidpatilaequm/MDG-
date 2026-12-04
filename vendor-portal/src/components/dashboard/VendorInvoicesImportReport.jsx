import { useCallback, useEffect, useState } from "react";
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

/* ================================================================
 * Self-contained report, same shape as VendorStockImportReport. Reads
 * vendor_invoice directly (one row per invoice header) -- populated
 * by backend_java's FolderIt sync from vendors' own SAP invoice
 * export. Cross-vendor, no bp_no scoping. Distinct from the existing
 * "Invoice" tile, which is the invoice-verification workflow, a
 * different feature.
 * ================================================================ */

const authHeaders = () => ({ Authorization: `Bearer ${localStorage.getItem('auth_token')}` });

const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");

const fmtDate = (d) =>
  d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";

const fmtAmt = (n) => n == null ? "—" : "₹" + Number(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** SAP's invoiceNo is "INV_<vendor code>_<invoice number>_<year>" -- the INV_ prefix and the
 *  trailing year are just noise once you're looking at one invoice, so only the middle two
 *  segments (vendor code + invoice number) are shown. Falls back to the raw value for anything
 *  that doesn't split into exactly 4 parts, rather than mangling a shape this wasn't built for. */
const shortInvoiceNo = (invoiceNo) => {
  if (!invoiceNo) return invoiceNo;
  const parts = invoiceNo.split('_');
  if (parts.length !== 4) return invoiceNo;
  return `${parts[1].trim()}_${parts[2].trim()}`;
};

/** One label/value pair in the detail modal's info grid -- skipped entirely when there's
 *  nothing to show, so a field this particular slip didn't carry just doesn't appear. */
function Field({ label, value }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="col-6 col-md-4 col-lg-3">
      <div className="text-muted text-uppercase" style={{ fontSize: '10px', letterSpacing: '0.5px' }}>{label}</div>
      <div className="fw-semibold text-dark" style={{ fontSize: '13px' }}>{value}</div>
    </div>
  );
}

/** Every field on one vendor invoice -- the click-through from the summary row, since the list
 *  only shows totals. Fetches /api/reports/vendor-invoices-import/{id} on open. */
function InvoiceDetailModal({ invoiceId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    axios.get(`/api/reports/vendor-invoices-import/${invoiceId}`, { headers: authHeaders() })
      .then((res) => { if (!cancelled) setData(res.data); })
      .catch((e) => { if (!cancelled) setError(e.response?.data?.error || e.message); });
    return () => { cancelled = true; };
  }, [invoiceId]);

  const h = data?.header;
  const items = data?.items ?? [];

  return (
    <>
      <div className="modal-backdrop fade show" style={{ zIndex: 1040 }}></div>
      <div className="modal fade show d-block" tabIndex="-1" role="dialog" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 1050 }}>
        <div className="modal-dialog modal-dialog-centered modal-xl" role="document">
          <div className="modal-content border-0 shadow" style={{ borderRadius: '16px', maxHeight: '90vh' }}>
            <div className="modal-header border-bottom-0 pb-2">
              <div>
                <h5 className="modal-title fw-bold text-dark mb-0">{shortInvoiceNo(h?.invoiceNo) || "Invoice"}</h5>
                {h && (
                  <div className="d-flex gap-2 mt-2">
                    {h.paymentBlock && <span className="badge bg-danger bg-opacity-10 text-danger border border-danger border-opacity-25 px-2 py-1">Payment block {h.paymentBlock}</span>}
                    {h.paymentStatus && <span className="badge bg-warning bg-opacity-10 text-warning-emphasis border border-warning border-opacity-25 px-2 py-1">{h.paymentStatus}</span>}
                  </div>
                )}
              </div>
              <button type="button" className="btn-close" onClick={onClose}></button>
            </div>
            <div className="modal-body py-3" style={{ overflowY: 'auto' }}>
              {error && <div className="alert alert-danger py-2">{error}</div>}
              {!h && !error && (
                <div className="text-center py-5"><div className="spinner-border text-success" role="status"></div></div>
              )}
              {h && (
                <>
                  <div className="p-3 bg-light rounded border mb-3">
                    <h6 className="fw-semibold text-secondary mb-3 text-uppercase" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>Vendor &amp; document</h6>
                    <div className="row g-3">
                      <Field label="Vendor code" value={h.vendorNo} />
                      <Field label="Vendor name" value={h.vendorName} />
                      <Field label="Vendor GSTIN" value={h.vendorGstin} />
                      <Field label="Invoice type" value={h.invoiceType} />
                      <Field label="Fiscal year" value={h.fiscalYear} />
                      <Field label="Company code" value={h.companyCode} />
                      <Field label="Currency" value={h.currency} />
                      <Field label="Reference / GRN" value={h.grnDeliveryNoteNo} />
                      <Field label="PO number" value={h.poNumberEbeln} />
                      <Field label="Place of supply" value={h.placeOfSupply} />
                      <Field label="Tax code" value={h.taxCode} />
                      <Field label="Invoice date" value={fmtDate(h.invoiceDate)} />
                      <Field label="Posting date" value={fmtDate(h.postingDate)} />
                      <Field label="Due date" value={fmtDate(h.dueDate)} />
                    </div>
                  </div>

                  <div className="p-3 bg-light rounded border mb-3">
                    <h6 className="fw-semibold text-secondary mb-3 text-uppercase" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>Amounts</h6>
                    <div className="row g-3">
                      <Field label="Taxable value" value={fmtAmt(h.lineAmountNet)} />
                      <Field label="CGST" value={fmtAmt(h.cgstAmount)} />
                      <Field label="SGST / UTGST" value={fmtAmt(h.sgstUtgstAmount)} />
                      <Field label="IGST" value={fmtAmt(h.igstAmount)} />
                      <Field label="Total GST" value={fmtAmt(h.taxAmountGst)} />
                      <Field label="Gross amount" value={fmtAmt(h.lineTotalGross)} />
                      <Field label="TDS status" value={h.tdsStatus} />
                      <Field label="Total TDS deducted" value={fmtAmt(h.tdsAmount)} />
                      <Field label="Net payable" value={fmtAmt(h.netAmountPayable)} />
                    </div>
                  </div>

                  <div className="p-3 bg-light rounded border mb-3">
                    <h6 className="fw-semibold text-secondary mb-3 text-uppercase" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>Payment terms</h6>
                    <div className="row g-3">
                      <Field label="Payment terms" value={h.paymentTermsDays} />
                      <Field label="Baseline date" value={fmtDate(h.baselineDate)} />
                      <Field label="Cash discount pay-by" value={fmtDate(h.cashDiscountPayByDate)} />
                      <Field label="Cash discount amount" value={fmtAmt(h.cashDiscountAmount)} />
                      <Field label="Payable with discount" value={fmtAmt(h.amountPayableWithDiscount)} />
                      <Field label="Amount due on net date" value={fmtAmt(h.amountDueNetDate)} />
                    </div>
                  </div>

                  <h6 className="fw-semibold text-secondary mb-2 text-uppercase" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>Line items</h6>
                  <div className="table-responsive border rounded">
                    <table className="table table-sm table-hover align-middle mb-0" style={{ fontSize: '12px' }}>
                      <thead className="bg-light text-muted text-uppercase" style={{ fontSize: '10px' }}>
                        <tr>
                          <th className="ps-3">#</th>
                          <th>Material</th>
                          <th>Description</th>
                          <th>PO</th>
                          <th>GR document</th>
                          <th>GR date</th>
                          <th>Plant</th>
                          <th className="text-end">Qty</th>
                          <th>UoM</th>
                          <th className="text-end">Unit price</th>
                          <th className="text-end">Taxable value</th>
                          <th>Tax code</th>
                          <th className="text-end">CGST</th>
                          <th className="text-end">SGST</th>
                          <th className="text-end">IGST</th>
                          <th className="text-end pe-3">Net payable</th>
                        </tr>
                      </thead>
                      <tbody>
                        {items.length === 0 ? (
                          <tr><td colSpan={16} className="text-center py-4 text-muted">No line items.</td></tr>
                        ) : items.map((it, i) => (
                          <tr key={i}>
                            <td className="ps-3">{it.srNo ?? i + 1}</td>
                            <td className="font-monospace">{it.materialServiceCode || "—"}</td>
                            <td>{it.description || "—"}</td>
                            <td className="font-monospace">{[it.poNumber, it.poItem].filter(Boolean).join(" / ") || "—"}</td>
                            <td className="font-monospace">{[it.grDocument, it.grItem].filter(Boolean).join(" / ") || "—"}</td>
                            <td>{fmtDate(it.grDate)}</td>
                            <td>{it.plant || "—"}</td>
                            <td className="text-end">{it.quantity ?? "—"}</td>
                            <td>{it.uom || "—"}</td>
                            <td className="text-end">{fmtAmt(it.unitPrice)}</td>
                            <td className="text-end">{fmtAmt(it.lineAmountNet)}</td>
                            <td>{it.taxCode || "—"}</td>
                            <td className="text-end">{fmtAmt(it.cgstAmount)}</td>
                            <td className="text-end">{fmtAmt(it.sgstUtgstAmount)}</td>
                            <td className="text-end">{fmtAmt(it.igstAmount)}</td>
                            <td className="text-end pe-3 fw-semibold">{fmtAmt(it.netPayable)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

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
 * Vendor Invoices — SAP-reported vendor invoices, imported via FolderIt Sync. One row per
 * invoice header; line items aren't flattened here. Cross-vendor, no period filter.
 */
export default function VendorInvoicesImportReport({ onBack }) {
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState(null);
  const dateFilter = useDateRangeFilter();

  const { data, error, loading } = useReport("/api/reports/vendor-invoices-import", { q });

  const allRows = data?.rows ?? [];
  const rows = sortByDateDesc(allRows.filter((r) => dateFilter.isWithinRange(r.invoiceDate)), 'invoiceDate');
  const t = data?.totals ?? {};

  const kpis = [
    { label: "Invoices", value: String(t.lineItems ?? 0), color: "#111827" },
    { label: "Vendors invoicing", value: String(t.vendorCount ?? 0), color: "#3b82f6" },
    { label: "Total net payable", value: inr(t.totalNetPayable), color: "#0E7C86" },
  ];

  const exportCsv = () =>
    downloadCsv(
      "vendor-invoices.csv",
      ["Vendor code", "Invoice no", "Invoice date", "Due date", "Net amount", "GST", "Gross total", "Net payable", "Line items"],
      rows.map((r) => [
        r.vendorNo, r.invoiceNo, r.invoiceDate || "", r.dueDate || "",
        r.lineAmountNet, r.taxAmountGst, r.lineTotalGross, r.netAmountPayable, r.itemCount,
      ])
    );

  return (
    <div className="screen fade-in-slide">
      <PageHeader
        onBack={onBack}
        title="Vendor invoices"
        actions={(
          <button onClick={exportCsv} className="btn btn-sm text-white shadow-sm px-4 fw-bold" style={{ backgroundColor: '#293383', borderRadius: '6px', height: '31px' }}>
            Export CSV
          </button>
        )}
      />

      <KpiRow items={kpis} />

      <div className="d-flex flex-column flex-md-row gap-3 mb-4">
        <SearchBox value={q} onChange={setQ} placeholder="Search vendor code or invoice number" />
        <DateRangeFilterControl {...dateFilter} />
      </div>

      <div className="card border-0 shadow-sm" style={{ borderRadius: '12px', overflow: 'hidden' }}>
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0 text-start">
              <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>
                <tr>
                  <th className="py-3 ps-4">Vendor</th>
                  <th>Invoice</th>
                  <th>Due</th>
                  <th className="text-end">Items</th>
                  <th className="text-end">GST</th>
                  <th className="pe-4 text-end">Net payable</th>
                </tr>
              </thead>
              <tbody>
                <StateRow colSpan={6} loading={loading} error={error} empty={!loading && !error && rows.length === 0} emptyText="No vendor invoices on file yet." />
                {!loading && !error && rows.map((r, i) => (
                  <tr key={`${r.vendorNo}-${r.invoiceNo}-${i}`} role="button" onClick={() => setOpenId(r.invoiceId)}>
                    <td className="py-3 ps-4 font-monospace text-dark" style={{ fontSize: '13px' }}>{r.vendorNo || '—'}</td>
                    <td>
                      <div className="fw-bold text-dark" style={{ fontSize: '14px' }}>{shortInvoiceNo(r.invoiceNo)}</div>
                      <div className="text-muted" style={{ fontSize: '11px' }}>{fmtDate(r.invoiceDate)}</div>
                    </td>
                    <td className="text-muted" style={{ fontSize: '12px' }}>{fmtDate(r.dueDate)}</td>
                    <td className="text-end text-muted" style={{ fontSize: '13px' }}>{r.itemCount}</td>
                    <td className="text-end font-monospace text-muted" style={{ fontSize: '13px' }}>{inr(r.taxAmountGst)}</td>
                    <td className="pe-4 text-end font-monospace fw-bold text-dark" style={{ fontSize: '13px' }}>{inr(r.netAmountPayable)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className="mt-3 text-muted text-end" style={{ fontSize: '11px' }}>
        Figures are from each vendor's own SAP invoice export, imported via FolderIt Sync — distinct from the invoice-verification workflow.
      </p>

      {openId && <InvoiceDetailModal invoiceId={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}
