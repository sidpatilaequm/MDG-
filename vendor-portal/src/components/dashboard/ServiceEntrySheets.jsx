import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import Button from '../common/Button';
import SecureDocumentViewer from '../common/SecureDocumentViewer';
import { useAuth } from '../../context/AuthContext';
import {
  authHeaders, errMessage, fmtMoney, fmtQty, fmtDate, fmtGst, fmtTds, netPayable, getLinesGstMode, StatusPill, SapNumbers, LinesTable, FileLinks,
} from './serviceEntryShared';
import PageHeader from '../common/PageHeader';
import DocUploadCard from '../common/DocUploadCard';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

const API = '/api/vendor/service-entry';
const MAX_FILE = 10 * 1024 * 1024;
const MAX_FILES = 2; // one Proof + one Invoice -- DocUploadCard only ever offers an empty slot
const PDF_ONLY = /\.pdf$/i;

const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// Vendor side of service entry sheets: pick one of your service POs, record what was completed,
// release it for approval, and revise anything that comes back. No typing of PO numbers: the PO
// list comes from the server, already limited to this vendor's own service orders.
export default function ServiceEntrySheets({ onBack }) {
  const { selectedCompanyCode } = useAuth();

  const [pos, setPos] = useState(null);
  const [posError, setPosError] = useState('');
  const [sheets, setSheets] = useState(null);
  const [sheetsError, setSheetsError] = useState('');
  const [notice, setNotice] = useState(null);
  const [openSheetId, setOpenSheetId] = useState(null);
  const [viewerFile, setViewerFile] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('RELEASED');
  // Testing Mode: same pattern as NewAsnWizard.jsx's skipOcrValidation toggle -- lets QA upload
  // any PDF as the invoice without the OCR PO-number check running or blocking submission.
  // Per-browser (localStorage), not a server setting -- this is a local testing convenience, not
  // something that should vary by account.
  const [skipOcrValidation, setSkipOcrValidation] = useState(() => localStorage.getItem('test_skip_ocr_ses') === 'true');
  const handleToggleSkipOcr = (checked) => {
    setSkipOcrValidation(checked);
    localStorage.setItem('test_skip_ocr_ses', checked ? 'true' : 'false');
  };
  const dateFilter = useDateRangeFilter();

  // form === null means the list is showing.
  const [form, setForm] = useState(null);
  const [showPoSelectModal, setShowPoSelectModal] = useState(false);
  const [poSearchQuery, setPoSearchQuery] = useState('');

  const loadPos = () => {
    setPosError('');
    axios.get(`${API}/purchase-orders`, { ...authHeaders(), params: selectedCompanyCode ? { companyCode: selectedCompanyCode } : {} })
      .then((res) => setPos(res.data || []))
      .catch((err) => { setPos([]); setPosError(errMessage(err, 'Could not load your service orders.')); });
  };
  const loadSheets = () => {
    setSheetsError('');
    return axios.get(`${API}/sheets`, authHeaders())
      .then((res) => setSheets(res.data || []))
      .catch((err) => { setSheets([]); setSheetsError(errMessage(err, 'Could not load your entries.')); });
  };

  useEffect(() => { loadPos(); }, [selectedCompanyCode]);
  useEffect(() => { loadSheets(); }, []);

  // ---------------------------------------------- opening the form

  const startForm = (detail, sheet) => {
    const qty = {};
    (sheet?.lines || []).forEach((l) => { qty[l.itemId] = String(l.qty); });
    const today = new Date();
    const monthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    setForm({
      detail,
      sheetId: sheet?.id || null,
      qty,
      from: sheet?.fromDate || isoDate(monthStart),
      to: sheet?.toDate || isoDate(today),
      invoiceNumber: sheet?.invoiceNumber || '',
      note: sheet?.note || '',
      rejectComment: sheet?.status === 'REJECTED' ? sheet.rejectComment : null,
      existingFiles: sheet?.files || [],
      newFiles: [],
      invoiceCheck: null,
      busy: false,
      error: '',
    });
    setNotice(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openEdit = (sheet) => {
    axios.get(`${API}/purchase-orders/${sheet.poId}`, { ...authHeaders(), params: { excludeSheet: sheet.id } })
      .then((res) => startForm(res.data, sheet))
      .catch((err) => setNotice({ type: 'danger', text: errMessage(err, 'Could not open that entry.') }));
  };

  // ---------------------------------------------- "Create Service Entry Sheet from PO" picker
  // (same pattern as ASN's "Create ASN from PO": a button opens a dialog listing eligible POs,
  // picking one jumps straight into the fill-quantities form, no detail page in between)

  const selectPoForEntry = (po) => {
    setShowPoSelectModal(false);
    axios.get(`${API}/purchase-orders/${po.id}`, authHeaders())
      .then((res) => startForm(res.data, null))
      .catch((err) => setNotice({ type: 'danger', text: errMessage(err, 'Could not open that order.') }));
  };

  // ---------------------------------------------- form logic

  const lines = form?.detail.lines || [];
  const currency = form?.detail.po.currency;
  const gstMode = getLinesGstMode(lines);

  const rows = useMemo(() => lines.map((l) => {
    const raw = form?.qty[l.itemId];
    const qty = raw === '' || raw === undefined ? 0 : Number(raw);
    return { line: l, qty, over: qty > l.open + 1e-9 || qty < 0 || Number.isNaN(qty) };
  }), [lines, form?.qty]);

  // Live, same formula the backend uses for SheetView.fillPercent (server-computed for the
  // entries list, where there's no line-level data loaded) -- here it's computed from `rows`
  // directly so it updates instantly as the vendor types, no round trip needed.
  const fillPercent = useMemo(() => {
    const totalOpen = rows.reduce((sum, r) => sum + Math.max(r.line.open, 0), 0);
    const totalFilled = rows.reduce((sum, r) => sum + Math.max(r.qty, 0), 0);
    if (totalOpen <= 0) return 100;
    return Math.min(100, Math.round((totalFilled / totalOpen) * 100));
  }, [rows]);

  const filteredSheets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sortByDateDesc((sheets || []).filter((s) => {
      const matchesSearch = !q ||
        s.number?.toLowerCase().includes(q) ||
        s.poNumber?.toLowerCase().includes(q) ||
        s.invoiceNumber?.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'ALL' || s.status === statusFilter;
      return matchesSearch && matchesStatus && dateFilter.isWithinRange(s.fromDate);
    }), 'fromDate');
  }, [sheets, search, statusFilter, dateFilter.isWithinRange]);

  // netValue is SAP's own line total, already correct for both product and service lines --
  // qty*unitPrice comes out to 0 for any service line whose unitPrice is 0 (the norm -- its real
  // amount lives in netValue), same root cause the backend's own sheet-total calc already works
  // around (ServiceEntrySheetService.apply()).
  const total = rows.reduce((sum, r) => sum + (r.over ? 0 : (r.line.netValue != null ? Number(r.line.netValue) : r.qty * Number(r.line.unitPrice))), 0);
  const anyOver = rows.some((r) => r.over);
  const anyQty = rows.some((r) => r.qty > 0);
  const periodBad = !form?.from || !form?.to || form.from > form.to;
  const invoiceNumberMissing = !form?.invoiceNumber?.trim();
  const invoicePoMismatch = !skipOcrValidation && form?.invoiceCheck?.status === 'NOT_MATCHED';
  const canSubmit = form && !form.busy && !anyOver && anyQty && !periodBad && !invoiceNumberMissing && !invoicePoMismatch;

  const patch = (p) => setForm((f) => ({ ...f, ...p }));

  const addFiles = (fileList, kind) => {
    const picked = Array.from(fileList || []);
    const problems = [];
    const accepted = [];
    picked.forEach((f) => {
      if (!PDF_ONLY.test(f.name)) problems.push(kind === 'INVOICE' ? `${f.name}: attach the invoice as a PDF.` : `${f.name}: attach the proof as a PDF.`);
      else if (f.size > MAX_FILE) problems.push(`${f.name}: files up to 10 MB.`);
      else accepted.push(Object.assign(f, { _kind: kind }));
    });
    setForm((f) => {
      const room = MAX_FILES - f.existingFiles.length - f.newFiles.length;
      if (accepted.length > room) problems.push(`Only ${MAX_FILES} files per entry.`);
      return { ...f, newFiles: [...f.newFiles, ...accepted.slice(0, Math.max(room, 0))], error: problems.join(' ') };
    });
    if (kind === 'INVOICE' && accepted.length > 0 && !skipOcrValidation) checkInvoicePoNumber(accepted[0]);
  };

  // OCRs the uploaded invoice for a PO number (checked against this sheet's own PO -- informational
  // only, never blocks saving or releasing) and the invoice's own number, which prefills
  // invoiceNumber below -- the vendor can still edit or clear it afterward.
  const checkInvoicePoNumber = (file) => {
    patch({ invoiceCheck: { status: 'CHECKING' } });
    const data = new FormData();
    data.append('file', file);
    axios.post(`${API}/purchase-orders/${form.detail.po.id}/invoice-po-check`, data, authHeaders())
      .then((res) => patch({
        invoiceCheck: res.data,
        invoiceNumber: res.data.extractedInvoiceNumber || form.invoiceNumber,
      }))
      .catch(() => patch({ invoiceCheck: { status: 'UNVERIFIED', extractedPoNumber: null, extractedInvoiceNumber: null } }));
  };

  const removeExistingFile = (file) => {
    axios.delete(`${API}/files/${file.id}`, authHeaders())
      .then(() => patch({ existingFiles: form.existingFiles.filter((f) => f.id !== file.id) }))
      .catch((err) => patch({ error: errMessage(err, 'Could not remove that file.') }));
  };

  // Saves (create or revise), uploads new proof files, and optionally releases. If anything after
  // the save fails, the sheet id is kept so a retry revises the same draft instead of duplicating it.
  const submit = async (release) => {
    patch({ busy: true, error: '' });
    const body = {
      poId: form.detail.po.id,
      fromDate: form.from,
      toDate: form.to,
      invoiceNumber: form.invoiceNumber,
      note: form.note,
      lines: rows.filter((r) => r.qty > 0).map((r) => ({ itemId: r.line.itemId, qty: r.qty })),
    };
    let sheetId = form.sheetId;
    try {
      const saved = sheetId
        ? await axios.put(`${API}/sheets/${sheetId}`, body, authHeaders())
        : await axios.post(`${API}/sheets`, body, authHeaders());
      sheetId = saved.data.id;
      patch({ sheetId });

      const failed = [];
      for (const file of form.newFiles) {
        const data = new FormData();
        data.append('file', file);
        data.append('kind', file._kind === 'INVOICE' ? 'INVOICE' : 'PROOF');
        try {
          await axios.post(`${API}/sheets/${sheetId}/files`, data, authHeaders());
        } catch (err) {
          failed.push(`${file.name}: ${errMessage(err, 'upload failed')}`);
        }
      }
      if (failed.length) {
        patch({ busy: false, newFiles: form.newFiles.filter((f) => failed.some((m) => m.startsWith(`${f.name}:`))), error: `Saved as a draft, but some files didn't upload. ${failed.join(' ')}` });
        loadSheets();
        return;
      }
      if (release) await axios.post(`${API}/sheets/${sheetId}/release`, null, authHeaders());

      const number = saved.data.number;
      setForm(null);
      setNotice({ type: 'success', text: release ? `Entry ${number} released. An employee will approve it or send it back.` : `Entry ${number} saved as a draft.` });
      loadSheets();
      loadPos();
    } catch (err) {
      patch({ busy: false, error: errMessage(err, 'Could not save the entry.') });
      if (sheetId) loadSheets();
    }
  };

  const releaseFromList = (sheet) => {
    axios.post(`${API}/sheets/${sheet.id}/release`, null, authHeaders())
      .then(() => { setNotice({ type: 'success', text: `Entry ${sheet.number} released for approval.` }); loadSheets(); loadPos(); })
      .catch((err) => setNotice({ type: 'danger', text: errMessage(err, 'Could not release that entry.') }));
  };

  const deleteDraft = (sheet) => {
    if (!window.confirm(`Delete draft ${sheet.number}?`)) return;
    axios.delete(`${API}/sheets/${sheet.id}`, authHeaders())
      .then(() => { setNotice({ type: 'success', text: `Draft ${sheet.number} deleted.` }); loadSheets(); loadPos(); })
      .catch((err) => setNotice({ type: 'danger', text: errMessage(err, 'Could not delete that draft.') }));
  };

  // ---------------------------------------------- form view

  if (form) {
    const po = form.detail.po;
    return (
      <div className="screen fade-in-slide">
        <PageHeader
          onBack={() => setForm(null)}
          title={`PO ${po.poNumber}`}
          subtitle={`${form.sheetId ? 'Revise entry' : 'New service entry'} · ${po.companyName || po.companyCode}`}
        />

        {form.rejectComment && (
          <div className="alert alert-danger py-2 small">
            <strong>Returned by the buyer, please revise:</strong> {form.rejectComment}
          </div>
        )}

        <div className="mb-3">
          <div className="d-flex justify-content-between align-items-center mb-1">
            <span className="small fw-bold text-muted text-uppercase">Filled so far</span>
            <span className="small fw-bold" style={{ color: fillPercent >= 100 ? '#198754' : '#6c757d' }}>{fillPercent}%</span>
          </div>
          <div className="progress" style={{ height: 6 }}>
            <div
              className={`progress-bar ${fillPercent >= 100 ? 'bg-success' : 'bg-primary'}`}
              role="progressbar"
              style={{ width: `${fillPercent}%` }}
              aria-valuenow={fillPercent} aria-valuemin={0} aria-valuemax={100}
            />
          </div>
        </div>

        <div className="card border-0 shadow-sm mb-3">
          <div className="card-body">
            <div className="row g-3 mb-3">
              <div className="col-sm-6">
                <label className="form-label fw-bold small text-muted mb-1">Service period from</label>
                <input type="date" className="form-control" value={form.from} onChange={(e) => patch({ from: e.target.value })} />
              </div>
              <div className="col-sm-6">
                <label className="form-label fw-bold small text-muted mb-1">Service period to</label>
                <input type="date" className="form-control" value={form.to} onChange={(e) => patch({ to: e.target.value })} />
              </div>
              {periodBad && <div className="col-12 small text-danger">Enter a service period that starts before it ends.</div>}
            </div>

            <div className="table-responsive">
              <table className="table table-sm align-middle mb-0" style={{ fontSize: '12.5px' }}>
                <thead>
                  <tr className="text-muted small text-nowrap">
                    <th>Service</th>
                    <th>HSN</th>
                    <th className="text-end">Ordered</th>
                    <th className="text-end">Already confirmed</th>
                    <th className="text-end">Gross Amount</th>
                    {gstMode === 'intra' && (<>
                      <th className="text-end">CGST</th>
                      <th className="text-end">SGST</th>
                    </>)}
                    {gstMode === 'inter' && <th className="text-end">IGST</th>}
                    <th className="text-end">TDS</th>
                    <th className="text-end">Amount with tax</th>
                    <th className="text-end">Net Payable (− TDS)</th>
                    <th>Delivery Date</th>
                    <th className="text-end" style={{ width: 130, position: 'sticky', right: 0, zIndex: 2, background: '#fff', boxShadow: '-2px 0 4px rgba(0,0,0,0.08)' }}>Completed now</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ line: l, over }) => (
                    <tr key={l.itemId} className={over ? 'table-danger' : ''}>
                      <td>
                        <div className="fw-semibold">{l.description}</div>
                        <div className="text-muted small">{fmtMoney(l.unitPrice, currency)} per {l.uom} · {fmtQty(l.open)} {l.uom} open</div>
                      </td>
                      <td>{l.hsnCode || '—'}</td>
                      <td className="text-end text-nowrap">{fmtQty(l.ordered)} {l.uom}</td>
                      <td className="text-end text-nowrap">{fmtQty(l.confirmed)} {l.uom}</td>
                      <td className="text-end">{l.grossValue != null ? fmtMoney(l.grossValue, currency) : '—'}</td>
                      {gstMode === 'intra' && (<>
                        <td className="text-end">{fmtGst(l.amount, l.cgstPercent, currency)}</td>
                        <td className="text-end">{fmtGst(l.amount, l.sgstPercent, currency)}</td>
                      </>)}
                      {gstMode === 'inter' && <td className="text-end">{fmtGst(l.amount, l.igstPercent, currency)}</td>}
                      <td className="text-end">{fmtTds(l.tdsAmount, l.tdsPct, l.tdsSection, currency)}</td>
                      <td className="text-end">{l.amountWithTax != null ? fmtMoney(l.amountWithTax, currency) : '—'}</td>
                      <td className="text-end">{netPayable(l.amountWithTax, l.tdsAmount) != null ? fmtMoney(netPayable(l.amountWithTax, l.tdsAmount), currency) : '—'}</td>
                      <td className="text-nowrap">{fmtDate(po.confirmedDeliveryDate)}</td>
                      <td className="text-end" style={{ position: 'sticky', right: 0, zIndex: 1, background: over ? '#f8d7da' : '#fff', boxShadow: '-2px 0 4px rgba(0,0,0,0.08)' }}>
                        <input
                          type="number" min="0" max={l.open} step="0.1" className="form-control form-control-sm text-end"
                          placeholder="0" value={form.qty[l.itemId] ?? ''} disabled={l.open <= 0 && !form.qty[l.itemId]}
                          aria-label={`Completed now for ${l.description}`}
                          onChange={(e) => patch({ qty: { ...form.qty, [l.itemId]: e.target.value } })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="fw-bold">
                    <td colSpan={gstMode === 'intra' ? 11 : 10}>Value of this entry</td>
                    <td className="text-end" style={{ position: 'sticky', right: 0, zIndex: 1, background: '#fff', boxShadow: '-2px 0 4px rgba(0,0,0,0.08)' }}>{fmtMoney(total, currency)}</td>
                  </tr>
                  <tr className="text-muted small">
                    <td colSpan={gstMode === 'intra' ? 11 : 10}>Net Payable (− TDS) — Amount with tax minus TDS, informational only, not what's posted to SAP</td>
                    <td className="text-end" style={{ position: 'sticky', right: 0, zIndex: 1, background: '#fff', boxShadow: '-2px 0 4px rgba(0,0,0,0.08)' }}>
                      {fmtMoney(rows.reduce((sum, r) => sum + (r.over ? 0 : (netPayable(r.line.amountWithTax, r.line.tdsAmount) ?? r.line.amount)), 0), currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
            {anyOver && <div className="small text-danger mt-2">A quantity is more than what is still open on the order.</div>}

            <div className="d-flex justify-content-end mt-3">
              <div className="d-flex align-items-center gap-2 px-2 py-1 rounded-pill" style={{ background: skipOcrValidation ? '#fef3c7' : '#f1f5f9', border: skipOcrValidation ? '1px solid #f59e0b' : '1px solid #cbd5e1' }}>
                <span className="small fw-semibold" style={{ color: skipOcrValidation ? '#b45309' : '#475569' }}>
                  <i className="fas fa-flask me-1" /> Testing Mode (Skip invoice OCR check)
                </span>
                <div className="form-check form-switch mb-0" style={{ minHeight: 'auto' }}>
                  <input
                    className="form-check-input" type="checkbox" role="switch" id="toggleSkipOcrSes"
                    checked={skipOcrValidation} onChange={(e) => handleToggleSkipOcr(e.target.checked)}
                    style={{ cursor: 'pointer', width: '2rem', height: '1.1rem' }}
                    title="Turn ON to upload any PDF as the invoice without the PO-number OCR check or its submit block"
                  />
                </div>
              </div>
            </div>
            {skipOcrValidation && (
              <div className="small mt-2 px-2 py-1" style={{ background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '6px', color: '#92400e' }}>
                Testing mode is on — the invoice PDF won't be checked against this PO's number, and a mismatch won't block submitting.
              </div>
            )}

            <div className="row g-3 mt-1">
              <div className="col-sm-4">
                <label className="form-label fw-bold small text-muted mb-1">Invoice number <span className="text-danger">*</span> <span className="fw-normal">(picked up from the invoice PDF, editable)</span></label>
                <input className="form-control" maxLength={50} value={form.invoiceNumber} onChange={(e) => patch({ invoiceNumber: e.target.value })} placeholder="INV-0912" />
                {invoiceNumberMissing && <div className="small text-danger mt-1">Enter the invoice number.</div>}
              </div>
              <div className="col-sm-8">
                <label className="form-label fw-bold small text-muted mb-1">Note to the buyer <span className="fw-normal">(optional)</span></label>
                <textarea className="form-control" rows={2} maxLength={500} value={form.note} onChange={(e) => patch({ note: e.target.value })} placeholder="Anything the approver should know" />
              </div>
              <div className="col-sm-6">
                <DocUploadCard
                  square
                  label="Proof"
                  hint="optional, PDF up to 10 MB"
                  accept=".pdf"
                  existingFile={form.existingFiles.find((f) => f.kind !== 'INVOICE') || null}
                  pendingFile={form.newFiles.find((f) => f._kind !== 'INVOICE') || null}
                  onPick={(file) => addFiles([file], 'PROOF')}
                  onView={() => setViewerFile(form.existingFiles.find((f) => f.kind !== 'INVOICE'))}
                  onRemoveExisting={() => removeExistingFile(form.existingFiles.find((f) => f.kind !== 'INVOICE'))}
                  onRemovePending={() => patch({ newFiles: form.newFiles.filter((f) => f._kind === 'INVOICE') })}
                />
              </div>
              <div className="col-sm-6">
                <DocUploadCard
                  square
                  label="Invoice"
                  hint="optional, PDF up to 10 MB"
                  accept=".pdf"
                  existingFile={form.existingFiles.find((f) => f.kind === 'INVOICE') || null}
                  pendingFile={form.newFiles.find((f) => f._kind === 'INVOICE') || null}
                  onPick={(file) => addFiles([file], 'INVOICE')}
                  onView={() => setViewerFile(form.existingFiles.find((f) => f.kind === 'INVOICE'))}
                  onRemoveExisting={() => { removeExistingFile(form.existingFiles.find((f) => f.kind === 'INVOICE')); patch({ invoiceCheck: null }); }}
                  onRemovePending={() => patch({ newFiles: form.newFiles.filter((f) => f._kind !== 'INVOICE'), invoiceCheck: null })}
                />
                {!skipOcrValidation && form.invoiceCheck?.status === 'CHECKING' && (
                  <div className="small text-muted mt-1">Checking the PO number on this invoice…</div>
                )}
                {!skipOcrValidation && form.invoiceCheck?.status === 'MATCHED' && (
                  <div className="small text-success mt-1">✓ PO number successfully matched ({form.invoiceCheck.extractedPoNumber})</div>
                )}
                {!skipOcrValidation && form.invoiceCheck?.status === 'NOT_MATCHED' && (
                  <div className="small text-danger mt-1">
                    ⚠ PO number not matched — this invoice says "{form.invoiceCheck.extractedPoNumber}", expected {po.poNumber}. Upload the correct invoice to continue, or use Testing Mode above.
                  </div>
                )}
                {!skipOcrValidation && form.invoiceCheck?.status === 'UNVERIFIED' && (
                  <div className="small text-muted mt-1">Couldn't automatically verify the PO number on this invoice.</div>
                )}
              </div>
            </div>

            {form.error && <div className="alert alert-danger py-2 small mt-3 mb-0">{form.error}</div>}
            {!canSubmit && !form.busy && (
              <div className="small text-muted mt-2 text-end">
                Can't save yet: {[
                  anyOver && 'a quantity is more than what is open on the order',
                  !anyQty && 'enter a quantity on at least one line',
                  periodBad && 'set a valid service period (from before to)',
                  invoiceNumberMissing && 'enter the invoice number',
                  invoicePoMismatch && "the invoice's PO number doesn't match (or turn on Testing Mode above)",
                ].filter(Boolean).join('; ')}.
              </div>
            )}

            <div className="d-flex justify-content-end gap-2 mt-3">
              <button type="button" className="btn btn-outline-secondary" onClick={() => setForm(null)} disabled={form.busy}>Cancel</button>
              <Button className="btn-outline-success" disabled={!canSubmit} loading={form.busy} onClick={() => submit(false)}>Save as draft</Button>
              <Button className="btn-success" disabled={!canSubmit} loading={form.busy} onClick={() => submit(true)}>Release for approval</Button>
            </div>
          </div>
        </div>

        <SecureDocumentViewer show={!!viewerFile} fetchUrl={viewerFile ? `/api/service-entry/files/${viewerFile.id}` : null} title={viewerFile?.filename} onClose={() => setViewerFile(null)} />
      </div>
    );
  }

  // ---------------------------------------------- list view

  return (
    <div className="fade-in-slide container-fluid py-4 text-start">
      <PageHeader
        onBack={onBack}
        title="Service Entry Sheets"
        actions={(
          <Button variant="outline-green" className="fw-bold shadow-sm" onClick={() => { setPoSearchQuery(''); loadPos(); setShowPoSelectModal(true); }}>
            <i className="fas fa-plus me-1"></i> Create Service Entry Sheet from PO
          </Button>
        )}
      />

      {notice && <div className={`alert alert-${notice.type} py-2 small`}>{notice.text}</div>}
      {posError && <div className="alert alert-danger py-2 small">{posError}</div>}

      <div className="card border-0 shadow-sm">
        <div className="card-body">
          <div className="d-flex justify-content-between align-items-center mb-2">
            <div className="fw-bold small text-uppercase text-muted">My entries</div>
            {sheets !== null && sheets.length > 0 && (
              <div className="d-flex gap-2">
                <input type="search" className="form-control form-control-sm" style={{ maxWidth: 260 }}
                  placeholder="Search entry, order or reference…" value={search} onChange={(e) => setSearch(e.target.value)} />
                <select className="form-select form-select-sm" style={{ maxWidth: 160 }}
                  value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter by status">
                  <option value="ALL">All statuses</option>
                  <option value="DRAFT">Draft</option>
                  <option value="RELEASED">Released</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REJECTED">Returned</option>
                </select>
                <DateRangeFilterControl {...dateFilter} style={{ minWidth: 180 }} />
              </div>
            )}
          </div>
          {sheets === null ? (
            <div className="text-muted small">Loading…</div>
          ) : sheetsError ? (
            <div className="alert alert-danger py-2 small mb-0">{sheetsError}</div>
          ) : sheets.length === 0 ? (
            <div className="text-muted small">No entries yet. Start one from a service order above.</div>
          ) : filteredSheets.length === 0 ? (
            <div className="text-muted small">{search ? `No entries match "${search}".` : 'No entries match this filter.'}</div>
          ) : (
            <div className="table-responsive">
              <table className="table align-middle mb-0">
                <thead>
                  <tr className="text-muted small"><th>Entry</th><th>Order</th><th className="text-end">Value</th><th>Status</th><th /></tr>
                </thead>
                <tbody>
                  {filteredSheets.map((s) => (
                    <React.Fragment key={s.id}>
                      <tr>
                        <td className="fw-semibold">
                          <button type="button" className="btn btn-link p-0 fw-semibold text-start" onClick={() => setOpenSheetId(openSheetId === s.id ? null : s.id)}>{s.number}</button>
                          <div className="text-muted small">{fmtDate(s.fromDate)} – {fmtDate(s.toDate)}</div>
                        </td>
                        <td>{s.poNumber}</td>
                        <td className="text-end">{fmtMoney(s.total, s.currency)}</td>
                        <td>
                          <StatusPill status={s.status} />
                          {(s.status === 'DRAFT' || s.status === 'REJECTED') && s.fillPercent != null && (
                            <div className="small text-muted mt-1">{s.fillPercent}% filled</div>
                          )}
                          {s.status === 'REJECTED' && <div className="small text-danger mt-1">{s.rejectComment}</div>}
                          {s.status === 'RELEASED' && <div className="small text-muted mt-1">Waiting for the buyer</div>}
                        </td>
                        <td className="text-end text-nowrap">
                          {(s.status === 'DRAFT' || s.status === 'REJECTED') && (
                            <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={() => openEdit(s)}>{s.status === 'REJECTED' ? 'Revise' : 'Edit'}</button>
                          )}
                          {s.status === 'DRAFT' && (
                            <>
                              <button type="button" className="btn btn-sm btn-success me-1" onClick={() => releaseFromList(s)}>Release</button>
                              <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => deleteDraft(s)}>Delete</button>
                            </>
                          )}
                        </td>
                      </tr>
                      {openSheetId === s.id && (
                        <tr>
                          <td colSpan={5} className="bg-light">
                            <LinesTable lines={s.lines} currency={s.currency} />
                            <div className="d-flex flex-wrap gap-4 mt-2 small">
                              {s.invoiceNumber && <div>Invoice number: <strong>{s.invoiceNumber}</strong></div>}
                              {s.note && <div>Note: {s.note}</div>}
                              <SapNumbers sheet={s} />
                            </div>
                            <FileLinks files={s.files} onView={setViewerFile} />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <SecureDocumentViewer show={!!viewerFile} fetchUrl={viewerFile ? `/api/service-entry/files/${viewerFile.id}` : null} title={viewerFile?.filename} onClose={() => setViewerFile(null)} />

      {showPoSelectModal && (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content" style={{ maxWidth: '650px' }}>
            <div className="custom-modal-header bg-light d-flex justify-content-between align-items-center">
              <h5 className="custom-modal-title text-dark fw-bold mb-0">
                <i className="fas fa-file-invoice text-success me-2"></i> Select Purchase Order
              </h5>
              <button className="custom-modal-close-btn" onClick={() => setShowPoSelectModal(false)}>&times;</button>
            </div>
            <div className="bg-white p-3 border-bottom">
              <input
                type="text"
                className="form-control form-control-sm"
                placeholder="Search by PO Number..."
                value={poSearchQuery}
                onChange={(e) => setPoSearchQuery(e.target.value)}
              />
            </div>
            <div className="custom-modal-body p-0">
              <div className="table-responsive" style={{ maxHeight: '350px' }}>
                <table className="table table-hover align-middle mb-0 text-start" style={{ fontSize: '12px' }}>
                  <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>
                    <tr>
                      <th className="ps-3 py-3">PO Number</th>
                      <th>Date</th>
                      <th className="text-end">Price</th>
                      <th className="text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pos === null ? (
                      <tr>
                        <td colSpan="4" className="text-center py-4 text-muted">
                          <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>
                          Loading acknowledged purchase orders...
                        </td>
                      </tr>
                    ) : (() => {
                      // pos is already ACKNOWLEDGED-only -- see servicePoIdsForVendor. Also hide
                      // anything with nothing left to confirm -- no point offering a PO to start
                      // a new sheet against once every line is already fully entered.
                      const eligible = pos
                        .filter((p) => Number(p.openValue) > 0)
                        .filter((p) => p.poNumber.toLowerCase().includes(poSearchQuery.toLowerCase()));
                      if (eligible.length === 0) {
                        return (
                          <tr>
                            <td colSpan="4" className="text-center py-4 text-muted">
                              <i className="fas fa-info-circle me-1"></i>
                              {poSearchQuery ? 'No orders match your search.' : 'No acknowledged orders with anything left to confirm -- acknowledge one on the Purchase Orders screen first.'}
                            </td>
                          </tr>
                        );
                      }
                      return eligible.map((po) => (
                        <tr key={po.id}>
                          <td className="ps-3 fw-bold text-success">{po.poNumber}</td>
                          <td>{fmtDate(po.poDate)}</td>
                          <td className="text-end">{fmtMoney(po.totalValue, po.currency)}</td>
                          <td className="text-center">
                            <Button variant="green" className="btn-sm py-1 px-3 fw-bold" style={{ borderRadius: '6px', fontSize: '11px' }} onClick={() => selectPoForEntry(po)}>
                              Select
                            </Button>
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="custom-modal-footer bg-light p-3 d-flex justify-content-end">
              <button className="btn btn-outline-secondary btn-sm fw-bold px-4 shadow-sm" onClick={() => setShowPoSelectModal(false)} style={{ borderRadius: '8px' }}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
