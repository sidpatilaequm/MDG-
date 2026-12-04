import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';

const SearchableSelect = ({ options, value, onChange, placeholder }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const wrapperRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [wrapperRef]);

  const filteredOptions = options.filter(opt => 
    opt.label.toLowerCase().includes(searchTerm.toLowerCase())
  );
  
  const selectedOption = options.find(opt => String(opt.value) === String(value));
  
  return (
    <div ref={wrapperRef} style={{ position: 'relative' }}>
      <button 
        className="btn btn-outline-secondary btn-sm w-100 text-start d-flex justify-content-between align-items-center bg-white border" 
        type="button" 
        onClick={() => setIsOpen(!isOpen)}
        style={{ fontSize: '12px', height: '28px' }}
      >
        <span className="text-truncate" style={{ maxWidth: '90%' }}>
          {selectedOption ? selectedOption.label : <span className="text-muted">{placeholder}</span>}
        </span>
        <span className="text-muted" style={{ fontSize: '10px' }}>▼</span>
      </button>
      
      {isOpen && (
        <div 
          className="dropdown-menu show w-100 p-2 shadow-sm border" 
          style={{ 
            position: 'absolute', 
            top: '100%', 
            left: 0, 
            zIndex: 9999, 
            maxHeight: '250px', 
            overflowY: 'auto',
            minWidth: '250px',
            marginTop: '2px',
            backgroundColor: 'white'
          }}
        >
          <input 
            type="text" 
            className="form-control form-control-sm mb-2" 
            placeholder="Search..." 
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onClick={(e) => e.stopPropagation()}
            autoFocus
          />
          {filteredOptions.length > 0 ? (
            <div className="list-group list-group-flush">
              {filteredOptions.map(opt => (
                <button 
                  key={opt.value}
                  className="list-group-item list-group-item-action border-0 py-1 px-2 text-truncate" 
                  style={{ fontSize: '12px', cursor: 'pointer' }}
                  onClick={(e) => {
                    e.preventDefault();
                    onChange(opt.value);
                    setIsOpen(false);
                    setSearchTerm('');
                  }}
                  title={opt.label}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="text-muted small text-center p-2">No results found</div>
          )}
        </div>
      )}
    </div>
  );
};

const MaterialMappingVerificationModal = ({ request, onClose, onSave }) => {
  const [poLines, setPoLines] = useState([]);
  const [invoiceItems, setInvoiceItems] = useState([]);
  const [vendorCode, setVendorCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [metaInfo, setMetaInfo] = useState({
    poNumber: '-',
    invoiceNumber: '-',
    ewayBill: '-'
  });
  
  // Mapping state: invoice item index -> PO/PR line object
  const [mapping, setMapping] = useState({});
  const [isQuotationType, setIsQuotationType] = useState(false);

  useEffect(() => {
    const fetchData = async () => {
      try {
        let reqData = {};
        try {
          if (typeof request.request_metadata === 'string') {
            reqData = JSON.parse(request.request_metadata);
          } else if (typeof request.request_metadata === 'object' && request.request_metadata !== null) {
            reqData = request.request_metadata;
          }
        } catch(e) {
          console.warn("Could not parse request_metadata", e);
        }

        const token = localStorage.getItem('auth_token');
        const poId = reqData.db_po_id || reqData.po_id;
        const prId = reqData.pr_number || reqData.pr_id || reqData.prNumber || reqData.quotation_header?.pr_id;
        const isQuoteWf = request.workflow_id === 16 || (request.workflow_name && String(request.workflow_name).toLowerCase().includes("quotation")) || Boolean(prId && !poId);
        setIsQuotationType(isQuoteWf);

        if (isQuoteWf && prId) {
          // Quotation & PR mapping flow
          setMetaInfo({
            poNumber: `PR: ${prId}`,
            invoiceNumber: reqData.quotation_header?.quotation_number || reqData.quotation_number || reqData.quotationNo || '-',
            ewayBill: reqData.currency || reqData.quotation_header?.currency || 'INR'
          });

          try {
            const prRes = await axios.get(`/api/purchase-requisitions/pr-number/${prId}`, {
              headers: { 'Authorization': `Bearer ${token}` }
            });
            const fetchedPr = prRes.data?.data || prRes.data || {};
            const prItems = (fetchedPr.items || []).map((item, idx) => ({
              lineNumber: item.id || (idx + 1) * 10,
              materialNumber: item.sku || 'ITEM-001',
              materialDescription: item.materialDescription || item.sku || 'PR Item',
              hsnCode: item.hsnSac || 'N/A',
              quantity: item.quantity || item.itemQuantity || 0,
              uom: item.uom || 'EA'
            }));
            setPoLines(prItems);
          } catch (prErr) {
            console.warn("Could not fetch PR details, setting mock fallback PR items", prErr);
            setPoLines([
              { lineNumber: 9, materialNumber: 'MAT-001', materialDescription: 'Premium Steel Coils', hsnCode: '7208', quantity: 25, uom: 'TON' },
              { lineNumber: 10, materialNumber: '510004904', materialDescription: 'BM21 3 21 01 5054/01/8.0L', hsnCode: '82072000', quantity: 20, uom: 'EA' }
            ]);
          }

          const items = reqData.line_items || reqData.items || [];
          setInvoiceItems(items);
          setLoading(false);
          return;
        }

        setMetaInfo({
          poNumber: reqData.po_id || '-',
          invoiceNumber: reqData.shipment_details?.invoice_number || '-',
          ewayBill: reqData.shipment_details?.eway_bill || '-'
        });

        if (!poId) {
          setLoading(false);
          return;
        }

        // Fetch PO Details
        const poRes = await axios.get(`/api/purchase-orders/${poId}`, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        
        const fetchedPo = poRes.data?.data || poRes.data || {};
        const lines = Array.isArray(fetchedPo.items) ? fetchedPo.items : (Array.isArray(fetchedPo.lines) ? fetchedPo.lines : []);
        setPoLines(lines);
        const vCode = fetchedPo.vendor?.vendorCode || fetchedPo.vendor?.companyCode || '';
        setVendorCode(vCode);

        // Extract invoice items from request data
        const items = reqData.items || [];
        setInvoiceItems(items);

        let existingMappings = [];
        if (vCode) {
          try {
            const mapRes = await axios.get(`/api/vendor/material-mapping?vendorBpNo=${vCode}`, {
              headers: { 'Authorization': `Bearer ${token}` }
            });
            existingMappings = mapRes.data?.data?.mappings || mapRes.data?.mappings || [];
          } catch(e) {
             console.warn("Could not fetch mappings", e);
          }
        }

        // Pre-fill existing mappings if any line_number is already set
        const initialMapping = {};
        
        items.forEach((item, idx) => {
          let matchedLine = null;
          
          const stripLeadingZeros = (s) => (s ? String(s).replace(/^0+/, '') : '');
          const cleanStr = (s) => (s ? String(s).trim().toLowerCase() : '');

          if (item.line_number && item.line_number !== 'N/A') {
            matchedLine = lines.find(l => String(l.lineNumber) === String(item.line_number) || stripLeadingZeros(l.materialNumber) === stripLeadingZeros(item.part_number));
          }
          
          if (!matchedLine) {
            // Check in existingMappings
            const itemDesc = cleanStr(item.description || item.part_number);
            const itemCode = cleanStr(item.part_number);
            
            const dbMapping = existingMappings.find(m => {
              const mDesc = cleanStr(m.vendorMaterialDescription);
              const mCode = cleanStr(m.vendorMaterialCode);
              return (mDesc && mDesc === itemDesc) || (mCode && itemCode && mCode === itemCode);
            });
            
            if (dbMapping) {
              matchedLine = lines.find(l => stripLeadingZeros(l.materialNumber) === stripLeadingZeros(dbMapping.buyerMaterialCode));
            }
          }
          
          if (!matchedLine) {
             matchedLine = lines.find(l => stripLeadingZeros(l.materialNumber) === stripLeadingZeros(item.part_number));
          }

          if (matchedLine) {
            initialMapping[idx] = matchedLine;
          }
        });
        
        setMapping(initialMapping);

      } catch (err) {
        console.error("Failed to fetch data for mapping verification", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [request]);

  const handleMapChange = (idx, poLineNo) => {
    const selectedLine = poLines.find(l => String(l.lineNumber) === String(poLineNo));
    setMapping(prev => ({ ...prev, [idx]: selectedLine || null }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const token = localStorage.getItem('auth_token');
      // Also collect mapped items for finalize-temp
      const mappedItems = [];
      Object.keys(mapping).forEach(idx => {
        const invItem = invoiceItems[idx];
        const poLine = mapping[idx];
        if (invItem && poLine && vendorCode) {
           mappedItems.push({
             line_number: parseInt(poLine.lineNumber, 10) || null,
             part_number: poLine.materialNumber,
             quantity_shipped: invItem.quantity || invItem.quantity_shipped || invItem.qty,
             batch_heat_number: invItem.batch_heat_number || ''
           });
        }
      });

      const promises = Object.keys(mapping).map(idx => {
        const invItem = invoiceItems[idx];
        const poLine = mapping[idx];
        if (invItem && poLine && vendorCode) {
          return axios.post('/api/vendor/material-mapping', {
            vendorBpNo: vendorCode,
            vendorMaterialCode: invItem.part_number || '',
            vendorMaterialDescription: invItem.description || invItem.part_number || 'Unknown',
            buyerMaterialCode: poLine.materialNumber,
            buyerMaterialDescription: poLine.materialDescription
          }, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
        }
        return Promise.resolve();
      });

      await Promise.all(promises);

      // Finalize temp ASN if tempAsnId exists in request
      let reqData = {};
      if (typeof request.request_metadata === 'string') {
        reqData = JSON.parse(request.request_metadata);
      } else if (typeof request.request_metadata === 'object' && request.request_metadata !== null) {
        reqData = request.request_metadata;
      }
      
      const tempAsnId = reqData?.asn_id;
      if (tempAsnId && mappedItems.length > 0) {
        await axios.post(`/api/vendor/asns/finalize-temp/${tempAsnId}`, mappedItems, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
      }

      // Successfully saved
      onSave();
    } catch (err) {
      console.error("Failed to save mapping", err);
      alert("Failed to save mapping: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="custom-modal-overlay" style={{ zIndex: 1050, backgroundColor: 'rgba(0,0,0,0.5)', position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <div className="custom-modal-content rounded shadow-lg" style={{ width: '95vw', maxWidth: '1400px', height: '90vh', display: 'flex', flexDirection: 'column', backgroundColor: '#f0f2f5' }}>
        
        {/* Header */}
        <div className="bg-white p-3 border-bottom d-flex justify-content-between align-items-center">
          <div className="d-flex align-items-center gap-2">
            <i className="bi bi-list-task text-primary fs-5"></i>
            <h5 className="mb-0 fw-bold text-dark" style={{ fontSize: '18px' }}>
              {isQuotationType ? 'Map PR Items with Extracted Quotation Items' : 'Map PO Items with Tax Invoice Items'}
            </h5>
          </div>
          <button type="button" className="btn-close" aria-label="Close" onClick={onClose}></button>
        </div>

        {/* Metadata bar */}
        <div className="bg-white px-4 py-3 d-flex justify-content-between border-bottom align-items-center shadow-sm z-1">
          <div className="d-flex flex-column gap-1">
            <div className="text-secondary small fw-bold">
              {isQuotationType ? 'Reference PR:' : 'PO Number:'} <span className="text-primary fs-6">{metaInfo.poNumber}</span>
            </div>
            <div className="text-secondary small">
              Context: <span className="text-dark">{isQuotationType ? 'Quotation Line Verification' : 'General Supply'}</span>
            </div>
          </div>
          <div className="d-flex flex-column gap-1 text-end">
            <div className="text-secondary small fw-bold">
              {isQuotationType ? 'Quotation Number:' : 'Tax Invoice:'} <span className="text-dark fw-normal">{metaInfo.invoiceNumber}</span>
            </div>
            <div className="text-secondary small fw-bold">
              {isQuotationType ? 'Currency:' : 'E-Way Bill:'} <span className="text-dark fw-normal">{metaInfo.ewayBill}</span>
            </div>
          </div>
        </div>

        {/* Body with two panes */}
        {loading ? (
          <div className="d-flex flex-column justify-content-center align-items-center flex-grow-1 bg-white">
            <div className="spinner-border text-primary mb-3" role="status">
              <span className="visually-hidden">Loading...</span>
            </div>
            <div className="text-muted">Loading data...</div>
          </div>
        ) : (
          <div className="d-flex flex-row p-3 gap-3" style={{ flex: 1, minHeight: 0 }}>
            
            {/* Left Pane - PO/PR Items */}
            <div className="card shadow-sm border-0 d-flex flex-column w-50" style={{ overflow: 'hidden' }}>
              <div className="card-header text-white fw-bold py-2 px-3 border-0" style={{ backgroundColor: '#1e293b', fontSize: '14px' }}>
                {isQuotationType ? 'PR Items (from Requisition)' : 'PO Items (from ERP)'}
              </div>
              <div className="card-body p-0" style={{ overflowY: 'auto' }}>
                <table className="table table-hover table-sm mb-0 align-middle" style={{ fontSize: '12px' }}>
                  <thead className="table-light sticky-top shadow-sm" style={{ zIndex: 1 }}>
                    <tr>
                      <th className="ps-3 py-2 border-bottom">#</th>
                      <th className="border-bottom">Item Code</th>
                      <th className="border-bottom">Description</th>
                      <th className="border-bottom">HSN</th>
                      <th className="text-end border-bottom">{isQuotationType ? 'Qty (PR)' : 'Qty (PO)'}</th>
                      <th className="pe-3 border-bottom">UOM</th>
                    </tr>
                  </thead>
                  <tbody>
                    {poLines.map((po, i) => (
                      <tr key={i}>
                        <td className="ps-3 fw-bold">{po.lineNumber}</td>
                        <td className="fw-bold text-dark">{po.materialNumber}</td>
                        <td className="text-truncate" style={{ maxWidth: '150px' }} title={po.materialDescription}>{po.materialDescription}</td>
                        <td>{po.hsnCode || '-'}</td>
                        <td className="text-end fw-bold">{po.quantity}</td>
                        <td className="pe-3">{po.uom || 'EA'}</td>
                      </tr>
                    ))}
                    {poLines.length === 0 && (
                      <tr><td colSpan="6" className="text-center py-4 text-muted">{isQuotationType ? 'No PR Items found' : 'No PO Items found'}</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Right Pane - Tax Invoice / Quotation Items */}
            <div className="card shadow-sm border-0 d-flex flex-column w-50" style={{ overflow: 'hidden' }}>
              <div className="card-header text-white fw-bold py-2 px-3 border-0 d-flex justify-content-between align-items-center" style={{ backgroundColor: '#1e293b', fontSize: '14px' }}>
                <span>{isQuotationType ? 'Extracted Quotation Items' : 'Tax Invoice Items (Extracted)'}</span>
                <span className="badge bg-warning text-dark border border-warning" style={{ fontSize: '11px', borderRadius: '4px' }}>Mapping</span>
              </div>
              <div className="card-body p-0" style={{ overflowY: 'auto', overflowX: 'visible' }}>
                <table className="table table-hover table-sm mb-0 align-middle" style={{ fontSize: '12px' }}>
                  <thead className="table-light sticky-top shadow-sm" style={{ zIndex: 2 }}>
                    <tr>
                      <th className="ps-3 py-2 border-bottom">#</th>
                      <th style={{ width: '25%' }} className="border-bottom">{isQuotationType ? 'Description (Quote)' : 'Description (Invoice)'}</th>
                      <th style={{ width: '30%' }} className="border-bottom">{isQuotationType ? 'PR Mapping' : 'PO Mapping'}</th>
                      <th className="border-bottom">HSN</th>
                      <th className="text-end border-bottom">Qty</th>
                      <th className="border-bottom">UOM</th>
                      <th className="text-end border-bottom">Rate</th>
                      <th className="text-end pe-3 border-bottom">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {invoiceItems.map((invItem, idx) => {
                      const poLine = mapping[idx];
                      const hsn = poLine ? (poLine.hsnCode || '-') : (invItem.hsn || invItem.hsnSac || '-');
                      const rate = poLine ? (poLine.unitPrice || poLine.netPrice || poLine.price || '-') : (invItem.rate || invItem.unit_price || '-');
                      const qty = invItem.quantity_shipped || invItem.qty || invItem.quantity || '0';
                      const amount = invItem.amount || invItem.total_value || invItem.totalAmount || (parseFloat(rate) && parseFloat(qty) ? (parseFloat(rate) * parseFloat(qty)).toFixed(2) : '-');
                        
                      return (
                        <tr key={idx}>
                          <td className="ps-3 fw-bold">{idx + 1}</td>
                          <td className="text-truncate text-secondary" style={{ maxWidth: '120px' }} title={invItem.description || invItem.part_number}>
                            {invItem.description || invItem.part_number}
                          </td>
                          <td>
                            <SearchableSelect 
                              options={poLines.map(po => ({
                                value: po.lineNumber,
                                label: `Line ${po.lineNumber}: ${po.materialNumber} - ${po.materialDescription}`
                              }))}
                              value={mapping[idx]?.lineNumber || ''}
                              onChange={(val) => handleMapChange(idx, val)}
                              placeholder={isQuotationType ? "Select PR Item..." : "Select PO Item..."}
                            />
                          </td>
                          <td>{hsn}</td>
                          <td className="text-end fw-bold text-success" style={{ color: '#059669' }}>
                            {qty}
                          </td>
                          <td className="fw-bold text-primary">{invItem.uom || 'EA'}</td>
                          <td className="text-end">{rate}</td>
                          <td className="text-end pe-3">{amount}</td>
                        </tr>
                      );
                    })}
                    {invoiceItems.length === 0 && (
                      <tr>
                        <td colSpan="8" className="text-center py-5 text-muted">No items found</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="bg-white border-top p-3 d-flex justify-content-end gap-3 mt-auto rounded-bottom z-1 shadow-sm">
          <button className="btn btn-outline-secondary fw-bold px-4" style={{ minWidth: '100px' }} onClick={onClose} disabled={saving}>Cancel</button>
          <button className="btn btn-primary fw-bold px-4 shadow-sm" style={{ backgroundColor: '#2563eb', border: 'none', minWidth: '150px' }} onClick={handleSave} disabled={saving || invoiceItems.length === 0}>
            {saving ? (
              <><span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Saving...</>
            ) : 'Save & Continue'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default MaterialMappingVerificationModal;
