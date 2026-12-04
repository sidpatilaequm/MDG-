import React, { useState, useEffect, useRef, useMemo } from 'react';
import axios from 'axios';
import Button from '../common/Button';
import './NewAsnWizard.css'; // Reuse styles
import { getDocTypeInfo } from './PurchaseOrder';

const SearchableDropdown = ({ options, value, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState('');
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);
  
  const safeOptions = Array.isArray(options) ? options : [];
  const selectedOption = safeOptions.find(o => o && o.value === value);
  const displayValue = selectedOption ? selectedOption.label : 'Select PO Item...';
  
  const safeSearch = String(search || "").toLowerCase();

  const filtered = safeOptions.filter(o => {
    if (!o) return false;
    const labelMatch = o.label && String(o.label).toLowerCase().includes(safeSearch);
    const codeMatch = o.code && String(o.code).toLowerCase().includes(safeSearch);
    return labelMatch || codeMatch;
  });

  return (
    <div style={{ position: 'relative', width: '100%' }} ref={dropdownRef}>
      <div 
        style={{
          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          border: isOpen ? '1px solid var(--teal)' : '1px solid var(--line)',
          padding: '8px 12px', fontSize: '12px', background: '#fff', borderRadius: '4px'
        }}
        onClick={() => { setIsOpen(!isOpen); setSearch(""); }}
      >
        <span style={{ color: selectedOption ? 'var(--text)' : 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {displayValue}
        </span>
        <i className={`fas fa-chevron-${isOpen ? 'up' : 'down'} text-muted`} style={{ fontSize: '10px' }}></i>
      </div>
      {isOpen && (
        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid var(--line)', zIndex: 1000, boxShadow: '0 4px 12px rgba(0,0,0,0.15)', marginTop: '4px' }}>
          <div style={{ padding: '8px', borderBottom: '1px solid var(--line-soft)' }}>
            <input 
              type="text" 
              autoFocus
              placeholder="Search..." 
              value={search} 
              onChange={e => setSearch(e.target.value)} 
              style={{ width: '100%', padding: '6px 10px', fontSize: '12px', border: '1px solid var(--line-soft)', borderRadius: '4px', outline: 'none' }}
            />
          </div>
          <div style={{ maxHeight: '250px', overflowY: 'auto' }}>
            {filtered.length === 0 ? (
              <div style={{ padding: '8px 12px', fontSize: '12px', color: 'var(--muted)', textAlign: 'center' }}>No matches</div>
            ) : (
              filtered.map(o => (
                <div 
                  key={o.value} 
                  style={{
                    padding: '8px 12px', fontSize: '12px', cursor: 'pointer',
                    background: value === o.value ? 'var(--teal-soft)' : '#fff',
                    color: 'var(--text)', borderBottom: '1px solid var(--line-soft)'
                  }}
                  onMouseEnter={(e) => e.target.style.background = 'var(--teal-soft)'}
                  onMouseLeave={(e) => e.target.style.background = value === o.value ? 'var(--teal-soft)' : '#fff'}
                  onClick={() => { onChange(o.value); setIsOpen(false); }}
                >
                  <div style={{ fontWeight: 500 }}>{o.label}</div>
                  {o.code && <div style={{ fontSize: '10px', color: 'var(--muted)', marginTop: '2px' }}>Code: {o.code}</div>}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const AutoAsnWizard = ({ onClose, onProceedToWizard }) => {
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Step 1: PO Selection
  const [availablePos, setAvailablePos] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPo, setSelectedPo] = useState(null);
  const [docTypeFilter, setDocTypeFilter] = useState('All');

  // Detect foreign vendor for PO selection
  const isForeignVendor = useMemo(() => {
    try {
      const u = JSON.parse(localStorage.getItem('user_data') || '{}');
      if (u.vendorType === 'FOREIGN' || u.vendor_type === 'FOREIGN' || (u.email && (u.email.includes('kitty.bp403') || u.email.includes('tristar')))) {
        return true;
      }
    } catch (e) {}
    return (availablePos || []).some(r => r.isImport || (r.currency && r.currency !== 'INR' && r.currency !== 'false'));
  }, [availablePos]);

  const availableDocTypes = useMemo(() => {
    if (isForeignVendor) {
      return ['All', 'FOREIGN_PO'];
    }
    const types = new Set(['ZFNB', 'ZFCP', 'ZFRM']);
    (availablePos || []).forEach(r => {
      const dt = (r.purchasingDocType || r.docType || '').trim().toUpperCase();
      if (dt) types.add(dt);
    });
    const primary = ['ZFNB', 'ZFCP', 'ZFRM'];
    const others = Array.from(types).filter(t => !primary.includes(t) && t !== 'FOREIGN_PO').sort();
    const hasForeign = (availablePos || []).some(r => r.isImport || (r.currency && r.currency !== 'INR' && r.currency !== 'false'));
    if (hasForeign) {
      return ['All', ...primary, 'FOREIGN_PO', ...others];
    }
    return ['All', ...primary, ...others];
  }, [availablePos, isForeignVendor]);

  const docTypeCounts = useMemo(() => {
    const counts = { ALL: 0, ZFNB: 0, ZFCP: 0, ZFRM: 0, FOREIGN_PO: 0 };
    const query = (searchQuery || '').toLowerCase().trim();
    const baseList = (availablePos || []).filter(po => {
      if (!query) return true;
      return (po.poNumber || po.po_number || '').toLowerCase().includes(query)
        || (po.description || po.vendorName || '').toLowerCase().includes(query);
    });
    counts.ALL = baseList.length;
    baseList.forEach(po => {
      const isImportPo = Boolean(po.isImport || (po.currency && po.currency !== 'INR' && po.currency !== 'false'));
      if (isImportPo) {
        counts.FOREIGN_PO = (counts.FOREIGN_PO || 0) + 1;
      }
      const dt = (po.purchasingDocType || po.docType || '').trim().toUpperCase();
      if (dt) {
        counts[dt] = (counts[dt] || 0) + 1;
      }
    });
    return counts;
  }, [availablePos, searchQuery]);

  const filteredStep1Pos = useMemo(() => {
    const query = (searchQuery || '').toLowerCase().trim();
    return (availablePos || []).filter(po => {
      const matchSearch = !query
        || (po.poNumber || po.po_number || '').toLowerCase().includes(query)
        || (po.description || po.vendorName || '').toLowerCase().includes(query);
      let matchDoc = true;
      if (docTypeFilter !== 'All') {
        if (docTypeFilter === 'FOREIGN_PO') {
          matchDoc = Boolean(po.isImport || (po.currency && po.currency !== 'INR' && po.currency !== 'false'));
        } else {
          const poDoc = (po.purchasingDocType || po.docType || '').trim().toUpperCase();
          matchDoc = poDoc === docTypeFilter.toUpperCase();
        }
      }
      return matchSearch && matchDoc;
    });
  }, [availablePos, searchQuery, docTypeFilter]);

  // Step 2: Upload Documents
  const [taxInvoiceFile, setTaxInvoiceFile] = useState(null);
  const [ewayBillFile, setEwayBillFile] = useState(null);
  const taxInputRef = useRef(null);
  const ewayInputRef = useRef(null);

  // Step 3: Mapping
  const [poItems, setPoItems] = useState([]);
  const [invoiceItems, setInvoiceItems] = useState([]);
  const [mapping, setMapping] = useState({}); // { invoiceItemIndex: poItemUid }

  useEffect(() => {
    fetchAvailablePOs();
  }, []);

  const fetchAvailablePOs = async () => {
    setLoading(true);
    const token = localStorage.getItem('auth_token');
    try {
      const response = await axios.get('/api/vendor/purchase-orders', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      let data = response.data?.orders || response.data?.content || response.data || [];
      if (!Array.isArray(data)) data = [];
      data = data.filter(po => {
        const status = po.poStatus || po.status;
        const safeStatus = status ? String(status).toLowerCase() : "";
        return safeStatus === 'acknowledged' || safeStatus.includes('partial');
      });
      setAvailablePos(data);
    } catch (err) {
      console.warn('Failed to fetch POs', err);
    } finally {
      setLoading(false);
    }
  };

  const handlePoSelect = (po) => {
    setSelectedPo(po);
  };

  const goToStep2 = () => {
    if (!selectedPo) return alert("Please select a PO first.");
    setStep(2);
  };

  const fetchPoItems = async (poId) => {
    const token = localStorage.getItem('auth_token');
    const response = await axios.get(`/api/vendor/purchase-orders/${poId}`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const itemsData = response.data?.data?.items || response.data?.items || [];
    setPoItems(itemsData.map((item, index) => ({
      uid: `api-${item.lineNumber || index}-${item.materialNumber || index}`,
      no: item.lineNumber || (index + 1) * 10,
      part: item.materialNumber || `ITEM-${index}`,
      desc: item.materialDescription || "General Supply",
      hsn: item.hsnCode || item.hsn_code || item.hsn || "N/A",
      qty: item.quantity || 0,
      uom: item.uom || "EA",
      ...item
    })));
  };

  const handleExtractAndContinue = async () => {
    if (!taxInvoiceFile) {
      return alert("Tax Invoice is mandatory for auto extraction.");
    }
    setLoading(true);
    setError(null);
    try {
      // 1. Fetch PO items for mapping
      const token = localStorage.getItem('auth_token');
      const poRes = await axios.get(`/api/vendor/purchase-orders/${selectedPo.id || selectedPo.poId || selectedPo.poNumber}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const itemsData = poRes.data?.data?.items || poRes.data?.items || [];
      const fetchedPoItems = itemsData.map((item, index) => ({
        uid: `api-${item.lineNumber || index}-${item.materialNumber || index}`,
        no: item.lineNumber || (index + 1) * 10,
        part: item.materialNumber || `ITEM-${index}`,
        desc: item.materialDescription || "General Supply",
        hsn: item.hsnCode || item.hsn_code || item.hsn || "N/A",
        qty: item.quantity || 0,
        uom: item.uom || "EA",
        ordered: item.quantity || 0,
        received: item.receivedQuantity !== undefined ? item.receivedQuantity : 0,
        pending: item.pendingQuantity,
        onLive: item.inTransitQuantity !== undefined ? item.inTransitQuantity : 0,
        unitPrice: item.unitPrice || 0,
        tolPct: 5,
        needsHeat: Boolean(item.isBatchMaterial || item.batch),
        isBatchMaterial: Boolean(item.isBatchMaterial || item.batch),
        batch: item.batch || '',
        ...item
      }));

      // 1.5 Fetch Vendor Material Mappings
      let vendorMappings = [];
      try {
        const fetchedPoData = poRes.data?.data || poRes.data || {};
        let vendorCode = fetchedPoData.vendor?.vendorCode || fetchedPoData.vendor?.companyCode || '';
        
        if (!vendorCode) {
           const userDataStr = localStorage.getItem('user_data');
           if (userDataStr) {
             const userData = JSON.parse(userDataStr);
             vendorCode = userData.company_code || userData.vendor_code || selectedPo.vendorCode || '';
           }
        }
        
        if (vendorCode) {
          const mapRes = await axios.get(`/api/vendor/material-mapping?vendorBpNo=${vendorCode}`, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
          if (mapRes.data?.data?.mappings) {
            vendorMappings = mapRes.data.data.mappings;
          }
        }
      } catch (err) {
        console.error("Failed to fetch material mappings", err);
      }

      // 2. Extract tax invoice
      const formData = new FormData();
      formData.append('file', taxInvoiceFile);

      const response = await axios.post('/api/vendor/asns/extract-tax-invoice', formData, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'multipart/form-data'
        }
      });

      let extractedLineItems = [];
      if (response.data?.data?.extractedData?.lineItems) {
        extractedLineItems = response.data.data.extractedData.lineItems;
      } else if (response.data?.data?.lineItems) {
        extractedLineItems = response.data.data.lineItems;
      } else if (response.data?.lineItems) {
        extractedLineItems = response.data.lineItems;
      }

      setInvoiceItems(extractedLineItems);

      // Auto-map based on exact HSN or description similarity OR DB mappings
      const mappedLines = [];
      let requiresVerification = false;

      const stripLeadingZeros = (s) => (s ? String(s).replace(/^0+/, '') : '');
      const cleanStr = (s) => (s ? String(s).trim().toLowerCase() : '');

      extractedLineItems.forEach((invItem) => {
        let match = null;
        
        const itemDesc = cleanStr(invItem.description || invItem.part);
        const itemCode = cleanStr(invItem.part);

        // Step A: Check DB Mappings
        const dbMapping = vendorMappings.find(m => {
           const mDesc = cleanStr(m.vendorMaterialDescription);
           const mCode = cleanStr(m.vendorMaterialCode);
           return (mDesc && mDesc === itemDesc) || (mCode && itemCode && mCode === itemCode);
        });

        if (dbMapping) {
           match = fetchedPoItems.find(po => stripLeadingZeros(po.part) === stripLeadingZeros(dbMapping.buyerMaterialCode));
        }

        // Step B: Check Exact PO Matches (if not mapped yet)
        if (!match) {
           match = fetchedPoItems.find(po => stripLeadingZeros(po.part) === stripLeadingZeros(invItem.part));
        }

        if (!match) {
          match = fetchedPoItems.find(po => {
            // Very strict match criteria to avoid false positives
            if (invItem.description) {
              const invDesc = cleanStr(invItem.description);
              if (po.desc && cleanStr(po.desc) === invDesc) return true;
              if (po.part && cleanStr(po.part) === invDesc) return true;
              
              // Looser match: if the invoice description contains the PO part number or PO description
              if (po.part && invDesc.includes(cleanStr(po.part))) return true;
              if (po.desc && invDesc.includes(cleanStr(po.desc))) return true;
            }
            return false;
          });
        }

        if (match) {
          mappedLines.push({
            poLine: match,
            invoiceItem: invItem
          });
        } else {
          requiresVerification = true;
          // If no match, give it a new box populated with whatever is present
          mappedLines.push({
            poLine: {
              uid: `unmapped-${Math.random()}`,
              no: 'N/A',
              part: invItem.hsn || 'NEW',
              desc: invItem.description || 'Unmapped Item',
              uom: invItem.uom || 'EA',
              ordered: invItem.qty || 0,
              qty: invItem.qty || 0,
              pending: invItem.qty || 0,
              unitPrice: invItem.rate || invItem.unitPrice || 0,
              isUnmapped: true
            },
            invoiceItem: invItem
          });
        }
      });
      
      const invoiceData = response.data?.data?.extractedData || response.data?.data || response.data || {};

      // Bypass Step 3 and proceed directly to NewAsnWizard
      onProceedToWizard(selectedPo, {
        taxInvoiceFile,
        ewayBillFile,
        mappedLines,
        invoiceData,
        requiresVerification
      });
    } catch (err) {
      console.error(err);
      setError("Failed to extract data from Tax Invoice. Please ensure it's a valid invoice.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAsn = () => {
    // Collect mapped items
    const mappedLines = [];
    invoiceItems.forEach((invItem, idx) => {
      const matchedPoUid = mapping[idx];
      if (matchedPoUid) {
        const poItem = poItems.find(p => p.uid === matchedPoUid);
        if (poItem) {
          mappedLines.push({
            poLine: poItem,
            invoiceItem: invItem
          });
        }
      }
    });

    if (mappedLines.length === 0) {
      return alert("Please map at least one item.");
    }

    // Pass this data to the main wizard
    onProceedToWizard(selectedPo, {
      taxInvoiceFile,
      ewayBillFile,
      mappedLines
    });
  };

  return (
    <div className="custom-modal-overlay" style={{ zIndex: 1050 }}>
      <div className="custom-modal-content" style={{ maxWidth: step === 3 ? '1400px' : '900px', width: step === 3 ? '95%' : '80%', fontFamily: 'Poppins, sans-serif' }}>
        <div className="custom-modal-header bg-light d-flex justify-content-between align-items-center">
          <h5 className="custom-modal-title text-dark fw-bold mb-0">
            {step === 1 && <><i className="fas fa-file-invoice text-primary me-2"></i> Select Purchase Order</>}
            {step === 2 && <><i className="fas fa-upload text-primary me-2"></i> Upload Documents for ASN</>}
            {step === 3 && <><i className="fas fa-list-check text-primary me-2"></i> Map PO Items with Tax Invoice Items</>}
          </h5>
          <button className="custom-modal-close-btn" onClick={onClose}>&times;</button>
        </div>

        <div className="custom-modal-body p-0" style={{ minHeight: '350px' }}>
          {error && (
            <div className="alert alert-danger m-3 py-2 fs-12">{error}</div>
          )}

          {/* STEP 1: PO SELECTION */}
          {step === 1 && (
            <>
              <div className="bg-white p-3 border-bottom">
                <input
                  type="text"
                  className="form-control form-control-sm mb-3"
                  placeholder="Filter by PO Number or Vendor..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                />

                {/* Doc Type Filter Pills */}
                <div className="d-flex align-items-center flex-wrap gap-2 pt-1">
                  <span className="text-muted fw-bold small me-1 d-flex align-items-center" style={{ fontSize: '11px', letterSpacing: '0.4px' }}>
                    <i className="fas fa-layer-group text-primary me-1"></i>DOC TYPE:
                  </span>
                  {availableDocTypes.map(dt => {
                    const isSelected = docTypeFilter.toUpperCase() === dt.toUpperCase();
                    const count = dt === 'All' ? (docTypeCounts.ALL || 0) : (docTypeCounts[dt.toUpperCase()] || 0);
                    const info = dt === 'All' ? null : getDocTypeInfo(dt);
                    return (
                      <button
                        key={dt}
                        type="button"
                        onClick={() => setDocTypeFilter(dt)}
                        className={`btn btn-sm rounded-pill d-inline-flex align-items-center gap-2 px-3 py-1 fw-bold transition-all ${
                          isSelected ? 'shadow-sm text-white' : 'bg-white text-secondary'
                        }`}
                        style={{
                          fontSize: '11px',
                          backgroundColor: isSelected ? (info ? info.activeBg : '#293383') : '#ffffff',
                          borderColor: isSelected ? (info ? info.activeBg : '#293383') : (info ? info.border : '#e2e8f0'),
                          borderWidth: '1px',
                          borderStyle: 'solid',
                          color: isSelected ? '#ffffff' : (info ? info.color : '#475569'),
                          cursor: 'pointer',
                          transform: isSelected ? 'scale(1.02)' : 'scale(1)'
                        }}
                      >
                        {dt === 'All' ? (
                          <span>All</span>
                        ) : (
                          <span>
                            {info.label} <span style={{ opacity: isSelected ? 0.85 : 0.65, fontSize: '10px', fontFamily: 'monospace' }}>({info.code})</span>
                          </span>
                        )}
                        <span
                          className="badge rounded-pill"
                          style={{
                            fontSize: '10px',
                            padding: '2px 6px',
                            backgroundColor: isSelected ? 'rgba(255, 255, 255, 0.25)' : (info ? info.bg : '#f1f5f9'),
                            color: isSelected ? '#ffffff' : (info ? info.color : '#64748b')
                          }}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="table-responsive" style={{ maxHeight: '300px' }}>
                <table className="table table-hover align-middle mb-0 text-start" style={{ fontSize: '12px' }}>
                  <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>
                    <tr>
                      <th className="ps-4 py-3">PO Number</th>
                      <th>Doc Type</th>
                      <th>Description</th>
                      <th>Date</th>
                      <th className="text-center">E-Waybill Req.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loading ? (
                      <tr><td colSpan="5" className="text-center py-4">Loading POs...</td></tr>
                    ) : filteredStep1Pos.length === 0 ? (
                      <tr><td colSpan="5" className="text-center py-4 text-muted">No POs match the selected filter.</td></tr>
                    ) : (
                      filteredStep1Pos.map(po => {
                        const dtCode = (po.purchasingDocType || po.docType || 'ZFNB').toUpperCase();
                        const dtInfo = getDocTypeInfo(dtCode);
                        return (
                          <tr
                            key={po.poNumber || po.id}
                            className={`cursor-pointer ${selectedPo?.poNumber === (po.poNumber || po.po_number) ? 'table-primary' : ''}`}
                            onClick={() => handlePoSelect(po)}
                          >
                            <td className="ps-4">
                              <div className="form-check d-flex align-items-center mb-0">
                                <input
                                  className="form-check-input me-2 mt-0 cursor-pointer"
                                  type="radio"
                                  checked={selectedPo?.poNumber === (po.poNumber || po.po_number) || selectedPo?.id === po.id}
                                  readOnly
                                />
                                <span className="fw-bold text-primary">{po.poNumber || po.po_number}</span>
                              </div>
                            </td>
                            <td>
                              <span
                                className="badge rounded-pill fw-bold"
                                style={{
                                  fontSize: '10px',
                                  padding: '3px 8px',
                                  backgroundColor: dtInfo ? dtInfo.bg : '#f1f5f9',
                                  color: dtInfo ? dtInfo.color : '#475569',
                                  border: `1px solid ${dtInfo ? dtInfo.border : '#cbd5e1'}`
                                }}
                              >
                                {dtInfo ? `${dtInfo.label} (${dtInfo.code})` : dtCode}
                              </span>
                            </td>
                            <td>{po.description || po.vendorName || 'General Supply'}</td>
                            <td>{(po.createdAt || po.poDate || po.po_date || '').substring(0, 10)}</td>
                            <td className="text-center">
                              <input
                                type="checkbox"
                                className="form-check-input cursor-pointer"
                                checked={po.ewaybillRequired || po.ewaybill_required || false}
                                onChange={(e) => {
                                  const poId = po.poNumber || po.po_number;
                                  const updated = availablePos.map(p => (p.poNumber || p.po_number) === poId ? { ...p, ewaybillRequired: e.target.checked } : p);
                                  setAvailablePos(updated);
                                  if ((selectedPo?.poNumber || selectedPo?.po_number) === poId) setSelectedPo({ ...po, ewaybillRequired: e.target.checked });
                                }}
                              />
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {/* STEP 2: UPLOAD DOCUMENTS */}
          {step === 2 && (
            <div className="p-4 bg-light h-100">
              <div className="d-flex justify-content-between mb-4 pb-2 border-bottom">
                <div className="fs-12">
                  <span className="text-muted fw-bold">Selected PO: </span><span className="fw-bold text-primary">{selectedPo?.poNumber || selectedPo?.po_number}</span><br />
                  <span className="text-muted">Description: </span><span>{selectedPo?.description || selectedPo?.vendorName || 'General Supply'}</span><br />
                  <span className="text-muted">PO Date: </span><span>{(selectedPo?.createdAt || selectedPo?.poDate || selectedPo?.po_date || '').substring(0, 10)}</span>
                </div>
                <div className="fs-12">
                  <span className="text-muted fw-bold">E-Waybill Required: </span>
                  <span className={`badge ${selectedPo?.ewaybillRequired ? 'bg-success' : 'bg-secondary'}`}>{selectedPo?.ewaybillRequired ? 'Yes' : 'No'}</span>
                </div>
              </div>

              <div className="row g-4">
                <div className="col-md-6">
                  <div className="card shadow-sm border-0 h-100">
                    <div className="card-body text-center p-4">
                      <h6 className="fw-bold text-dark mb-3"><i className="fas fa-file-pdf text-danger me-2"></i>Tax Invoice <span className="text-danger">*</span></h6>
                      <div
                        className="border rounded p-4 mb-3"
                        style={{ borderStyle: 'dashed !important', backgroundColor: '#f8f9fa', cursor: 'pointer' }}
                        onClick={() => taxInputRef.current.click()}
                      >
                        <i className="fas fa-cloud-upload-alt fs-2 text-primary mb-2"></i>
                        <div className="fs-12 text-muted fw-bold">Click to upload or drag & drop</div>
                        <input type="file" ref={taxInputRef} className="d-none" accept=".pdf,.png,.jpg,.jpeg" onChange={e => setTaxInvoiceFile(e.target.files[0])} />
                      </div>
                      {taxInvoiceFile && (
                        <div className="d-flex align-items-center justify-content-center gap-2 bg-light p-2 rounded border fs-12">
                          <i className="fas fa-file-pdf text-danger"></i>
                          <span className="text-truncate fw-bold">{taxInvoiceFile.name}</span>
                          <i className="fas fa-times text-muted cursor-pointer ms-2" onClick={() => setTaxInvoiceFile(null)}></i>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="col-md-6">
                  <div className="card shadow-sm border-0 h-100">
                    <div className="card-body text-center p-4">
                      <h6 className="fw-bold text-dark mb-3"><i className="fas fa-file-invoice text-info me-2"></i>E-Way Bill <span className="text-muted fw-normal">(Optional)</span></h6>
                      <div
                        className="border rounded p-4 mb-3"
                        style={{ borderStyle: 'dashed !important', backgroundColor: '#f8f9fa', cursor: 'pointer' }}
                        onClick={() => ewayInputRef.current.click()}
                      >
                        <i className="fas fa-cloud-upload-alt fs-2 text-primary mb-2"></i>
                        <div className="fs-12 text-muted fw-bold">Click to upload or drag & drop</div>
                        <input type="file" ref={ewayInputRef} className="d-none" accept=".pdf,.png,.jpg,.jpeg" onChange={e => setEwayBillFile(e.target.files[0])} />
                      </div>
                      {ewayBillFile && (
                        <div className="d-flex align-items-center justify-content-center gap-2 bg-light p-2 rounded border fs-12">
                          <i className="fas fa-file-pdf text-danger"></i>
                          <span className="text-truncate fw-bold">{ewayBillFile.name}</span>
                          <i className="fas fa-times text-muted cursor-pointer ms-2" onClick={() => setEwayBillFile(null)}></i>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* STEP 3: MAPPING */}
          {step === 3 && (
            <div className="p-3 bg-light h-100 d-flex flex-column">
              <div className="d-flex justify-content-between mb-3 pb-2 border-bottom fs-12">
                <div>
                  <span className="text-muted fw-bold">PO Number: </span><span className="fw-bold text-primary">{selectedPo?.poNumber || selectedPo?.po_number}</span><br />
                  <span className="text-muted">PO Description: </span><span>{selectedPo?.description || selectedPo?.vendorName || 'General Supply'}</span>
                </div>
                <div className="text-end">
                  <span className="text-muted fw-bold">Tax Invoice: </span><span className="text-dark">{taxInvoiceFile?.name}</span><br />
                  <span className="text-muted fw-bold">E-Way Bill: </span><span className="text-dark">{ewayBillFile?.name || '—'}</span>
                </div>
              </div>

              <div className="row flex-grow-1 overflow-hidden" style={{ minHeight: '350px' }}>
                {/* Left side: PO Items */}
                <div className="col-md-5 d-flex flex-column pe-1">
                  <div className="text-white p-2 rounded-top fw-bold fs-12 text-center shadow-sm" style={{ backgroundColor: '#1d2b4f' }}>
                    PO Items (from ERP)
                  </div>
                  <div className="bg-white border flex-grow-1 overflow-auto rounded-bottom shadow-sm">
                    <table className="table table-sm table-hover align-middle mb-0 fs-12">
                      <thead className="bg-light sticky-top">
                        <tr>
                          <th className="ps-2">#</th>
                          <th>Item Code</th>
                          <th>Description</th>
                          <th>HSN</th>
                          <th className="text-end">Qty (PO)</th>
                          <th>UOM</th>
                        </tr>
                      </thead>
                      <tbody>
                        {poItems.map((po, i) => (
                          <tr key={po.uid}>
                            <td className="ps-2">{i + 1}</td>
                            <td className="fw-bold">{po.part}</td>
                            <td>{po.desc}</td>
                            <td>{po.hsn}</td>
                            <td className="text-end fw-bold">{po.qty}</td>
                            <td>{po.uom}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Right side: Invoice Items + Mapping */}
                <div className="col-md-7 d-flex flex-column ps-1">
                  <div className="text-white p-2 rounded-top fw-bold fs-12 text-center shadow-sm d-flex justify-content-between px-3" style={{ backgroundColor: '#1d2b4f' }}>
                    <span>Tax Invoice Items (Extracted)</span>
                    <span className="bg-warning text-dark px-2 rounded">Mapping</span>
                  </div>
                  <div className="bg-white border flex-grow-1 overflow-auto rounded-bottom shadow-sm">
                    <table className="table table-sm table-hover align-middle mb-0 fs-11">                      <thead className="bg-light sticky-top">
                        <tr>
                          <th className="ps-2">#</th>
                          <th>Description (Invoice)</th>
                          <th style={{ width: '180px' }}>PO Mapping</th>
                          <th>HSN</th>
                          <th className="text-end">Qty</th>
                          <th>UOM</th>
                          <th className="text-end">Rate</th>
                          <th className="text-center">Tax (GST)</th>
                          <th className="text-end">Before Tax</th>
                          <th className="text-end">After Tax</th>
                        </tr>
                      </thead>
                      <tbody>
                        {invoiceItems.map((inv, idx) => {
                          const q = parseFloat(inv.qty || 0) || 0;
                          const r = parseFloat(inv.rate || 0) || 0;
                          const beforeTax = q * r;

                          const parseTax = (v) => {
                            if (v == null || v === '') return null;
                            const clean = String(v).replace(/%/g, '').replace(/,/g, '').trim();
                            const num = parseFloat(clean);
                            return isNaN(num) ? null : num;
                          };

                          const c = parseTax(inv.cgst);
                          const s = parseTax(inv.sgst);
                          const ig = parseTax(inv.igst);
                          const g = parseTax(inv.gst);

                          let taxLabel = '0%';
                          let taxPct = 0;
                          if (ig != null && ig > 0) {
                            taxPct = ig;
                            taxLabel = `IGST ${ig}%`;
                          } else if ((c != null && c > 0) || (s != null && s > 0)) {
                            taxPct = (c || 0) + (s || 0);
                            taxLabel = `${c ? `CGST ${c}%` : ''}${c && s ? ' + ' : ''}${s ? `SGST ${s}%` : ''}`;
                          } else if (g != null && g > 0) {
                            taxPct = g;
                            taxLabel = `GST ${g}%`;
                          }

                          const taxAmount = (beforeTax * taxPct) / 100;
                          const afterTax = inv.totalAmount
                            ? (parseFloat(String(inv.totalAmount).replace(/,/g, '')) || (beforeTax + taxAmount))
                            : (beforeTax + taxAmount);

                          return (
                            <tr key={idx}>
                              <td className="ps-2">{idx + 1}</td>
                              <td title={inv.description}>
                                <div style={{ maxWidth: '90px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {inv.description || '—'}
                                </div>
                              </td>
                              <td className="pe-2">
                                  {(() => {
                                    let filteredOptions = poItems.filter(po => {
                                      if (po.hsn && inv.hsn && po.hsn !== "N/A" && po.hsn === inv.hsn) return true;
                                      if (inv.description) {
                                        const invDesc = String(inv.description).toLowerCase();
                                        if (po.desc && invDesc.includes(String(po.desc).toLowerCase())) return true;
                                        if (po.part && invDesc.includes(String(po.part).toLowerCase())) return true;
                                        if (invDesc.length > 3) {
                                          const descSub = invDesc.substring(0, 5);
                                          if (po.desc && String(po.desc).toLowerCase().includes(descSub)) return true;
                                          if (po.part && String(po.part).toLowerCase().includes(descSub)) return true;
                                        }
                                      }
                                      return false;
                                    });
                                    if (filteredOptions.length === 0) filteredOptions = poItems;

                                    const optionsForSelect = filteredOptions.map(po => ({
                                      value: po.uid,
                                      label: `${po.part} (${po.qty} ${po.uom})`,
                                      code: po.part
                                    }));

                                    return (
                                      <SearchableDropdown
                                        options={optionsForSelect}
                                        value={mapping[idx] || ''}
                                        onChange={(val) => setMapping(prev => ({ ...prev, [idx]: val }))}
                                      />
                                    );
                                  })()}
                              </td>
                              <td>{inv.hsn || '—'}</td>
                              <td className="text-end fw-bold text-success">{inv.qty || '0'}</td>
                              <td>{inv.uom || '—'}</td>
                              <td className="text-end">{r > 0 ? `₹${r.toFixed(2)}` : '—'}</td>
                              <td className="text-center">
                                <span className="badge bg-info bg-opacity-10 text-info border border-info border-opacity-25" style={{ fontSize: '10px' }}>
                                  {taxLabel}
                                </span>
                              </td>
                              <td className="text-end">{beforeTax > 0 ? `₹${beforeTax.toFixed(2)}` : '—'}</td>
                              <td className="text-end fw-bold text-dark">{afterTax > 0 ? `₹${afterTax.toFixed(2)}` : (inv.totalAmount || '—')}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="mt-3">
                <textarea className="form-control fs-12" placeholder="Add any notes here... (Optional)" rows="2"></textarea>
              </div>
            </div>
          )}
        </div>

        <div className="custom-modal-footer bg-light p-3 d-flex justify-content-between border-top">
          {step === 1 && (
            <>
              <button className="btn btn-outline-secondary fw-bold shadow-sm px-4" style={{ borderRadius: '8px' }} onClick={onClose}>Cancel</button>
              <Button variant="primary" className="fw-bold px-4 shadow-sm text-white" style={{ borderRadius: '8px', backgroundColor: '#1d2b4f', borderColor: '#1d2b4f' }} onClick={goToStep2} disabled={!selectedPo}>
                Next <i className="fas fa-chevron-right ms-1 fs-12"></i>
              </Button>
            </>
          )}
          {step === 2 && (
            <>
              <button className="btn btn-outline-secondary fw-bold shadow-sm px-4" style={{ borderRadius: '8px' }} onClick={() => setStep(1)}>Back</button>
              <Button variant="primary" className="fw-bold px-4 shadow-sm text-white" style={{ borderRadius: '8px', backgroundColor: '#1d2b4f', borderColor: '#1d2b4f' }} onClick={handleExtractAndContinue} disabled={loading}>
                {loading ? <><i className="fas fa-spinner fa-spin me-2"></i> Extracting...</> : 'Extract & Continue'}
              </Button>
            </>
          )}
          {step === 3 && (
            <>
              <button className="btn btn-outline-secondary fw-bold shadow-sm px-4" style={{ borderRadius: '8px' }} onClick={() => setStep(2)}>Back</button>
              <Button variant="primary" className="fw-bold px-4 shadow-sm text-white" style={{ borderRadius: '8px', backgroundColor: '#1d2b4f', borderColor: '#1d2b4f', color: '#ffffff' }} onClick={handleCreateAsn}>
                Create ASN
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default AutoAsnWizard;
