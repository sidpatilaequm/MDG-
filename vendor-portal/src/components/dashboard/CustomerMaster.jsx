import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import axios from 'axios';
import FormField from '../common/FormField';
import './customer-review.css';
import CustomerQualification from './CustomerQualification';
import { ApplicationBanner, ApplicationDecision, CustomerAnswers } from './CustomerApplication';
import { downloadFile } from '../../utils/portalApi';
import SecureDocumentViewer from '../common/SecureDocumentViewer';

// Step 1 documents: what we read from each, and friendly names for the fields they fill in.
const STEP1_DOCS = [
  { code: 'gst_cert', name: 'GST certificate', hint: 'REG-06. Fills the name, address, PIN, state, GSTIN, PAN and GST details.',
    ocr: { gstin: 'GSTIN', legal_name: 'Legal name', trade_name: 'Trade name', address: 'Address' } },
  { code: 'pan_cert', name: 'PAN card', hint: 'Verified with the Income Tax Department, and matched against the GSTIN.',
    ocr: { pan: 'PAN', name: 'Name' } },
  { code: 'cheque', name: 'Cancelled cheque', hint: 'Account checked live with a one-rupee penny drop.',
    ocr: { acct_holder: 'Account name', bank_acct: 'Account number', ifsc: 'IFSC', bank_name: 'Bank' } },
  { code: 'inc_cert', name: 'Certificate of Incorporation (COI)', optional: 'Needed for companies and LLPs',
    hint: 'CIN or LLPIN, verified with the Ministry of Corporate Affairs (company name, date, directors).',
    ocr: { cin: 'CIN / LLPIN', company: 'Company', incorporated_on: 'Incorporated on' } },
  { code: 'msme_cert', name: 'MSME / Udyam certificate', optional: 'If registered as MSME',
    hint: 'Udyam number verified on the Udyam portal; fills the Udyam number and enterprise type.',
    ocr: { udyam: 'Udyam number', enterprise: 'Enterprise', enterprise_type: 'Type' } },
];
const FIELD_LABELS = {
  name1: 'Name', name2: 'Name 2', search_term: 'Search term', gstin: 'GSTIN', pan: 'PAN', region: 'State',
  country: 'Country', gst_status: 'GST status', gst_reg_date: 'GST registration date', constitution: 'Constitution',
  gst_reg_type: 'GST registration type', house_no: 'House no.', street: 'Street', street2: 'Street 2',
  district: 'District', city: 'City', postal_code: 'PIN', area_tier: 'Area tier', ifsc: 'IFSC',
  bank_acct: 'Account number', acct_holder: 'Account holder', bank_name: 'Bank name', bank_country: 'Bank country',
  cin: 'CIN', udyam: 'Udyam number', msme_type: 'MSME type',
};

// The steps in the order they're shown. Ids are fixed (validation messages point at them); the number is the position here.
const STEPS = [['0', 'Documents & qualification'], ['1', 'General data'], ['2', 'Tax & GST'], ['3', 'Finance (company code)'], ['4', 'Sales area'], ['5', 'Bank'], ['6', 'SAP export']];
// Messages about the qualification part still come with their own id, 7; it is shown inside the first step.
const tabOf = (id) => (String(id) === '7' ? '0' : String(id));
// The sections of the review dialog, top to bottom: element id, name, validation ids counted on its button.
const REVIEW_SECTIONS = [['rv-0', 'Documents', ['0', '7']], ['rv-answers', 'Questionnaire answers', []], ['rv-1', 'General data', ['1']], ['rv-2', 'Tax & GST', ['2']],
  ['rv-3', 'Finance', ['3']], ['rv-4', 'Sales area', ['4']], ['rv-5', 'Bank', ['5']], ['rv-assessment', 'Our assessment', []]];

// Indian GST State Codes
const GST_STATES = {
  "01": "01 — Jammu & Kashmir", "02": "02 — Himachal Pradesh", "03": "03 — Punjab", "04": "04 — Chandigarh",
  "05": "05 — Uttarakhand", "06": "06 — Haryana", "07": "07 — Delhi", "08": "08 — Rajasthan",
  "09": "09 — Uttar Pradesh", "10": "10 — Bihar", "11": "11 — Sikkim", "12": "12 — Arunachal Pradesh",
  "13": "13 — Nagaland", "14": "14 — Manipur", "15": "15 — Mizoram", "16": "16 — Tripura",
  "17": "17 — Meghalaya", "18": "18 — Assam", "19": "19 — West Bengal", "20": "20 — Jharkhand",
  "21": "21 — Odisha", "22": "22 — Chhattisgarh", "23": "23 — Madhya Pradesh", "24": "24 — Gujarat",
  "26": "26 — Dadra & Nagar Haveli", "27": "27 — Maharashtra", "29": "29 — Karnataka",
  "30": "30 — Goa", "31": "31 — Lakshadweep", "32": "32 — Kerala", "33": "33 — Tamil Nadu",
  "34": "34 — Puducherry", "35": "35 — Andaman & Nicobar", "36": "36 — Telangana",
  "37": "37 — Andhra Pradesh", "38": "38 — Ladakh"
};

const MOD36_CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

function computeGstCheckDigit(gstin14) {
  if (!gstin14 || gstin14.length !== 14) return null;
  let factor = 1;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const char = gstin14[i].toUpperCase();
    const codePoint = MOD36_CHARS.indexOf(char);
    if (codePoint === -1) return null;
    const prod = codePoint * factor;
    factor = factor === 1 ? 2 : 1; // weights alternate 1, 2, 1, 2... starting with 1, as on the server
    sum += Math.floor(prod / 36) + (prod % 36);
  }
  const checkCode = (36 - (sum % 36)) % 36;
  return MOD36_CHARS[checkCode];
}

/**
 * Two uses. Customer Master: the table of customers, and one customer's data to look at.
 * With `reviewId`: the dialog in Work Flow Approval, where an approver checks an online application, fills in
 * what is missing and decides. That dialog is the only place where customer data is edited and approved.
 */
export default function CustomerMaster({ onBack, reviewId, canDecide = false, onClose, onDecided }) {
  const review = !!reviewId;
  const [view, setView] = useState(review ? 'detail' : 'list'); // 'list' | 'detail'
  const [loadError, setLoadError] = useState('');
  const [viewerDoc, setViewerDoc] = useState(null); // the document open in the viewer
  const [emptyCount, setEmptyCount] = useState(0);
  const reviewBody = useRef(null);
  const qualFlush = useRef({}); // the questionnaire parts save on their own; these save what is still waiting
  const [requests, setRequests] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');

  // Multi-select & Delete State
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [showBatchDeleteModal, setShowBatchDeleteModal] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Active Request State
  const [currentId, setCurrentId] = useState(null);
  const [currentReq, setCurrentReq] = useState(null);
  const [activeTab, setActiveTab] = useState('1');
  const [autosaveStatus, setAutosaveStatus] = useState('All changes saved');
  const [gstHighlightFields, setGstHighlightFields] = useState([]);
  const [uploadingDoc, setUploadingDoc] = useState(null);
  const [meta, setMeta] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  // Debounced Autosave ref
  const autosaveTimerRef = useRef(null);
  const unsavedRef = useRef(null); // the request as typed, until a save of it starts
  const savingRef = useRef(null); // the save on its way, if any

  // PIN code auto-fill: the latest request (so an async lookup merges into current edits, not a
  // stale copy), the PIN's localities for the pick list, and the tier we last suggested (so a tier
  // the user picked by hand is never overwritten).
  const latestReqRef = useRef(null);
  const tierSuggestedRef = useRef(null);
  const [pinInfo, setPinInfo] = useState(null);
  const [pinLookup, setPinLookup] = useState('idle'); // idle | loading | found | notfound
  const AREA_TIERS = ['Tier 1', 'Tier 2', 'Tier 3'];
  const [salesAreas, setSalesAreas] = useState([]);
  const [transporters, setTransporters] = useState([]);
  useEffect(() => {
    axios.get('/api/transport/sales-areas').then(r => setSalesAreas(r.data)).catch(() => {});
    axios.get('/api/transport/transporters').then(r => setTransporters(r.data)).catch(() => {});
  }, []);

  // Load Metadata
  useEffect(() => {
    axios.get('/api/customer-master/meta')
      .then(res => setMeta(res.data))
      .catch(err => console.error("Failed to load customer metadata:", err));
  }, []);

  // Load Requests List
  const loadRequests = () => {
    setLoadingList(true);
    axios.get('/api/customer-master/requests', {
      params: { q: searchQuery, status: statusFilter }
    })
      .then(res => setRequests(res.data || []))
      .catch(err => console.error("Failed to load requests:", err))
      .finally(() => setLoadingList(false));
  };

  useEffect(() => {
    if (review) openRequest(reviewId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reviewId]);

  useEffect(() => {
    if (view === 'list') {
      loadRequests();
    }
  }, [view, statusFilter]);

  // Handle Search submit
  const handleSearch = (e) => {
    e.preventDefault();
    loadRequests();
  };

  // Open Request
  const openRequest = (id) => {
    setCurrentId(id);
    setView('detail');
    setActiveTab('0');
    setAutosaveStatus('Loading...');
    axios.get(`/api/customer-master/requests/${id}`)
      .then(res => {
        setCurrentReq(res.data);
        setAutosaveStatus('All changes saved');
      })
      .catch(err => {
        console.error("Failed to load request:", err);
        setLoadError(err.response?.status === 404 ? 'This application no longer exists.' : 'The application could not be loaded. Please try again.');
        setAutosaveStatus('Error loading request');
      });
  };

  // Delete single request
  const confirmDelete = () => {
    if (!deleteTarget) return;
    setDeleting(true);
    axios.delete(`/api/customer-master/requests/${deleteTarget.id}?force=true`)
      .then(res => {
        setToastMsg(res.data?.message || 'Customer request deleted successfully');
        setDeleteTarget(null);
        setSelectedIds(prev => prev.filter(id => id !== deleteTarget.id));
        if (view === 'detail') {
          setView('list');
          setCurrentReq(null);
          setCurrentId(null);
        }
        loadRequests();
        setTimeout(() => setToastMsg(null), 5000);
      })
      .catch(err => {
        console.error("Delete failed:", err);
        alert(err.response?.data?.detail || "Failed to delete customer request");
      })
      .finally(() => setDeleting(false));
  };

  // Batch delete selected requests
  const confirmBatchDelete = () => {
    if (selectedIds.length === 0) return;
    setDeleting(true);
    axios.post('/api/customer-master/requests/batch-delete', { ids: selectedIds, force: true })
      .then(res => {
        setToastMsg(`Successfully deleted ${res.data?.deleted_count || selectedIds.length} customer request(s)`);
        setShowBatchDeleteModal(false);
        setSelectedIds([]);
        loadRequests();
        setTimeout(() => setToastMsg(null), 5000);
      })
      .catch(err => {
        console.error("Batch delete failed:", err);
        alert(err.response?.data?.detail || "Failed to delete selected requests");
      })
      .finally(() => setDeleting(false));
  };

  const handleToggleSelectAll = (e) => {
    if (e.target.checked) {
      setSelectedIds(requests.map(r => r.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleSelectOne = (id, e) => {
    e.stopPropagation();
    setSelectedIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    );
  };

  // Trigger Autosave
  const triggerAutosave = (updated) => {
    latestReqRef.current = updated;
    setCurrentReq(updated);
    setAutosaveStatus('Saving...');
    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }
    unsavedRef.current = updated;
    autosaveTimerRef.current = setTimeout(() => saveRequest(updated), 700);
  };

  // Saves now. Resolves to false if it didn't work.
  const saveRequest = (updated) => {
    unsavedRef.current = null;
    const payload = {
      general: {
        bp_grouping: updated.bp_grouping,
        bp_category: updated.bp_category,
        title: updated.title,
        name1: updated.name1,
        name2: updated.name2,
        search_term: updated.search_term,
        language: updated.language,
        house_no: updated.house_no,
        street: updated.street,
        street2: updated.street2,
        district: updated.district,
        city: updated.city,
        postal_code: updated.postal_code,
        country: updated.country,
        region: updated.region,
        area_tier: updated.area_tier,
        phone: updated.phone,
        mobile: updated.mobile,
        email: updated.email,
        contact_person: updated.contact_person,
        tan: updated.tan,
        bank_branch: updated.bank_branch,
        gstin: updated.gstin,
        pan: updated.pan,
        gst_reg_type: updated.gst_reg_type,
        gst_status: updated.gst_status,
        gst_reg_date: updated.gst_reg_date,
        constitution: updated.constitution,
        cin: updated.cin,
        udyam: updated.udyam,
        msme_type: updated.msme_type,
        bank_country: updated.bank_country,
        ifsc: updated.ifsc,
        bank_acct: updated.bank_acct,
        acct_holder: updated.acct_holder,
        bank_name: updated.bank_name
      },
      company_code: updated.company_code_data,
      sales_area: updated.sales_area_data,
      tax_classifications: updated.tax_classifications
    };

    savingRef.current = axios.put(`/api/customer-master/requests/${updated.id}`, payload)
      .then(() => {
        // Re-fetch computed validation issues
        axios.get(`/api/customer-master/requests/${updated.id}`)
          .then(res => {
            setCurrentReq(prev => ({
              ...prev,
              validation_issues: res.data.validation_issues,
              tab_issue_counts: res.data.tab_issue_counts
            }));
            setAutosaveStatus('All changes saved');
          });
        return true;
      })
      .catch(err => {
        console.error("Autosave failed:", err);
        setAutosaveStatus('Autosave failed');
        if (!unsavedRef.current) unsavedRef.current = updated;
        return false;
      });
    return savingRef.current;
  };

  // Saves whatever is still waiting. Needed before anything that reloads the request, or it would be lost.
  const flushAutosave = async () => {
    clearTimeout(autosaveTimerRef.current);
    if (savingRef.current) await savingRef.current;
    const waiting = unsavedRef.current;
    if (!waiting || waiting.id !== latestReqRef.current?.id) return true;
    const ok = await saveRequest(waiting);
    if (!ok) alert('Your last changes could not be saved. Check your connection and try again.');
    return ok;
  };

  // Field change helper
  const handleFieldChange = (section, field, value) => {
    if (!currentReq) return;
    let updated;
    if (section === 'general') {
      updated = { ...currentReq, [field]: value };
      // Auto PAN from GSTIN
      if (field === 'gstin' && value && value.length >= 12) {
        updated.pan = value.substring(2, 12).toUpperCase();
        updated.region = value.substring(0, 2);
      }
      // Auto search term
      if (field === 'name1' && (!currentReq.search_term || currentReq.search_term === (currentReq.name1 || '').split(' ')[0])) {
        updated.search_term = (value || '').split(' ')[0].substring(0, 20).toUpperCase();
      }
      if (field === 'postal_code') {
        const pin = String(value || '').trim();
        if (/^[1-9]\d{5}$/.test(pin)) {
          lookupPin(pin, true);
        } else {
          setPinInfo(null);
          setPinLookup('idle');
        }
      }
    } else if (section === 'company_code') {
      updated = {
        ...currentReq,
        company_code_data: { ...(currentReq.company_code_data || {}), [field]: value }
      };
    } else if (section === 'sales_area') {
      updated = {
        ...currentReq,
        sales_area_data: { ...(currentReq.sales_area_data || {}), [field]: value }
      };
      // Changing one of the three by hand means the request no longer follows the chosen sales area.
      if (['sales_org', 'dist_channel', 'division'].includes(field)) updated.sales_area_data.sales_area_id = null;
    }
    triggerAutosave(updated);
  };

  // A sales area brings its sales, finance and tax values along. Values it doesn't define stay as they are.
  const applySalesArea = (id) => {
    const area = salesAreas.find(a => a.id === id);
    const { company_code, recon_account, fin_pay_terms, tax_class, ...sales } = area?.data || {};
    const given = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v));
    triggerAutosave({
      ...currentReq,
      sales_area_data: { ...(currentReq.sales_area_data || {}), ...given(sales), sales_area_id: id || null },
      company_code_data: { ...(currentReq.company_code_data || {}), ...given({ company_code, recon_account, fin_pay_terms }) },
      tax_classifications: tax_class ? (currentReq.tax_classifications || []).map(t => ({ ...t, tax_class })) : currentReq.tax_classifications,
    });
  };

  // PIN code lookup. With fill=true it fills District, City, State and Country, and suggests a tier
  // (only when the tier is empty or still the one we suggested last time).
  const lookupPin = (pin, fill) => {
    setPinLookup('loading');
    axios.get(`/api/customer-master/pincode/${pin}`)
      .then(res => {
        const info = res.data;
        setPinInfo(info);
        setPinLookup('found');
        if (!fill) return;
        const base = latestReqRef.current;
        if (!base || String(base.postal_code || '').trim() !== pin) return; // PIN changed meanwhile
        const next = {
          ...base,
          district: info.district,
          city: info.city,
          region: info.region,
          country: info.country,
          // Zone and first-choice transporter follow the PIN; both can be changed in Sales area.
          sales_area_data: { ...(base.sales_area_data || {}), transport_zone: info.transport_zone || null, transporter_id: info.transporters?.[0]?.id || null },
        };
        if (!base.area_tier || base.area_tier === tierSuggestedRef.current) {
          next.area_tier = info.suggested_tier;
          tierSuggestedRef.current = info.suggested_tier;
        }
        setGstHighlightFields(['district', 'city', 'region', 'area_tier']);
        triggerAutosave(next);
        setToastMsg(`PIN ${pin}: ${info.city}, ${info.state} filled in.`);
        setTimeout(() => setToastMsg(null), 4000);
      })
      .catch(() => {
        setPinInfo(null);
        setPinLookup('notfound');
      });
  };

  // When a saved request is opened, load its PIN's localities for the pick list (no auto-fill).
  useEffect(() => {
    latestReqRef.current = currentReq;
    const pin = String(currentReq?.postal_code || '').trim();
    if (currentReq?.id && /^[1-9]\d{5}$/.test(pin) && pinInfo?.pin !== pin) {
      tierSuggestedRef.current = null;
      lookupPin(pin, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentReq?.id]);

  // In the review dialog, fields without a value are marked, so the approver sees what is left to fill in.
  useEffect(() => {
    if (!review || !reviewBody.current) return;
    let n = 0;
    reviewBody.current.querySelectorAll('.rv-fill input:not([type=checkbox]):not([type=file]):not([readonly]), .rv-fill select:not([data-helper]), .rv-fill textarea').forEach((el) => {
      const empty = !String(el.value || '').trim();
      el.toggleAttribute('data-empty', empty);
      if (empty) n += 1;
    });
    if (n !== emptyCount) setEmptyCount(n);
  });

  // Document Upload
  const handleDocUpload = async (docType, file) => {
    if (!file || !currentReq) return;
    setUploadingDoc(docType);
    // Save what was typed first: a later autosave would write the old values back over what the document fills in.
    if (!(await flushAutosave())) { setUploadingDoc(null); return; }
    const formData = new FormData();
    formData.append('file', file);

    axios.post(`/api/customer-master/requests/${currentReq.id}/documents/${docType}`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' }
    })
      .then(res => {
        // Reload request to get updated documents list and issues
        return axios.get(`/api/customer-master/requests/${currentReq.id}`)
          .then(r => {
            latestReqRef.current = r.data;
            setCurrentReq(r.data);
            const filled = res.data?.filled || [];
            if (filled.length > 0) {
              setGstHighlightFields(filled);
              setToastMsg(`Read and verified. Filled in: ${filled.map(f => FIELD_LABELS[f] || f).join(', ')}.`);
            } else {
              setToastMsg(`Uploaded: ${res.data?.extract_note || 'done'}`);
            }
            setTimeout(() => setToastMsg(null), 6000);
            if (r.data?.postal_code) lookupPin(String(r.data.postal_code), false);
          });
      })
      .catch(err => {
        console.error("Doc upload error:", err);
        alert(err.response?.data?.detail || "Failed to upload document.");
      })
      .finally(() => setUploadingDoc(null));
  };

  // Recording the SAP number of an approved customer
  const handleStatusChange = (newStatus, bpNo = null) => {
    if (!currentReq) return;
    axios.post(`/api/customer-master/requests/${currentReq.id}/status`, {
      status: newStatus,
      sap_bp_number: bpNo
    })
      .then(() => {
        openRequest(currentReq.id);
      })
      .catch(err => alert("Failed to update status: " + (err.response?.data?.detail || err.message)));
  };

  // Export File (CSV / JSON)
  const handleExport = (fmt) => {
    if (!currentReq) return;
    downloadFile(`/api/customer-master/requests/${currentReq.id}/export?format=${fmt}`, `${currentReq.request_no}_SAP_CMR.${fmt}`);
  };

  // What we know about transport to the customer's PIN, shown under the transporter field.
  const serving = pinInfo?.transporters || [];
  const chosenRates = serving.find(t => t.id === currentReq?.sales_area_data?.transporter_id)?.rates || [];
  const transportHint = pinInfo?.pin
    ? `${serving.length} ${serving.length === 1 ? 'transporter serves' : 'transporters serve'} ${pinInfo.pin}. ${chosenRates.length ? `Approved freight: ${chosenRates.map(r => `₹${r.rate} ${r.basis.toLowerCase()} (${r.truck_load})`).join('; ')}.` : 'No approved freight rate for the chosen transporter.'}`
    : 'Assigned from the customer PIN. You can change it.';

  const tabCounts = currentReq?.tab_issue_counts || {};

  // Live GSTIN checksum check
  const gstinVal = currentReq?.gstin || '';
  const isGstinChecksumOk = gstinVal.length === 15 && computeGstCheckDigit(gstinVal.substring(0, 14)) === gstinVal[14];

  // ===================================================================== //
  // Reusable Modals & Alerts
  // ===================================================================== //
  const renderModals = () => (
    <>
      {/* On the page itself, not inside the review dialog, which would limit its size */}
      {viewerDoc && createPortal(
        <SecureDocumentViewer show fetchUrl={`/api/customer-master/requests/${currentReq.id}/documents/${viewerDoc.id}/file`} title={viewerDoc.title} onClose={() => setViewerDoc(null)} />,
        document.body,
      )}

      {/* Toast Alert */}
      {toastMsg && (
        <div className="position-fixed top-0 end-0 p-3" style={{ zIndex: 10900 }}>
          <div className="alert alert-success shadow-lg border-0 d-flex align-items-center gap-2 py-2 px-3 rounded-3">
            <i className="fas fa-check-circle fs-5 text-success"></i>
            <span className="fw-medium text-dark">{toastMsg}</span>
          </div>
        </div>
      )}

      {/* Delete Single Confirmation Modal */}
      {deleteTarget && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10500 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              <div className="modal-header bg-danger text-white border-0 py-3 px-4">
                <h5 className="modal-title fw-bold d-flex align-items-center gap-2 mb-0">
                  <i className="fas fa-trash-alt"></i>
                  <span>Delete Customer Request</span>
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => !deleting && setDeleteTarget(null)}
                  disabled={deleting}
                ></button>
              </div>
              <div className="modal-body p-4">
                <p className="text-dark mb-3">
                  Are you sure you want to permanently delete customer request <strong>{deleteTarget.request_no}</strong>?
                </p>
                <div className="bg-light p-3 rounded-3 mb-3 border">
                  <div className="small text-muted mb-1">Customer / Entity:</div>
                  <div className="fw-semibold text-dark">{deleteTarget.name1 || <span className="text-muted fst-italic">Unnamed draft</span>}</div>
                  {deleteTarget.gstin && <div className="small text-muted mt-1">GSTIN: <span className="font-monospace">{deleteTarget.gstin}</span></div>}
                  <div className="small text-muted mt-1">Status: <span className="badge bg-secondary">{deleteTarget.status}</span></div>
                </div>
                <div className="alert alert-warning py-2 px-3 small d-flex align-items-center gap-2 mb-0">
                  <i className="fas fa-exclamation-triangle text-warning"></i>
                  <span>All general, tax, finance, and document records for this request will be permanently removed.</span>
                </div>
              </div>
              <div className="modal-footer border-0 bg-light px-4 py-3">
                <button
                  type="button"
                  className="btn btn-outline-secondary px-3"
                  onClick={() => setDeleteTarget(null)}
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger px-4 fw-semibold d-flex align-items-center gap-2"
                  onClick={confirmDelete}
                  disabled={deleting}
                >
                  {deleting ? (
                    <>
                      <span className="spinner-border spinner-border-sm" role="status"></span>
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-trash-alt"></i>
                      <span>Yes, Delete</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Batch Delete Confirmation Modal */}
      {showBatchDeleteModal && (
        <div className="modal show d-block" tabIndex="-1" style={{ backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 10500 }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
              <div className="modal-header bg-danger text-white border-0 py-3 px-4">
                <h5 className="modal-title fw-bold d-flex align-items-center gap-2 mb-0">
                  <i className="fas fa-trash-alt"></i>
                  <span>Delete {selectedIds.length} Selected Requests</span>
                </h5>
                <button
                  type="button"
                  className="btn-close btn-close-white"
                  onClick={() => !deleting && setShowBatchDeleteModal(false)}
                  disabled={deleting}
                ></button>
              </div>
              <div className="modal-body p-4">
                <p className="text-dark mb-3">
                  Are you sure you want to permanently delete <strong>{selectedIds.length}</strong> selected customer requests?
                </p>
                <div className="alert alert-warning py-2 px-3 small d-flex align-items-center gap-2 mb-0">
                  <i className="fas fa-exclamation-triangle text-warning"></i>
                  <span>All selected customer master requests, associated child records, and documents will be deleted. This action cannot be undone.</span>
                </div>
              </div>
              <div className="modal-footer border-0 bg-light px-4 py-3">
                <button
                  type="button"
                  className="btn btn-outline-secondary px-3"
                  onClick={() => setShowBatchDeleteModal(false)}
                  disabled={deleting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger px-4 fw-semibold d-flex align-items-center gap-2"
                  onClick={confirmBatchDelete}
                  disabled={deleting}
                >
                  {deleting ? (
                    <>
                      <span className="spinner-border spinner-border-sm" role="status"></span>
                      <span>Deleting...</span>
                    </>
                  ) : (
                    <>
                      <i className="fas fa-trash-alt"></i>
                      <span>Delete All Selected</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );

  // ===================================================================== //
  // Render: Requests List View (Screenshot 3)
  // ===================================================================== //
  if (view === 'list') {
    return (
      <div className="container-fluid py-4 px-4 bg-light min-vh-100">
        {renderModals()}

        {/* Top Header */}
        <div className="d-flex justify-content-between align-items-center mb-3">
          <div>
            <button
              type="button"
              className="btn btn-link text-decoration-none text-muted p-0 mb-1 d-flex align-items-center gap-1"
              onClick={onBack}
            >
              <i className="fas fa-arrow-left"></i>
              <span>Back</span>
            </button>
            <h2 className="fw-bold mb-1 text-dark" style={{ letterSpacing: '-0.02em' }}>
              Customer Master
            </h2>
            <p className="text-muted small mb-0">
              All customers and their data. New applications are approved in Work Flow Approval.
            </p>
          </div>
        </div>

        {/* Filter Card */}
        <div className="card border-0 shadow-sm rounded-3 mb-4">
          <div className="card-body p-3">
            <form onSubmit={handleSearch} className="row g-2 align-items-center">
              <div className="col-md-9">
                <div className="input-group">
                  <span className="input-group-text bg-white border-end-0 text-muted">
                    <i className="fas fa-search"></i>
                  </span>
                  <input
                    type="text"
                    className="form-control border-start-0 ps-0"
                    placeholder="Search by name, GSTIN or request number (e.g. Lakshmi or 29AAKCL)"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                  />
                </div>
              </div>
              <div className="col-md-3 d-flex gap-2">
                <select
                  className="form-select"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="ALL">All Statuses</option>
                  <option value="REVIEW">Waiting for approval</option>
                  <option value="APPROVED">Approved</option>
                  <option value="REJECTED">Rejected</option>
                  <option value="DRAFT">Draft</option>
                  <option value="CREATED_IN_SAP">Created in SAP</option>
                </select>
                <button type="submit" className="btn btn-outline-secondary px-3">
                  Search
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Batch Selection Action Bar */}
        {selectedIds.length > 0 && (
          <div className="alert alert-light border border-danger-subtle d-flex justify-content-between align-items-center mb-3 py-2 px-3 rounded-3 shadow-sm">
            <span className="fw-semibold text-dark small d-flex align-items-center gap-2">
              <i className="fas fa-check-circle text-primary"></i>
              {selectedIds.length} request{selectedIds.length > 1 ? 's' : ''} selected
            </span>
            <div className="d-flex gap-2">
              <button
                type="button"
                className="btn btn-sm btn-outline-secondary"
                onClick={() => setSelectedIds([])}
              >
                Clear selection
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger d-flex align-items-center gap-1 px-3 fw-medium"
                onClick={() => setShowBatchDeleteModal(true)}
              >
                <i className="fas fa-trash-alt me-1"></i>
                <span>Delete selected ({selectedIds.length})</span>
              </button>
            </div>
          </div>
        )}

        {/* Table Card */}
        <div className="card border-0 shadow-sm rounded-3 overflow-hidden">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light text-uppercase small text-muted" style={{ fontSize: '11px', letterSpacing: '0.04em' }}>
                <tr>
                  <th className="ps-4 py-3" style={{ width: '44px' }}>
                    <input
                      type="checkbox"
                      className="form-check-input"
                      checked={requests.length > 0 && selectedIds.length === requests.length}
                      onChange={handleToggleSelectAll}
                      aria-label="Select all requests"
                    />
                  </th>
                  <th className="py-3">REQUEST</th>
                  <th className="py-3">CUSTOMER</th>
                  <th className="py-3">GSTIN / PAN</th>
                  <th className="py-3">LOCATION</th>
                  <th className="py-3">CONTACT</th>
                  <th className="py-3">BANK</th>
                  <th className="py-3">STATUS</th>
                  <th className="py-3">UPDATED</th>
                  <th className="pe-4 py-3 text-end">ACTION</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {loadingList ? (
                  <tr>
                    <td colSpan="10" className="text-center py-5 text-muted">
                      <div className="spinner-border spinner-border-sm text-primary me-2"></div>
                      Loading customer requests...
                    </td>
                  </tr>
                ) : requests.length === 0 ? (
                  <tr>
                    <td colSpan="10" className="text-center py-5 text-muted">
                      <i className="fas fa-id-card fa-3x mb-3 text-secondary d-block opacity-50"></i>
                      No customers found.
                    </td>
                  </tr>
                ) : (
                  requests.map((r) => {
                    const isDraft = r.status === 'DRAFT';
                    const isSubmitted = r.status === 'SUBMITTED';
                    const isApproved = r.status === 'APPROVED' || r.status === 'CREATED_IN_SAP';
                    const isSelected = selectedIds.includes(r.id);
                    return (
                      <tr
                        key={r.id}
                        style={{ cursor: 'pointer' }}
                        className={isSelected ? 'table-active' : ''}
                        onClick={() => openRequest(r.id)}
                      >
                        <td className="ps-4" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            className="form-check-input"
                            checked={isSelected}
                            onChange={(e) => handleToggleSelectOne(r.id, e)}
                            aria-label={`Select request ${r.request_no}`}
                          />
                        </td>
                        <td className="fw-semibold text-primary">
                          {r.request_no}
                        </td>
                        <td>
                          <div className="fw-semibold text-dark">
                            {r.name1 || <span className="text-muted fst-italic">Unnamed draft</span>}
                          </div>
                          {r.name2 && <div className="text-muted small">{r.name2}</div>}
                        </td>
                        <td className="text-monospace small">
                          <div>{r.gstin || '—'}</div>
                          {r.pan && <div className="text-muted">{r.pan}</div>}
                        </td>
                        <td className="small">
                          <div>{r.city || '—'}</div>
                          <div className="text-muted">{[GST_STATES[r.region]?.split(' — ')[1], r.postal_code].filter(Boolean).join(' ')}</div>
                        </td>
                        <td className="small">
                          <div>{r.contact_person || '—'}</div>
                          {r.mobile && <div className="text-muted">{r.mobile}</div>}
                          {r.email && <div className="text-muted">{r.email}</div>}
                        </td>
                        <td className="small">
                          <div>{r.bank_name || '—'}</div>
                          {r.ifsc && <div className="text-muted">{r.ifsc}</div>}
                        </td>
                        <td>
                          <span className={`badge rounded-pill px-2 py-1 fw-semibold ${
                            isDraft ? 'bg-light text-dark border' :
                            r.status === 'REVIEW' ? 'bg-warning bg-opacity-25 text-dark border border-warning' :
                            isSubmitted ? 'bg-info bg-opacity-10 text-info border border-info' :
                            isApproved ? 'bg-success bg-opacity-10 text-success border border-success' : 'bg-secondary'
                          }`}>
                            {r.status === 'CREATED_IN_SAP' ? `SAP: ${r.sap_bp_number || 'Live'}` : r.status === 'REVIEW' ? 'WAITING FOR APPROVAL' : r.status}
                          </span>
                        </td>
                        <td className="text-muted small">
                          {r.updated_at ? new Date(r.updated_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'}
                        </td>
                        <td className="pe-4 text-end" onClick={(e) => e.stopPropagation()}>
                          <div className="d-inline-flex align-items-center gap-2">
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-primary"
                              onClick={() => openRequest(r.id)}
                            >
                              Open &rarr;
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-danger"
                              title={`Delete ${r.request_no}`}
                              onClick={() => setDeleteTarget(r)}
                            >
                              <i className="fas fa-trash-alt"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  // ===================================================================== //
  // Render: 6-Step Request Form (Screenshots 4 & 5)
  // ===================================================================== //
  if (!currentReq) {
    if (review) {
      return (
        <div className="custom-modal-overlay">
          <div className="custom-modal-content p-4 text-center" role="dialog" aria-modal="true">
            {loadError ? <p className="mb-3">{loadError}</p> : <div className="spinner-border text-primary my-4"></div>}
            <div><button type="button" className="btn btn-outline-secondary btn-sm" onClick={onClose}>Close</button></div>
          </div>
        </div>
      );
    }
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-primary"></div>
      </div>
    );
  }

  const application = currentReq.application; // set when the customer applied online
  const isEditable = review && canDecide && !!application && currentReq.status === 'REVIEW';
  const show = (id) => (review ? id !== '6' : activeTab === id); // the dialog shows everything on one page
  const removeDoc = async (docId) => {
    if (!window.confirm('Remove this document?') || !(await flushAutosave())) return;
    axios.delete(`/api/customer-master/requests/${currentReq.id}/documents/${docId}`)
      .then(() => axios.get(`/api/customer-master/requests/${currentReq.id}`))
      .then(r => { latestReqRef.current = r.data; setCurrentReq(r.data); })
      .catch(() => alert('The document could not be removed.'));
  };
  const qualificationPart = (part) => meta?.qualification && currentReq.qualification && (
    <CustomerQualification
      key={`${currentReq.id}-${part}`}
      part={part}
      request={currentReq}
      def={meta.qualification}
      editable={isEditable}
      uploadingDoc={uploadingDoc}
      onUpload={handleDocUpload}
      onDeleteDoc={removeDoc}
      onView={setViewerDoc}
      onSaved={(qualification) => setCurrentReq(prev => ({ ...prev, qualification }))}
      onStatus={setAutosaveStatus}
      flushers={qualFlush}
    />
  );
  // Everything typed in the dialog, saved. False if something could not be saved.
  const saveAll = async () => {
    const parts = await Promise.all(Object.values(qualFlush.current).map(f => f()));
    if (parts.includes(false)) { alert('Your last changes could not be saved. Check your connection and try again.'); return false; }
    return flushAutosave();
  };

  const body = (
          <div className="card border-0 shadow-sm rounded-3 p-4">
            
            {/* ---------------- TAB 0: DOCUMENTS, THEN QUALIFICATION (step 1) ---------------- */}
            {show('0') && (
              <div id="rv-0" className="rv-sec">
                <h5 className="fw-bold mb-1 text-dark">Documents</h5>
                <p className="text-muted small mb-3">
                  {application ? 'Uploaded by the customer. ' : ''}Each one was read automatically and checked against the official records (Microvista). The data below comes from them.
                </p>
                <div className="row g-3">
                  {STEP1_DOCS.map(dt => {
                    const uploaded = (currentReq.documents || []).find(d => d.doc_type === dt.code);
                    const isUploading = uploadingDoc === dt.code;
                    const checks = uploaded?.verify || [];
                    const ocrVals = uploaded?.ocr?.values || {};
                    const uncertain = uploaded?.ocr?.uncertain || [];
                    const allOk = checks.length > 0 && checks.every(c => c.verified);
                    return (
                      <div key={dt.code} className="col-12">
                        <div className={`border rounded-3 p-3 ${allOk ? 'border-success' : uploaded ? 'border-warning' : ''}`}>
                          <div className="d-flex justify-content-between align-items-start gap-3 flex-wrap">
                            <div>
                              <div className="fw-bold text-dark">
                                {dt.name}{' '}
                                {dt.optional
                                  ? <span className="badge bg-light text-muted border fw-normal ms-1" style={{ fontSize: 10 }}>{dt.optional}</span>
                                  : <span className="text-danger">*</span>}
                              </div>
                              <div className="text-muted small">{dt.hint}</div>
                            </div>
                            <div className="d-flex align-items-center gap-2">
                              {isUploading ? (
                                <span className="small text-primary"><span className="spinner-border spinner-border-sm me-2"></span>Reading and verifying…</span>
                              ) : (
                                <>
                                  {uploaded && (
                                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setViewerDoc({ id: uploaded.id, title: `${dt.name}: ${uploaded.file_name}` })}>
                                      <i className="fas fa-eye me-1"></i>View
                                    </button>
                                  )}
                                  {isEditable && (
                                    <label className="btn btn-sm btn-primary mb-0" style={{ backgroundColor: '#005A5B', borderColor: '#005A5B' }}>
                                      <i className="fas fa-upload me-1"></i>{uploaded ? 'Replace' : 'Upload'}
                                      <input type="file" accept=".pdf,.png,.jpg,.jpeg" hidden
                                        onChange={(e) => { handleDocUpload(dt.code, e.target.files?.[0]); e.target.value = ''; }} />
                                    </label>
                                  )}
                                </>
                              )}
                            </div>
                          </div>

                          {uploaded && !isUploading && (
                            <div className="row g-3 mt-1">
                              <div className="col-md-5">
                                <div className="text-uppercase text-muted fw-bold mb-1" style={{ fontSize: 10, letterSpacing: 1 }}>Read from the document</div>
                                {Object.keys(dt.ocr).filter(k => ocrVals[k]).length === 0 && uncertain.length === 0 ? (
                                  <div className="small text-muted">{uploaded.ocr?.error || 'Nothing could be read.'}</div>
                                ) : (
                                  <table className="table table-sm small mb-0">
                                    <tbody>
                                      {Object.entries(dt.ocr).filter(([k]) => ocrVals[k] || uncertain.includes(k)).map(([k, label]) => (
                                        <tr key={k}>
                                          <td className="text-muted" style={{ width: '40%' }}>{label}</td>
                                          <td className="fw-semibold">{ocrVals[k] || <span className="text-warning">Unclear, please check</span>}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                )}
                                <div className="text-muted mt-1" style={{ fontSize: 11 }}>{uploaded.file_name}</div>
                              </div>
                              <div className="col-md-7">
                                <div className="text-uppercase text-muted fw-bold mb-1" style={{ fontSize: 10, letterSpacing: 1 }}>Official records (Microvista)</div>
                                {checks.length === 0 && <div className="small text-muted">{uploaded.extract_note}</div>}
                                {checks.map((c, i) => (
                                  <div key={i} className={`rounded-2 p-2 mb-2 ${c.verified ? 'bg-success bg-opacity-10' : 'bg-warning bg-opacity-10'}`}>
                                    <div className="small fw-bold d-flex justify-content-between">
                                      <span><i className={`fas ${c.verified ? 'fa-check-circle text-success' : 'fa-exclamation-triangle text-warning'} me-1`}></i>{c.title}</span>
                                      {c.cached && <span className="text-muted fw-normal" style={{ fontSize: 10 }}>checked earlier</span>}
                                    </div>
                                    <div className="small">{c.summary}</div>
                                    {(c.details || []).length > 0 && (
                                      <table className="table table-sm table-borderless small mb-0 mt-1">
                                        <tbody>
                                          {c.details.map((d, j) => (
                                            <tr key={j}>
                                              <td className="text-muted py-0" style={{ width: '38%' }}>{d.label}</td>
                                              <td className="py-0">{d.value}</td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                    )}
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
                {/* The same fields as in General data and Finance, so nobody has to go looking for them. Locked during an upload, which reloads the request. */}
                <div className="border-top mt-4 pt-4 rv-hide">
                  <h5 className="fw-bold mb-1 text-dark">Contact and credit</h5>
                  <p className="text-muted small mb-3">The documents don&apos;t have these. What you enter here also fills General data and Finance.</p>
                  <div className="row g-3">
                    <FormField label="Contact person" disabled={!isEditable || !!uploadingDoc} value={currentReq.contact_person} onChange={(v) => handleFieldChange('general', 'contact_person', v)} maxLength={40} />
                    <FormField label="Mobile" disabled={!isEditable || !!uploadingDoc} value={currentReq.mobile} onChange={(v) => handleFieldChange('general', 'mobile', v)} ph="10-digit mobile" inputMode="tel" />
                    <FormField label="Phone" disabled={!isEditable || !!uploadingDoc} value={currentReq.phone} onChange={(v) => handleFieldChange('general', 'phone', v)} ph="Landline with STD code" inputMode="tel" />
                    <FormField label="Email" type="email" disabled={!isEditable || !!uploadingDoc} value={currentReq.email} onChange={(v) => handleFieldChange('general', 'email', v)} ph="accounts@customer.com" />
                    <FormField label="Credit limit" disabled={!isEditable || !!uploadingDoc} value={currentReq.company_code_data?.credit_limit} onChange={(v) => handleFieldChange('company_code', 'credit_limit', v)} maxLength={16} inputMode="decimal" hint="Amount, digits only" />
                  </div>
                </div>
                {review && <div className="mt-4">{qualificationPart('documents')}</div>}
                {application && <div id="rv-answers" className="border-top mt-4 pt-4"><CustomerAnswers onView={setViewerDoc} expanded={review} key={currentReq.id} request={currentReq} /></div>}
                {/* Qualification: NDA and contract, questionnaire, scorecard. In the dialog the documents come first and the assessment last. */}
                {!review && <div className="border-top mt-4 pt-4">{qualificationPart()}</div>}
                <div className="d-flex justify-content-end mt-4 rv-hide">
                  <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => setActiveTab('1')}>
                    Next: General data <i className="fas fa-arrow-right ms-1"></i>
                  </button>
                </div>
              </div>
            )}

            {/* ---------------- TAB 1: GENERAL DATA ---------------- */}
            {show('1') && (
              <div id="rv-1" className="rv-sec rv-fill">
                <h5 className="fw-bold mb-1 text-dark">Business partner</h5>
                <p className="text-muted small mb-3">Organisation-level data shared by all roles.</p>

                <div className="row g-3 mb-4">
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>BP grouping *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>BUT000-BU_GROUP</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.bp_grouping || 'DOM_CUST'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'bp_grouping', e.target.value)}
                    >
                      {meta?.picklists?.bp_groupings?.map(b => (
                        <option key={b.code} value={b.code}>{b.name}</option>
                      ))}
                    </select>
                    <small className="text-muted" style={{ fontSize: 11 }}>Controls number range and customer account group</small>
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>BP category *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>BUT000-TYPE</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.bp_category || '2'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'bp_category', e.target.value)}
                    >
                      <option value="1">1 — Person</option>
                      <option value="2">2 — Organisation</option>
                    </select>
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Title</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>BUT000-TITLE</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.title || 'Company'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'title', e.target.value)}
                    >
                      <option value="Company">Company</option>
                      <option value="M/s">M/s</option>
                      <option value="Mr.">Mr.</option>
                      <option value="Ms.">Ms.</option>
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Name 1 (legal name) *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>NAME_ORG1 (max 40)</code>
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      className={`form-control form-control-sm ${gstHighlightFields.includes('name1') ? 'bg-warning bg-opacity-10 border-warning' : ''}`}
                      placeholder="e.g. Acme Aerospace Industries Private Limited"
                      value={currentReq.name1 || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'name1', e.target.value)}
                    />
                    <div className="d-flex justify-content-between text-muted" style={{ fontSize: 10 }}>
                      <span>Principal legal title</span>
                      <span>{(currentReq.name1 || '').length}/40</span>
                    </div>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Name 2 (trade name)</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>NAME_ORG2 (max 40)</code>
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      className={`form-control form-control-sm ${gstHighlightFields.includes('name2') ? 'bg-warning bg-opacity-10 border-warning' : ''}`}
                      placeholder="Optional continuation or brand trade name"
                      value={currentReq.name2 || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'name2', e.target.value)}
                    />
                    <div className="d-flex justify-content-between text-muted" style={{ fontSize: 10 }}>
                      <span>Trade / continuation name</span>
                      <span>{(currentReq.name2 || '').length}/40</span>
                    </div>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Search term 1 *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>BU_SORT1 (max 20)</code>
                    </label>
                    <input
                      type="text"
                      maxLength={20}
                      className="form-control form-control-sm text-uppercase"
                      placeholder="e.g. ACME"
                      value={currentReq.search_term || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'search_term', e.target.value.toUpperCase())}
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Language *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>BUT000-LANGU_CORR</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.language || 'EN'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'language', e.target.value)}
                    >
                      <option value="EN">EN — English</option>
                      <option value="DE">DE — German</option>
                      <option value="FR">FR — French</option>
                    </select>
                  </div>
                </div>

                <h5 className="fw-bold mb-1 text-dark mt-4">Address</h5>
                <p className="text-muted small mb-3">Use the principal place of business shown on the GST registration.</p>

                <div className="row g-3">
                  <div className="col-md-3">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>House / building no.</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-HOUSE_NUM1</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. Plot 42"
                      value={currentReq.house_no || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'house_no', e.target.value)}
                    />
                  </div>

                  <div className="col-md-5">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Street *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-STREET (max 60)</code>
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      className="form-control form-control-sm"
                      placeholder="e.g. KIADB Aerospace SEZ"
                      value={currentReq.street || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'street', e.target.value)}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Street 2 / locality</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-STR_SUPPL1</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. Devanahalli"
                      value={currentReq.street2 || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'street2', e.target.value)}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>City *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-CITY1</code>
                    </label>
                    <input
                      type="text"
                      className={`form-control form-control-sm ${gstHighlightFields.includes('city') ? 'bg-warning bg-opacity-10 border-warning' : ''}`}
                      placeholder="e.g. Bengaluru"
                      value={currentReq.city || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'city', e.target.value)}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Postal code (PIN) *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-POST_CODE1</code>
                    </label>
                    <input
                      type="text"
                      maxLength={6}
                      className="form-control form-control-sm"
                      placeholder="e.g. 562110"
                      value={currentReq.postal_code || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'postal_code', e.target.value.replace(/\D/g, ''))}
                    />
                    {pinLookup === 'loading' && <div className="text-muted mt-1" style={{ fontSize: 11 }}>Looking up PIN…</div>}
                    {pinLookup === 'notfound' && (
                      <div className="text-danger mt-1" style={{ fontSize: 11 }}>PIN not found in the India Post list. Fill the address by hand.</div>
                    )}
                    {pinLookup === 'found' && pinInfo?.localities?.length > 0 && isEditable && (
                      <select data-helper
                        className="form-select form-select-sm mt-1"
                        value={pinInfo.localities.includes(currentReq.street2) ? currentReq.street2 : ''}
                        onChange={(e) => e.target.value && handleFieldChange('general', 'street2', e.target.value)}
                      >
                        <option value="">Pick locality ({pinInfo.localities.length}) to fill Street 2…</option>
                        {pinInfo.localities.map(l => <option key={l} value={l}>{l}</option>)}
                      </select>
                    )}
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>State / Region *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-REGION</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.region || '29'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'region', e.target.value)}
                    >
                      {Object.entries(GST_STATES).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>District</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-CITY2</code>
                    </label>
                    <input
                      type="text"
                      className={`form-control form-control-sm ${gstHighlightFields.includes('district') ? 'bg-warning bg-opacity-10 border-warning' : ''}`}
                      placeholder="Filled from the PIN"
                      value={currentReq.district || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'district', e.target.value)}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Area tier</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ZZ-AREA_TIER</code>
                    </label>
                    <select
                      className={`form-select form-select-sm ${gstHighlightFields.includes('area_tier') ? 'bg-warning bg-opacity-10 border-warning' : ''}`}
                      value={currentReq.area_tier || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'area_tier', e.target.value)}
                    >
                      <option value="">Select tier…</option>
                      {AREA_TIERS.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                    {pinInfo?.suggested_tier && currentReq.area_tier && currentReq.area_tier !== pinInfo.suggested_tier && (
                      <div className="text-muted mt-1" style={{ fontSize: 11 }}>Suggested from the PIN: {pinInfo.suggested_tier}</div>
                    )}
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Phone</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-TEL_NUMBER</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="Landline with STD code"
                      value={currentReq.phone || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'phone', e.target.value)}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Mobile</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-MOB_NUMBER</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="10-digit mobile"
                      value={currentReq.mobile || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'mobile', e.target.value)}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Email</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>ADRC-SMTP_ADDR</code>
                    </label>
                    <input
                      type="email"
                      className="form-control form-control-sm"
                      placeholder="accounts@customer.com"
                      value={currentReq.email || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'email', e.target.value)}
                    />
                  </div>

                  <FormField label="Contact person" disabled={!isEditable} value={currentReq.contact_person} onChange={(v) => handleFieldChange('general', 'contact_person', v)} maxLength={40} />
                </div>

                <div className="d-flex justify-content-end mt-4 rv-hide">
                  <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => setActiveTab('2')}>
                    Next: Tax & GST &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* ---------------- TAB 2: TAX & GST ---------------- */}
            {show('2') && (
              <div id="rv-2" className="rv-sec rv-fill">
                <h5 className="fw-bold mb-1 text-dark">GST and PAN</h5>
                <p className="text-muted small mb-3">GSTIN is checked for format and check digit; PAN and state must match it.</p>

                <div className="row g-3 mb-4">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>GSTIN *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>DFKKBPTAXNUM (IN3)</code>
                    </label>
                    <input
                      type="text"
                      maxLength={15}
                      className={`form-control form-control-sm text-uppercase ${
                        gstinVal ? (isGstinChecksumOk ? 'is-valid' : 'is-invalid') : ''
                      }`}
                      placeholder="e.g. 29AABCU9603R1ZM"
                      value={currentReq.gstin || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'gstin', e.target.value.toUpperCase())}
                    />
                    {gstinVal.length === 15 && (
                      <div className="small mt-1" style={{ fontSize: 11 }}>
                        {isGstinChecksumOk ? (
                          <span className="text-success"><i className="fas fa-check-circle me-1"></i>Valid Modulo 36 checksum</span>
                        ) : (
                          <span className="text-danger"><i className="fas fa-times-circle me-1"></i>Checksum mismatch (expected: {computeGstCheckDigit(gstinVal.substring(0, 14))})</span>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>PAN *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>J_1IPANNO</code>
                    </label>
                    <input
                      type="text"
                      maxLength={10}
                      className="form-control form-control-sm text-uppercase"
                      placeholder="e.g. AABCU9603R"
                      value={currentReq.pan || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'pan', e.target.value.toUpperCase())}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>GST registration type *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>Type</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.gst_reg_type || 'REG'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'gst_reg_type', e.target.value)}
                    >
                      <option value="REG">Regular Taxpayer</option>
                      <option value="COMP">Composition Dealer</option>
                      <option value="SEZ">SEZ Unit / Developer</option>
                      <option value="UNREG">Unregistered / Consumer</option>
                      <option value="OVERSEAS">Overseas / Export Customer</option>
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1">
                      <span>GSTIN status (portal)</span>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm bg-light"
                      placeholder="From GST portal"
                      value={currentReq.gst_status || ''}
                      readOnly
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1">
                      <span>Registration date (portal)</span>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm bg-light"
                      placeholder="From GST portal"
                      value={currentReq.gst_reg_date || ''}
                      readOnly
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1">
                      <span>Constitution of business</span>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. Private Limited Company"
                      value={currentReq.constitution || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'constitution', e.target.value)}
                    />
                  </div>
                </div>

                <h5 className="fw-bold mb-1 text-dark mt-4">Tax classification</h5>
                <p className="text-muted small mb-3">Customer tax classification per GST tax category (KNVI-TAXKD), country IN.</p>

                <div className="table-responsive">
                  <table className="table table-bordered table-sm align-middle">
                    <thead className="table-light small text-muted">
                      <tr>
                        <th>Tax category</th>
                        <th>Description</th>
                        <th>Classification *</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        { cat: 'JOCG', name: 'Central GST (CGST)' },
                        { cat: 'JOSG', name: 'State GST (SGST)' },
                        { cat: 'JOIG', name: 'Integrated GST (IGST)' },
                        { cat: 'JOUG', name: 'Union territory GST (UTGST)' },
                      ].map(t => {
                        const currentClass = (currentReq.tax_classifications || []).find(x => x.tax_category === t.cat)?.tax_class || '1';
                        return (
                          <tr key={t.cat}>
                            <td className="fw-bold text-monospace">{t.cat}</td>
                            <td>{t.name}</td>
                            <td>
                              <select
                                className="form-select form-select-sm"
                                value={currentClass}
                                disabled={!isEditable}
                                onChange={(e) => {
                                  const updatedTaxes = (currentReq.tax_classifications || []).filter(x => x.tax_category !== t.cat);
                                  updatedTaxes.push({ country: 'IN', tax_category: t.cat, tax_class: e.target.value });
                                  triggerAutosave({ ...currentReq, tax_classifications: updatedTaxes });
                                }}
                              >
                                <option value="1">1 — Liable for tax</option>
                                <option value="0">0 — Tax exempt</option>
                              </select>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="d-flex justify-content-between mt-4 rv-hide">
                  <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setActiveTab('1')}>
                    &larr; General data
                  </button>
                  <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => setActiveTab('3')}>
                    Next: Finance (company code) &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* ---------------- TAB 3: FINANCE (FLCU00) ---------------- */}
            {show('3') && (
              <div id="rv-3" className="rv-sec rv-fill">
                <h5 className="fw-bold mb-1 text-dark">Company code data (FLCU00)</h5>
                <p className="text-muted small mb-3">Accounting configuration for customer receivables and payment control.</p>

                <div className="row g-3 mb-4">
                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Company code *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNB1-BUKRS</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.company_code_data?.company_code || '1000'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('company_code', 'company_code', e.target.value)}
                    >
                      {meta?.picklists?.company_codes?.map(c => (
                        <option key={c.code} value={c.code}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Reconciliation account *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNB1-AKONT</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.company_code_data?.recon_account || '140000'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('company_code', 'recon_account', e.target.value)}
                    >
                      {meta?.picklists?.recon_accounts?.map(r => (
                        <option key={r.code} value={r.code}>{r.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Payment terms (Finance) *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNB1-ZTERM</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.company_code_data?.fin_pay_terms || 'NT30'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('company_code', 'fin_pay_terms', e.target.value)}
                    >
                      {meta?.picklists?.payment_terms?.map(p => (
                        <option key={p.code} value={p.code}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Sort key</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNB1-ZUAWA</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. 009 (Customer No)"
                      value={currentReq.company_code_data?.sort_key || '009'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('company_code', 'sort_key', e.target.value)}
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Payment methods</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNB1-ZWELS</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. E (Electronic), C (Cheque)"
                      value={currentReq.company_code_data?.pay_methods ?? ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('company_code', 'pay_methods', e.target.value)}
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Tolerance group</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNB1-TOGRU</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. STD"
                      value={currentReq.company_code_data?.tol_group || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('company_code', 'tol_group', e.target.value)}
                    />
                  </div>

                  <FormField label="Credit limit" sap="KNKK-KLIMK" disabled={!isEditable} value={currentReq.company_code_data?.credit_limit} onChange={(v) => handleFieldChange('company_code', 'credit_limit', v)} col="col-md-6" maxLength={16} inputMode="decimal" />
                </div>

                <div className="d-flex justify-content-between mt-4 rv-hide">
                  <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setActiveTab('2')}>
                    &larr; Tax & GST
                  </button>
                  <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => setActiveTab('4')}>
                    Next: Sales area &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* ---------------- TAB 4: SALES AREA (FLCU01) ---------------- */}
            {show('4') && (
              <div id="rv-4" className="rv-sec rv-fill">
                <h5 className="fw-bold mb-1 text-dark">Sales area data (FLCU01)</h5>
                <p className="text-muted small mb-3">Order processing, delivering plant, pricing and commercial terms.</p>

                <div className="row g-3 mb-4">
                  <FormField col="col-12" label="Sales area" disabled={!isEditable} value={currentReq.sales_area_data?.sales_area_id} placeholder="Choose a sales area to fill in the values below…"
                    options={salesAreas.map(a => [a.id, a.label])} onChange={applySalesArea} hint="Also fills company code, reconciliation account, payment terms and tax classification." />
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Sales Org *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-VKORG</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.sales_org || '1000'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'sales_org', e.target.value)}
                    >
                      {meta?.picklists?.sales_orgs?.map(s => (
                        <option key={s.code} value={s.code}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Distribution Channel *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-VTWEG</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.dist_channel || '10'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'dist_channel', e.target.value)}
                    >
                      {meta?.picklists?.dist_channels?.map(d => (
                        <option key={d.code} value={d.code}>{d.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Division *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-SPART</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.division || '01'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'division', e.target.value)}
                    >
                      {meta?.picklists?.divisions?.map(d => (
                        <option key={d.code} value={d.code}>{d.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Currency *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-WAERS</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.currency || 'INR'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'currency', e.target.value)}
                    >
                      {meta?.picklists?.currencies?.map(c => (
                        <option key={c.code} value={c.code}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Pricing procedure *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-KALKS</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.pricing_proc || 'ZDOM01'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'pricing_proc', e.target.value)}
                    >
                      {meta?.picklists?.pricing_procs?.map(p => (
                        <option key={p.code} value={p.code}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Delivering plant *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-VWERK</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.del_plant || '1001'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'del_plant', e.target.value)}
                    >
                      {meta?.picklists?.delivering_plants?.map(p => (
                        <option key={p.code} value={p.code}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Shipping conditions *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-VSBED</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.ship_cond || '01'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'ship_cond', e.target.value)}
                    >
                      {meta?.picklists?.shipping_conditions?.map(s => (
                        <option key={s.code} value={s.code}>{s.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Incoterms (Part 1) *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-INCO1</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.inco1 || 'FCA'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'inco1', e.target.value)}
                    >
                      {meta?.picklists?.incoterms?.map(i => (
                        <option key={i.code} value={i.code}>{i.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Incoterms location</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-INCO2</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. Bangalore Airport"
                      value={currentReq.sales_area_data?.inco2 || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'inco2', e.target.value)}
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Payment terms (Sales) *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-ZTERM</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.sales_pay_terms || 'NT30'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'sales_pay_terms', e.target.value)}
                    >
                      {meta?.picklists?.payment_terms?.map(p => (
                        <option key={p.code} value={p.code}>{p.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Account assignment group *</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>KNVV-KTGRD</code>
                    </label>
                    <select
                      className="form-select form-select-sm"
                      value={currentReq.sales_area_data?.acct_assign || '01'}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('sales_area', 'acct_assign', e.target.value)}
                    >
                      {meta?.picklists?.account_assignment_groups?.map(a => (
                        <option key={a.code} value={a.code}>{a.name}</option>
                      ))}
                    </select>
                  </div>

                  <div className="col-12"><h6 className="fw-bold text-dark border-bottom pb-2 mb-0 mt-2">Orders</h6></div>
                  <FormField label="Sales district" sap="KNVV-BZIRK" disabled={!isEditable} value={currentReq.sales_area_data?.sales_district} onChange={(v) => handleFieldChange('sales_area', 'sales_district', v)} upper maxLength={6} ph="e.g. IN0004" />
                  <FormField label="Customer group" sap="KNVV-KDGRP" disabled={!isEditable} value={currentReq.sales_area_data?.cust_group} onChange={(v) => handleFieldChange('sales_area', 'cust_group', v)} upper maxLength={2} ph="e.g. 02" />
                  <FormField label="Sales office" sap="KNVV-VKBUR" disabled={!isEditable} value={currentReq.sales_area_data?.sales_office} onChange={(v) => handleFieldChange('sales_area', 'sales_office', v)} upper maxLength={4} ph="e.g. BH01" />
                  <FormField label="Sales group" sap="KNVV-VKGRP" disabled={!isEditable} value={currentReq.sales_area_data?.sales_group} onChange={(v) => handleFieldChange('sales_area', 'sales_group', v)} upper maxLength={3} ph="e.g. 078" />
                  <FormField label="Authorization group" sap="KNVV-BEGRU" disabled={!isEditable} value={currentReq.sales_area_data?.auth_group} onChange={(v) => handleFieldChange('sales_area', 'auth_group', v)} upper maxLength={4} />
                  <FormField label="Account at customer" sap="KNVV-EIKTO" disabled={!isEditable} value={currentReq.sales_area_data?.account_at_customer} onChange={(v) => handleFieldChange('sales_area', 'account_at_customer', v)} maxLength={12} hint="Our account number in their books" />
                  <FormField label="Order probability (%)" sap="KNVV-AWAHR" disabled={!isEditable} value={currentReq.sales_area_data?.order_probability} onChange={(v) => handleFieldChange('sales_area', 'order_probability', v)} maxLength={3} inputMode="numeric" />

                  <div className="col-12"><h6 className="fw-bold text-dark border-bottom pb-2 mb-0 mt-2">Transport</h6></div>
                  <FormField label="Transportation zone" sap="ADRC-TRANSPZONE" disabled={!isEditable} value={currentReq.sales_area_data?.transport_zone} onChange={(v) => handleFieldChange('sales_area', 'transport_zone', v)} upper maxLength={10} hint="Filled from the PIN code master" />
                  <FormField col="col-md-8" label="Transporter" sap="KNVP-PARVW" disabled={!isEditable} value={currentReq.sales_area_data?.transporter_id} placeholder="No transporter"
                    options={transporters.map(t => [t.id, `${t.name}${t.sap_vendor ? ` · SAP vendor ${t.sap_vendor}` : ' · no SAP vendor number yet'}`])}
                    onChange={(v) => handleFieldChange('sales_area', 'transporter_id', Number(v) || null)} hint={transportHint} />
                </div>

                <div className="d-flex justify-content-between mt-4 rv-hide">
                  <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setActiveTab('3')}>
                    &larr; Finance
                  </button>
                  <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => setActiveTab('5')}>
                    Next: Bank &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* ---------------- TAB 5: BANK & DOCUMENTS ---------------- */}
            {show('5') && (
              <div id="rv-5" className="rv-sec rv-fill">
                <h5 className="fw-bold mb-1 text-dark">Bank details</h5>
                <p className="text-muted small mb-3">Bank account information for refund or advance payment matching.</p>

                <div className="row g-3 mb-4">
                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>IFSC Code</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>BUT0BK-BANKL</code>
                    </label>
                    <input
                      type="text"
                      maxLength={11}
                      className="form-control form-control-sm text-uppercase"
                      placeholder="e.g. SBIN0001234"
                      value={currentReq.ifsc || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'ifsc', e.target.value.toUpperCase())}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Bank account number</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>BUT0BK-BANKN</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="9-18 digits"
                      value={currentReq.bank_acct || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'bank_acct', e.target.value)}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-semibold text-muted mb-1 d-flex justify-content-between">
                      <span>Account holder name</span>
                      <code className="text-secondary" style={{ fontSize: 10 }}>BUT0BK-KOINH</code>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="As per bank cheque"
                      value={currentReq.acct_holder || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'acct_holder', e.target.value)}
                    />
                  </div>

                  <FormField label="Bank name" sap="BNKA-BANKA" disabled={!isEditable} value={currentReq.bank_name} onChange={(v) => handleFieldChange('general', 'bank_name', v)} col="col-md-6" maxLength={60} />
                  <FormField label="Branch" sap="BNKA-BRNCH" disabled={!isEditable} value={currentReq.bank_branch} onChange={(v) => handleFieldChange('general', 'bank_branch', v)} col="col-md-6" maxLength={40} />

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1">CIN / LLPIN</label>
                    <input
                      type="text"
                      className="form-control form-control-sm text-uppercase"
                      placeholder="Corporate Identification Number"
                      value={currentReq.cin || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'cin', e.target.value.toUpperCase())}
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-semibold text-muted mb-1">MSME Udyam Number</label>
                    <input
                      type="text"
                      className="form-control form-control-sm text-uppercase"
                      placeholder="UDYAM-KR-03-0001234"
                      value={currentReq.udyam || ''}
                      disabled={!isEditable}
                      onChange={(e) => handleFieldChange('general', 'udyam', e.target.value.toUpperCase())}
                    />
                  </div>

                  <FormField label="TAN" disabled={!isEditable} value={currentReq.tan} onChange={(v) => handleFieldChange('general', 'tan', v)} col="col-md-6" upper maxLength={10} ph="ABCD12345E" />
                </div>

                <div className="d-flex justify-content-between mt-4 rv-hide">
                  <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => setActiveTab('4')}>
                    &larr; Sales area
                  </button>
                  <button type="button" className="btn btn-primary btn-sm px-4" onClick={() => setActiveTab('6')}>
                    Next: SAP export &rarr;
                  </button>
                </div>
              </div>
            )}

            {/* ---------------- TAB 6: REVIEW & EXPORT ---------------- */}
            {show('6') && (
              <div>
                <h5 className="fw-bold mb-3 text-dark">SAP export</h5>

                {/* Action Buttons */}
                <div className="d-flex gap-3 flex-wrap mb-4">
                  {currentReq.status === 'APPROVED' && (
                    <button type="button" className="btn btn-success px-3 py-2 fw-semibold" onClick={() => {
                      const bp = prompt('SAP BP number of this customer:')?.trim();
                      if (bp) handleStatusChange('CREATED_IN_SAP', bp);
                    }}>Enter SAP number</button>
                  )}
                  <button
                    type="button"
                    className="btn btn-outline-success px-3 py-2 fw-semibold"
                    onClick={() => handleExport('csv')}
                  >
                    <i className="fas fa-file-csv me-2"></i>Download SAP CSV
                  </button>

                  <button
                    type="button"
                    className="btn btn-outline-primary px-3 py-2 fw-semibold"
                    onClick={() => handleExport('json')}
                  >
                    <i className="fas fa-code me-2"></i>Download SAP JSON
                  </button>

                </div>

                {/* Quick Summary Grid */}
                <div className="card bg-light border p-3">
                  <h6 className="fw-bold text-dark mb-2">Request Master Data Summary</h6>
                  <div className="row g-2 small text-muted">
                    <div className="col-md-3"><strong>BP Grouping:</strong> {currentReq.bp_grouping}</div>
                    <div className="col-md-3"><strong>Legal Name:</strong> {currentReq.name1 || '—'}</div>
                    <div className="col-md-3"><strong>GSTIN:</strong> {currentReq.gstin || '—'}</div>
                    <div className="col-md-3"><strong>PAN:</strong> {currentReq.pan || '—'}</div>
                    <div className="col-md-3"><strong>Company Code:</strong> {currentReq.company_code_data?.company_code || '1000'}</div>
                    <div className="col-md-3"><strong>Recon Account:</strong> {currentReq.company_code_data?.recon_account || '140000'}</div>
                    <div className="col-md-3"><strong>Sales Org:</strong> {currentReq.sales_area_data?.sales_org || '1000'}</div>
                    <div className="col-md-3"><strong>Delivering Plant:</strong> {currentReq.sales_area_data?.del_plant || '1001'}</div>
                    <div className="col-md-3"><strong>Transporter:</strong> {transporters.find(t => t.id === currentReq.sales_area_data?.transporter_id)?.name || '—'}</div>
                    <div className="col-md-3"><strong>Questionnaire:</strong> {currentReq.qualification?.answered || 0} of {currentReq.qualification?.questions || 0} answered</div>
                    <div className="col-md-6"><strong>Qualification:</strong> {currentReq.qualification?.result?.outcome ? `${currentReq.qualification.result.outcome} (${currentReq.qualification.result.total}/100)` : 'Not scored yet'}</div>
                  </div>
                </div>
              </div>
            )}

            {review && application && <div id="rv-assessment" className="rv-sec">{qualificationPart('assessment')}</div>}
          </div>
  );

  if (review) {
    const statusText = { REVIEW: 'Waiting for approval', APPROVED: 'Approved', REJECTED: 'Rejected', CREATED_IN_SAP: 'Created in SAP' }[currentReq.status] || currentReq.status;
    const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const close = async () => { if (!isEditable || (await saveAll())) onClose(); };
    return (
      <div className="custom-modal-overlay cust-review">
        {renderModals()}
        <div className="cr-dialog" role="dialog" aria-modal="true" aria-label={`Customer application ${currentReq.request_no}`}>
          <div className="cr-head">
            <div className="d-flex justify-content-between align-items-start gap-3">
              <div>
                <h4 className="fw-bold mb-1 text-dark">{currentReq.name1 || 'Customer application'}</h4>
                <div className="small text-muted">{currentReq.request_no} · {statusText}</div>
              </div>
              <div className="d-flex align-items-center gap-3">
                {isEditable && <span className="small text-muted">{autosaveStatus}</span>}
                <button type="button" className="btn-close" aria-label="Close" onClick={close}></button>
              </div>
            </div>
            <div className="d-flex gap-1 flex-wrap mt-2">
              {REVIEW_SECTIONS.map(([id, name, tabs]) => {
                const count = tabs.reduce((n, t) => n + (tabCounts[t] || 0), 0);
                return (
                  <button key={id} type="button" className="btn btn-light btn-sm" onClick={() => goTo(id)}>
                    {name}{count > 0 && <span className="badge rounded-pill bg-danger ms-2">{count}</span>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="cr-body" ref={reviewBody}>
            {application && <ApplicationBanner request={currentReq} review editable={isEditable} emptyCount={emptyCount} />}
            {body}
          </div>
          {currentReq.status === 'REVIEW' && canDecide && (
            <div className="cr-foot">
              <ApplicationDecision request={currentReq} issues={currentReq.validation_issues || []} uploading={!!uploadingDoc} onShowIssue={(tab) => goTo(`rv-${tabOf(tab)}`)}
                beforeSend={saveAll} onDecided={() => { openRequest(currentReq.id); onDecided?.(); }} />
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="container-fluid py-3 px-4 bg-light min-vh-100">
      {renderModals()}

      {/* Header Bar */}
      <div className="d-flex justify-content-between align-items-center mb-3">
        <div>
          <button
            type="button"
            className="btn btn-link text-decoration-none text-muted p-0 mb-1 d-flex align-items-center gap-1"
            onClick={() => setView('list')}
          >
            <i className="fas fa-arrow-left"></i>
            <span>All customers</span>
          </button>
          <div className="d-flex align-items-center gap-2">
            <h3 className="fw-bold mb-0 text-dark">
              {currentReq.name1 ? currentReq.name1 : 'Unnamed customer'}
            </h3>
            <span className="badge bg-secondary bg-opacity-25 text-dark border">
              {currentReq.request_no} · {currentReq.status === 'REVIEW' ? 'WAITING FOR APPROVAL' : currentReq.status}
            </span>
          </div>
        </div>

        {/* Status Pills & Actions */}
        <div className="d-flex align-items-center gap-3">
          <button
            type="button"
            className="btn btn-outline-danger btn-sm d-flex align-items-center gap-1 px-3"
            onClick={() => setDeleteTarget(currentReq)}
            title="Delete this customer"
          >
            <i className="fas fa-trash-alt"></i>
            <span>Delete</span>
          </button>
        </div>
      </div>

      {application && <ApplicationBanner request={currentReq} onOpen={openRequest} />}

      {/* 6-Step Horizontal Tabs (Screenshot 4) */}
      <div className="card border-0 shadow-sm rounded-3 mb-4">
        <div className="card-body p-2 d-flex gap-2 flex-wrap border-bottom">
          {STEPS.map(([id, name], i) => ({ id, label: `${i + 1} ${name}` })).map(tab => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                className={`btn btn-sm d-flex align-items-center gap-2 rounded-2 px-3 py-2 fw-semibold ${
                  isActive ? 'btn-primary' : 'btn-light text-muted'
                }`}
                style={isActive ? { backgroundColor: '#005A5B', borderColor: '#005A5B' } : {}}
                onClick={() => setActiveTab(tab.id)}
              >
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="row g-4">
        <div className="col-12">
          {body}
        </div>
      </div>

      {/* Stays at the bottom of the screen while the form scrolls (not on phones, where it would cover too much) */}
      <div
        className="card border shadow rounded-3 px-3 py-2 mt-3 sticky-lg-bottom d-flex flex-row flex-wrap align-items-center gap-2 small"
        style={{ bottom: 12 }}
      >
        <span className="fw-semibold text-dark me-1">SAP Target Roles</span>
        <span className="badge bg-light text-dark border text-start text-wrap p-2">
          <span className="fw-bold text-primary">FLCU00</span>: FI Customer (Company Code, Reconciliation Account, Payment Terms)
        </span>
        <span className="badge bg-light text-dark border text-start text-wrap p-2">
          <span className="fw-bold text-primary">FLCU01</span>: SD Customer (Sales Org, Distribution Channel, Plant, Incoterms)
        </span>
      </div>
    </div>
  );
}
