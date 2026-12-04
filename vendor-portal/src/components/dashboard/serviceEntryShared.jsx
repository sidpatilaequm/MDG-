import React from 'react';

// Shared bits for the vendor Service Entry Sheets screen and the employee approvals screen.

export const authHeaders = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('auth_token')}` } });

export const errMessage = (err, fallback) => err?.response?.data?.message || fallback;

export const fmtMoney = (n, currency) => {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(v);
};

export const fmtQty = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? String(Number(v.toFixed(2))) : '—';
};

// GST shown as amount + percent together (e.g. "₹1,200 (18%)") rather than the percent alone --
// base is whichever pre-tax figure the calling table already has for that line (taxableValue or
// amount), pct is the resolved CGST/SGST/IGST percent.
export const fmtGst = (base, pct, currency) => {
  const b = Number(base), p = Number(pct);
  if (!Number.isFinite(p)) return '—';
  const amt = Number.isFinite(b) ? b * p / 100 : null;
  return `${amt != null ? fmtMoney(amt, currency) : '—'} (${p}%)`;
};

// TDS section + amount together, e.g. "₹900 (10%) · 194J" -- '—' when the vendor isn't
// TDS-applicable (tdsPct null).
export const fmtTds = (tdsAmount, tdsPct, tdsSection, currency) => {
  if (tdsPct == null) return '—';
  return `${fmtMoney(tdsAmount, currency)} (${tdsPct}%)${tdsSection ? ` · ${tdsSection}` : ''}`;
};

// Base + GST − TDS -- informational net-payable figure only; never what gets posted to SAP
// (the sheet's own stored total/valueWithTax, computed server-side, is untouched by this).
export const netPayable = (amountWithTax, tdsAmount) => {
  const v = Number(amountWithTax);
  if (!Number.isFinite(v)) return null;
  return v - (Number(tdsAmount) || 0);
};

// Backend LocalDate values are "YYYY-MM-DD"; parsed by hand so a timezone can't shift the day.
export const fmtDate = (iso) => {
  if (!iso) return '—';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return '—';
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

export const fmtDateTime = (iso) => (iso
  ? new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '—');

const PILL = { DRAFT: 'secondary', RELEASED: 'primary', APPROVED: 'success', REJECTED: 'danger' };
const PILL_LABEL = { DRAFT: 'Draft', RELEASED: 'Released', APPROVED: 'Approved', REJECTED: 'Returned' };

export const StatusPill = ({ status }) => (
  <span className={`badge bg-${PILL[status] || 'secondary'}-subtle text-${PILL[status] || 'secondary'} border border-${PILL[status] || 'secondary'}-subtle px-2 py-1`}>
    {PILL_LABEL[status] || status}
  </span>
);

// How far along service entry is for a PO -- OPEN (no sheet yet) / IN_PROCESS (a sheet exists,
// none approved) / COMPLETED (a sheet's been approved). Distinct from the sheet's own DRAFT/
// RELEASED/APPROVED/REJECTED status above, which is per entry sheet, not per PO.
// AWAITING_ACK is a display-only overlay (not a real serviceStatus value) for a PO the vendor
// hasn't acknowledged yet -- see ServiceEntrySheets.jsx's list, which shows this instead of OPEN
// until the PO itself is acknowledged.
const SERVICE_STATUS_PILL = { AWAITING_ACK: 'warning', OPEN: 'secondary', IN_PROCESS: 'primary', COMPLETED: 'success' };
const SERVICE_STATUS_LABEL = { AWAITING_ACK: 'Awaiting acknowledgement', OPEN: 'Open', IN_PROCESS: 'In Process', COMPLETED: 'Completed' };

export const ServiceStatusPill = ({ status }) => (
  <span className={`badge bg-${SERVICE_STATUS_PILL[status] || 'secondary'}-subtle text-${SERVICE_STATUS_PILL[status] || 'secondary'} border border-${SERVICE_STATUS_PILL[status] || 'secondary'}-subtle px-2 py-1`}>
    {SERVICE_STATUS_LABEL[status] || status}
  </span>
);

// The real invoice SAP posted for this sheet's PO, matched back by PO number once it's come
// through the normal Invoices import -- there's no fabricated placeholder in the meantime, so
// this can stay empty for a while after approval, until SAP actually processes it.
export const SapNumbers = ({ sheet }) => {
  if (sheet.status !== 'APPROVED') return null;
  const inv = sheet.matchedInvoice;
  if (!inv) {
    return <div className="small text-muted">Waiting for SAP to post the invoice.</div>;
  }
  return (
    <div className="small">
      <div>Invoice <strong>{inv.invoiceNo}</strong> ({fmtDate(inv.invoiceDate)})</div>
      <div>Amount <strong>{fmtMoney(inv.netAmount, inv.currency)}</strong></div>
      {inv.paymentStatus && <div className="text-muted">{inv.paymentStatus}</div>}
    </div>
  );
};

// Files split into their Proof/Invoice slots, one card per file -- same card/View-button style as
// the Documents list in AdminWorkflows' vendor registration review (title, filename, a View button
// that opens SecureDocumentViewer), so a file looks the same whether it's a KYC document or a
// service entry sheet attachment.
export const FileLinks = ({ files, onView }) => {
  const proof = (files || []).filter((f) => f.kind !== 'INVOICE');
  const invoice = (files || []).filter((f) => f.kind === 'INVOICE');
  if (proof.length === 0 && invoice.length === 0) return null;

  const Card = ({ label, f }) => (
    <div className="border rounded p-2 bg-light d-flex justify-content-between align-items-center">
      <div>
        <div className="small fw-bold text-dark">{label}</div>
        <div className="text-muted" style={{ fontSize: '11px' }}>{f.filename}</div>
      </div>
      <button
        type="button"
        className="btn btn-light btn-sm border text-success fw-bold"
        style={{ fontSize: '11px' }}
        onClick={() => onView(f)}
      >
        View
      </button>
    </div>
  );

  return (
    <div className="d-flex flex-column gap-2 mt-2">
      {proof.map((f) => <Card key={f.id} label="Proof" f={f} />)}
      {invoice.map((f) => <Card key={f.id} label="Invoice" f={f} />)}
    </div>
  );
};

// Which GST columns actually apply to this sheet's lines -- same intra/inter detection
// PurchaseOrder.jsx's getPoGstMode uses, so a sheet never shows a CGST/SGST pair of zeroes next to
// the IGST that's actually charged (or vice versa).
export const getLinesGstMode = (lines) => {
  const hasIgst = lines.some(l => l.igstPercent != null && l.igstPercent > 0);
  const hasCgstSgst = lines.some(l => (l.cgstPercent != null && l.cgstPercent > 0) || (l.sgstPercent != null && l.sgstPercent > 0));
  if (hasIgst && !hasCgstSgst) return 'inter';
  if (hasCgstSgst && !hasIgst) return 'intra';
  return hasIgst ? 'inter' : 'intra';
};

// Same field set the vendor's own entry form shows (ServiceEntrySheets.jsx) -- so whoever reviews
// a released sheet (employee approval, WorkFlow's request detail panel) sees exactly what the
// vendor saw, not a stripped-down summary.
export const LinesTable = ({ lines, currency }) => {
  const gstMode = getLinesGstMode(lines);
  return (
    <div className="table-responsive">
      <table className="table table-sm align-middle mb-0" style={{ fontSize: '12.5px' }}>
        <thead>
          <tr className="text-muted small text-nowrap">
            <th>Service</th>
            <th>HSN</th>
            <th className="text-end">Qty</th>
            <th className="text-end">Gross Amount</th>
            {gstMode === 'intra' && (<>
              <th className="text-end">CGST</th>
              <th className="text-end">SGST</th>
            </>)}
            {gstMode === 'inter' && <th className="text-end">IGST</th>}
            <th className="text-end">TDS</th>
            <th className="text-end">Taxable Value</th>
            <th className="text-end">Value with Tax</th>
            <th className="text-end">Net Payable (− TDS)</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.itemId}>
              <td>{l.description}<div className="text-muted small">PO line {l.lineNumber}</div></td>
              <td>{l.hsnCode || '—'}</td>
              <td className="text-end text-nowrap">{fmtQty(l.qty)} {l.uom}</td>
              <td className="text-end">{l.grossValue != null ? fmtMoney(l.grossValue, currency) : '—'}</td>
              {gstMode === 'intra' && (<>
                <td className="text-end">{fmtGst(l.taxableValue, l.cgstPercent, currency)}</td>
                <td className="text-end">{fmtGst(l.taxableValue, l.sgstPercent, currency)}</td>
              </>)}
              {gstMode === 'inter' && <td className="text-end">{fmtGst(l.taxableValue, l.igstPercent, currency)}</td>}
              <td className="text-end">{fmtTds(l.tdsAmount, l.tdsPct, l.tdsSection, currency)}</td>
              <td className="text-end">{l.taxableValue != null ? fmtMoney(l.taxableValue, currency) : '—'}</td>
              <td className="text-end">{l.valueWithTax != null ? fmtMoney(l.valueWithTax, currency) : '—'}</td>
              <td className="text-end">{netPayable(l.valueWithTax, l.tdsAmount) != null ? fmtMoney(netPayable(l.valueWithTax, l.tdsAmount), currency) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
