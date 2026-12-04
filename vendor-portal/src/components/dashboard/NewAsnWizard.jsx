import React, { useState, useEffect, useRef, useMemo } from 'react';

import ReactDOM from 'react-dom';

import axios from 'axios';

import { generateAsnPdf } from '../../utils/pdfGenerator';

import { formatAsnNumber } from '../../utils/formatters';

import './NewAsnWizard.css';

import PageHeader from '../common/PageHeader';

import SecureDocumentViewer from '../common/SecureDocumentViewer';



const MultiSelectDropdown = ({ options, selectedValues, onChange, placeholder = "Select Materials..." }) => {

  const [isOpen, setIsOpen] = useState(false);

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



  const toggle = (val) => {

    let newSelected;

    if (selectedValues.includes(val)) {

      newSelected = selectedValues.filter(v => v !== val);

    } else {

      newSelected = [...selectedValues, val];

    }

    onChange(newSelected);

  };



  return (

    <div style={{ position: 'relative' }} ref={dropdownRef}>

      <div

        className="batch-in"

        style={{ width: '100%', cursor: 'pointer', display: 'flex', alignItems: 'center', minHeight: '32px', backgroundColor: '#fff', border: isOpen ? '1px solid var(--teal)' : '1px solid var(--line)' }}

        onClick={() => setIsOpen(!isOpen)}

      >

        {(!selectedValues || selectedValues.length === 0) ? (

          <span style={{ color: 'var(--muted)' }}>{placeholder}</span>

        ) : (

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', padding: '4px 0', width: '100%' }}>

            {selectedValues.map(val => (

              <span key={val} style={{ background: 'var(--teal-soft)', border: '1px solid var(--teal)', padding: '2px 6px', borderRadius: '4px', fontSize: '11px', color: 'var(--teal-dk)' }}>

                {options.find(o => o.value === val)?.label || val}

              </span>

            ))}

          </div>

        )}

      </div>

      {isOpen && (

        <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#fff', border: '1px solid var(--line)', zIndex: 100, maxHeight: '200px', overflowY: 'auto', boxShadow: '0 4px 6px rgba(0,0,0,0.1)', borderRadius: '4px' }}>

          {options.map(opt => (

            <div key={opt.value} style={{ padding: '8px 12px', borderBottom: '1px solid var(--line-soft)', display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', background: (selectedValues || []).includes(opt.value) ? 'var(--teal-soft)' : '#fff' }} onClick={() => toggle(opt.value)}>

              <input type="checkbox" checked={(selectedValues || []).includes(opt.value)} readOnly style={{ cursor: 'pointer' }} />

              <span style={{ fontSize: '12px', userSelect: 'none', color: 'var(--text)' }}>{opt.label}</span>

            </div>

          ))}

        </div>

      )}

    </div>

  );

};



const SearchableSelect = ({ options, value, onChange, placeholder = "Select Item..." }) => {

  const [isOpen, setIsOpen] = useState(false);

  const [search, setSearch] = useState("");

  const [coords, setCoords] = useState({ top: 0, left: 0, width: 0 });

  const triggerRef = useRef(null);

  const menuRef = useRef(null);



  const updatePosition = () => {

    if (triggerRef.current) {

      const rect = triggerRef.current.getBoundingClientRect();

      setCoords({

        top: rect.bottom + window.scrollY,

        left: rect.left + window.scrollX,

        width: Math.max(rect.width, 320)

      });

    }

  };



  useEffect(() => {

    const handleClickOutside = (event) => {

      const clickedTrigger = triggerRef.current && triggerRef.current.contains(event.target);

      const clickedMenu = menuRef.current && menuRef.current.contains(event.target);

      if (!clickedTrigger && !clickedMenu) {

        setIsOpen(false);

      }

    };



    if (isOpen) {

      updatePosition();

      window.addEventListener('scroll', updatePosition, true);

      window.addEventListener('resize', updatePosition);

      document.addEventListener('mousedown', handleClickOutside);

    }

    return () => {

      window.removeEventListener('scroll', updatePosition, true);

      window.removeEventListener('resize', updatePosition);

      document.removeEventListener('mousedown', handleClickOutside);

    };

  }, [isOpen]);



  const safeOptions = Array.isArray(options) ? options : [];

  const selectedOpt = safeOptions.find(o => o && o.value === value);

  const safeSearch = String(search || "").toLowerCase();



  const filteredOptions = safeOptions.filter(o => {

    if (!o) return false;

    const labelMatch = o.label && String(o.label).toLowerCase().includes(safeSearch);

    const codeMatch = o.code && String(o.code).toLowerCase().includes(safeSearch);

    const lineMatch = (o.lineNo !== undefined && o.lineNo !== null) && String(o.lineNo).toLowerCase().includes(safeSearch);

    const slocMatch = o.sloc && String(o.sloc).toLowerCase().includes(safeSearch);

    const plantMatch = o.plant && String(o.plant).toLowerCase().includes(safeSearch);

    return labelMatch || codeMatch || lineMatch || slocMatch || plantMatch;

  });



  const toggleDropdown = () => {

    if (!isOpen) {

      updatePosition();

      setSearch("");

    }

    setIsOpen(!isOpen);

  };



  return (

    <div style={{ position: 'relative', width: '100%' }}>

      <div

        ref={triggerRef}

        style={{

          cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between',

          border: isOpen ? '1px solid var(--teal)' : '1px solid var(--line)',

          padding: '8px 12px', fontSize: '12px', background: '#fff'

        }}

        onClick={toggleDropdown}

      >

        <span style={{ color: selectedOpt ? 'var(--text)' : 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>

          {selectedOpt ? (

            `${selectedOpt.lineNo ? `[SL ${selectedOpt.lineNo}] ` : ''}${selectedOpt.code ? `${selectedOpt.code} - ` : ''}${selectedOpt.label}${selectedOpt.sloc ? ` (SLoc: ${selectedOpt.sloc})` : ''}`

          ) : placeholder}

        </span>

        <i className={`fas fa-chevron-${isOpen ? 'up' : 'down'} text-muted`} style={{ fontSize: '10px' }}></i>

      </div>



      {isOpen && ReactDOM.createPortal(

        <div

          ref={menuRef}

          style={{

            position: 'absolute',

            top: coords.top,

            left: coords.left,

            width: coords.width,

            background: '#fff',

            border: '1px solid #cbd5e1',

            zIndex: 999999,

            boxShadow: '0 8px 24px rgba(0,0,0,0.22)',

            borderRadius: '4px'

          }}

        >

          <div style={{ padding: '8px', borderBottom: '1px solid var(--line-soft)' }}>

            <input

              type="text"

              autoFocus

              placeholder="Search by part, desc, SL or SLoc..."

              value={search}

              onChange={e => setSearch(e.target.value)}

              style={{ width: '100%', padding: '6px 10px', fontSize: '12px', border: '1px solid var(--line-soft)', borderRadius: '4px', outline: 'none' }}

            />

          </div>

          <div style={{ maxHeight: '250px', overflowY: 'auto' }}>

            {filteredOptions.length === 0 ? (

              <div style={{ padding: '8px 12px', fontSize: '12px', color: 'var(--muted)', textAlign: 'center' }}>No matches found</div>

            ) : (

              filteredOptions.map(opt => (

                <div

                  key={opt.value}

                  style={{

                    padding: '8px 12px', fontSize: '12px', cursor: 'pointer',

                    background: value === opt.value ? 'var(--teal-soft)' : '#fff',

                    color: 'var(--text)', borderBottom: '1px solid var(--line-soft)'

                  }}

                  onMouseEnter={e => e.target.style.background = 'var(--teal-soft)'}

                  onMouseLeave={e => e.target.style.background = value === opt.value ? 'var(--teal-soft)' : '#fff'}

                  onClick={() => {

                    onChange(opt.value);

                    setIsOpen(false);

                  }}

                >

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>

                    <div style={{ fontWeight: 600, color: '#1e293b' }}>

                      {opt.lineNo ? <span style={{ color: '#0284c7', marginRight: '6px' }}>[SL ${opt.lineNo}]</span> : null}

                      {opt.label}

                    </div>

                    {opt.sloc && (

                      <span className="badge bg-light text-secondary border" style={{ fontSize: '10px', fontWeight: 600, whiteSpace: 'nowrap' }}>

                        SLoc: {opt.sloc}

                      </span>

                    )}

                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '3px', fontSize: '11px', color: '#64748b', flexWrap: 'wrap' }}>

                    {opt.code && (

                      <span>Code: <strong style={{ color: '#334155' }}>{opt.code}</strong></span>

                    )}

                    {opt.plant && (

                      <span>· Plant: <strong>{opt.plant}</strong></span>

                    )}

                    {opt.sloc && (

                      <span>· SL / SLoc: <strong style={{ color: '#0d9488' }}>{opt.sloc}</strong></span>

                    )}

                  </div>

                </div>

              ))

            )}

          </div>

        </div>,

        document.body

      )}

    </div>

  );

};



const NewAsnWizard = ({ poId, poObj, autoMapData, initialIsImport = false, onBack, onSuccess }) => {

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState(null);

  const [previewFile, setPreviewFile] = useState(null); // PLMS interactive label-print URL -- raw iframe, not a static document

  const [previewLocalFile, setPreviewLocalFile] = useState(null); // a not-yet-uploaded File the vendor picked -- SecureDocumentViewer

  const [previewTitle, setPreviewTitle] = useState('');

  const [isGeneratedAsn, setIsGeneratedAsn] = useState(false);

  const [successMsg, setSuccessMsg] = useState('');

  const isPoImport = Boolean(

    initialIsImport ||

    poObj?.isImport ||

    (poObj?.currency && poObj.currency !== 'INR' && poObj.currency !== 'false')

  );

  const [isImport, setIsImport] = useState(isPoImport);



  useEffect(() => {

    if (poObj?.isImport || (poObj?.currency && poObj.currency !== 'INR' && poObj.currency !== 'false')) {

      setIsImport(true);

    }

    if (poObj?.forwarderCode) {
      setFormData(prev => ({
        ...prev,
        forwarderCode: prev.forwarderCode || poObj.forwarderCode
      }));
    }
  }, [poObj]);



  const [extracting, setExtracting] = useState(false);

  const fileInputRef = useRef(null);

  const invoiceInputRef = useRef(null);

  const shipmentSectionRef = useRef(null);



  // AI-Based Tax Invoice Extraction & Validation State (Temporary React State - never persisted to DB)

  const [invoiceExtraction, setInvoiceExtraction] = useState(null);

  const [invoiceValidation, setInvoiceValidation] = useState(null);

  const [invoiceExtracting, setInvoiceExtracting] = useState(false);

  const [invoiceExtractionError, setInvoiceExtractionError] = useState(null);

  const [showMismatchModal, setShowMismatchModal] = useState(false);

  // Test Toggle: Skip OCR & Validation (Works like before)

  const [skipOcrValidation, setSkipOcrValidation] = useState(() => {

    return localStorage.getItem('test_skip_ocr_validation') === 'true';

  });



  const handleToggleSkipOcr = (checked) => {

    setSkipOcrValidation(checked);

    localStorage.setItem('test_skip_ocr_validation', checked ? 'true' : 'false');

    if (checked) {

      setInvoiceExtraction(null);

      setInvoiceValidation(null);

      setInvoiceExtractionError(null);

      setInvoiceExtracting(false);

      setShowMismatchModal(false);

    }

  };





  useEffect(() => {

    const timer = setTimeout(() => {

      if (shipmentSectionRef.current) {

        shipmentSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });

      }

      if (invoiceInputRef.current) {

        invoiceInputRef.current.focus({ preventScroll: true });

        invoiceInputRef.current.select?.();

      }

    }, 150);

    return () => clearTimeout(timer);

  }, [poId]);



  const handleExtractEwayBill = async (e) => {

    const file = e.target.files[0];

    if (!file) return;



    setExtracting(true);

    setError(null);

    try {

      const formDataUpload = new FormData();

      formDataUpload.append('file', file);



      const token = localStorage.getItem('auth_token');

      const response = await axios.post('/api/vendor/asns/extract-eway-bill', formDataUpload, {

        headers: {

          'Authorization': `Bearer ${token}`,

          'Content-Type': 'multipart/form-data'

        }

      });



      const data = response.data?.data?.extractedData || {};



      setFormData(prev => ({

        ...prev,

        invoiceNumber: data.invoiceNumber || prev.invoiceNumber,

        invoiceDate: data.invoiceDate || prev.invoiceDate,

        invoiceValue: data.invoiceValue || prev.invoiceValue,

        ewayBill: data.ewayBill || prev.ewayBill,

        ewbValidTo: data.ewbValidTo || prev.ewbValidTo,

        vehicleNumber: data.vehicleNumber || prev.vehicleNumber,

        transporterCode: data.transporterCode || prev.transporterCode,

        lrNumber: data.lrNumber || prev.lrNumber,

        dispatchDate: data.dispatchDate || prev.dispatchDate,

        expectedDelivery: data.expectedDelivery || prev.expectedDelivery,

        noOfPackages: data.noOfPackages || prev.noOfPackages,

        grossWeight: data.grossWeight || prev.grossWeight,

        netWeight: data.netWeight || prev.netWeight,

        ewayBillAttached: file

      }));



    } catch (err) {

      console.error(err);

      setError('Failed to extract data from E-way Bill. Please try manually entering the data.');

    } finally {

      setExtracting(false);

      if (fileInputRef.current) fileInputRef.current.value = '';

    }

  };



  // Use poObj for basic details

  const [poDetails, setPoDetails] = useState({

    poNumber: poObj?.poNumber || poObj?.po_number || poId || '',

    poDate: poObj?.poDate || '',

    validTo: poObj?.validTo || '',

    plantDock: poObj?.plantDock || poObj?.plant || '',

    ewaybillRequired: poObj?.ewaybillRequired || false

  });



  const [allPoLines, setAllPoLines] = useState([]);

  const [lines, setLines] = useState([]);

  const [lineState, setLineState] = useState([]);

  const [selectedRowIndex, setSelectedRowIndex] = useState(null);



  useEffect(() => {

    const fetchPoItems = async () => {

      if (!poId) {

        return;

      }

      try {

        setLoading(true);

        const token = localStorage.getItem('auth_token');

        const response = await axios.get(`/api/vendor/purchase-orders/${poId}`, {

          headers: { 'Authorization': `Bearer ${token}` }

        });

        const poData = response.data?.data || response.data || {};

        const itemsData = poData.items || [];

        const detectedPlant = poData.plant || (itemsData.length > 0 ? itemsData[0].plant : '') || '';



        setPoDetails(prev => ({

          ...prev,

          plantDock: detectedPlant || prev.plantDock,

          poDate: poData.poDate || prev.poDate,

          poNumber: poData.poNumber || prev.poNumber,

          ewaybillRequired: poData.ewaybillRequired !== undefined ? poData.ewaybillRequired : prev.ewaybillRequired

        }));



        if (itemsData.length > 0) {

          const fetchedItems = itemsData.map((item, index) => ({

            uid: `api-${item.lineNumber || index}-${item.materialNumber || index}-${index}`,

            no: item.lineNumber || (index + 1) * 10,

            part: item.materialNumber || `ITEM-${index}`,

            oem: item.oem || "N/A",

            desc: item.materialDescription || "General Supply",

            uom: item.uom || "EA",

            ordered: item.quantity || 0,

            received: item.receivedQuantity !== undefined ? item.receivedQuantity : 0,

            pending: item.pendingQuantity,

            onLive: item.inTransitQuantity !== undefined ? item.inTransitQuantity : 0,

            unitPrice: item.unitPrice || 0,

            overdeliveryTolerance: item.overdeliveryTolerance != null ? Number(item.overdeliveryTolerance) : 0,

            underdeliveryTolerance: item.underdeliveryTolerance != null ? Number(item.underdeliveryTolerance) : 0,

            unlimitedOverdelivery: item.unlimitedOverdelivery || false,

            needsHeat: Boolean(item.isBatchMaterial || item.batch),

            isBatchMaterial: Boolean(item.isBatchMaterial || item.batch),

            batch: item.batch || '',

            plant: item.plant || detectedPlant || '',

            sloc: item.storageLocation || 'SL01',

            hsnCode: item.hsnCode || '',

            cgstPercent: item.cgstPercent,

            sgstPercent: item.sgstPercent,

            igstPercent: item.igstPercent,

            cgstAmount: item.cgstAmount,

            sgstAmount: item.sgstAmount,

            igstAmount: item.igstAmount,

            taxPercent: item.taxPercent,

            taxAmount: item.taxAmount

          }));

          setAllPoLines(fetchedItems);

        }

      } catch (err) {

        console.error('Failed to fetch PO items', err);

      } finally {

        setLoading(false);

      }

    };

    fetchPoItems();

  }, [poId]);



  const [showClosed, setShowClosed] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);

  const [asnHistory, setAsnHistory] = useState([]);

  const [asnHistoryLoading, setAsnHistoryLoading] = useState(false);



  useEffect(() => {

    if (autoMapData && lines.length === 0) {

      const newLines = [];

      const newLineState = [];

      let totalAmount = 0;



      autoMapData.mappedLines.forEach(mapped => {

        const { poLine, invoiceItem } = mapped;

        const lineWithTax = {

          ...poLine,

          invoiceItem: invoiceItem,

          extractedRate: invoiceItem?.rate != null && invoiceItem?.rate !== '' ? invoiceItem.rate : poLine.unitPrice,

          extractedGst: invoiceItem?.gst,

          extractedCgst: invoiceItem?.cgst,

          extractedSgst: invoiceItem?.sgst,

          extractedIgst: invoiceItem?.igst,

          extractedTotalAmount: invoiceItem?.totalAmount

        };

        newLines.push(lineWithTax);

        newLineState.push({ qty: String(invoiceItem?.qty || poLine.qty || poLine.ordered || 0), batch: poLine.needsHeat ? "" : "—" });

        const amount = String(invoiceItem?.totalAmount || "0").replace(/,/g, '');

        totalAmount += parseFloat(amount) || 0;

      });



      setLines(newLines);

      setLineState(newLineState);



      setFormData(prev => {

        let invData = {};

        if (autoMapData.invoiceData) {

          let formattedDate = prev.invoiceDate;

          if (autoMapData.invoiceData?.invoiceDate) {

            let dStr = autoMapData.invoiceData.invoiceDate.trim();



            // Helper to pad numbers

            const pad = (n) => String(n).padStart(2, '0');



            // Case 1: DD/MM/YYYY, DD-MM-YYYY, or DD.MM.YYYY (numeric)

            if (dStr.match(/^\d{2}[/.-]\d{2}[/.-]\d{4}$/)) {

              const parts = dStr.split(/[/.-]/);

              formattedDate = `${parts[2]}-${parts[1]}-${parts[0]}`;

            }

            // Case 2: Try native Date parser (handles 19-Sep-26, 19-Sep-2026, etc)

            else {

              const parsedDate = new Date(dStr.replace(/-/g, ' '));

              if (!isNaN(parsedDate.getTime())) {

                let year = parsedDate.getFullYear();

                // If 2-digit year (e.g. 26 -> 1926 or 2026), fix it

                if (year < 100) year += 2000;

                formattedDate = `${year}-${pad(parsedDate.getMonth() + 1)}-${pad(parsedDate.getDate())}`;

              } else {

                // Fallback

                formattedDate = dStr;

              }

            }

          }

          invData = {

            invoiceNumber: autoMapData.invoiceData.invoiceNumber || prev.invoiceNumber,

            invoiceDate: formattedDate,

            invoiceValue: autoMapData.invoiceData.invoiceValue || prev.invoiceValue

          };

        }

        return {

          ...prev,

          taxInvoiceAttached: autoMapData.taxInvoiceFile || prev.taxInvoiceAttached,

          ewayBillAttached: autoMapData.ewayBillFile || prev.ewayBillFile,

          invoiceValue: totalAmount > 0 ? String(totalAmount) : prev.invoiceValue,

          ...invData

        };

      });

    }

  }, [allPoLines, autoMapData]);



  useEffect(() => {

    if (!poId || !drawerOpen) return;

    const fetchHistory = async () => {

      try {

        setAsnHistoryLoading(true);

        const token = localStorage.getItem('auth_token');

        const response = await axios.get(`/api/vendor/asns/history/${poDetails.poNumber}`, {

          headers: { 'Authorization': `Bearer ${token}` }

        });

        setAsnHistory(response.data?.data?.asns || response.data?.asns || []);

      } catch (err) {

        console.error("Failed to fetch ASN history", err);

      } finally {

        setAsnHistoryLoading(false);

      }

    };

    fetchHistory();

  }, [poId, drawerOpen]);

  const today = new Date().toISOString().split('T')[0];

  const [formData, setFormData] = useState({

    invoiceNumber: '',

    invoiceDate: today,

    invoiceValue: '',

    ewayBill: '',

    ewbValidTo: '',

    vehicleNumber: '',

    transporterCode: '',

    lrNumber: '',

    dispatchDate: today,

    expectedDelivery: today,

    packaging: 'Box',

    noOfPackages: '1',

    grossWeight: '',

    netWeight: '',

    // International / Import details

    modeOfTransport: 'Sea',

    portOfLoading: '',

    portOfDischarge: poObj?.portOfDischarge || 'INMAA — Chennai Sea Port',

    billOfLadingNumber: '',

    shippedOnBoardDate: '',

    vesselVoyage: '',

    departureDate: today,
    forwarderCode: poObj?.forwarderCode || '',

    // Documents

    taxInvoiceAttached: null,

    ewayBillAttached: null,

    packingListAttached: null,

    billOfLadingAttached: null,

    certOfOriginAttached: null,

    insuranceCertAttached: null,

    testCertAttached: null,

    pdirAttached: null,

    deviationAttached: null,

    othersAttached: []

  });



  const [duplicateInvoiceError, setDuplicateInvoiceError] = useState(null);

  const [checkingInvoiceDuplicate, setCheckingInvoiceDuplicate] = useState(false);



  useEffect(() => {

    const invNum = (formData.invoiceNumber || '').trim();

    if (!invNum) {

      setDuplicateInvoiceError(null);

      setCheckingInvoiceDuplicate(false);

      return;

    }



    const timer = setTimeout(async () => {

      setCheckingInvoiceDuplicate(true);

      try {

        const token = localStorage.getItem('auth_token');

        const res = await axios.get('/api/vendor/asns/check-invoice-number', {

          params: {

            invoiceNumber: invNum,

            invoiceDate: formData.invoiceDate || undefined

          },

          headers: token ? { Authorization: `Bearer ${token}` } : {}

        });

        const d = res.data?.data || {};

        if (d.available === false) {

          setDuplicateInvoiceError(d.message || `Invoice number '${invNum}' already exists for this financial year.`);

        } else {

          setDuplicateInvoiceError(null);

        }

      } catch (err) {

        const msg = err.response?.data?.statusMsg || err.response?.data?.message;

        if (msg && msg.toLowerCase().includes('already exists')) {

          setDuplicateInvoiceError(msg);

        } else {

          setDuplicateInvoiceError(null);

        }

      } finally {

        setCheckingInvoiceDuplicate(false);

      }

    }, 450);



    return () => clearTimeout(timer);

  }, [formData.invoiceNumber, formData.invoiceDate]);



  // Helper creators for nested packaging hierarchy (Pallet -> Carton -> Box -> Materials)

  const createNewMaterialRow = (line = null, initialQty = '') => ({

    id: 'mat_' + Math.random().toString(36).substr(2, 9),

    part: line ? line.part : '',

    desc: line ? (line.desc || '') : '',

    qty: initialQty !== '' ? initialQty : '',

    uom: line ? (line.uom || 'EA') : 'EA'

  });



  const createNewBox = (boxNumber, initialMaterials = []) => ({

    id: 'box_' + Math.random().toString(36).substr(2, 9),

    type: 'Box',

    number: boxNumber,

    qty: 1,

    netWeight: '10.00',

    grossWeight: '12.00',

    length: '30',

    width: '20',

    height: '15',

    collapsed: false,

    materials: initialMaterials.length > 0 ? initialMaterials : [createNewMaterialRow()]

  });



  const createNewCarton = (cartonNumber, initialBoxes = []) => ({

    id: 'carton_' + Math.random().toString(36).substr(2, 9),

    type: 'Carton',

    number: cartonNumber,

    qty: 1,

    netWeight: '25.00',

    grossWeight: '30.00',

    length: '60',

    width: '40',

    height: '30',

    collapsed: false,

    boxes: initialBoxes.length > 0 ? initialBoxes : [createNewBox(1)]

  });



  const createNewPallet = (palletNumber, initialCartons = []) => ({

    id: 'pallet_' + Math.random().toString(36).substr(2, 9),

    type: 'Pallet',

    number: palletNumber,

    qty: 1,

    netWeight: '20.00',

    grossWeight: '22.00',

    length: '120',

    width: '100',

    height: '50',

    collapsed: false,

    cartons: initialCartons.length > 0 ? initialCartons : [createNewCarton(1)]

  });



  const createNewRootPallet = (palletNumber, initialCartons = []) => createNewPallet(palletNumber, initialCartons);

  const createNewRootBox = (boxNumber, initialMaterials = []) => createNewBox(boxNumber, initialMaterials);



  // Collect all material rows from every packaging level

  const getAllPackedMaterials = (list = []) => {

    const result = [];



    const collect = (container) => {

      (container.materials || []).forEach(m => result.push(m));

      (container.boxes || []).forEach(box => collect(box));

      (container.cartons || []).forEach(carton => collect(carton));

    };



    (list || []).forEach(unit => collect(unit));



    return result;

  };



  // Check if any individual box/container contains more than 1 distinct batch for any material

  const checkDistinctBatchesInSameBox = (list = []) => {

    const violations = [];



    const checkContainer = (container, boxName = 'Box') => {

      const mats = (container.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);

      // Group batches by part number in this box

      const batchesByPart = {};

      mats.forEach(m => {

        const p = m.part;

        const b = (m.batch || '').trim();

        if (!batchesByPart[p]) batchesByPart[p] = new Set();

        if (b) batchesByPart[p].add(b);

      });



      Object.entries(batchesByPart).forEach(([part, bSet]) => {

        if (bSet.size > 1) {

          const batchList = Array.from(bSet).join(', ');

          violations.push(`${boxName} contains multiple batches for material ${part} (${batchList}). Different batches must be packed in separate boxes.`);

        }

      });



      (container.boxes || []).forEach((b, idx) => checkContainer(b, `Box ${b.number || idx + 1}`));

      (container.cartons || []).forEach((c, idx) => {

        checkContainer(c, `Carton ${c.number || idx + 1}`);

        (c.boxes || []).forEach((b, bIdx) => checkContainer(b, `Carton ${c.number || idx + 1} -> Box ${b.number || bIdx + 1}`));

      });

    };



    (list || []).forEach((unit, idx) => {

      const uName = `${unit.type || 'Container'} ${unit.number || idx + 1}`;

      checkContainer(unit, uName);

    });



    return violations;

  };



  const [packagingList, setPackagingList] = useState(() => [createNewBox(1)]);



  const [draftReferenceCode, setDraftReferenceCode] = useState('');

  const [savingDraft, setSavingDraft] = useState(false);



  useEffect(() => {

    if (!poDetails.poNumber) return;

    const draftKey = `asn_draft_${poDetails.poNumber}`;

    const draft = localStorage.getItem(draftKey);

    if (draft) {

      try {

        const parsed = JSON.parse(draft);

        if (parsed.resumeCode) setDraftReferenceCode(parsed.resumeCode);

        if (parsed.formData) setFormData(prev => ({ ...prev, ...parsed.formData, noOfPackages: parsed.formData.noOfPackages || '1' }));

        if (parsed.lines) setLines(parsed.lines);

        if (parsed.lineState) setLineState(parsed.lineState);

        if (parsed.packagingList && Array.isArray(parsed.packagingList) && parsed.packagingList.length > 0) {

          setPackagingList(parsed.packagingList);

        } else if (parsed.packageDetails && Array.isArray(parsed.packageDetails) && parsed.packageDetails.length > 0) {

          // Fallback legacy draft

          setPackagingList([createNewBox(1)]);

        }

        setSuccessMsg(parsed.resumeCode

          ? `Draft (${parsed.resumeCode}) loaded successfully. You can continue where you left off.`

          : "Draft loaded successfully. You can continue where you left off.");

        setTimeout(() => setSuccessMsg(''), 6000);

      } catch (e) {

        console.error("Failed to parse draft", e);

      }

    }

  }, [poDetails.poNumber]);



  const handleSaveDraft = async () => {

    if (!poDetails.poNumber) return;

    setSavingDraft(true);

    try {

      const draftKey = `asn_draft_${poDetails.poNumber}`;

      const { taxInvoiceAttached, ewayBillAttached, packingListAttached, pdirAttached, deviationAttached, testCertAttached, othersAttached, ...formDataToSave } = formData;



      const token = localStorage.getItem('auth_token');

      const activeLinesCount = (lines || []).filter(l => l && !l.isUnmapped && (parseFloat(l.qty) > 0 || l.ordered)).length;



      const payload = {

        poNumber: poDetails.poNumber,

        resumeCode: draftReferenceCode || undefined,

        vendorName: poObj?.vendorName || poObj?.vendor?.companyName || '',

        itemsCount: activeLinesCount,

        invoiceNumber: formData.invoiceNumber || '',

        dispatchDate: formData.dispatchDate || '',

        grossWeight: formData.grossWeight || ''

      };



      let assignedCode = draftReferenceCode;

      let emailSentTo = '';

      try {

        const res = await axios.post('/api/vendor/asns/draft', payload, {

          headers: token ? { 'Authorization': `Bearer ${token}` } : {}

        });

        const resData = res.data?.data?.result || res.data?.result || {};

        if (resData.resumeCode) {

          assignedCode = resData.resumeCode;

          setDraftReferenceCode(assignedCode);

        }

        if (resData.email) {

          emailSentTo = resData.email;

        }

      } catch (apiErr) {

        console.warn("Backend draft endpoint notification warning:", apiErr);

        if (!assignedCode) {

          assignedCode = "ASN-" + Math.random().toString(36).substring(2, 10).toUpperCase();

          setDraftReferenceCode(assignedCode);

        }

      }



      const draft = {

        resumeCode: assignedCode,

        savedAt: new Date().toISOString(),

        formData: formDataToSave,

        lines,

        lineState,

        packagingList

      };



      localStorage.setItem(draftKey, JSON.stringify(draft));

      if (assignedCode) {

        localStorage.setItem(`asn_draft_ref_${assignedCode}`, JSON.stringify({ poNumber: poDetails.poNumber, ...draft }));

      }



      const emailNote = emailSentTo ? ` and emailed to ${emailSentTo}` : ' and emailed to your registered email';

      setSuccessMsg(`Draft saved! Reference Code: ${assignedCode}${emailNote}. You can use this code to track or resume your draft.`);

      setTimeout(() => setSuccessMsg(''), 8000);

    } catch (err) {

      console.error("Failed to save draft:", err);

      setSuccessMsg("Draft saved locally. You can resume later.");

      setTimeout(() => setSuccessMsg(''), 5000);

    } finally {

      setSavingDraft(false);

    }

  };



  // Calculate functions

  const fmt = n => (n != null && !isNaN(n) && n !== '') ? Number(n).toLocaleString("en-IN") : '—';

  const avail = l => {

    if (!l) return 0;

    if (l.isUnmapped) return parseFloat(l.qty) || 0;

    return l.pending !== undefined ? l.pending : (Math.max(0, (l.ordered || 0) - (l.received || 0)) - (l.onLive || 0));

  };



  const getOverTol = l => (l?.overdeliveryTolerance != null ? Number(l.overdeliveryTolerance) : 0);

  const getUnderTol = l => (l?.underdeliveryTolerance != null ? Number(l.underdeliveryTolerance) : 0);



  const getMaxQty = l => {

    if (!l) return 0;

    if (l.unlimitedOverdelivery) return Infinity;

    const ord = Number(l.ordered) || 0;

    const overPct = getOverTol(l);

    const maxTotal = ord * (1 + overPct / 100);

    const already = (Number(l.received) || 0) + (Number(l.onLive) || 0);

    return Math.max(0, Math.round((maxTotal - already) * 100) / 100);

  };



  const getMinQty = l => {

    if (!l) return 0;

    const ord = Number(l.ordered) || 0;

    const underPct = getUnderTol(l);

    const minTotal = ord * (1 - underPct / 100);

    const already = (Number(l.received) || 0) + (Number(l.onLive) || 0);

    return Math.max(0, Math.round((minTotal - already) * 100) / 100);

  };



  const tolQty = l => {

    if (!l) return 0;

    return Math.max(0, getMaxQty(l) - Math.max(0, avail(l)));

  };

  const isClosed = l => !l.isUnmapped && avail(l) <= 0 && (l.received || 0) >= (l.ordered || 0);



  // Helper to sum quantities of other rows sharing the same PO line

  const getOtherRowsShippedQty = (poLineUid, excludeIndex = null) => {

    if (!poLineUid) return 0;

    return lines.reduce((sum, lineItem, idx) => {

      if (idx === excludeIndex || !lineItem || lineItem.uid !== poLineUid) return sum;

      return sum + (parseFloat(lineState[idx]?.qty) || 0);

    }, 0);

  };



  // Helper to get remaining available balance for a PO line considering other rows

  const getRemainingAvailForLine = (poLine, excludeIndex = null) => {

    if (!poLine) return 0;

    const baseAvail = Math.max(0, avail(poLine));

    const otherQty = getOtherRowsShippedQty(poLine.uid, excludeIndex);

    return Math.max(0, baseAvail - otherQty);

  };



  const getLineTaxDetails = (l, qty) => {

    if (!l) return { rate: 0, beforeTax: 0, taxRatePct: 0, taxAmount: 0, afterTax: 0, taxLabel: '—', breakdown: [] };



    const q = parseFloat(qty || 0) || 0;

    const rate = parseFloat(l.extractedRate ?? l.invoiceItem?.rate ?? l.unitPrice ?? 0) || 0;

    const beforeTax = q * rate;



    const parseVal = (v) => {

      if (v == null || v === '') return null;

      const clean = String(v).replace(/%/g, '').replace(/,/g, '').trim();

      const num = parseFloat(clean);

      return isNaN(num) ? null : num;

    };



    // 1. PO Excel Tax Percentage takes top priority

    const poTaxVal = parseVal(l.taxPercent);

    const cgstVal = parseVal(l.cgstPercent ?? l.extractedCgst ?? l.invoiceItem?.cgst);

    const sgstVal = parseVal(l.sgstPercent ?? l.extractedSgst ?? l.invoiceItem?.sgst);

    const igstVal = parseVal(l.igstPercent ?? l.extractedIgst ?? l.invoiceItem?.igst);

    const gstVal = parseVal(l.extractedGst ?? l.invoiceItem?.gst);



    let taxRatePct = 0;

    const breakdown = [];



    if (poTaxVal != null && poTaxVal > 0) {

      taxRatePct = poTaxVal;

      if (igstVal != null && igstVal > 0) {

        breakdown.push(`IGST ${poTaxVal}%`);

      } else if ((cgstVal != null && cgstVal > 0) || (sgstVal != null && sgstVal > 0)) {

        const half = poTaxVal / 2;

        breakdown.push(`CGST ${half}%`);

        breakdown.push(`SGST ${half}%`);

      } else {

        breakdown.push(`GST ${poTaxVal}%`);

      }

    } else if (igstVal != null && igstVal > 0) {

      taxRatePct = igstVal;

      breakdown.push(`IGST ${igstVal}%`);

    } else if ((cgstVal != null && cgstVal > 0) || (sgstVal != null && sgstVal > 0)) {

      const c = cgstVal || 0;

      const s = sgstVal || 0;

      taxRatePct = c + s;

      if (c > 0) breakdown.push(`CGST ${c}%`);

      if (s > 0) breakdown.push(`SGST ${s}%`);

    } else if (gstVal != null && gstVal > 0) {

      taxRatePct = gstVal;

      breakdown.push(`GST ${gstVal}%`);

    }



    const taxAmount = (beforeTax * taxRatePct) / 100;

    const afterTax = beforeTax + taxAmount;



    return {

      rate,

      beforeTax,

      taxRatePct,

      taxAmount,

      afterTax,

      taxLabel: breakdown.length > 0 ? breakdown.join(' + ') : (taxRatePct > 0 ? `${taxRatePct}%` : '0%'),

      breakdown

    };

  };



  const updatePackagingMaterialsBatch = (list, targetLineIndex, partNumber, newBatch) => {

    const updateMats = (mats) => (mats || []).map(m => {

      const match = (m.lineIndex !== undefined && m.lineIndex !== null)

        ? m.lineIndex === targetLineIndex

        : (partNumber && m.part === partNumber);

      return match ? { ...m, batch: newBatch } : m;

    });



    return (list || []).map(unit => {

      if (unit.type === 'Pallet') {

        const updatedCartons = (unit.cartons || []).map(c => ({

          ...c,

          materials: updateMats(c.materials),

          boxes: (c.boxes || []).map(b => ({ ...b, materials: updateMats(b.materials) }))

        }));

        const updatedBoxes = (unit.boxes || []).map(b => ({ ...b, materials: updateMats(b.materials) }));

        return {

          ...unit,

          materials: updateMats(unit.materials),

          cartons: updatedCartons,

          boxes: updatedBoxes

        };

      } else if (unit.type === 'Carton') {

        const updatedBoxes = (unit.boxes || []).map(b => ({ ...b, materials: updateMats(b.materials) }));

        return {

          ...unit,

          materials: updateMats(unit.materials),

          boxes: updatedBoxes

        };

      } else {

        return {

          ...unit,

          materials: updateMats(unit.materials)

        };

      }

    });

  };



  const handleLineChange = (index, field, value) => {
    let finalVal = value;
    if (field === 'batch') {
      finalVal = (value || '').slice(0, 15);
    }
    const updated = [...lineState];
    updated[index] = { ...updated[index], [field]: finalVal };
    setLineState(updated);

    if (field === 'batch') {
      const lineObj = lines[index];
      const partVal = lineObj?.part;
      if (partVal) {
        setPackagingList(prev => updatePackagingMaterialsBatch(prev, index, partVal, (finalVal || '').trim()));
      }
    }
  };



  // Calculate live total after tax across all active shipment lines

  const totalAfterTaxSum = useMemo(() => {

    let sum = 0;

    (lines || []).forEach((lineItem, idx) => {

      if (!lineItem) return;

      const closed = isClosed(lineItem);

      if (closed && !showClosed) return;

      const qtyVal = parseFloat(lineState[idx]?.qty || 0) || 0;

      if (qtyVal > 0) {

        const tInfo = getLineTaxDetails(lineItem, qtyVal);

        sum += (tInfo.afterTax || 0);

      }

    });

    return Math.round(sum * 100) / 100;

  }, [lines, lineState, showClosed]);



  // Keep formData.invoiceValue strictly auto-populated from Total After Tax

  useEffect(() => {

    if (totalAfterTaxSum > 0) {

      const formatted = totalAfterTaxSum.toFixed(2);

      setFormData(prev => (prev.invoiceValue !== formatted ? { ...prev, invoiceValue: formatted } : prev));

    } else {

      setFormData(prev => (prev.invoiceValue !== '' ? { ...prev, invoiceValue: '' } : prev));

    }

  }, [totalAfterTaxSum]);



  const handleAddLine = () => {

    setLines([...lines, null]);

    setLineState([...lineState, { qty: "", batch: "" }]);

    setSelectedRowIndex(lines.length);

  };



  const handleAddAllLines = () => {

    const availableLines = allPoLines.filter(poLine => !isClosed(poLine) && avail(poLine) > 0);



    const existingUids = lines.map(l => l?.uid).filter(Boolean);

    const newLinesToAdd = availableLines.filter(l => !existingUids.includes(l.uid));



    if (newLinesToAdd.length === 0) return;



    const updatedLines = [...lines, ...newLinesToAdd];

    const updatedLineState = [...lineState];



    newLinesToAdd.forEach(item => {

      updatedLineState.push({ qty: String(Math.max(0, avail(item))), batch: item.needsHeat ? "" : "—" });

    });



    setLines(updatedLines);

    setLineState(updatedLineState);

    setSelectedRowIndex(updatedLines.length - 1);

  };



  const handleDeleteLine = () => {

    if (selectedRowIndex !== null && selectedRowIndex >= 0 && selectedRowIndex < lines.length) {

      const newLines = lines.filter((_, idx) => idx !== selectedRowIndex);

      const newLineState = lineState.filter((_, idx) => idx !== selectedRowIndex);

      setLines(newLines);

      setLineState(newLineState);

      setSelectedRowIndex(null);

    }

  };



  const handleItemChange = (index, val) => {

    const item = allPoLines.find(poLine => String(poLine.uid) === String(val));

    if (item) {

      const newLines = [...lines];

      newLines[index] = item;

      setLines(newLines);



      const remAvail = getRemainingAvailForLine(item, index);

      const newLineState = [...lineState];

      newLineState[index] = { qty: String(remAvail > 0 ? remAvail : ''), batch: item.needsHeat ? "" : "—" };

      setLineState(newLineState);

    }

  };



  const handleFillRemaining = () => {

    const updated = [...lineState];

    lines.forEach((l, i) => {

      if (l && !isClosed(l)) {

        updated[i] = { ...updated[i], qty: String(Math.max(0, avail(l))) };

      }

    });

    setLineState(updated);

  };

  // Flatten hierarchical packagingList into flat array for backward-compatibility & submission

  const flattenPackagingList = (list) => {

    const result = [];

    let pkgNum = 1;



    (list || []).forEach(unit => {

      if (unit.type === 'Pallet') {

        const palNo = pkgNum++;

        const palId = `PLT-${unit.number || palNo}`;

        const allPalletMats = [];



        // Direct materials on Pallet (Pallet mode)

        (unit.materials || []).forEach(m => {

          if (m.part && parseFloat(m.qty) > 0) allPalletMats.push(m);

        });



        // Cartons in Pallet (Pallet + Carton + Box mode)

        (unit.cartons || []).forEach(c => {

          (c.materials || []).forEach(m => {

            if (m.part && parseFloat(m.qty) > 0) allPalletMats.push(m);

          });

          (c.boxes || []).forEach(b => {

            (b.materials || []).forEach(m => {

              if (m.part && parseFloat(m.qty) > 0) allPalletMats.push(m);

            });

          });

        });



        // Direct boxes in Pallet (Pallet + Box mode)

        (unit.boxes || []).forEach(b => {

          (b.materials || []).forEach(m => {

            if (m.part && parseFloat(m.qty) > 0) allPalletMats.push(m);

          });

        });



        result.push({

          packageNumber: palNo,

          packageType: 'Pallet',

          packId: palId,

          parentPallet: '',

          parentPackageNumber: null,

          materialDetails: allPalletMats.map(m => m.part),

          quantities: allPalletMats.reduce((acc, m) => ({ ...acc, [m.part]: (parseFloat(acc[m.part]) || 0) + (parseFloat(m.qty) || 0) }), {}),

          netWeight: unit.netWeight || '',

          grossWeight: unit.grossWeight || '',

          length: unit.length || '',

          height: unit.height || '',

          breadth: unit.width || '',

          rawMaterials: allPalletMats

        });



        const palNet = parseFloat(unit.netWeight) || 0;

        const palGross = parseFloat(unit.grossWeight) || 0;



        if (unit.cartons && unit.cartons.length > 0) {

          const numCartons = unit.cartons.length || 1;

          const defaultCtnNet = palNet > 0 ? (palNet / numCartons).toFixed(2) : '';

          const defaultCtnGross = palGross > 0 ? (palGross / numCartons).toFixed(2) : '';



          unit.cartons.forEach(c => {

            const ctnNo = pkgNum++;

            const ctnId = `CTN-${c.number || ctnNo}`;

            const allCartonMats = [];

            (c.boxes || []).forEach(b => {

              (b.materials || []).forEach(m => {

                if (m.part && parseFloat(m.qty) > 0) allCartonMats.push(m);

              });

            });



            const cNet = c.netWeight || defaultCtnNet;

            const cGross = c.grossWeight || defaultCtnGross;



            result.push({

              packageNumber: ctnNo,

              packageType: 'Carton',

              packId: ctnId,

              parentPallet: String(palNo),

              parentPackageNumber: String(palNo),

              materialDetails: allCartonMats.map(m => m.part),

              quantities: allCartonMats.reduce((acc, m) => ({ ...acc, [m.part]: (parseFloat(acc[m.part]) || 0) + (parseFloat(m.qty) || 0) }), {}),

              netWeight: cNet,

              grossWeight: cGross,

              length: c.length || '60',

              height: c.height || '30',

              breadth: c.width || '40',

              rawMaterials: allCartonMats

            });



            const numBoxes = (c.boxes || []).length || 1;

            const cNetNum = parseFloat(cNet) || 0;

            const cGrossNum = parseFloat(cGross) || 0;

            const defaultBoxNet = cNetNum > 0 ? (cNetNum / numBoxes).toFixed(2) : '';

            const defaultBoxGross = cGrossNum > 0 ? (cGrossNum / numBoxes).toFixed(2) : '';



            (c.boxes || []).forEach(b => {

              const bxNo = pkgNum++;

              const bxId = `BOX-${b.number || bxNo}`;

              const bxMats = (b.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);



              const bNet = b.netWeight || defaultBoxNet;

              const bGross = b.grossWeight || defaultBoxGross;



              result.push({

                packageNumber: bxNo,

                packageType: 'Box',

                packId: bxId,

                parentPallet: String(ctnNo),

                parentPackageNumber: String(ctnNo),

                materialDetails: bxMats.map(m => m.part),

                quantities: bxMats.reduce((acc, m) => ({ ...acc, [m.part]: (parseFloat(acc[m.part]) || 0) + (parseFloat(m.qty) || 0) }), {}),

                netWeight: bNet,

                grossWeight: bGross,

                length: b.length || '30',

                height: b.height || '15',

                breadth: b.width || '20',

                rawMaterials: bxMats

              });

            });

          });

        } else if (unit.boxes && unit.boxes.length > 0) {

          // Direct boxes in Pallet (Pallet + Box mode)

          const numBoxes = unit.boxes.length || 1;

          const defaultBoxNet = palNet > 0 ? (palNet / numBoxes).toFixed(2) : '';

          const defaultBoxGross = palGross > 0 ? (palGross / numBoxes).toFixed(2) : '';



          unit.boxes.forEach(b => {

            const bxNo = pkgNum++;

            const bxId = `BOX-${b.number || bxNo}`;

            const bxMats = (b.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);



            const bNet = b.netWeight || defaultBoxNet;

            const bGross = b.grossWeight || defaultBoxGross;



            result.push({

              packageNumber: bxNo,

              packageType: 'Box',

              packId: bxId,

              parentPallet: String(palNo),

              parentPackageNumber: String(palNo),

              materialDetails: bxMats.map(m => m.part),

              quantities: bxMats.reduce((acc, m) => ({ ...acc, [m.part]: (parseFloat(acc[m.part]) || 0) + (parseFloat(m.qty) || 0) }), {}),

              netWeight: bNet,

              grossWeight: bGross,

              length: b.length || '30',

              height: b.height || '15',

              breadth: b.width || '20',

              rawMaterials: bxMats

            });

          });

        }

      } else if (unit.type === 'Carton') {

        const ctnNo = pkgNum++;

        const ctnId = `CTN-${unit.number || ctnNo}`;

        const allCartonMats = [];



        // Direct materials on Carton (Carton mode)

        (unit.materials || []).forEach(m => {

          if (m.part && parseFloat(m.qty) > 0) allCartonMats.push(m);

        });



        // Boxes in Carton (Carton + Box mode)

        (unit.boxes || []).forEach(b => {

          (b.materials || []).forEach(m => {

            if (m.part && parseFloat(m.qty) > 0) allCartonMats.push(m);

          });

        });



        const ctnNet = parseFloat(unit.netWeight) || 0;

        const ctnGross = parseFloat(unit.grossWeight) || 0;



        result.push({

          packageNumber: ctnNo,

          packageType: 'Carton',

          packId: ctnId,

          parentPallet: '',

          parentPackageNumber: null,

          materialDetails: allCartonMats.map(m => m.part),

          quantities: allCartonMats.reduce((acc, m) => ({ ...acc, [m.part]: (parseFloat(acc[m.part]) || 0) + (parseFloat(m.qty) || 0) }), {}),

          netWeight: unit.netWeight || '',

          grossWeight: unit.grossWeight || '',

          length: unit.length || '60',

          height: unit.height || '30',

          breadth: unit.width || '40',

          rawMaterials: allCartonMats

        });



        if (unit.boxes && unit.boxes.length > 0) {

          const numBoxes = unit.boxes.length || 1;

          const defaultBoxNet = ctnNet > 0 ? (ctnNet / numBoxes).toFixed(2) : '';

          const defaultBoxGross = ctnGross > 0 ? (ctnGross / numBoxes).toFixed(2) : '';



          unit.boxes.forEach(b => {

            const bxNo = pkgNum++;

            const bxId = `BOX-${b.number || bxNo}`;

            const bxMats = (b.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);



            const bNet = b.netWeight || defaultBoxNet;

            const bGross = b.grossWeight || defaultBoxGross;



            result.push({

              packageNumber: bxNo,

              packageType: 'Box',

              packId: bxId,

              parentPallet: String(ctnNo),

              parentPackageNumber: String(ctnNo),

              materialDetails: bxMats.map(m => m.part),

              quantities: bxMats.reduce((acc, m) => ({ ...acc, [m.part]: (parseFloat(acc[m.part]) || 0) + (parseFloat(m.qty) || 0) }), {}),

              netWeight: bNet,

              grossWeight: bGross,

              length: b.length || '30',

              height: b.height || '15',

              breadth: b.width || '20',

              rawMaterials: bxMats

            });

          });

        }

      } else if (unit.type === 'Box') {

        const bxNo = pkgNum++;

        const bxId = `BOX-${unit.number || bxNo}`;

        const bxMats = (unit.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);



        result.push({

          packageNumber: bxNo,

          packageType: 'Box',

          packId: bxId,

          parentPallet: '',

          parentPackageNumber: null,

          materialDetails: bxMats.map(m => m.part),

          quantities: bxMats.reduce((acc, m) => ({ ...acc, [m.part]: (parseFloat(acc[m.part]) || 0) + (parseFloat(m.qty) || 0) }), {}),

          netWeight: unit.netWeight || '',

          grossWeight: unit.grossWeight || '',

          length: unit.length || '',

          height: unit.height || '',

          breadth: unit.width || '',

          rawMaterials: bxMats

        });

      }

    });



    return result;

  };



  const handleInputChange = (field, val) => {

    setFormData(prev => ({ ...prev, [field]: val }));

  };



  const handlePackagingTypeChange = (newType) => {

    setFormData(prev => ({ ...prev, packaging: newType }));



    // Preserve any existing materials assigned across packaging

    const existingMats = [];

    packagingList.forEach(u => {

      (u.materials || []).forEach(m => {

        if (m.part && parseFloat(m.qty) > 0) existingMats.push({ ...m });

      });

      (u.cartons || []).forEach(c => {

        (c.materials || []).forEach(m => {

          if (m.part && parseFloat(m.qty) > 0) existingMats.push({ ...m });

        });

        (c.boxes || []).forEach(b => {

          (b.materials || []).forEach(m => {

            if (m.part && parseFloat(m.qty) > 0) existingMats.push({ ...m });

          });

        });

      });

      (u.boxes || []).forEach(b => {

        (b.materials || []).forEach(m => {

          if (m.part && parseFloat(m.qty) > 0) existingMats.push({ ...m });

        });

      });

    });



    if (newType === 'Box') {

      const newBox = createNewBox(1, existingMats.length > 0 ? existingMats : []);

      setPackagingList([newBox]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    } else if (newType === 'Carton') {

      // Direct Material in Carton (No Box)

      const newCarton = {

        id: 'carton_' + Math.random().toString(36).substr(2, 9),

        type: 'Carton',

        number: 1,

        qty: 1,

        netWeight: '25.00',

        grossWeight: '30.00',

        length: '60',

        width: '40',

        height: '30',

        collapsed: false,

        materials: existingMats.length > 0 ? existingMats : [createNewMaterialRow()]

      };

      setPackagingList([newCarton]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    } else if (newType === 'Carton + Box') {

      const newCarton = createNewCarton(1, [

        createNewBox(1, existingMats.length > 0 ? existingMats : [])

      ]);

      setPackagingList([newCarton]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    } else if (newType === 'Pallet') {

      // Direct Material in Pallet (No Carton, No Box)

      const newPallet = {

        id: 'pallet_' + Math.random().toString(36).substr(2, 9),

        type: 'Pallet',

        number: 1,

        qty: 1,

        netWeight: '20.00',

        grossWeight: '22.00',

        length: '120',

        width: '100',

        height: '50',

        collapsed: false,

        materials: existingMats.length > 0 ? existingMats : [createNewMaterialRow()]

      };

      setPackagingList([newPallet]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    } else if (newType === 'Pallet + Box') {

      // Direct Box in Pallet (No Carton)

      const newPallet = {

        id: 'pallet_' + Math.random().toString(36).substr(2, 9),

        type: 'Pallet',

        number: 1,

        qty: 1,

        netWeight: '20.00',

        grossWeight: '22.00',

        length: '120',

        width: '100',

        height: '50',

        collapsed: false,

        boxes: [

          createNewBox(1, existingMats.length > 0 ? existingMats : [])

        ]

      };

      setPackagingList([newPallet]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    } else if (newType === 'Pallet + Carton + Box' || newType === 'Mixed (Pallet + Carton + BOX)') {

      const newPallet = createNewPallet(1, [

        createNewCarton(1, [

          createNewBox(1, existingMats.length > 0 ? existingMats : [])

        ])

      ]);

      setPackagingList([newPallet]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    }

  };



  // -------------------------------------------------------------

  // Packaging Hierarchy Actions: Add, Delete, Update, Collapse

  // -------------------------------------------------------------



  const getNextNumbers = () => {

    let maxP = 0, maxC = 0, maxB = 0;

    packagingList.forEach(u => {

      if (u.type === 'Pallet') {

        if (u.number > maxP) maxP = u.number;

        (u.cartons || []).forEach(c => {

          if (c.number > maxC) maxC = c.number;

          (c.boxes || []).forEach(b => { if (b.number > maxB) maxB = b.number; });

        });

        (u.boxes || []).forEach(b => { if (b.number > maxB) maxB = b.number; });

      } else if (u.type === 'Carton') {

        if (u.number > maxC) maxC = u.number;

        (u.boxes || []).forEach(b => { if (b.number > maxB) maxB = b.number; });

      } else if (u.type === 'Box') {

        if (u.number > maxB) maxB = u.number;

      }

    });

    return { nextP: maxP + 1, nextC: maxC + 1, nextB: maxB + 1 };

  };



  // Top action: + Add Pallet

  const handleAddPallet = () => {

    const { nextP, nextC, nextB } = getNextNumbers();

    const mode = formData.packaging || 'Box';

    let newPallet;

    if (mode === 'Pallet') {

      newPallet = {

        id: 'pallet_' + Math.random().toString(36).substr(2, 9),

        type: 'Pallet',

        number: nextP,

        qty: 1,

        netWeight: '20.00',

        grossWeight: '22.00',

        length: '120',

        width: '100',

        height: '50',

        collapsed: false,

        materials: [createNewMaterialRow()]

      };

    } else if (mode === 'Pallet + Box') {

      newPallet = {

        id: 'pallet_' + Math.random().toString(36).substr(2, 9),

        type: 'Pallet',

        number: nextP,

        qty: 1,

        netWeight: '20.00',

        grossWeight: '22.00',

        length: '120',

        width: '100',

        height: '50',

        collapsed: false,

        boxes: [createNewBox(nextB)]

      };

    } else {

      newPallet = createNewPallet(nextP, [createNewCarton(nextC, [createNewBox(nextB)])]);

    }



    setPackagingList(prev => {

      const nextList = [...prev, newPallet];

      setFormData(f => ({ ...f, noOfPackages: String(nextList.length) }));

      return nextList;

    });

  };



  // Top action: + Add Carton

  const handleAddCarton = () => {

    const { nextC, nextB } = getNextNumbers();

    const mode = formData.packaging || 'Box';

    let newCarton;

    if (mode === 'Carton') {

      newCarton = {

        id: 'carton_' + Math.random().toString(36).substr(2, 9),

        type: 'Carton',

        number: nextC,

        qty: 1,

        netWeight: '25.00',

        grossWeight: '30.00',

        length: '60',

        width: '40',

        height: '30',

        collapsed: false,

        materials: [createNewMaterialRow()]

      };

    } else {

      newCarton = createNewCarton(nextC, [createNewBox(nextB)]);

    }



    setPackagingList(prev => {

      const nextList = [...prev, newCarton];

      setFormData(f => ({ ...f, noOfPackages: String(nextList.length) }));

      return nextList;

    });

  };



  // Top action: + Add Box (Root Level: Box -> Materials)

  const handleAddBox = () => {

    const { nextB } = getNextNumbers();

    const newBox = createNewBox(nextB);

    setPackagingList(prev => {

      const nextList = [...prev, newBox];

      setFormData(f => ({ ...f, noOfPackages: String(nextList.length) }));

      return nextList;

    });

  };



  // Inner action: + Add Box directly inside Pallet (for Pallet + Box mode)

  const handleAddBoxToPallet = (palletId) => {

    const { nextB } = getNextNumbers();

    const newBox = createNewBox(nextB);

    setPackagingList(prev => prev.map(u => {

      if (u.id === palletId) {

        return { ...u, boxes: [...(u.boxes || []), newBox] };

      }

      return u;

    }));

  };



  // Inner action: + Add Carton inside Pallet

  const handleAddCartonToPallet = (palletId) => {

    const { nextC, nextB } = getNextNumbers();

    const newCarton = createNewCarton(nextC, [createNewBox(nextB)]);

    setPackagingList(prev => prev.map(u => {

      if (u.id === palletId) {

        return { ...u, cartons: [...(u.cartons || []), newCarton] };

      }

      return u;

    }));

  };



  // Inner action: + Add Box inside Carton

  const handleAddBoxToCarton = (rootId, cartonId) => {

    const { nextB } = getNextNumbers();

    const newBox = createNewBox(nextB);

    setPackagingList(prev => prev.map(u => {

      if (u.id !== rootId) return u;

      if (u.type === 'Pallet') {

        const updatedCartons = (u.cartons || []).map(c => {

          if (c.id === cartonId) {

            return { ...c, boxes: [...(c.boxes || []), newBox] };

          }

          return c;

        });

        return { ...u, cartons: updatedCartons };

      }

      if (u.type === 'Carton') {

        return { ...u, boxes: [...(u.boxes || []), newBox] };

      }

      return u;

    }));

  };



  // Inner action: + Add Material Row

  const handleAddMaterialRow = (boxId, cartonId, rootId) => {

    const newMat = createNewMaterialRow();

    setPackagingList(prev => prev.map(u => {

      if (u.id !== rootId) return u;

      // 1. Direct materials on root Pallet, root Carton, or root Box

      if (!boxId && !cartonId) {

        return { ...u, materials: [...(u.materials || []), newMat] };

      }

      if (u.type === 'Box') {

        return { ...u, materials: [...(u.materials || []), newMat] };

      }

      // 2. Direct Box on Pallet (Pallet + Box mode)

      if (u.type === 'Pallet' && !cartonId && boxId) {

        const updatedBoxes = (u.boxes || []).map(b => {

          if (b.id === boxId) {

            return { ...b, materials: [...(b.materials || []), newMat] };

          }

          return b;

        });

        return { ...u, boxes: updatedBoxes };

      }

      // 3. Carton with boxes

      if (u.type === 'Carton') {

        if (!u.boxes || u.boxes.length === 0) {

          return { ...u, materials: [...(u.materials || []), newMat] };

        }

        const updatedBoxes = (u.boxes || []).map(b => {

          if (b.id === boxId) {

            return { ...b, materials: [...(b.materials || []), newMat] };

          }

          return b;

        });

        return { ...u, boxes: updatedBoxes };

      }

      // 4. Pallet -> Carton -> Box mode

      if (u.type === 'Pallet') {

        if (cartonId) {

          const updatedCartons = (u.cartons || []).map(c => {

            if (c.id !== cartonId) return c;

            const updatedBoxes = (c.boxes || []).map(b => {

              if (b.id === boxId) {

                return { ...b, materials: [...(b.materials || []), newMat] };

              }

              return b;

            });

            return { ...c, boxes: updatedBoxes };

          });

          return { ...u, cartons: updatedCartons };

        } else {

          return { ...u, materials: [...(u.materials || []), newMat] };

        }

      }

      return u;

    }));

  };



  // Delete Root Unit (Pallet, Carton, or Box)

  const handleDeleteRootUnit = (rootId) => {

    setPackagingList(prev => {

      if (prev.length <= 1) {

        const mode = formData.packaging || 'Box';

        if (mode === 'Box') return [createNewBox(1)];

        if (mode === 'Carton') return [{

          id: 'carton_1', type: 'Carton', number: 1, qty: 1,

          netWeight: '25.00', grossWeight: '30.00', length: '60', width: '40', height: '30',

          collapsed: false, materials: [createNewMaterialRow()]

        }];

        if (mode === 'Carton + Box') return [createNewCarton(1)];

        if (mode === 'Pallet') return [{

          id: 'pallet_1', type: 'Pallet', number: 1, qty: 1,

          netWeight: '20.00', grossWeight: '22.00', length: '120', width: '100', height: '50',

          collapsed: false, materials: [createNewMaterialRow()]

        }];

        if (mode === 'Pallet + Box') return [{

          id: 'pallet_1', type: 'Pallet', number: 1, qty: 1,

          netWeight: '20.00', grossWeight: '22.00', length: '120', width: '100', height: '50',

          collapsed: false, boxes: [createNewBox(1)]

        }];

        return [createNewPallet(1)];

      }

      const nextList = prev.filter(u => u.id !== rootId);

      setFormData(f => ({ ...f, noOfPackages: String(nextList.length) }));

      return nextList;

    });

  };



  // Delete Carton inside Pallet

  const handleDeleteCarton = (palletId, cartonId) => {

    setPackagingList(prev => prev.map(u => {

      if (u.id !== palletId) return u;

      const updatedCartons = (u.cartons || []).filter(c => c.id !== cartonId);

      return { ...u, cartons: updatedCartons.length > 0 ? updatedCartons : [createNewCarton(1)] };

    }));

  };



  // Delete Box

  const handleDeleteBox = (rootId, cartonId, boxId) => {

    setPackagingList(prev => prev.map(u => {

      if (u.id !== rootId) return u;

      if (u.type === 'Carton') {

        const updatedBoxes = (u.boxes || []).filter(b => b.id !== boxId);

        return { ...u, boxes: updatedBoxes.length > 0 ? updatedBoxes : [createNewBox(1)] };

      }

      if (u.type === 'Pallet') {

        if (cartonId) {

          const updatedCartons = (u.cartons || []).map(c => {

            if (c.id !== cartonId) return c;

            const updatedBoxes = (c.boxes || []).filter(b => b.id !== boxId);

            return { ...c, boxes: updatedBoxes.length > 0 ? updatedBoxes : [createNewBox(1)] };

          });

          return { ...u, cartons: updatedCartons };

        } else {

          // Pallet + Box mode

          const updatedBoxes = (u.boxes || []).filter(b => b.id !== boxId);

          return { ...u, boxes: updatedBoxes.length > 0 ? updatedBoxes : [createNewBox(1)] };

        }

      }

      return u;

    }));

  };



  // Delete Material Row

  const handleDeleteMaterialRow = (rootId, cartonId, boxId, matId) => {

    setPackagingList(prev => prev.map(u => {

      if (u.id !== rootId) return u;

      // Direct materials on root container (Pallet, Carton, or Box)

      if (!boxId && !cartonId) {

        const updatedMats = (u.materials || []).filter(m => m.id !== matId);

        return { ...u, materials: updatedMats.length > 0 ? updatedMats : [createNewMaterialRow()] };

      }

      if (u.type === 'Box') {

        const updatedMats = (u.materials || []).filter(m => m.id !== matId);

        return { ...u, materials: updatedMats.length > 0 ? updatedMats : [createNewMaterialRow()] };

      }

      if (u.type === 'Carton') {

        if (!u.boxes || u.boxes.length === 0) {

          const updatedMats = (u.materials || []).filter(m => m.id !== matId);

          return { ...u, materials: updatedMats.length > 0 ? updatedMats : [createNewMaterialRow()] };

        }

        const updatedBoxes = (u.boxes || []).map(b => {

          if (b.id !== boxId) return b;

          const updatedMats = (b.materials || []).filter(m => m.id !== matId);

          return { ...b, materials: updatedMats.length > 0 ? updatedMats : [createNewMaterialRow()] };

        });

        return { ...u, boxes: updatedBoxes };

      }

      if (u.type === 'Pallet') {

        if (!cartonId && !boxId) {

          const updatedMats = (u.materials || []).filter(m => m.id !== matId);

          return { ...u, materials: updatedMats.length > 0 ? updatedMats : [createNewMaterialRow()] };

        }

        if (!cartonId && boxId) {

          // Pallet + Box mode

          const updatedBoxes = (u.boxes || []).map(b => {

            if (b.id !== boxId) return b;

            const updatedMats = (b.materials || []).filter(m => m.id !== matId);

            return { ...b, materials: updatedMats.length > 0 ? updatedMats : [createNewMaterialRow()] };

          });

          return { ...u, boxes: updatedBoxes };

        }

        const updatedCartons = (u.cartons || []).map(c => {

          if (c.id !== cartonId) return c;

          const updatedBoxes = (c.boxes || []).map(b => {

            if (b.id !== boxId) return b;

            const updatedMats = (b.materials || []).filter(m => m.id !== matId);

            return { ...b, materials: updatedMats.length > 0 ? updatedMats : [createNewMaterialRow()] };

          });

          return { ...c, boxes: updatedBoxes };

        });

        return { ...u, cartons: updatedCartons };

      }

      return u;

    }));

  };



  // Update Root Unit Field (netWeight, grossWeight, length, width, height, qty)

  const handleUpdateRootField = (rootId, field, val) => {

    setPackagingList(prev => prev.map(u => u.id === rootId ? { ...u, [field]: val } : u));

  };



  // Update Carton Field (qty) inside Pallet

  const handleUpdateCartonField = (palletId, cartonId, field, val) => {

    setPackagingList(prev => prev.map(u => {

      if (u.id !== palletId) return u;

      const updatedCartons = (u.cartons || []).map(c => c.id === cartonId ? { ...c, [field]: val } : c);

      return { ...u, cartons: updatedCartons };

    }));

  };



  // Update Box Field (qty)

  const handleUpdateBoxField = (rootId, cartonId, boxId, field, val) => {

    setPackagingList(prev => prev.map(u => {

      if (u.id !== rootId) return u;

      if (u.type === 'Box') {

        return u.id === boxId ? { ...u, [field]: val } : u;

      }

      if (u.type === 'Carton') {

        const updatedBoxes = (u.boxes || []).map(b => b.id === boxId ? { ...b, [field]: val } : b);

        return { ...u, boxes: updatedBoxes };

      }

      if (u.type === 'Pallet') {

        if (!cartonId && boxId) {

          const updatedBoxes = (u.boxes || []).map(b => b.id === boxId ? { ...b, [field]: val } : b);

          return { ...u, boxes: updatedBoxes };

        }

        const updatedCartons = (u.cartons || []).map(c => {

          if (c.id !== cartonId) return c;

          const updatedBoxes = (c.boxes || []).map(b => b.id === boxId ? { ...b, [field]: val } : b);

          return { ...c, boxes: updatedBoxes };

        });

        return { ...u, cartons: updatedCartons };

      }

      return u;

    }));

  };



  // Update Material Field (qty, batch)

  const handleMaterialFieldChange = (rootId, cartonId, boxId, matId, field, val) => {

    // Validate material quantity across ALL boxes (batch & line aware)

    if (field === 'qty') {

      const currentMaterials = getAllPackedMaterials(packagingList);

      const currentMaterial = currentMaterials.find(m => m.id === matId);



      if (currentMaterial?.part) {

        const curBatch = (currentMaterial.batch || '').trim();

        const lineIdx = (currentMaterial.lineIndex !== undefined && currentMaterial.lineIndex !== null && lines[currentMaterial.lineIndex])

          ? currentMaterial.lineIndex

          : lines.findIndex(l => l && l.part === currentMaterial.part && (lineState[lines.indexOf(l)]?.batch || l.batch || '').trim() === curBatch);



        const lineObj = lineIdx >= 0 ? lines[lineIdx] : lines.find(l => l && l.part === currentMaterial.part);

        const shipQty = lineIdx >= 0 ? Number(lineState[lineIdx]?.qty) || 0 : 0;



        // Exclude the current row while calculating other box quantities for this batch/line

        const packedElsewhere = currentMaterials

          .filter(m => {

            if (m.id === matId) return false;

            if (m.lineIndex !== undefined && m.lineIndex !== null && lineIdx >= 0) {

              return m.lineIndex === lineIdx;

            }

            return m.part === currentMaterial.part && ((m.batch || '').trim() === curBatch || (!m.batch && !curBatch));

          })

          .reduce((sum, m) => sum + (Number(m.qty) || 0), 0);



        const remainingQty = Math.max(0, shipQty - packedElsewhere);

        const enteredQty = Number(val) || 0;



        if (enteredQty > remainingQty) {

          setError(

            `Batch ${curBatch || 'N/A'} for material ${currentMaterial.part}: Only ${remainingQty} ${lineObj?.uom || 'EA'} remaining. Already packed: ${packedElsewhere}.`

          );

          return;

        }



        setError(null);

      }

    }



    setPackagingList(prev => prev.map(u => {

      if (u.id !== rootId) return u;

      if (!boxId && !cartonId) {

        const updatedMats = (u.materials || []).map(m => m.id === matId ? { ...m, [field]: val } : m);

        return { ...u, materials: updatedMats };

      }

      if (u.type === 'Box') {

        const updatedMats = (u.materials || []).map(m => m.id === matId ? { ...m, [field]: val } : m);

        return { ...u, materials: updatedMats };

      }

      if (u.type === 'Carton') {

        if (!u.boxes || u.boxes.length === 0) {

          const updatedMats = (u.materials || []).map(m => m.id === matId ? { ...m, [field]: val } : m);

          return { ...u, materials: updatedMats };

        }

        const updatedBoxes = (u.boxes || []).map(b => {

          if (b.id !== boxId) return b;

          const updatedMats = (b.materials || []).map(m => m.id === matId ? { ...m, [field]: val } : m);

          return { ...b, materials: updatedMats };

        });

        return { ...u, boxes: updatedBoxes };

      }

      if (u.type === 'Pallet') {

        if (!cartonId && !boxId) {

          const updatedMats = (u.materials || []).map(m => m.id === matId ? { ...m, [field]: val } : m);

          return { ...u, materials: updatedMats };

        }

        if (!cartonId && boxId) {

          // Pallet + Box mode

          const updatedBoxes = (u.boxes || []).map(b => {

            if (b.id !== boxId) return b;

            const updatedMats = (b.materials || []).map(m => m.id === matId ? { ...m, [field]: val } : m);

            return { ...b, materials: updatedMats };

          });

          return { ...u, boxes: updatedBoxes };

        }

        const updatedCartons = (u.cartons || []).map(c => {

          if (c.id !== cartonId) return c;

          const updatedBoxes = (c.boxes || []).map(b => {

            if (b.id !== boxId) return b;

            const updatedMats = (b.materials || []).map(m => m.id === matId ? { ...m, [field]: val } : m);

            return { ...b, materials: updatedMats };

          });

          return { ...c, boxes: updatedBoxes };

        });

        return { ...u, cartons: updatedCartons };

      }

      return u;

    }));

  };



  // Select Material from PO Items: auto-fills desc, uom, batch, and suggests remaining qty based on lineKey

  const handleMaterialSelect = (rootId, cartonId, boxId, matId, selectedKey) => {

    if (!selectedKey) return;



    let lineIdx = -1;

    let partValue = selectedKey;

    if (selectedKey.includes('__line_')) {

      const parts = selectedKey.split('__line_');

      partValue = parts[0];

      lineIdx = parseInt(parts[1], 10);

    } else {

      lineIdx = lines.findIndex(l => l && l.part === selectedKey);

    }



    const lineObj = (lineIdx >= 0 && lines[lineIdx]) ? lines[lineIdx] : lines.find(l => l && l.part === partValue);

    const shipQty = lineIdx >= 0 ? (parseFloat(lineState[lineIdx]?.qty) || 0) : 0;

    const batchVal = lineIdx >= 0 ? (lineState[lineIdx]?.batch?.trim() || lineObj?.batch || '') : '';

    const descVal = lineObj ? (lineObj.desc || '') : '';

    const uomVal = lineObj ? (lineObj.uom || 'EA') : 'EA';

    const lineKey = `${partValue}__line_${lineIdx}`;



    // Calculate remaining unpackaged quantity for this specific line & batch across all other boxes/containers

    const currentMaterials = getAllPackedMaterials(packagingList);

    const packedElsewhere = currentMaterials

      .filter(m => {

        if (m.id === matId) return false;

        if (m.lineIndex !== undefined && m.lineIndex !== null && lineIdx >= 0) {

          return m.lineIndex === lineIdx;

        }

        return m.part === partValue && ((m.batch || '').trim() === batchVal || (!m.batch && !batchVal));

      })

      .reduce((sum, m) => sum + (parseFloat(m.qty) || 0), 0);



    const remaining = Math.max(0, shipQty - packedElsewhere);

    setError(null);



    setPackagingList(prev => prev.map(u => {

      if (u.id !== rootId) return u;

      if (!boxId && !cartonId) {

        const updatedMats = (u.materials || []).map(m => {

          if (m.id === matId) {

            return {

              ...m,

              part: partValue, lineIndex: lineIdx, lineKey: lineKey, desc: descVal, batch: batchVal, uom: uomVal,

              qty: (m.qty && parseFloat(m.qty) > 0) ? m.qty : (remaining > 0 ? remaining : '')

            };

          }

          return m;

        });

        return { ...u, materials: updatedMats };

      }

      if (u.type === 'Box') {

        const updatedMats = (u.materials || []).map(m => {

          if (m.id === matId) {

            return {

              ...m,

              part: partValue, lineIndex: lineIdx, lineKey: lineKey, desc: descVal, batch: batchVal, uom: uomVal,

              qty: (m.qty && parseFloat(m.qty) > 0) ? m.qty : (remaining > 0 ? remaining : '')

            };

          }

          return m;

        });

        return { ...u, materials: updatedMats };

      }

      if (u.type === 'Carton') {

        if (!u.boxes || u.boxes.length === 0) {

          const updatedMats = (u.materials || []).map(m => {

            if (m.id === matId) {

              return {

                ...m,

                part: partValue, lineIndex: lineIdx, lineKey: lineKey, desc: descVal, batch: batchVal, uom: uomVal,

                qty: (m.qty && parseFloat(m.qty) > 0) ? m.qty : (remaining > 0 ? remaining : '')

              };

            }

            return m;

          });

          return { ...u, materials: updatedMats };

        }

        const updatedBoxes = (u.boxes || []).map(b => {

          if (b.id !== boxId) return b;

          const updatedMats = (b.materials || []).map(m => {

            if (m.id === matId) {

              return {

                ...m,

                part: partValue, lineIndex: lineIdx, lineKey: lineKey, desc: descVal, batch: batchVal, uom: uomVal,

                qty: (m.qty && parseFloat(m.qty) > 0) ? m.qty : (remaining > 0 ? remaining : '')

              };

            }

            return m;

          });

          return { ...b, materials: updatedMats };

        });

        return { ...u, boxes: updatedBoxes };

      }

      if (u.type === 'Pallet') {

        if (!cartonId && !boxId) {

          const updatedMats = (u.materials || []).map(m => {

            if (m.id === matId) {

              return {

                ...m,

                part: partValue, lineIndex: lineIdx, lineKey: lineKey, desc: descVal, batch: batchVal, uom: uomVal,

                qty: (m.qty && parseFloat(m.qty) > 0) ? m.qty : (remaining > 0 ? remaining : '')

              };

            }

            return m;

          });

          return { ...u, materials: updatedMats };

        }

        if (!cartonId && boxId) {

          // Pallet + Box mode

          const updatedBoxes = (u.boxes || []).map(b => {

            if (b.id !== boxId) return b;

            const updatedMats = (b.materials || []).map(m => {

              if (m.id === matId) {

                return {

                  ...m,

                  part: partValue, lineIndex: lineIdx, lineKey: lineKey, desc: descVal, batch: batchVal, uom: uomVal,

                  qty: (m.qty && parseFloat(m.qty) > 0) ? m.qty : (remaining > 0 ? remaining : '')

                };

              }

              return m;

            });

            return { ...b, materials: updatedMats };

          });

          return { ...u, boxes: updatedBoxes };

        }

        const updatedCartons = (u.cartons || []).map(c => {

          if (c.id !== cartonId) return c;

          const updatedBoxes = (c.boxes || []).map(b => {

            if (b.id !== boxId) return b;

            const updatedMats = (b.materials || []).map(m => {

              if (m.id === matId) {

                return {

                  ...m,

                  part: partValue, lineIndex: lineIdx, lineKey: lineKey, desc: descVal, batch: batchVal, uom: uomVal,

                  qty: (m.qty && parseFloat(m.qty) > 0) ? m.qty : (remaining > 0 ? remaining : '')

                };

              }

              return m;

            });

            return { ...b, materials: updatedMats };

          });

          return { ...c, boxes: updatedBoxes };

        });

        return { ...u, cartons: updatedCartons };

      }

      return u;

    }));

  };



  // Toggle Collapse

  const toggleRootCollapse = (rootId) => {

    setPackagingList(prev => prev.map(u => u.id === rootId ? { ...u, collapsed: !u.collapsed } : u));

  };



  const toggleCartonCollapse = (palletId, cartonId) => {

    setPackagingList(prev => prev.map(u => {

      if (u.id !== palletId) return u;

      const updatedCartons = (u.cartons || []).map(c => c.id === cartonId ? { ...c, collapsed: !c.collapsed } : c);

      return { ...u, cartons: updatedCartons };

    }));

  };



  const toggleBoxCollapse = (rootId, cartonId, boxId) => {

    setPackagingList(prev => prev.map(u => {

      if (u.id !== rootId) return u;

      if (u.type === 'Box') {

        return u.id === boxId ? { ...u, collapsed: !u.collapsed } : u;

      }

      if (u.type === 'Carton') {

        const updatedBoxes = (u.boxes || []).map(b => b.id === boxId ? { ...b, collapsed: !b.collapsed } : b);

        return { ...u, boxes: updatedBoxes };

      }

      if (u.type === 'Pallet') {

        if (!cartonId && boxId) {

          const updatedBoxes = (u.boxes || []).map(b => b.id === boxId ? { ...b, collapsed: !b.collapsed } : b);

          return { ...u, boxes: updatedBoxes };

        }

        const updatedCartons = (u.cartons || []).map(c => {

          if (c.id !== cartonId) return c;

          const updatedBoxes = (c.boxes || []).map(b => b.id === boxId ? { ...b, collapsed: !b.collapsed } : b);

          return { ...c, boxes: updatedBoxes };

        });

        return { ...u, cartons: updatedCartons };

      }

      return u;

    }));

  };



  // Auto-Pack All Active Items into Packaging

  const handleAutoPackAll = () => {

    const activeLines = lines.map((l, idx) => {

      if (!l || isClosed(l)) return null;

      const q = parseFloat(lineState[idx]?.qty) || 0;

      if (q <= 0) return null;

      return {

        part: l.part,

        desc: l.desc || 'Item',

        batch: lineState[idx]?.batch?.trim() || l.batch || '',

        qty: q,

        uom: l.uom || 'EA'

      };

    }).filter(Boolean);



    if (activeLines.length === 0) return;



    const mappedMaterials = activeLines.map((item, idx) => ({

      id: 'mat_' + idx,

      part: item.part,

      desc: item.desc,

      batch: item.batch,

      qty: item.qty,

      uom: item.uom

    }));



    const mode = formData.packaging || 'Box';



    // Group materials: each material with a different batch gets its own box

    // Items of different materials can share a box only if they don't violate single-batch-per-box

    // To strictly ensure each distinct batch is packed in a different box:

    // Create one box per distinct (part + batch) combination

    const boxesForMaterials = mappedMaterials.map((item, idx) => {

      const bNet = (parseFloat(item.qty) || 1.0) * 1.0;

      const bGross = bNet * 1.1;

      return {

        id: 'box_' + (idx + 1),

        type: 'Box',

        number: idx + 1,

        qty: 1,

        netWeight: bNet.toFixed(2),

        grossWeight: bGross.toFixed(2),

        length: '30',

        width: '20',

        height: '15',

        collapsed: false,

        materials: [item]

      };

    });



    if (mode === 'Box') {

      setPackagingList(boxesForMaterials);

      setFormData(f => ({ ...f, noOfPackages: String(boxesForMaterials.length) }));

    } else if (mode === 'Carton') {

      // Direct Material in Carton (No Box) - separate carton per distinct batch

      const cartons = mappedMaterials.map((item, idx) => {

        const cNet = (parseFloat(item.qty) || 1.0) * 1.0;

        const cGross = cNet * 1.1;

        return {

          id: 'carton_' + (idx + 1),

          type: 'Carton',

          number: idx + 1,

          qty: 1,

          netWeight: cNet.toFixed(2),

          grossWeight: cGross.toFixed(2),

          length: '60',

          width: '40',

          height: '30',

          collapsed: false,

          materials: [item]

        };

      });

      setPackagingList(cartons);

      setFormData(f => ({ ...f, noOfPackages: String(cartons.length) }));

    } else if (mode === 'Carton + Box') {

      const cartonNet = boxesForMaterials.reduce((s, b) => s + parseFloat(b.netWeight), 0);

      const cartonGross = boxesForMaterials.reduce((s, b) => s + parseFloat(b.grossWeight), 0);

      const newCarton = {

        id: 'carton_1',

        type: 'Carton',

        number: 1,

        qty: 1,

        netWeight: cartonNet.toFixed(2),

        grossWeight: cartonGross.toFixed(2),

        length: '60',

        width: '40',

        height: '30',

        collapsed: false,

        boxes: boxesForMaterials

      };

      setPackagingList([newCarton]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    } else if (mode === 'Pallet') {

      // Direct Material in Pallet (No Carton, No Box)

      const estNet = (totalShipNowQty > 0 ? (totalShipNowQty * 1.0) : 20.0).toFixed(2);

      const estGross = (parseFloat(estNet) * 1.1).toFixed(2);

      const newPallet = {

        id: 'pallet_1',

        type: 'Pallet',

        number: 1,

        qty: 1,

        netWeight: estNet,

        grossWeight: estGross,

        length: '120',

        width: '100',

        height: '50',

        collapsed: false,

        materials: mappedMaterials

      };

      setPackagingList([newPallet]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    } else if (mode === 'Pallet + Box') {

      // Pallet -> Boxes directly (each batch has its own box inside the pallet)

      const estNet = (totalShipNowQty > 0 ? (totalShipNowQty * 1.0) : 20.0).toFixed(2);

      const estGross = (parseFloat(estNet) * 1.1).toFixed(2);

      const newPallet = {

        id: 'pallet_1',

        type: 'Pallet',

        number: 1,

        qty: 1,

        netWeight: estNet,

        grossWeight: estGross,

        length: '120',

        width: '100',

        height: '50',

        collapsed: false,

        boxes: boxesForMaterials

      };

      setPackagingList([newPallet]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    } else {

      // Pallet + Carton + Box (or Mixed)

      const estNet = (totalShipNowQty > 0 ? (totalShipNowQty * 1.0) : 20.0).toFixed(2);

      const estGross = (parseFloat(estNet) * 1.1).toFixed(2);

      const newPallet = {

        id: 'pallet_1',

        type: 'Pallet',

        number: 1,

        qty: 1,

        netWeight: estNet,

        grossWeight: estGross,

        length: '120',

        width: '100',

        height: '50',

        collapsed: false,

        cartons: [

          {

            id: 'carton_1',

            type: 'Carton',

            number: 1,

            qty: 1,

            netWeight: estNet,

            grossWeight: estGross,

            length: '60',

            width: '40',

            height: '30',

            collapsed: false,

            boxes: boxesForMaterials

          }

        ]

      };

      setPackagingList([newPallet]);

      setFormData(f => ({ ...f, noOfPackages: '1' }));

    }

  };



  // Get available options for material selection in box table (line & batch specific)

  const getAvailablePoOptions = (currentLineKey = '', currentMatId = '') => {

    const allPacked = getAllPackedMaterials(packagingList);



    return lines.map((l, idx) => {

      if (!l || isClosed(l)) return null;

      const shipQty = parseFloat(lineState[idx]?.qty) || 0;

      if (shipQty <= 0) return null;



      const lineBatch = (lineState[idx]?.batch || l.batch || '').trim();

      const lineKey = `${l.part}__line_${idx}`;



      // Match packed materials that belong to this specific line or matching part & batch

      const packedElsewhere = allPacked

        .filter(m => {

          if (currentMatId && m.id === currentMatId) return false;

          if (m.lineIndex !== undefined && m.lineIndex !== null) {

            return m.lineIndex === idx;

          }

          return m.part === l.part && ((m.batch || '').trim() === lineBatch || (!m.batch && !lineBatch));

        })

        .reduce((sum, m) => sum + (parseFloat(m.qty) || 0), 0);



      const rem = Math.max(0, shipQty - packedElsewhere);

      const isCurrentSelection = lineKey === currentLineKey;

      const isFullyPackedElsewhere = rem <= 0 && !isCurrentSelection;



      const batchDisplay = lineBatch ? ` · Batch: ${lineBatch}` : ' · No Batch';

      const statusSuffix = isFullyPackedElsewhere ? ' · [Fully Packed]' : (rem > 0 ? ` · (${fmt(rem)} ${l.uom || 'EA'} available)` : '');



      return {

        lineKey,

        lineIndex: idx,

        part: l.part,

        desc: l.desc || 'Item',

        uom: l.uom || 'EA',

        batch: lineBatch,

        shipQty,

        rem,

        disabled: isFullyPackedElsewhere,

        label: `${l.part} - ${l.desc || 'Item'}${batchDisplay}${statusSuffix}`

      };

    }).filter(Boolean);

  };



  // Helper counts for containers

  const getBoxTotalQty = (b) => {

    return (b.materials || []).reduce((sum, m) => sum + (parseFloat(m.qty) || 0), 0);

  };



  const getCartonTotalQty = (c) => {

    if (!c) return 0;

    let total = 0;

    if (c.materials && c.materials.length > 0) {

      total += c.materials.reduce((sum, m) => sum + (parseFloat(m.qty) || 0), 0);

    }

    if (c.boxes && c.boxes.length > 0) {

      total += c.boxes.reduce((sum, b) => sum + getBoxTotalQty(b), 0);

    }

    return total;

  };



  const getPalletTotalQty = (p) => {

    return (p.cartons || []).reduce((sum, c) => sum + getCartonTotalQty(c), 0);

  };



  const getUnitTotalQty = (u) => {

    if (!u) return 0;

    let total = 0;

    if (u.materials && u.materials.length > 0) {

      total += u.materials.reduce((sum, m) => sum + (parseFloat(m.qty) || 0), 0);

    }

    if (u.boxes && u.boxes.length > 0) {

      total += u.boxes.reduce((sum, b) => sum + getBoxTotalQty(b), 0);

    }

    if (u.cartons && u.cartons.length > 0) {

      total += u.cartons.reduce((sum, c) => sum + getCartonTotalQty(c), 0);

    }

    return total;

  };



  // -------------------------------------------------------------

  // Live Metrics & Totals for Packing Summary

  // -------------------------------------------------------------

  let totalMaterialsInPallets = 0;

  let totalCartonsInPallets = 0;

  let totalBoxesInPallets = 0;

  let palletsCount = 0;



  let totalMaterialsInRootCartons = 0;

  let totalBoxesInRootCartons = 0;

  let rootCartonsCount = 0;



  let totalMaterialsInRootBoxes = 0;

  let rootBoxesCount = 0;



  let totalPackagedQty = 0;



  packagingList.forEach(u => {

    if (u.type === 'Pallet') {

      palletsCount++;

      // Direct materials on Pallet (Pallet mode)

      (u.materials || []).forEach(m => {

        const q = parseFloat(m.qty) || 0;

        if (m.part && q > 0) {

          totalMaterialsInPallets += q;

          totalPackagedQty += q;

        }

      });

      // Direct boxes in Pallet (Pallet + Box mode)

      (u.boxes || []).forEach(b => {

        totalBoxesInPallets++;

        (b.materials || []).forEach(m => {

          const q = parseFloat(m.qty) || 0;

          if (m.part && q > 0) {

            totalMaterialsInPallets += q;

            totalPackagedQty += q;

          }

        });

      });

      // Cartons in Pallet (Pallet + Carton + Box mode)

      (u.cartons || []).forEach(c => {

        totalCartonsInPallets++;

        (c.materials || []).forEach(m => {

          const q = parseFloat(m.qty) || 0;

          if (m.part && q > 0) {

            totalMaterialsInPallets += q;

            totalPackagedQty += q;

          }

        });

        (c.boxes || []).forEach(b => {

          totalBoxesInPallets++;

          (b.materials || []).forEach(m => {

            const q = parseFloat(m.qty) || 0;

            if (m.part && q > 0) {

              totalMaterialsInPallets += q;

              totalPackagedQty += q;

            }

          });

        });

      });

    } else if (u.type === 'Carton') {

      rootCartonsCount++;

      // Direct materials on Carton (Carton mode)

      (u.materials || []).forEach(m => {

        const q = parseFloat(m.qty) || 0;

        if (m.part && q > 0) {

          totalMaterialsInRootCartons += q;

          totalPackagedQty += q;

        }

      });

      // Boxes in Carton (Carton + Box mode)

      (u.boxes || []).forEach(b => {

        totalBoxesInRootCartons++;

        (b.materials || []).forEach(m => {

          const q = parseFloat(m.qty) || 0;

          if (m.part && q > 0) {

            totalMaterialsInRootCartons += q;

            totalPackagedQty += q;

          }

        });

      });

    } else if (u.type === 'Box') {

      rootBoxesCount++;

      (u.materials || []).forEach(m => {

        const q = parseFloat(m.qty) || 0;

        if (m.part && q > 0) {

          totalMaterialsInRootBoxes += q;

          totalPackagedQty += q;

        }

      });

    }

  });



  const totalCartonsOverall = totalCartonsInPallets + rootCartonsCount;

  const totalBoxesOverall = totalBoxesInPallets + totalBoxesInRootCartons + rootBoxesCount;

  const cartonsCount = totalCartonsOverall;

  const boxesCount = totalBoxesOverall;



  const totalGrossWeight = packagingList.reduce((s, u) => {

    let w = parseFloat(u.grossWeight) || 0;

    if (w === 0 && u.cartons) {

      w = u.cartons.reduce((cs, c) => cs + (parseFloat(c.grossWeight) || 0), 0);

    }

    if (w === 0 && u.boxes) {

      w = u.boxes.reduce((bs, b) => bs + (parseFloat(b.grossWeight) || 0), 0);

    }

    return s + w;

  }, 0);



  const totalNetWeight = packagingList.reduce((s, u) => {

    let w = parseFloat(u.netWeight) || 0;

    if (w === 0 && u.cartons) {

      w = u.cartons.reduce((cs, c) => cs + (parseFloat(c.netWeight) || 0), 0);

    }

    if (w === 0 && u.boxes) {

      w = u.boxes.reduce((bs, b) => bs + (parseFloat(b.netWeight) || 0), 0);

    }

    return s + w;

  }, 0);

  const cratesCount = 0;

  const topLevelCount = packagingList.length;



  const selPackaging = (formData.packaging || 'Box').trim();

  const isMixedPackaging = selPackaging.includes('Mixed');

  const showPallet = isMixedPackaging || selPackaging.startsWith('Pallet');

  const showCarton = isMixedPackaging || selPackaging.startsWith('Carton');

  const showBox = isMixedPackaging || selPackaging === 'Box';



  const totalShipNowQty = lines.reduce((sum, l, idx) => {

    if (!l || isClosed(l)) return sum;

    return sum + (parseFloat(lineState[idx]?.qty) || 0);

  }, 0);



  const allPackedCurrent = getAllPackedMaterials(packagingList);



  // Batch-level check: ensure every PO line's batch is packed exactly to its Ship Now quantity

  const hasMaterialMismatch = lines.some((l, idx) => {

    if (!l || isClosed(l)) return false;

    const shipQty = parseFloat(lineState[idx]?.qty) || 0;

    if (shipQty <= 0) return false;

    const batchVal = (lineState[idx]?.batch || l.batch || '').trim();



    const packedQty = allPackedCurrent

      .filter(m => {

        if (m.lineIndex !== undefined && m.lineIndex !== null) {

          return m.lineIndex === idx;

        }

        return m.part === l.part && ((m.batch || '').trim() === batchVal || (!m.batch && !batchVal));

      })

      .reduce((sum, m) => sum + (Number(m.qty) || 0), 0);



    return Math.abs(packedQty - shipQty) > 0.0001;

  });



  const boxBatchViolations = checkDistinctBatchesInSameBox(packagingList);

  const hasBoxBatchMismatch = boxBatchViolations.length > 0;



  const remainingToPack = Math.max(0, totalShipNowQty - totalPackagedQty);

  const isPackageMatch = totalShipNowQty > 0 && totalPackagedQty === totalShipNowQty && !hasMaterialMismatch && !hasBoxBatchMismatch;



  // Flattened for compatibility

  const packageDetails = flattenPackagingList(packagingList);



  const formatInvoiceDateForInput = (dStr) => {

    if (!dStr) return '';

    dStr = String(dStr).trim();

    const m = dStr.match(/^(\d{2})[-/.](\d{2})[-/.](\d{4})$/);

    if (m) {

      return `${m[3]}-${m[2]}-${m[1]}`;

    }

    if (/^\d{4}-\d{2}-\d{2}$/.test(dStr)) {

      return dStr;

    }

    const d = new Date(dStr);

    if (!isNaN(d.getTime())) {

      return d.toISOString().split('T')[0];

    }

    return dStr;

  };



  const validateInvoice = (extracted) => {

    if (!extracted) return null;



    // PO Number validation

    const rawInvPo = String(extracted.poNumber || '').trim();

    const cleanInvPo = rawInvPo.replace(/[^0-9a-zA-Z]/g, '').toLowerCase();

    const cleanPoNum = String(poDetails.poNumber || poId || '').replace(/[^0-9a-zA-Z]/g, '').toLowerCase();



    let poStatus = 'Passed';

    let poMessage = rawInvPo ? `PO Number (${rawInvPo}) matches selected PO.` : 'PO Number matches selected PO.';



    if (!rawInvPo) {

      poStatus = 'Pending';

      poMessage = 'PO Number not detected in invoice. Manual verification required.';

    } else if (cleanInvPo !== cleanPoNum) {

      poStatus = 'Failed';

      poMessage = `PO Number Mismatch: The PO number mentioned in the uploaded Tax Invoice (${rawInvPo}) does not match the selected PO (${poDetails.poNumber}). Please upload the correct Tax Invoice.`;

    }



    // Supplier Matching

    const suppName = (extracted.supplierName || '').trim();

    const suppGstin = (extracted.supplierGstin || '').trim();

    let supplierStatus = 'Passed';

    let supplierMessage = suppName || suppGstin ? `Supplier identified: ${suppName || suppGstin}` : 'Supplier details matched.';

    if (!suppName && !suppGstin) {

      supplierStatus = 'Pending';

      supplierMessage = 'Supplier details not detected in invoice.';

    }



    // Line items & HSN matching

    const invLines = Array.isArray(extracted.lineItems) ? extracted.lineItems : [];

    const materialComparisons = [];

    let hsnMatch = true;

    let qtyMatch = true;

    let uomMatch = true;

    let materialMatch = true;



    if (invLines.length === 0) {

      hsnMatch = false;

      materialMatch = false;

    }



    invLines.forEach((item, idx) => {

      const invHsn = String(item.hsn || '').trim();

      const invDesc = String(item.description || '').toLowerCase();

      const invQty = parseFloat(item.qty) || 0;

      const invUom = String(item.uom || '').trim().toUpperCase();



      // Find matching PO line

      let matchedPo = allPoLines.find(p => {

        const pPart = String(p.part || '').toLowerCase();

        const pDesc = String(p.desc || '').toLowerCase();

        const pHsn = String(p.hsnCode || '').trim();

        return (pPart && invDesc.includes(pPart)) || (pHsn && invHsn && pHsn === invHsn) || (pDesc && invDesc.includes(pDesc));

      }) || allPoLines[idx];



      const poHsn = matchedPo ? String(matchedPo.hsnCode || '').trim() : '';

      const poDesc = matchedPo ? (matchedPo.desc || matchedPo.part) : `Line ${idx + 1}`;

      const poQty = matchedPo ? (matchedPo.ordered || 0) : 0;

      const poUom = matchedPo ? String(matchedPo.uom || 'EA').trim().toUpperCase() : '';



      let status = 'Matched';

      let reason = '';



      if (poHsn && invHsn && poHsn !== invHsn) {

        hsnMatch = false;

        status = 'HSN Mismatch';

        reason = `Invoice HSN ${invHsn} does not match PO HSN ${poHsn}`;

      } else if (poQty > 0 && invQty > poQty) {

        qtyMatch = false;

        status = 'Qty Exceeded';

        reason = `Invoice qty (${invQty}) exceeds PO quantity (${poQty})`;

      } else if (poUom && invUom && poUom !== invUom && invUom !== 'AU' && poUom !== 'AU') {

        uomMatch = false;

        status = 'UOM Mismatch';

        reason = `Invoice UOM ${invUom} differs from PO UOM ${poUom}`;

      }



      materialComparisons.push({

        material: poDesc,

        materialCode: matchedPo?.part || `Item ${idx + 1}`,

        poHsn: poHsn || '—',

        invHsn: invHsn || '—',

        poQty: poQty,

        invQty: invQty,

        poUom: poUom,

        invUom: invUom,

        status,

        reason

      });

    });



    // Invoice Value matching

    const invVal = parseFloat(extracted.invoiceValue) || 0;

    const itemsTotal = invLines.reduce((s, l) => s + (parseFloat(l.totalAmount) || 0), 0);

    let invoiceValueStatus = 'Passed';

    let invoiceValueMessage = `Reconciled invoice value: ₹${invVal.toLocaleString('en-IN')}`;



    if (invVal > 0 && itemsTotal > 0) {

      const diff = Math.abs(invVal - itemsTotal);

      if (diff > itemsTotal * 0.4) {

        invoiceValueStatus = 'Warning';

        invoiceValueMessage = `Calculated items total ₹${itemsTotal.toFixed(2)} differs from invoice total ₹${invVal.toFixed(2)} (taxes / freight may apply)`;

      }

    }



    const isFailed = poStatus === 'Failed' || !hsnMatch || !materialMatch || !qtyMatch;



    return {

      poStatus,

      poMessage,

      supplierStatus,

      supplierMessage,

      hsnStatus: hsnMatch ? 'Passed' : 'Failed',

      materialStatus: materialMatch ? 'Passed' : 'Failed',

      qtyStatus: qtyMatch ? 'Passed' : 'Failed',

      uomStatus: uomMatch ? 'Passed' : 'Failed',

      invoiceValueStatus,

      invoiceValueMessage,

      materialComparisons,

      isFailed,

      hasCriticalMismatch: poStatus === 'Failed' || !hsnMatch

    };

  };



  const handleTaxInvoiceUpload = async (file) => {

    if (!file || skipOcrValidation) {

      setInvoiceExtraction(null);

      setInvoiceValidation(null);

      setInvoiceExtractionError(null);

      return;

    }



    setInvoiceExtracting(true);

    setInvoiceExtractionError(null);



    try {

      const uploadData = new FormData();

      uploadData.append('file', file);



      const token = localStorage.getItem('auth_token');

      const response = await axios.post('/api/vendor/asns/extract-tax-invoice', uploadData, {

        headers: {

          'Authorization': `Bearer ${token}`,

          'Content-Type': 'multipart/form-data'

        }

      });



      const extracted = response.data?.data?.extractedData || {};

      setInvoiceExtraction(extracted);



      // Auto-prefill invoice fields

      setFormData(prev => ({

        ...prev,

        invoiceNumber: extracted.invoiceNumber || prev.invoiceNumber,

        invoiceDate: extracted.invoiceDate ? formatInvoiceDateForInput(extracted.invoiceDate) : prev.invoiceDate,

        invoiceValue: extracted.invoiceValue ? String(extracted.invoiceValue) : prev.invoiceValue

      }));



      // Enrich lines with extracted tax and rate data

      if (extracted.lineItems && extracted.lineItems.length > 0) {

        setLines(prevLines => prevLines.map((l, idx) => {

          if (!l) return l;

          const match = extracted.lineItems.find(inv => {

            const invDesc = String(inv.description || '').toLowerCase();

            const invHsn = String(inv.hsn || '').trim();

            const lPart = String(l.part || '').toLowerCase();

            const lDesc = String(l.desc || '').toLowerCase();

            const lHsn = String(l.hsnCode || '').trim();

            return (lPart && invDesc.includes(lPart)) ||

              (lHsn && invHsn && lHsn === invHsn) ||

              (lDesc && invDesc.includes(lDesc));

          }) || extracted.lineItems[idx];



          if (match) {

            return {

              ...l,

              invoiceItem: match,

              extractedRate: match.rate != null && match.rate !== '' ? match.rate : l.unitPrice,

              extractedGst: match.gst,

              extractedCgst: match.cgst,

              extractedSgst: match.sgst,

              extractedIgst: match.igst,

              extractedTotalAmount: match.totalAmount

            };

          }

          return l;

        }));

      }



      // Validate against PO

      const validation = validateInvoice(extracted);

      setInvoiceValidation(validation);



      // Notify internal team if critical mismatch

      if (validation && validation.hasCriticalMismatch) {

        setShowMismatchModal(true);

        try {

          await axios.post('/api/messages', {

            type: 'TAX_INVOICE_MISMATCH',

            po_number: poDetails.poNumber,

            invoice_number: extracted.invoiceNumber,

            extracted_po: extracted.poNumber,

            supplier: extracted.supplierName,

            mismatch_summary: validation.poMessage,

            timestamp: new Date().toISOString()

          }, {

            headers: { 'Authorization': `Bearer ${token}` }

          });

        } catch (e) {

          console.warn('Could not post internal notification:', e.message);

        }

      }

    } catch (err) {

      console.error('Tax Invoice Extraction Error:', err);

      const msg = err.response?.data?.statusMsg || err.response?.data?.detail || err.message || 'Failed to extract Tax Invoice details.';

      setInvoiceExtractionError(msg);

      setInvoiceValidation({

        poStatus: 'Failed',

        poMessage: 'Extraction failed: ' + msg,

        supplierStatus: 'Pending',

        supplierMessage: 'Pending extraction',

        hsnStatus: 'Pending',

        materialStatus: 'Pending',

        qtyStatus: 'Pending',

        uomStatus: 'Pending',

        invoiceValueStatus: 'Pending',

        invoiceValueMessage: 'Pending extraction',

        materialComparisons: [],

        isFailed: true,

        hasCriticalMismatch: true

      });

    } finally {

      setInvoiceExtracting(false);

    }

  };



  const handleFileChange = (field, e) => {

    if (e.target.files && e.target.files.length > 0) {

      if (field === 'othersAttached') {

        setFormData(prev => ({ ...prev, [field]: Array.from(e.target.files) }));

      } else {

        const file = e.target.files[0];

        setFormData(prev => ({ ...prev, [field]: file }));

        if (field === 'taxInvoiceAttached' && file) {

          handleTaxInvoiceUpload(file);

        }

      }

    }

  };



  const renderMultiDocRow = (label, desc, field, required = false) => {

    const files = formData[field] || [];

    return (

      <div className="doc" key={field}>

        <div>

          <div className="nm">{label} {required && <span style={{ color: 'var(--red)' }}>*</span>}</div>

          <div className="meta">

            {files.length > 0 ? (

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' }}>

                {files.map((f, i) => (

                  <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>

                    <span>{f.name} · {(f.size / 1024).toFixed(1)} KB</span>

                    <button type="button" className="btn-asn" onClick={() => { setPreviewTitle(f.name); setPreviewLocalFile(f); }} style={{ padding: '2px 8px', fontSize: '11px' }}>Preview</button>

                  </div>

                ))}

              </div>

            ) : desc}

          </div>

        </div>

        <div className="st">

          <input type="file" id={`file-${field}`} multiple style={{ display: 'none' }} onChange={(e) => handleFileChange(field, e)} />

          {files.length > 0 ? (

            <>

              <span className="pill done">Attached</span>

              <span className="tick on">✓</span>

              <label htmlFor={`file-${field}`} className="btn-asn" style={{ padding: '4px 10px', marginLeft: '8px', cursor: 'pointer', marginBottom: 0 }}>Change</label>

            </>

          ) : (

            <>

              <label htmlFor={`file-${field}`} className="btn-asn" style={{ padding: '4px 10px', cursor: 'pointer', marginBottom: 0 }}>Attach</label>

              <span className={`tick ${required ? 'off' : 'opt'}`}>{required ? '!' : '–'}</span>

            </>

          )}

        </div>

      </div>

    );

  };



  const renderDocRow = (label, desc, field, required = false) => {

    const file = formData[field];

    const isTaxInv = field === 'taxInvoiceAttached';



    return (

      <div className="doc" key={field} style={{ flexDirection: 'column', alignItems: 'stretch' }}>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>

          <div>

            <div className="nm">{label} {required && <span style={{ color: 'var(--red)' }}>*</span>}</div>

            <div className="meta">

              {file ? `${file.name} · ${(file.size / 1024).toFixed(1)} KB` : desc}

            </div>

          </div>

          <div className="st">

            <input type="file" id={`file-${field}`} style={{ display: 'none' }} onChange={(e) => handleFileChange(field, e)} />

            {file ? (

              <>

                <button type="button" className="btn-asn" onClick={() => { setPreviewTitle(file.name); setPreviewLocalFile(file); }} style={{ padding: '4px 10px', marginRight: '8px', marginBottom: 0 }}>Preview</button>

                <span className="pill done">Attached</span>

                <span className="tick on">✓</span>

                <label htmlFor={`file-${field}`} className="btn-asn" style={{ padding: '4px 10px', marginLeft: '8px', cursor: 'pointer', marginBottom: 0 }}>Change</label>

              </>

            ) : (

              <>

                <label htmlFor={`file-${field}`} className="btn-asn" style={{ padding: '4px 10px', cursor: 'pointer', marginBottom: 0 }}>Attach</label>

                <span className={`tick ${required ? 'off' : 'opt'}`}>{required ? '!' : '–'}</span>

              </>

            )}

          </div>

        </div>



        {/* Tax Invoice Extraction Indicator & Badges */}

        {isTaxInv && file && !skipOcrValidation && (

          <div style={{ marginTop: '10px', width: '100%' }}>

            {invoiceExtracting && (

              <div style={{ padding: '8px 12px', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '6px', color: '#1d4ed8', fontSize: '11px', display: 'flex', alignItems: 'center', gap: '8px' }}>

                <span className="spinner-border spinner-border-sm" style={{ width: '14px', height: '14px' }}></span>

                <span><strong>Extracting Invoice Details with AI...</strong> Reconciling invoice with PO {poDetails.poNumber}</span>

              </div>

            )}



            {!invoiceExtracting && invoiceExtraction && (

              <div style={{ padding: '8px 12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '6px', fontSize: '11px' }}>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center' }}>

                  <div><span style={{ color: '#64748b' }}>Invoice No:</span> <strong style={{ color: '#1e293b' }}>{invoiceExtraction.invoiceNumber || '—'}</strong></div>

                  <div><span style={{ color: '#64748b' }}>Date:</span> <strong style={{ color: '#1e293b' }}>{invoiceExtraction.invoiceDate || '—'}</strong></div>

                  <div><span style={{ color: '#64748b' }}>Value:</span> <strong style={{ color: '#1e293b' }}>₹ {Number(invoiceExtraction.invoiceValue || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</strong></div>

                  <div><span style={{ color: '#64748b' }}>Invoice PO:</span> <strong style={{ color: invoiceValidation?.poStatus === 'Failed' ? '#ef4444' : '#1e293b' }}>{invoiceExtraction.poNumber || 'Not Mentioned'}</strong></div>

                  <div style={{ marginLeft: 'auto' }}>

                    <span className={`badge ${invoiceValidation?.isFailed ? 'bg-danger' : invoiceValidation?.poStatus === 'Passed' ? 'bg-success' : 'bg-warning text-dark'}`} style={{ fontSize: '10px', padding: '4px 8px' }}>

                      {invoiceValidation?.isFailed ? '● Validation Failed' : '● Validation Passed'}

                    </span>

                  </div>

                </div>

              </div>

            )}



            {!invoiceExtracting && invoiceExtractionError && (

              <div style={{ padding: '8px 12px', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '6px', color: '#b91c1c', fontSize: '11px', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

                <span><i className="fas fa-exclamation-circle me-1"></i> {invoiceExtractionError}</span>

                <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => handleTaxInvoiceUpload(file)} style={{ fontSize: '10px', padding: '2px 8px' }}>

                  Retry OCR

                </button>

              </div>

            )}

          </div>

        )}

      </div>

    );

  };



  const handleSubmit = async (e) => {

    e.preventDefault();

    if (!formData.taxInvoiceAttached) {

      setError(isImport

        ? "Commercial invoice is mandatory. Please attach the Commercial Invoice PDF before submitting."

        : "Tax invoice is mandatory. Please attach the Tax Invoice PDF before submitting.");

      return;

    }

    if (!skipOcrValidation && invoiceExtracting) {

      setError("Tax invoice extraction is still in progress. Please wait for extraction to finish.");

      return;

    }

    if (!skipOcrValidation && invoiceValidation && invoiceValidation.isFailed) {

      setError(`Cannot submit ASN: Tax Invoice validation failed against PO ${poDetails.poNumber}. Please review and resolve the mismatches.`);

      setShowMismatchModal(true);

      return;

    }

    setLoading(true);

    setError(null);

    try {

      // Synchronize latest batch numbers from line items into packaging list before submitting

      let effectivePackagingList = packagingList;

      (lines || []).forEach((l, idx) => {

        if (!l) return;

        const bVal = (lineState[idx]?.batch || l.batch || '').trim();

        effectivePackagingList = updatePackagingMaterialsBatch(effectivePackagingList, idx, l.part, bVal);

      });



      const asnData = {

        po_id: poDetails.poNumber,

        db_po_id: poId,

        shipment_details: {

          invoice_number: formData.invoiceNumber,

          invoice_date: formData.invoiceDate,

          invoice_value: formData.invoiceValue,

          eway_bill: isImport ? null : formData.ewayBill,

          ewb_valid_to: isImport ? null : formData.ewbValidTo,

          vehicle_number: formData.vehicleNumber,

          transporter_code: formData.transporterCode,

          lr_number: formData.lrNumber,

          dispatch_date: formData.dispatchDate,

          expected_delivery: formData.expectedDelivery,

          packaging: formData.packaging || packageDetails[0]?.packageType || 'Pallet',

          no_of_packages: topLevelCount > 0 ? topLevelCount : (formData.noOfPackages ? parseInt(formData.noOfPackages, 10) : 1),

          no_of_pallets: palletsCount,

          no_of_cartons: totalCartonsOverall,

          no_of_boxes: totalBoxesOverall,

          packaging_structure_json: (() => {

            const normalized = effectivePackagingList.map(unit => {

              if (unit.type === 'Pallet') {

                const palNet = parseFloat(unit.netWeight) || 20.0;

                const palGross = parseFloat(unit.grossWeight) || 22.0;

                const numCartons = (unit.cartons || []).length || 1;

                const defaultCtnNet = (palNet / numCartons).toFixed(2);

                const defaultCtnGross = (palGross / numCartons).toFixed(2);



                const updatedCartons = (unit.cartons || []).map(c => {

                  const cNet = parseFloat(c.netWeight) || parseFloat(defaultCtnNet);

                  const cGross = parseFloat(c.grossWeight) || parseFloat(defaultCtnGross);

                  const numBoxes = (c.boxes || []).length || 1;

                  const defaultBoxNet = (cNet / numBoxes).toFixed(2);

                  const defaultBoxGross = (cGross / numBoxes).toFixed(2);



                  const updatedBoxes = (c.boxes || []).map(b => ({

                    ...b,

                    netWeight: b.netWeight || defaultBoxNet,

                    grossWeight: b.grossWeight || defaultBoxGross

                  }));



                  return {

                    ...c,

                    netWeight: c.netWeight || defaultCtnNet,

                    grossWeight: c.grossWeight || defaultCtnGross,

                    boxes: updatedBoxes

                  };

                });



                const numDirectBoxes = (unit.boxes || []).length || 1;

                const defaultDirectBoxNet = (palNet / numDirectBoxes).toFixed(2);

                const defaultDirectBoxGross = (palGross / numDirectBoxes).toFixed(2);

                const updatedBoxes = (unit.boxes || []).map(b => ({

                  ...b,

                  netWeight: b.netWeight || defaultDirectBoxNet,

                  grossWeight: b.grossWeight || defaultDirectBoxGross

                }));



                return {

                  ...unit,

                  cartons: updatedCartons,

                  boxes: updatedBoxes

                };

              } else if (unit.type === 'Carton') {

                const ctnNet = parseFloat(unit.netWeight) || 25.0;

                const ctnGross = parseFloat(unit.grossWeight) || 30.0;

                const numBoxes = (unit.boxes || []).length || 1;

                const defaultBoxNet = (ctnNet / numBoxes).toFixed(2);

                const defaultBoxGross = (ctnGross / numBoxes).toFixed(2);



                const updatedBoxes = (unit.boxes || []).map(b => ({

                  ...b,

                  netWeight: b.netWeight || defaultBoxNet,

                  grossWeight: b.grossWeight || defaultBoxGross

                }));



                return {

                  ...unit,

                  boxes: updatedBoxes

                };

              }

              return unit;

            });

            return JSON.stringify(normalized);

          })(),

          gross_weight: totalGrossWeight > 0 ? String(totalGrossWeight.toFixed(2)) : (formData.grossWeight ? String(formData.grossWeight) : (totalPackagedQty > 0 ? String((totalPackagedQty * 0.1).toFixed(2)) : "22.00")),

          net_weight: totalNetWeight > 0 ? String(totalNetWeight.toFixed(2)) : (formData.netWeight ? String(formData.netWeight) : (totalPackagedQty > 0 ? String((totalPackagedQty * 0.09).toFixed(2)) : "20.00")),

          is_import: isImport,

          mode_of_transport: isImport ? formData.modeOfTransport : null,

          port_of_loading: isImport ? formData.portOfLoading : null,

          port_of_discharge: isImport ? formData.portOfDischarge : null,

          bill_of_lading_number: isImport ? formData.billOfLadingNumber : null,

          shipped_on_board_date: isImport ? formData.shippedOnBoardDate : null,

          vessel_voyage: isImport ? formData.vesselVoyage : null,
          forwarder_code: isImport ? formData.forwarderCode : null

        },

        packages: (() => {

          const flatPackages = [];

          let pkgCounter = 1;



          effectivePackagingList.forEach(unit => {

            if (unit.type === 'Pallet') {

              const palPkgNo = pkgCounter++;

              const palId = `PLT-${unit.number || palPkgNo}`;

              const allPalletMats = [];

              (unit.materials || []).forEach(m => {

                if (m.part && parseFloat(m.qty) > 0) allPalletMats.push(m);

              });

              (unit.cartons || []).forEach(c => {

                (c.materials || []).forEach(m => {

                  if (m.part && parseFloat(m.qty) > 0) allPalletMats.push(m);

                });

                (c.boxes || []).forEach(b => {

                  (b.materials || []).forEach(m => {

                    if (m.part && parseFloat(m.qty) > 0) allPalletMats.push(m);

                  });

                });

              });

              (unit.boxes || []).forEach(b => {

                (b.materials || []).forEach(m => {

                  if (m.part && parseFloat(m.qty) > 0) allPalletMats.push(m);

                });

              });



              const palNet = parseFloat(unit.netWeight) || 20.0;

              const palGross = parseFloat(unit.grossWeight) || 22.0;



              flatPackages.push({

                package_number: palPkgNo,

                pack_id: palId,

                parent_pack_id: '',

                pack_type: 'pallet',

                material_details: allPalletMats.map(m => `${m.part} - ${m.desc || 'Item'} (Qty: ${m.qty})`).join(', ') || `Pallet ${unit.number || 1}`,

                quantity: allPalletMats.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0),

                net_weight: palNet,

                gross_weight: palGross,

                length: parseFloat(unit.length) || 120.0,

                breadth: parseFloat(unit.width) || 100.0,

                height: parseFloat(unit.height) || 50.0,

                contents_json: JSON.stringify(allPalletMats)

              });



              const numCartons = (unit.cartons || []).length || 1;

              const defaultCtnNet = parseFloat((palNet / numCartons).toFixed(2));

              const defaultCtnGross = parseFloat((palGross / numCartons).toFixed(2));



              (unit.cartons || []).forEach(c => {

                const ctnPkgNo = pkgCounter++;

                const ctnId = `CTN-${c.number || ctnPkgNo}`;

                const allCartonMats = [];

                (c.boxes || []).forEach(b => {

                  (b.materials || []).forEach(m => {

                    if (m.part && parseFloat(m.qty) > 0) allCartonMats.push(m);

                  });

                });



                const ctnNet = parseFloat(c.netWeight) || defaultCtnNet;

                const ctnGross = parseFloat(c.grossWeight) || defaultCtnGross;
                const cGross = ctnGross;



                flatPackages.push({

                  package_number: ctnPkgNo,

                  pack_id: ctnId,

                  parent_pack_id: palId,

                  pack_type: 'carton',

                  material_details: allCartonMats.map(m => `${m.part} - ${m.desc || 'Item'} (Qty: ${m.qty})`).join(', ') || `Carton ${c.number || 1}`,

                  quantity: allCartonMats.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0),

                  net_weight: ctnNet,

                  gross_weight: cGross,

                  length: parseFloat(c.length) || 60.0,

                  breadth: parseFloat(c.width) || 40.0,

                  height: parseFloat(c.height) || 30.0,

                  contents_json: JSON.stringify(allCartonMats)

                });



                const numBoxes = (c.boxes || []).length || 1;

                const defaultBoxNet = parseFloat((ctnNet / numBoxes).toFixed(2));

                const defaultBoxGross = parseFloat((ctnGross / numBoxes).toFixed(2));



                (c.boxes || []).forEach(b => {

                  const boxPkgNo = pkgCounter++;

                  const boxId = `BOX-${b.number || boxPkgNo}`;

                  const boxMats = (b.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);



                  const boxNet = parseFloat(b.netWeight) || defaultBoxNet;

                  const boxGross = parseFloat(b.grossWeight) || defaultBoxGross;



                  flatPackages.push({

                    package_number: boxPkgNo,

                    pack_id: boxId,

                    parent_pack_id: ctnId,

                    pack_type: 'box',

                    material_details: boxMats.map(m => `${m.part} - ${m.desc || 'Item'} (Qty: ${m.qty})`).join(', ') || 'Box',

                    quantity: boxMats.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0),

                    net_weight: boxNet,

                    gross_weight: boxGross,

                    length: parseFloat(b.length) || 30.0,

                    breadth: parseFloat(b.width) || 20.0,

                    height: parseFloat(b.height) || 15.0,

                    contents_json: JSON.stringify(boxMats)

                  });

                });

              });



              const numDirectBoxes = (unit.boxes || []).length || 1;

              const defaultDirectBoxNet = parseFloat((palNet / numDirectBoxes).toFixed(2));

              const defaultDirectBoxGross = parseFloat((palGross / numDirectBoxes).toFixed(2));



              (unit.boxes || []).forEach(b => {

                const boxPkgNo = pkgCounter++;

                const boxId = `BOX-${b.number || boxPkgNo}`;

                const boxMats = (b.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);



                const boxNet = parseFloat(b.netWeight) || defaultDirectBoxNet;

                const boxGross = parseFloat(b.grossWeight) || defaultDirectBoxGross;



                flatPackages.push({

                  package_number: boxPkgNo,

                  pack_id: boxId,

                  parent_pack_id: palId,

                  pack_type: 'box',

                  material_details: boxMats.map(m => `${m.part} - ${m.desc || 'Item'} (Qty: ${m.qty})`).join(', ') || 'Box',

                  quantity: boxMats.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0),

                  net_weight: boxNet,

                  gross_weight: boxGross,

                  length: parseFloat(b.length) || 30.0,

                  breadth: parseFloat(b.width) || 20.0,

                  height: parseFloat(b.height) || 15.0,

                  contents_json: JSON.stringify(boxMats)

                });

              });

            } else if (unit.type === 'Carton') {

              const cartonPkgNo = pkgCounter++;

              const ctnId = `CTN-${unit.number || cartonPkgNo}`;

              const allCartonMats = [];

              (unit.materials || []).forEach(m => {

                if (m.part && parseFloat(m.qty) > 0) allCartonMats.push(m);

              });

              (unit.boxes || []).forEach(b => {

                (b.materials || []).forEach(m => {

                  if (m.part && parseFloat(m.qty) > 0) allCartonMats.push(m);

                });

              });



              const ctnNet = parseFloat(unit.netWeight) || 25.0;

              const ctnGross = parseFloat(unit.grossWeight) || 30.0;



              flatPackages.push({

                package_number: cartonPkgNo,

                pack_id: ctnId,

                parent_pack_id: '',

                pack_type: 'carton',

                material_details: allCartonMats.map(m => `${m.part} - ${m.desc || 'Item'} (Qty: ${m.qty})`).join(', ') || `Carton ${unit.number || 1}`,

                quantity: allCartonMats.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0),

                net_weight: ctnNet,

                gross_weight: ctnGross,

                length: parseFloat(unit.length) || 60.0,

                breadth: parseFloat(unit.width) || 40.0,

                height: parseFloat(unit.height) || 30.0,

                contents_json: JSON.stringify(allCartonMats)

              });



              const numBoxes = (unit.boxes || []).length || 1;

              const defaultBoxNet = parseFloat((ctnNet / numBoxes).toFixed(2));

              const defaultBoxGross = parseFloat((ctnGross / numBoxes).toFixed(2));



              (unit.boxes || []).forEach(b => {

                const boxPkgNo = pkgCounter++;

                const boxId = `BOX-${b.number || boxPkgNo}`;

                const boxMats = (b.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);



                const boxNet = parseFloat(b.netWeight) || defaultBoxNet;

                const boxGross = parseFloat(b.grossWeight) || defaultBoxGross;



                flatPackages.push({

                  package_number: boxPkgNo,

                  pack_id: boxId,

                  parent_pack_id: ctnId,

                  pack_type: 'box',

                  material_details: boxMats.map(m => `${m.part} - ${m.desc || 'Item'} (Qty: ${m.qty})`).join(', ') || 'Box',

                  quantity: boxMats.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0),

                  net_weight: boxNet,

                  gross_weight: boxGross,

                  length: parseFloat(b.length) || 30.0,

                  breadth: parseFloat(b.width) || 20.0,

                  height: parseFloat(b.height) || 15.0,

                  contents_json: JSON.stringify(boxMats)

                });

              });

            } else if (unit.type === 'Box') {

              const boxPkgNo = pkgCounter++;

              const boxId = `BOX-${unit.number || boxPkgNo}`;

              const boxMats = (unit.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);



              flatPackages.push({

                package_number: boxPkgNo,

                pack_id: boxId,

                parent_pack_id: '',

                pack_type: 'box',

                material_details: boxMats.map(m => `${m.part} - ${m.desc || 'Item'} (Qty: ${m.qty})`).join(', ') || 'Box',

                quantity: boxMats.reduce((s, m) => s + (parseFloat(m.qty) || 0), 0),

                net_weight: parseFloat(unit.netWeight) || 10.0,

                gross_weight: parseFloat(unit.grossWeight) || 12.0,

                length: parseFloat(unit.length) || 30.0,

                breadth: parseFloat(unit.width) || 20.0,

                height: parseFloat(unit.height) || 15.0,

                contents_json: JSON.stringify(boxMats)

              });

            }

          });

          return flatPackages;

        })(),

        items: []

      };



      // Check tolerances aggregated per PO line item (supporting multi-batch split rows)

      const poLinesChecked = new Set();

      for (let i = 0; i < lines.length; i++) {

        const l = lines[i];

        if (!l || isClosed(l) || poLinesChecked.has(l.uid)) continue;

        poLinesChecked.add(l.uid);



        const totalShippedForPoLine = lines.reduce((s, rowItem, idx) => {

          if (!rowItem || rowItem.uid !== l.uid) return s;

          return s + (parseFloat(lineState[idx]?.qty) || 0);

        }, 0);



        if (totalShippedForPoLine <= 0) continue;

        const maxQ = getMaxQty(l);

        const minQ = getMinQty(l);

        const a = avail(l);



        if (!l.unlimitedOverdelivery && totalShippedForPoLine > maxQ) {

          setError(`Line ${l.no} (${l.part}): Total shipping ${totalShippedForPoLine} ${l.uom} exceeds maximum allowed ${maxQ} ${l.uom} based on ${getOverTol(l)}% overdelivery tolerance.`);

          setLoading(false);

          return;

        }



        if (a - totalShippedForPoLine <= 0 && totalShippedForPoLine < minQ) {

          setError(`Line ${l.no} (${l.part}): Total shipping ${totalShippedForPoLine} ${l.uom} is less than minimum allowed ${minQ} ${l.uom} based on ${getUnderTol(l)}% underdelivery tolerance.`);

          setLoading(false);

          return;

        }

      }



      // Check distinct batches in the same box

      const batchViolationsOnSubmit = checkDistinctBatchesInSameBox(packagingList);

      if (batchViolationsOnSubmit.length > 0) {

        setError(batchViolationsOnSubmit[0]);

        setLoading(false);

        return;

      }



      // Check packaging quantity matches per material (aggregated across split lines)

      const allPackedOnSubmit = getAllPackedMaterials(packagingList);

      const uniquePartsOnSubmit = Array.from(new Set(lines.map(l => l?.part).filter(Boolean)));

      for (const part of uniquePartsOnSubmit) {

        const totalShipQtyForPart = lines.reduce((s, l, idx) => {

          if (!l || isClosed(l) || l.part !== part) return s;

          return s + (parseFloat(lineState[idx]?.qty) || 0);

        }, 0);

        if (totalShipQtyForPart <= 0) continue;

        const packedQty = allPackedOnSubmit

          .filter(m => m.part === part)

          .reduce((sum, m) => sum + (parseFloat(m.qty) || 0), 0);

        if (packedQty > totalShipQtyForPart) {

          setError(`Material ${part}: Packed ${packedQty}, but total Ship Now quantity is only ${totalShipQtyForPart}. Please adjust packaging before submitting.`);

          setLoading(false);

          return;

        }

        if (packedQty < totalShipQtyForPart) {

          setError(`Material ${part}: Only ${packedQty} of ${totalShipQtyForPart} packed (${totalShipQtyForPart - packedQty} remaining). Please pack all materials before submitting.`);

          setLoading(false);

          return;

        }

      }



      lines.forEach((l, i) => {

        if (!l) return;

        const q = parseFloat(lineState[i]?.qty) || 0;

        if (q > 0 || l.no === 'N/A' || l.isUnmapped) {

          asnData.items.push({

            line_number: (l.no === 'N/A' || l.isUnmapped) ? 0 : l.no,

            part_number: l.part,

            description: l.desc,

            uom: l.uom,

            quantity_shipped: q,

            batch_heat_number: l.needsHeat ? lineState[i].batch : null,

            plant: l.plant || poDetails.plantDock || null,

            storage_location: l.sloc || null

          });

        }

      });



      const submitData = new FormData();

      submitData.append('asnData', JSON.stringify(asnData));



      if (formData.taxInvoiceAttached) {

        submitData.append('taxInvoiceAttached', formData.taxInvoiceAttached);

        if (isImport) submitData.append('commercialInvoice', formData.taxInvoiceAttached);

      }

      if (formData.ewayBillAttached && !isImport) submitData.append('ewayBillAttached', formData.ewayBillAttached);

      if (formData.packingListAttached) submitData.append('packingListAttached', formData.packingListAttached);

      if (formData.pdirAttached) submitData.append('pdirAttached', formData.pdirAttached);

      if (formData.deviationAttached) submitData.append('deviationAttached', formData.deviationAttached);

      if (formData.billOfLadingAttached) {

        submitData.append('billOfLading', formData.billOfLadingAttached);

        submitData.append('billOfLadingAttached', formData.billOfLadingAttached);

      }

      if (formData.certOfOriginAttached) {

        submitData.append('certOfOrigin', formData.certOfOriginAttached);

        submitData.append('certOfOriginAttached', formData.certOfOriginAttached);

      }

      if (formData.insuranceCertAttached) {

        submitData.append('insuranceCert', formData.insuranceCertAttached);

        submitData.append('insuranceCertAttached', formData.insuranceCertAttached);

      }



      formData.othersAttached.forEach((file) => {

        submitData.append('othersAttached', file);

      });



      if (formData.testCertAttached) {

        const firstHeatLine = asnData.items.find(item => item.batch_heat_number);

        if (firstHeatLine) {

          submitData.append(`testCertAttached_${firstHeatLine.line_number}`, formData.testCertAttached);

        }

      }



      const token = localStorage.getItem('auth_token');

      // The Spring Boot backend expects X-User-Id to be an integer

      const userDataStr = localStorage.getItem('user_data');

      let userId = 1;

      if (userDataStr) {

        try {

          const userData = JSON.parse(userDataStr);

          userId = userData.id || userData.userId || 1;

        } catch (e) { }

      }



      // ALWAYS CREATE THE ASN FIRST

      const res = await axios.post('/api/vendor/asns', submitData, {

        headers: {

          'Authorization': `Bearer ${token}`,

          'X-User-Id': userId,

          'Content-Type': 'multipart/form-data'

        }

      });

      const rawAsnNum = res.data?.data?.asn_number || res.data?.data?.asnNumber || res.data?.asn_number || res.data?.asnNumber || res.data?.data?.id || res.data?.id;

      const newAsnNumber = rawAsnNum ? formatAsnNumber(rawAsnNum) : "ASN-PENDING";



      if ((autoMapData && autoMapData.requiresVerification) || res.data?.data?.isTemp === true) {

        // Now trigger the workflow, passing the ASN ID so it can be updated later

        const asnId = res.data?.data?.asnId || res.data?.data?.id || res.data?.id;

        if (asnId) {

          asnData.asn_id = asnId;

          const wfSubmitData = new FormData();

          wfSubmitData.append('asnData', JSON.stringify(asnData));



          await axios.post('/api/vendor/asns/trigger-mapping-workflow', wfSubmitData, {

            headers: {

              'Authorization': `Bearer ${token}`,

              'X-User-Id': userId,

              'Content-Type': 'multipart/form-data'

            }

          });

        }



        onSuccess("Asn Submitted - Asn is on Hold. Pending Material Mapping Verification.");

        return;

      }



      // Construct ASN data for PDF matching AsnDetail expected format

      const asnForPdf = {

        asn_number: newAsnNumber,

        po_reference: poDetails.poNumber,

        po_date: poDetails.poDate,

        despatch_date: formData.dispatchDate,

        expected_delivery: formData.expectedDelivery,

        despatch_address: 'Ambuja Cements, Survey No 47, Surat-Magdalla Road, Surat, Gujarat 395007', // Mock for now

        deliver_address: 'Plot 47, Peenya Industrial Area, Bangalore 560058',

        vendor_delivery_note: formData.deliveryNote || "",

        transport_mode: 'Road',

        carrier: formData.transporterCode,

        lr_number: formData.lrNumber,

        vehicle_no: formData.vehicleNumber,

        invoice_date: formData.invoiceDate,

        invoice_number: formData.invoiceNumber,

        invoice_value: formData.invoiceValue,

        eway_bill: formData.ewayBill,

        packages_count: formData.noOfPackages || 0,

        gross_weight: formData.grossWeight || "0",

        net_weight: formData.netWeight || "0",

        lines: asnData.items.map(item => ({

          lineNo: item.line_number,

          material_number: item.part_number,

          despatchQty: item.quantity_shipped,

          uom: 'EA', // Fallback, could map from allPoLines if needed

          batchNo: item.batch_heat_number,

          description: allPoLines.find(p => p.no === item.line_number && p.part === item.part_number)?.desc || 'Item',

          hsn: allPoLines.find(p => p.no === item.line_number && p.part === item.part_number)?.hsn_code || 'N/A'

        }))

      };



      try {

        // Aggregate lines by po_line_no to prevent "appears twice" 422 error in PLMS

        const aggregatedLines = [];

        asnData.items.forEach(item => {

          const poLineStr = String(item.line_number);

          const existing = aggregatedLines.find(l => l.po_line_no === poLineStr);

          if (existing) {

            existing.qty += (parseFloat(item.quantity_shipped) || 1);

          } else {

            aggregatedLines.push({

              po_line_no: poLineStr,

              material_code: String(item.part_number),

              descr: allPoLines.find(p => p.no === item.line_number && p.part === item.part_number)?.desc || 'Item',

              qty: parseFloat(item.quantity_shipped) || 1,

              uom: 'EA',

              batch: item.batch_heat_number || null,

              serial: null

            });

          }

        });



        const plmsBoxes = [];

        let plmsBoxIdx = 1;

        packagingList.forEach(unit => {

          if (unit.type === 'Carton') {

            if (unit.materials && unit.materials.length > 0) {

              const ctnMats = (unit.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);

              plmsBoxes.push({

                box_no: plmsBoxIdx++,

                gross_weight: unit.grossWeight ? String(unit.grossWeight) : "0",

                net_weight: unit.netWeight ? String(unit.netWeight) : "0",

                dimensions: (unit.length || unit.height || unit.width) ? `${unit.length || 0}x${unit.width || 0}x${unit.height || 0} cm` : "N/A",

                lines: ctnMats.map(m => {

                  const lineObj = lines.find(l => l && l.part === m.part);

                  return { po_line_no: String(lineObj?.no || 1), qty: parseFloat(m.qty) || 0 };

                })

              });

            }

            (unit.boxes || []).forEach(bx => {

              const bxMats = (bx.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);

              plmsBoxes.push({

                box_no: plmsBoxIdx++,

                gross_weight: bx.grossWeight ? String(bx.grossWeight) : "0",

                net_weight: bx.netWeight ? String(bx.netWeight) : "0",

                dimensions: (bx.length || bx.height || bx.width) ? `${bx.length || 0}x${bx.width || 0}x${bx.height || 0} cm` : "N/A",

                lines: bxMats.map(m => {

                  const lineObj = lines.find(l => l && l.part === m.part);

                  return { po_line_no: String(lineObj?.no || 1), qty: parseFloat(m.qty) || 0 };

                })

              });

            });

          } else if (unit.type === 'Pallet') {

            if (unit.materials && unit.materials.length > 0) {

              const palMats = (unit.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);

              plmsBoxes.push({

                box_no: plmsBoxIdx++,

                gross_weight: unit.grossWeight ? String(unit.grossWeight) : "0",

                net_weight: unit.netWeight ? String(unit.netWeight) : "0",

                dimensions: (unit.length || unit.height || unit.width) ? `${unit.length || 0}x${unit.width || 0}x${unit.height || 0} cm` : "N/A",

                lines: palMats.map(m => {

                  const lineObj = lines.find(l => l && l.part === m.part);

                  return { po_line_no: String(lineObj?.no || 1), qty: parseFloat(m.qty) || 0 };

                })

              });

            }

            (unit.boxes || []).forEach(bx => {

              const bxMats = (bx.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);

              plmsBoxes.push({

                box_no: plmsBoxIdx++,

                gross_weight: bx.grossWeight ? String(bx.grossWeight) : "0",

                net_weight: bx.netWeight ? String(bx.netWeight) : "0",

                dimensions: (bx.length || bx.height || bx.width) ? `${bx.length || 0}x${bx.width || 0}x${bx.height || 0} cm` : "N/A",

                lines: bxMats.map(m => {

                  const lineObj = lines.find(l => l && l.part === m.part);

                  return { po_line_no: String(lineObj?.no || 1), qty: parseFloat(m.qty) || 0 };

                })

              });

            });

            (unit.cartons || []).forEach(c => {

              (c.boxes || []).forEach(bx => {

                const bxMats = (bx.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);

                plmsBoxes.push({

                  box_no: plmsBoxIdx++,

                  gross_weight: bx.grossWeight ? String(bx.grossWeight) : "0",

                  net_weight: bx.netWeight ? String(bx.netWeight) : "0",

                  dimensions: (bx.length || bx.height || bx.width) ? `${bx.length || 0}x${bx.width || 0}x${bx.height || 0} cm` : "N/A",

                  lines: bxMats.map(m => {

                    const lineObj = lines.find(l => l && l.part === m.part);

                    return { po_line_no: String(lineObj?.no || 1), qty: parseFloat(m.qty) || 0 };

                  })

                });

              });

            });

          } else if (unit.type === 'Box') {

            const bxMats = (unit.materials || []).filter(m => m.part && parseFloat(m.qty) > 0);

            plmsBoxes.push({

              box_no: plmsBoxIdx++,

              gross_weight: unit.grossWeight ? String(unit.grossWeight) : "0",

              net_weight: unit.netWeight ? String(unit.netWeight) : "0",

              dimensions: (unit.length || unit.height || unit.width) ? `${unit.length || 0}x${unit.width || 0}x${unit.height || 0} cm` : "N/A",

              lines: bxMats.map(m => {

                const lineObj = lines.find(l => l && l.part === m.part);

                return { po_line_no: String(lineObj?.no || 1), qty: parseFloat(m.qty) || 0 };

              })

            });

          }

        });

        if (plmsBoxes.length === 0) {

          plmsBoxes.push({

            box_no: 1,

            gross_weight: String(totalGrossWeight || "0"),

            net_weight: String(totalNetWeight || "0"),

            dimensions: "N/A",

            lines: aggregatedLines.map(l => ({ po_line_no: l.po_line_no, qty: l.qty }))

          });

        }



        const totalGross = packageDetails.reduce((a, b) => a + (parseFloat(b.grossWeight) || 0), 0);

        const totalNet = packageDetails.reduce((a, b) => a + (parseFloat(b.netWeight) || 0), 0);



        // Sync ASN with PLMS backend for Label Designer

        const plmsAsnData = {

          asn_no: newAsnNumber,

          invoice_no: formData.invoiceNumber || null,

          invoice_date: formData.invoiceDate ? String(formData.invoiceDate) : null,

          po_number: poDetails.poNumber || null,

          supplier: 'Vendor',

          consignee: 'Aequm India Private Limited',

          gross_weight: String(totalGross),

          net_weight: String(totalNet),

          lines: aggregatedLines,

          boxes: plmsBoxes

        };



        const hasFilledPackaging = packageDetails.some(p => p.netWeight || p.grossWeight || (p.materialDetails && p.materialDetails.length > 0));

        const shouldShowLabels = !autoMapData || hasFilledPackaging;



        if (shouldShowLabels) {

          // Relative, not a hardcoded host: this ran in every vendor's own browser against their

          // own machine's localhost before, which has no PLMS service -- nginx proxies /plms/

          // (static) and /plms/api/ (FastAPI) on whichever host actually served this page, same

          // pattern AdminLabelDesigner.jsx already uses for its own PLMS iframe.

          await fetch('/plms/api/asn', {

            method: 'POST',

            headers: { 'Content-Type': 'application/json' },

            body: JSON.stringify(plmsAsnData)

          }).catch(err => console.error("Failed to sync ASN with PLMS", err));



          const plmsUrl = `/plms/?print_asn=${encodeURIComponent(newAsnNumber)}&design_name=ASN`;

          setPreviewTitle(`Labels - ${newAsnNumber}`);

          setPreviewFile(plmsUrl);

          setIsGeneratedAsn(true);

        }



        setSuccessMsg(res.data?.statusMsg || 'ASN created successfully');

      } catch (pdfErr) {

        console.error("Print generation error:", pdfErr);

        onSuccess(res.data?.statusMsg || 'ASN created successfully');

      }



    } catch (err) {

      console.error("ASN SUBMIT ERROR:", err);

      setError(`Failed to submit ASN. Please try again. Error: ${err.message || JSON.stringify(err)}`);

    } finally {

      setLoading(false);

    }

  };



  // Totals

  let tLines = 0, tQty = 0, blocked = [];

  const poLinesCheckedInTotals = new Set();



  lines.forEach((l, i) => {

    if (!l) return;

    const q = parseFloat(lineState[i]?.qty) || 0;

    if (q <= 0 || isClosed(l)) return;

    tLines++;

    tQty += q;

    if (l.needsHeat && !lineState[i]?.batch?.trim()) blocked.push(`line ${l.no} has no heat number`);



    if (!poLinesCheckedInTotals.has(l.uid)) {

      poLinesCheckedInTotals.add(l.uid);

      const totalShippedForPoLine = lines.reduce((s, rowItem, idx) => {

        if (!rowItem || rowItem.uid !== l.uid) return s;

        return s + (parseFloat(lineState[idx]?.qty) || 0);

      }, 0);

      const a = avail(l), tol = tolQty(l);

      if (totalShippedForPoLine > a + tol) blocked.push(`line ${l.no} exceeds balance (${totalShippedForPoLine} > ${a + tol})`);

    }

  });



  const invNum = (formData.invoiceNumber || formData.deliveryNoteNo || '').trim();

  if (!invNum) {

    blocked.push('Challan / Invoice number is required');

  } else if (duplicateInvoiceError) {

    blocked.push(duplicateInvoiceError);

  }

  if (!isImport) {

    if (!formData.vehicleNumber || !formData.vehicleNumber.trim()) {

      blocked.push('Vehicle number is required');

    }

    if (!formData.taxInvoiceAttached) {

      blocked.push('Tax invoice is required');

    } else if (!skipOcrValidation) {

      if (invoiceExtracting) {

        blocked.push('Tax invoice extraction in progress');

      } else if (invoiceExtractionError) {

        blocked.push(`Tax invoice extraction failed (${invoiceExtractionError})`);

      } else if (invoiceValidation && invoiceValidation.isFailed) {

        if (invoiceValidation.poStatus === 'Failed') {

          blocked.push(`PO Number Mismatch: Invoice PO ${invoiceExtraction?.poNumber || 'Unknown'} does not match ${poDetails.poNumber}`);

        } else if (invoiceValidation.hsnStatus === 'Failed') {

          blocked.push('HSN/SAC code mismatch in Tax Invoice');

        } else if (invoiceValidation.materialStatus === 'Failed') {

          blocked.push('Material mismatch in Tax Invoice');

        } else if (invoiceValidation.qtyStatus === 'Failed') {

          blocked.push('Quantity mismatch in Tax Invoice');

        } else {

          blocked.push('Tax Invoice validation failed');

        }

      }

    }

  } else {

    if (!formData.taxInvoiceAttached) {

      blocked.push('Commercial invoice is required');

    }

  }



  // Validate packed quantity batch-wise for each PO order line

  const allPackedMaterials = getAllPackedMaterials(packagingList);



  lines.forEach((l, idx) => {

    if (!l || isClosed(l)) return;

    const shipQty = parseFloat(lineState[idx]?.qty) || 0;

    if (shipQty <= 0) return;



    const batchVal = (lineState[idx]?.batch || l.batch || '').trim();

    const batchLabel = batchVal ? `Batch ${batchVal}` : `Line ${idx + 1}`;



    const packedQty = allPackedMaterials

      .filter(m => {

        if (m.lineIndex !== undefined && m.lineIndex !== null) {

          return m.lineIndex === idx;

        }

        return m.part === l.part && ((m.batch || '').trim() === batchVal || (!m.batch && !batchVal));

      })

      .reduce((sum, m) => sum + (Number(m.qty) || 0), 0);



    if (packedQty > shipQty) {

      blocked.push(

        `${batchLabel} for material ${l.part}: Packed ${packedQty}, but Ship Now quantity is only ${shipQty}`

      );

    }



    if (packedQty < shipQty) {

      blocked.push(

        `${batchLabel} for material ${l.part} requires ${shipQty} ${l.uom || 'EA'}, but only ${packedQty} has been packed (${shipQty - packedQty} still needs packing)`

      );

    }

  });



  // Check if any box contains multiple batches for the same material

  boxBatchViolations.forEach(violation => {

    blocked.push(violation);

  });



  // Package validation: compare Ship Now quantities vs Package Details quantities

  if (totalShipNowQty > 0 && totalPackagedQty !== totalShipNowQty) {

    blocked.push(`Package quantity mismatch: Total Ship Now (${fmt(totalShipNowQty)}) does not match Total Packaged (${fmt(totalPackagedQty)})`);

  }



  const tHu = tLines ? Math.max(1, Math.ceil(tQty / 500)) : 0;

  const openLines = allPoLines.filter(l => !isClosed(l)).length;

  const canSubmit = tLines > 0 && blocked.length === 0;

  const selectedUids = lines.map(l => l?.uid).filter(Boolean);

  const isEwayBillRequired = poDetails.ewaybillRequired;



  const renderMaterialsTable = (materials, rootId, cartonId, boxId) => {

    return (

      <div className="pkg-box-body" style={{ padding: '14px 18px' }}>

        <table className="pkg-materials-table">

          <thead>

            <tr>

              <th style={{ width: '40px', textAlign: 'center' }}>#</th>

              <th style={{ width: '260px' }}>Material (Select from PO items)</th>

              <th style={{ width: '130px' }}>Batch Number</th>

              <th>Description</th>

              <th style={{ width: '90px' }}>Quantity</th>

              <th style={{ width: '60px' }}>Unit</th>

              <th style={{ width: '50px', textAlign: 'center' }}>Actions</th>

            </tr>

          </thead>

          <tbody>

            {(materials || []).map((mat, matIdx) => {

              const selectedValue = mat.lineKey || (mat.lineIndex !== undefined ? `${mat.part}__line_${mat.lineIndex}` : mat.part) || '';

              return (

                <tr key={mat.id || matIdx}>

                  <td style={{ textAlign: 'center', color: '#64748b', fontWeight: 600 }}>{matIdx + 1}</td>

                  <td style={{ position: 'relative' }}>

                    <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>

                      <select

                        className="pkg-mat-cell-select"

                        value={selectedValue}

                        onChange={e => handleMaterialSelect(rootId, cartonId, boxId, mat.id, e.target.value)}

                        style={{ paddingRight: '24px' }}

                      >

                        <option value="">— Select Material & Batch —</option>

                        {getAvailablePoOptions(selectedValue, mat.id).map(opt => (

                          <option key={opt.lineKey} value={opt.lineKey} disabled={opt.disabled}>

                            {opt.label}

                          </option>

                        ))}

                      </select>

                      <i className="fas fa-search" style={{ position: 'absolute', right: '8px', color: '#94a3b8', fontSize: '11px', pointerEvents: 'none' }}></i>

                    </div>

                  </td>

                  <td>

                    {mat.batch ? (

                      <span className="badge bg-light text-dark border px-2 py-1 font-monospace" style={{ fontSize: '11px', fontWeight: 600, letterSpacing: '0.02em' }}>

                        {mat.batch}

                      </span>

                    ) : (

                      <span style={{ color: '#94a3b8', fontSize: '11px' }}>—</span>

                    )}

                  </td>

                  <td style={{ color: mat.desc ? '#1e293b' : '#94a3b8', fontSize: '11.5px', fontWeight: 500 }}>

                    {mat.desc || '—'}

                  </td>

                  <td>

                    <input

                      type="number"

                      step="any"

                      min="0"

                      className="pkg-mat-cell-input mono"

                      style={{ fontWeight: 700, textAlign: 'right' }}

                      placeholder="e.g. 5"

                      value={mat.qty !== undefined ? mat.qty : ''}

                      onChange={e => handleMaterialFieldChange(rootId, cartonId, boxId, mat.id, 'qty', e.target.value)}

                    />

                  </td>

                  <td style={{ color: '#475569', fontWeight: 600, fontSize: '11px' }}>

                    {mat.uom || 'EA'}

                  </td>

                  <td style={{ textAlign: 'center' }}>

                    <button

                      type="button"

                      className="btn-mat-row-del"

                      title="Delete material"

                      onClick={() => handleDeleteMaterialRow(rootId, cartonId, boxId, mat.id)}

                    >

                      <i className="fas fa-trash-alt"></i>

                    </button>

                  </td>

                </tr>

              );

            })}

          </tbody>

        </table>

        <div style={{ padding: '8px 4px 4px 4px' }}>

          <button

            type="button"

            className="btn-pkg-action"

            style={{ fontSize: '11.5px', padding: '4px 10px' }}

            onClick={() => handleAddMaterialRow(boxId, cartonId, rootId)}

          >

            <i className="fas fa-plus"></i> Add Material

          </button>

        </div>

      </div>

    );

  };



  return (

    <div className="asn-wizard-wrapper">

      <div className="wrap">

        <PageHeader

          title="Create advance shipment notice"

          subtitle={<>Dispatching against <strong>{poDetails.poNumber}</strong> · Shipment 4 of an open order</>}

          actions={(

            <>

              <button className="btn-asn" onClick={handleFillRemaining}>Fill remaining balance</button>

              <button className="btn-asn" onClick={() => setDrawerOpen(true)}>ASN history {asnHistory.length > 0 && <span className="count">{asnHistory.length}</span>}</button>

              {onBack && <button className="btn-asn" onClick={onBack}>Cancel</button>}

            </>

          )}

        />



        {error && (

          <div className="note" style={{ background: 'var(--red-soft)', borderColor: 'var(--red)', color: 'var(--red)' }}>

            <div><b>Error:</b> {error}</div>

          </div>

        )}



        {successMsg && (

          <div className="note" style={{ background: '#d4edda', borderColor: '#c3e6cb', color: '#155724' }}>

            <div><b>Success:</b> {successMsg}</div>

          </div>

        )}



        <div className="po-strip">

          <div className="po-cell"><div className="k">PO number</div><div className="v num">{poDetails.poNumber}</div></div>

          <div className="po-cell"><div className="k">PO date</div><div className="v">{poDetails.poDate}</div></div>

          <div className="po-cell"><div className="k">Valid to</div><div className="v">{poDetails.validTo}</div></div>

          <div className="po-cell"><div className="k">Lines</div><div className="v">{openLines} open · {allPoLines.length - openLines} closed</div></div>

          <div className="po-cell"><div className="k">PO status</div><div className="v"><span className="dot" style={{ background: openLines === 0 ? 'var(--green)' : 'var(--red)' }}></span>{openLines === 0 ? 'Fully received' : 'Partially shipped'}</div></div>

        </div>



        <div className="note" style={{ marginTop: '14px' }}>

          <div>

            <b>This PO stays open.</b> One line is fully received and closed, and ASN-2026-00463 is still in transit.

            The order closes only when every line is closed and no ASN is in a live status.

          </div>

        </div>



        {/* International / Domestic Mode Banner */}

        <div

          ref={shipmentSectionRef}

          className="d-flex align-items-center justify-content-between p-2 px-3 mb-3 rounded"

          style={{ background: isImport ? '#eef2ff' : '#f8fafc', border: isImport ? '1.5px solid #6366f1' : '1px solid #e2e8f0' }}

        >

          <div className="d-flex align-items-center gap-2">

            <i className={`fas ${isImport ? 'fa-ship text-primary' : 'fa-truck text-muted'} fs-5`}></i>

            <div>

              <span className="fw-bold text-dark fs-14">

                {isImport ? 'International Shipment (Import Mode)' : 'Domestic Shipment (Normal Mode)'}

              </span>

              <div className="text-muted fs-12">

                {isImport

                  ? 'Transport box and International documents (Commercial Invoice, Packing List, B/L) are active.'

                  : 'Standard domestic shipment with Tax invoice and E-Way bill.'}

              </div>

            </div>

          </div>

          <div className="form-check form-switch m-0 d-flex align-items-center gap-2">

            <input

              className="form-check-input cursor-pointer"

              type="checkbox"

              role="switch"

              id="importToggleSwitch"

              style={{ width: '42px', height: '22px' }}

              checked={isImport}

              disabled={isPoImport}

              onChange={e => setIsImport(e.target.checked)}

            />

            <label className="form-check-label fw-bold cursor-pointer text-dark fs-12" htmlFor="importToggleSwitch">

              {isImport ? (isPoImport ? 'Import Active (Locked for Foreign PO)' : 'Import Active') : 'Switch to Import'}

            </label>

          </div>

        </div>



        <div className="asn-card">

          <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

            <h2>Shipment</h2>

            <div>

              <input

                type="file"

                accept="application/pdf"

                ref={fileInputRef}

                onChange={handleExtractEwayBill}

                style={{ display: 'none' }}

              />

              <button

                type="button"

                className="btn btn-sm btn-light border text-muted fw-bold d-flex align-items-center gap-1 animate-hover"

                onClick={() => fileInputRef.current && fileInputRef.current.click()}

                disabled={extracting}

                style={{ borderRadius: '6px', fontSize: '12px', padding: '4px 10px' }}

              >

                {extracting ? <i className="fas fa-spinner fa-spin"></i> : <i className="fas fa-magic"></i>}

                {extracting ? 'Extracting...' : 'Auto-fill from E-way Bill'}

              </button>

            </div>

          </div>

          <div className="asn-card-bd">

            <div className="grid">

              <div className="f">

                <label>Invoice number <span className="req">*</span></label>

                <div style={{ position: 'relative' }}>

                  <input

                    ref={invoiceInputRef}

                    autoFocus

                    className="mono"

                    placeholder="e.g. INV-001"

                    value={formData.invoiceNumber}

                    style={{

                      borderColor: duplicateInvoiceError ? '#dc2626' : undefined,

                      paddingRight: checkingInvoiceDuplicate ? '30px' : undefined

                    }}

                    onChange={e => handleInputChange('invoiceNumber', e.target.value)}

                  />

                  {checkingInvoiceDuplicate && (

                    <i

                      className="fas fa-spinner fa-spin text-muted"

                      style={{ position: 'absolute', right: '10px', top: '10px', fontSize: '12px' }}

                    ></i>

                  )}

                </div>

                {duplicateInvoiceError && (

                  <div style={{ color: '#dc2626', fontSize: '11px', marginTop: '4px', fontWeight: 500 }}>

                    <i className="fas fa-exclamation-circle me-1"></i>

                    {duplicateInvoiceError}

                  </div>

                )}

              </div>

              <div className="f"><label>Invoice date <span className="req">*</span></label><input type="date" value={formData.invoiceDate} onChange={e => handleInputChange('invoiceDate', e.target.value)} /></div>

              <div className="f">

                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

                  <span>Invoice value</span>

                  <span style={{ fontSize: '10px', color: '#0d9488', fontWeight: 600, background: '#f0fdfa', padding: '1px 6px', borderRadius: '4px', border: '1px solid #ccfbf1' }}>

                    <i className="fas fa-lock me-1"></i>Auto (After Tax)

                  </span>

                </label>

                <input

                  type="text"

                  readOnly

                  placeholder="₹ 0.00 (Auto-calculated from lines)"

                  value={formData.invoiceValue ? `₹ ${Number(formData.invoiceValue).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ''}

                  style={{ backgroundColor: '#f8fafc', color: '#0f766e', fontWeight: 700, cursor: 'not-allowed', borderColor: '#cbd5e1' }}

                  title="Invoice Value is automatically calculated from the order lines (Total After Tax) and cannot be edited manually."

                />

              </div>

              {!isImport && isEwayBillRequired && (

                <>

                  <div className="f"><label>E-way bill <span className="req">*</span></label><input className="mono" placeholder="e.g. 121456789012" value={formData.ewayBill} onChange={e => handleInputChange('ewayBill', e.target.value)} /></div>

                  <div className="f"><label>EWB valid to</label><input type="date" value={formData.ewbValidTo} onChange={e => handleInputChange('ewbValidTo', e.target.value)} /></div>

                </>

              )}

              {!isImport && (
                <>
                  <div className="f"><label>Vehicle No / Tracking No <span className="req">*</span></label><input className="mono" placeholder="e.g. KA01AB1234" value={formData.vehicleNumber} onChange={e => handleInputChange('vehicleNumber', e.target.value)} /></div>

                  <div className="f"><label>Transporter code</label><input className="mono" placeholder="e.g. TC-001" value={formData.transporterCode} onChange={e => handleInputChange('transporterCode', e.target.value)} /></div>

                  <div className="f"><label>LR / GR number</label><input className="mono" placeholder="e.g. LR123456" value={formData.lrNumber} onChange={e => handleInputChange('lrNumber', e.target.value)} /></div>
                </>
              )}

              <div className="f"><label>Dispatch date <span className="req">*</span></label><input type="date" value={formData.dispatchDate} onChange={e => handleInputChange('dispatchDate', e.target.value)} /></div>

              <div className="f"><label>Expected delivery <span className="req">*</span></label><input type="date" value={formData.expectedDelivery} onChange={e => handleInputChange('expectedDelivery', e.target.value)} /></div>

              <div className="f"><label>Packaging</label>

                <select value={formData.packaging || 'Box'} onChange={e => handlePackagingTypeChange(e.target.value)}>

                  <option value="Box">BOX</option>

                  <option value="Carton + Box">Carton + Box</option>

                  <option value="Pallet + Carton + Box">Pallet + Carton + Box</option>

                  <option value="Pallet + Box">Pallet + Box</option>

                  <option value="Carton">Carton</option>

                  <option value="Pallet">Pallet</option>

                </select>

              </div>

              <div className="f"><label>No. of packages <span className="req">*</span></label><input type="number" min="1" className="mono" placeholder="e.g. 5" value={formData.noOfPackages} onChange={e => handleInputChange('noOfPackages', e.target.value)} /></div>

            </div>

          </div>

        </div>



        {/* 3. Transport Details (International / Import Only) */}

        {isImport && (

          <div className="asn-card">

            <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

              <h2>3. Transport Details</h2>

              <span className="pill" style={{ background: '#eef2ff', color: '#3730a3', border: '1px solid #c7d2fe' }}>

                <i className="fas fa-ship me-1"></i> International Shipment

              </span>

            </div>

            <div className="asn-card-bd">

              <div className="grid">

                <div className="f">

                  <label>Mode of transport</label>

                  <select value={formData.modeOfTransport || 'Sea'} onChange={e => handleInputChange('modeOfTransport', e.target.value)}>

                    <option value="Sea">Sea</option>

                    <option value="Air">Air</option>

                  </select>

                </div>

                <div className="f">

                  <label>Port of loading</label>

                  <input placeholder="e.g. Shenzhen Port" value={formData.portOfLoading} onChange={e => handleInputChange('portOfLoading', e.target.value)} />

                </div>

                <div className="f">

                  <label>Indian port of discharge</label>

                  <select value={formData.portOfDischarge || 'INMAA — Chennai Sea Port'} onChange={e => handleInputChange('portOfDischarge', e.target.value)}>

                    <option value="INMAA — Chennai Sea Port">INMAA — Chennai Sea Port</option>

                    <option value="INMAA4 — Chennai Air Cargo">INMAA4 — Chennai Air Cargo</option>

                    <option value="INNSA — Nhava Sheva (JNPT)">INNSA — Nhava Sheva (JNPT)</option>

                    <option value="INBLR — Kempegowda Intl Airport (Air Cargo)">INBLR — Kempegowda Intl Airport (Air Cargo)</option>

                    <option value="INDEL — Indira Gandhi Intl Cargo (Delhi)">INDEL — Indira Gandhi Intl Cargo (Delhi)</option>

                    <option value="INBOM — Mumbai Air Cargo Complex">INBOM — Mumbai Air Cargo Complex</option>

                    <option value="INMUN — Mundra Sea Port">INMUN — Mundra Sea Port</option>

                    <option value="INKAT — Kattupalli Sea Port">INKAT — Kattupalli Sea Port</option>

                  </select>

                </div>

                <div className="f">

                  <label>Bill of lading number</label>

                  <input className="mono" placeholder="e.g. BL-987654" value={formData.billOfLadingNumber} onChange={e => handleInputChange('billOfLadingNumber', e.target.value)} />

                </div>

                <div className="f">

                  <label>Shipped-on-board date</label>

                  <input type="date" value={formData.shippedOnBoardDate} onChange={e => handleInputChange('shippedOnBoardDate', e.target.value)} />

                </div>

                <div className="f">

                  <label>Vessel and voyage</label>

                  <input placeholder="e.g. EVER GIVEN / V.042W" value={formData.vesselVoyage} onChange={e => handleInputChange('vesselVoyage', e.target.value)} />

                </div>

                <div className="f">

                  <label>Departs</label>

                  <input type="date" value={formData.departureDate} onChange={e => handleInputChange('departureDate', e.target.value)} />

                </div>

                <div className="f">

                  <label>Arrives in India</label>

                  <input type="date" value={formData.expectedDelivery} onChange={e => handleInputChange('expectedDelivery', e.target.value)} />

                </div>

                <div className="f">
                  <label>Forwarder Code</label>
                  <input 
                    placeholder="e.g. 200117 (DHL) / 200118 (FedEx)" 
                    value={formData.forwarderCode || ''} 
                    onChange={e => handleInputChange('forwarderCode', e.target.value)} 
                  />
                  <div className="text-muted" style={{ fontSize: '11px', marginTop: '3px' }}>
                    Forwarding agent assigned on PO (editable)
                  </div>
                </div>

              </div>

            </div>

          </div>

        )}



        <div className="asn-card">

          <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

            <div>

              <h2 style={{ display: 'inline-block', marginRight: '10px' }}>Order lines</h2>

              <span className="pill grey">{openLines} lines available to ship</span>

            </div>

            <div style={{ display: 'flex', gap: '8px' }}>

              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--muted)', cursor: 'pointer', marginRight: '16px' }}>

                <input type="checkbox" checked={showClosed} onChange={e => setShowClosed(e.target.checked)} /> Show closed lines

              </label>

              {!autoMapData && (

                <>

                  <button

                    type="button"

                    className="btn btn-sm btn-light border text-muted fw-bold d-flex align-items-center gap-1 animate-hover"

                    onClick={handleAddAllLines}

                    style={{ borderRadius: '6px', fontSize: '12px', padding: '4px 10px' }}

                  >

                    <i className="fas fa-list"></i> Add All Lines

                  </button>

                  <button

                    type="button"

                    className="btn btn-sm btn-light border text-muted fw-bold d-flex align-items-center gap-1 animate-hover"

                    onClick={handleAddLine}

                    style={{ borderRadius: '6px', fontSize: '12px', padding: '4px 10px' }}

                  >

                    <i className="fas fa-plus"></i> New Line

                  </button>

                  <button

                    type="button"

                    className="btn btn-sm btn-light border text-muted fw-bold d-flex align-items-center gap-1 animate-hover"

                    onClick={handleDeleteLine}

                    style={{ borderRadius: '6px', fontSize: '12px', padding: '4px 10px' }}

                  >

                    <i className="fas fa-times"></i> Delete Line

                  </button>

                </>

              )}

            </div>

          </div>

          <div className="tbl-scroll" style={{ overflowX: 'auto' }}>

            <table className="lines" style={{ width: '100%', minWidth: '100%', tableLayout: 'auto' }}>

              <thead>

                <tr>

                  <th style={{ width: '28px', padding: '8px 4px' }}></th>

                  <th style={{ minWidth: '180px' }}>Item Selection</th>

                  <th style={{ minWidth: '150px' }}>Balance</th>

                  <th className="r" style={{ width: '65px', padding: '8px 4px' }}>Avail</th>

                  <th className="r" style={{ width: '50px', padding: '8px 4px' }}>Min</th>

                  <th className="r" style={{ width: '50px', padding: '8px 4px' }}>Max</th>

                  <th className="r" style={{ width: '100px', padding: '8px 4px' }}>Ship now</th>

                  <th style={{ width: '90px', padding: '8px 4px' }}>Batch</th>

                  <th className="r" style={{ width: '85px', padding: '8px 4px' }} title="Unit Rate / Price">Rate</th>

                  <th className="text-center" style={{ width: '95px', padding: '8px 4px' }} title="GST / CGST / SGST / IGST">Tax</th>

                  <th className="r" style={{ width: '95px', padding: '8px 4px' }} title="Total Amount Before Tax (Taxable Value)">Before Tax</th>

                  <th className="r" style={{ width: '95px', padding: '8px 4px' }} title="Total Amount After Tax (Including GST)">After Tax</th>

                  <th style={{ width: '85px', padding: '8px 4px' }}>Status</th>

                </tr>

              </thead>

              <tbody>

                {lines.map((l, i) => {

                  const isSelected = selectedRowIndex === i;



                  if (!l) {

                    return (

                      <tr key={`empty-${i}`} className={isSelected ? 'table-active bg-light border-start border-3 border-success' : ''} onClick={() => setSelectedRowIndex(i)} style={{ cursor: 'pointer' }}>

                        <td className="text-center text-muted">

                          {isSelected && <i className="fas fa-arrow-right text-success"></i>}

                        </td>

                        <td style={{ padding: '4px' }}>

                          <SearchableSelect

                            options={allPoLines

                              .filter(poLine => getRemainingAvailForLine(poLine, i) > 0 || (l && l.uid === poLine.uid))

                              .map(poLine => {

                                const rem = getRemainingAvailForLine(poLine, i);

                                return {

                                  value: poLine.uid,

                                  label: `${poLine.desc} (${fmt(rem)} ${poLine.uom} left)`,

                                  code: poLine.part,

                                  lineNo: poLine.no,

                                  sloc: poLine.sloc,

                                  plant: poLine.plant || poDetails.plantDock || ''

                                };

                              })}

                            value=""

                            onChange={(val) => handleItemChange(i, val)}

                          />

                        </td>

                        <td colSpan="11" className="text-muted" style={{ fontSize: '12px', paddingLeft: '12px' }}>Please select an item to view details</td>

                      </tr>

                    );

                  }



                  const closed = isClosed(l);

                  if (closed && !showClosed) return null;



                  const a = avail(l);

                  const minQ = getMinQty(l);

                  const maxQ = getMaxQty(l);

                  const tol = tolQty(l);

                  const q = parseFloat(lineState[i]?.qty || 0) || 0;

                  const taxInfo = getLineTaxDetails(l, q);



                  // Calculate total shipped across all rows of this same PO line

                  const totalShippedForThisPoLine = lines.reduce((s, rowItem, idx) => {

                    if (!rowItem || rowItem.uid !== l.uid) return s;

                    return s + (parseFloat(lineState[idx]?.qty) || 0);

                  }, 0);

                  const remBalanceAfterAllRows = Math.max(0, a - totalShippedForThisPoLine);



                  const isOverMax = !l.unlimitedOverdelivery && totalShippedForThisPoLine > maxQ;

                  const inTol = totalShippedForThisPoLine > a && !isOverMax;

                  const hardOver = isOverMax;



                  const span = Math.max((l.ordered || 0) + tol, maxQ || 1);

                  const w = n => Math.max(0, Math.min(100, (n / span) * 100)) + "%";

                  const shownThis = Math.min(q, Math.max(a, 0));

                  const shownTol = Math.max(0, Math.min(q - Math.max(a, 0), tol));



                  let statusPill = closed

                    ? <span className="pill done"><span className="dot"></span>Fully shipped</span>

                    : (l.received > 0 || l.onLive > 0

                      ? <span className="pill part"><span className="dot"></span>Part shipped</span>

                      : <span className="pill open"><span className="dot"></span>Open</span>);



                  let msg = "", cls = "";

                  if (closed) {

                    msg = "Fully received — no balance";

                    cls = "ok";

                  } else if (hardOver) {

                    msg = `Exceeds max (${fmt(maxQ)} ${l.uom}) with ${getOverTol(l)}% tolerance.`;

                    cls = "err";

                  } else if (totalShippedForThisPoLine > 0 && a - totalShippedForThisPoLine <= 0 && totalShippedForThisPoLine < minQ) {

                    msg = `Short of underdelivery tolerance. Minimum to fulfill is ${fmt(minQ)} ${l.uom} (${getUnderTol(l)}% tolerance).`;

                    cls = "err";

                  } else if (inTol) {

                    msg = `${fmt(totalShippedForThisPoLine - a)} ${l.uom} above balance — inside the ${getOverTol(l)}% tolerance.`;

                    cls = "warn";

                  } else if (totalShippedForThisPoLine > 0 && remBalanceAfterAllRows > 0) {

                    msg = `${fmt(remBalanceAfterAllRows)} ${l.uom} will remain open after this shipment`;

                    cls = "ok";

                  } else if (totalShippedForThisPoLine > 0) {

                    msg = "Order line fulfilled";

                    cls = "ok";

                  } else {

                    msg = maxQ > a ? `Max ${fmt(maxQ)} ${l.uom} (${getOverTol(l)}% tol)` : "—";

                    cls = "ok";

                  }



                  const batchErr = !closed && q > 0 && l.needsHeat && !lineState[i].batch.trim();



                  return (

                    <tr key={l.rowUid || `${l.uid || l.no}_${i}`} className={`${closed ? 'closed' : ''} ${isSelected ? 'table-active bg-light border-start border-3 border-success' : ''}`} onClick={() => setSelectedRowIndex(i)} style={{ cursor: 'pointer' }}>

                      <td className="text-center text-muted" style={{ width: '40px' }}>

                        {isSelected && <i className="fas fa-arrow-right text-success"></i>}

                      </td>

                      <td>

                        <div className="oem-tag" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

                          <span>Line {l.no} · OEM {l.oem}{(l.plant || poDetails.plantDock) ? ` · Plant ${l.plant || poDetails.plantDock}` : ''}</span>

                          <i className="fas fa-edit text-muted" title="Change Item" onClick={(e) => {

                            e.stopPropagation();

                            const newLines = [...lines];

                            newLines[i] = null;

                            setLines(newLines);

                          }}></i>

                        </div>

                        <div className="part-no" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginTop: '2px' }}>

                          <span>{l.part}</span>

                          {(l.plant || poDetails.plantDock) && (

                            <span className="badge bg-light text-dark border" style={{ fontSize: '10px', fontWeight: 600 }}>

                              Plant: {l.plant || poDetails.plantDock}

                            </span>

                          )}

                          {l.sloc && (

                            <span className="badge bg-light text-muted border" style={{ fontSize: '10px' }}>

                              SLoc: {l.sloc}

                            </span>

                          )}

                          {(l.isBatchMaterial || l.needsHeat) && (

                            <span className="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25" style={{ fontSize: '10px', fontWeight: 600 }}>

                              <i className="fas fa-layer-group me-1"></i> Batch Item

                            </span>

                          )}

                        </div>

                        <div className="part-desc">{l.desc}</div>

                      </td>

                      <td>

                        <div className="meter">

                          <div className="meter-bar">

                            <div className="seg recd" style={{ width: w(l.received) }}></div>

                            <div className="seg open" style={{ width: w(l.onLive) }}></div>

                            <div className="seg this" style={{ width: w(shownThis) }}></div>

                            <div className="seg tol" style={{ width: w(shownTol) }}></div>

                          </div>

                          <div className="meter-key">

                            <span><i style={{ background: 'var(--green)' }}></i>Received <span className="kv">{fmt(l.received)}</span></span>

                            <span><i style={{ background: '#6FA3AC' }}></i>On live ASN <span className="kv">{fmt(l.onLive)}</span></span>

                            <span><i style={{ background: 'var(--teal)' }}></i>This ASN <span className="kv">{fmt(shownThis + shownTol)}</span></span>

                            <span>Ordered <span className="kv">{fmt(l.ordered)} {l.uom}</span></span>

                          </div>

                        </div>

                      </td>

                      <td className="r" style={{ padding: '8px 4px' }}><div className="avail" style={{ fontSize: '13px' }}>{fmt(Math.max(a, 0))}<small>{l.uom}</small></div></td>

                      <td className="r" style={{ padding: '8px 4px' }}><div className="avail text-secondary" style={{ fontSize: '13px' }}>{fmt(minQ)}<small>{l.uom}</small></div></td>

                      <td className="r" style={{ padding: '8px 4px' }}><div className="avail text-secondary" style={{ fontSize: '13px' }}>{l.unlimitedOverdelivery ? 'Unlimited' : fmt(maxQ)}<small>{l.uom}</small></div></td>

                      <td className="r qty-cell" style={{ padding: '8px 4px', width: '95px' }}>

                        <input className={`qty-in ${hardOver ? "err" : inTol ? "warn" : ""}`} type="text" inputMode="numeric"

                          style={{ padding: '5px 6px', fontSize: '12px' }}

                          value={lineState[i]?.qty || ""} disabled={closed} onChange={e => handleLineChange(i, 'qty', e.target.value)} aria-label={`Quantity for line ${l.no}`} />

                        <div className={`qty-msg ${cls}`} style={{ fontSize: '10px', marginTop: '3px' }}>{msg}</div>

                      </td>

                      <td style={{ padding: '8px 4px', width: '85px' }}>

                        <input className={`batch-in ${batchErr ? "err" : ""}`} value={lineState[i]?.batch || ""} disabled={closed || !l.needsHeat}

                          maxLength={15}

                          style={{ width: '100%', minWidth: '75px', padding: '5px 6px', fontSize: '11.5px' }}

                          placeholder={l.needsHeat ? "Batch (max 15)" : "—"} onChange={e => handleLineChange(i, 'batch', e.target.value)} aria-label={`Batch for line ${l.no}`} />

                        {batchErr && <div className="qty-msg err" style={{ fontSize: '10px' }}>Required</div>}

                      </td>

                      {/* Rate / Unit Price */}

                      <td className="r" style={{ verticalAlign: 'middle', padding: '8px 4px', whiteSpace: 'nowrap' }}>

                        <div style={{ fontFamily: 'var(--mono)', fontWeight: 600, fontSize: '12px', color: '#1e293b' }}>

                          ₹{taxInfo.rate > 0 ? taxInfo.rate.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '0.00'}

                        </div>

                        <small style={{ color: 'var(--muted)', fontSize: '9.5px' }}>per {l.uom || 'unit'}</small>

                      </td>

                      {/* Tax (GST / CGST / SGST / IGST) */}

                      <td className="text-center" style={{ verticalAlign: 'middle', padding: '8px 4px', whiteSpace: 'nowrap' }}>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2px' }}>

                          <span className="badge" style={{ backgroundColor: '#f0fdf4', color: '#15803d', border: '1px solid #bbf7d0', fontSize: '10px', fontWeight: 600, padding: '1px 5px' }}>

                            {taxInfo.taxLabel}

                          </span>

                          {taxInfo.taxAmount > 0 && (

                            <span style={{ fontFamily: 'var(--mono)', fontSize: '10.5px', color: '#64748b' }}>

                              ₹{taxInfo.taxAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}

                            </span>

                          )}

                        </div>

                      </td>

                      {/* Total Amount Before Tax */}

                      <td className="r" style={{ verticalAlign: 'middle', padding: '8px 4px', whiteSpace: 'nowrap' }}>

                        <div style={{ fontFamily: 'var(--mono)', fontWeight: 600, fontSize: '12px', color: '#334155' }}>

                          ₹{taxInfo.beforeTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}

                        </div>

                        <small style={{ color: 'var(--muted)', fontSize: '9.5px' }}>Taxable</small>

                      </td>

                      {/* Total Amount After Tax */}

                      <td className="r" style={{ verticalAlign: 'middle', padding: '8px 4px', whiteSpace: 'nowrap' }}>

                        <div style={{ fontFamily: 'var(--mono)', fontWeight: 700, fontSize: '12px', color: '#0f766e' }}>

                          ₹{taxInfo.afterTax.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}

                        </div>

                        <small style={{ color: '#0d9488', fontSize: '9.5px', fontWeight: 500 }}>Incl. Tax</small>

                      </td>

                      <td style={{ padding: '8px 4px', verticalAlign: 'middle' }}>{statusPill}</td>

                    </tr>

                  );

                })}

              </tbody>

              {lines.some(Boolean) && (() => {

                let totalBeforeTaxSum = 0;

                let totalTaxSum = 0;

                let totalAfterTaxSum = 0;

                let totalShipQtySum = 0;



                lines.forEach((lineItem, idx) => {

                  if (!lineItem) return;

                  const closed = isClosed(lineItem);

                  if (closed && !showClosed) return;

                  const qtyVal = parseFloat(lineState[idx]?.qty || 0) || 0;

                  const tInfo = getLineTaxDetails(lineItem, qtyVal);

                  totalShipQtySum += qtyVal;

                  totalBeforeTaxSum += tInfo.beforeTax;

                  totalTaxSum += tInfo.taxAmount;

                  totalAfterTaxSum += tInfo.afterTax;

                });



                return (

                  <tfoot>

                    <tr style={{ backgroundColor: '#f8fafc', borderTop: '2px solid #cbd5e1', fontWeight: 600 }}>

                      <td colSpan="6" style={{ textAlign: 'right', fontSize: '10.5px', textTransform: 'uppercase', letterSpacing: '0.04em', color: '#64748b', padding: '8px 6px' }}>

                        Totals:

                      </td>

                      <td className="r" style={{ padding: '8px 4px', fontFamily: 'var(--mono)', color: '#0f172a', fontWeight: 700, fontSize: '12.5px' }}>

                        {totalShipQtySum.toLocaleString('en-IN')}

                      </td>

                      <td></td>

                      <td className="r" style={{ padding: '8px 4px' }}></td>

                      <td className="text-center" style={{ padding: '8px 4px', fontFamily: 'var(--mono)', color: '#0369a1', fontSize: '11.5px', whiteSpace: 'nowrap' }}>

                        ₹{totalTaxSum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}

                      </td>

                      <td className="r" style={{ padding: '8px 4px', fontFamily: 'var(--mono)', color: '#334155', fontSize: '11.5px', whiteSpace: 'nowrap' }}>

                        ₹{totalBeforeTaxSum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}

                      </td>

                      <td className="r" style={{ padding: '8px 4px', fontFamily: 'var(--mono)', color: '#0f766e', fontSize: '12px', fontWeight: 700, whiteSpace: 'nowrap' }}>

                        ₹{totalAfterTaxSum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}

                      </td>

                      <td></td>

                    </tr>

                  </tfoot>

                );

              })()}

            </table>

          </div>

        </div>



        {/* PACKAGE DETAILS CARD (Nested Hierarchy: Carton -> Pallets -> Boxes -> Materials) */}

        <div className="asn-card">

          <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>

            <div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>

                <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>

                  <i className="fas fa-boxes text-primary"></i> PACKAGE DETAILS

                </h2>

                <span className="pill grey">{topLevelCount} Top Container{topLevelCount > 1 ? 's' : ''}</span>

              </div>

              <p style={{ margin: '3px 0 0 0', color: '#64748b', fontSize: '12.5px' }}>

                Pack different materials in different packaging types as per your requirement

              </p>

            </div>



            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>

              {showPallet && (

                <button

                  type="button"

                  className="btn-pkg-action"

                  onClick={handleAddPallet}

                  title="Add outer Pallet container (Pallet -> Cartons -> Boxes -> Materials)"

                >

                  <i className="fas fa-plus"></i> Add Pallet

                </button>

              )}

              {showCarton && (

                <button

                  type="button"

                  className="btn-pkg-action"

                  onClick={handleAddCarton}

                  title="Add outer Carton container (Carton -> Boxes -> Materials)"

                >

                  <i className="fas fa-plus"></i> Add Carton

                </button>

              )}

              {showBox && (

                <button

                  type="button"

                  className="btn-pkg-action"

                  onClick={handleAddBox}

                  title="Add standalone Box container (Box -> Materials directly)"

                >

                  <i className="fas fa-plus"></i> Add Box

                </button>

              )}

              <button

                type="button"

                className="btn btn-sm btn-light border text-dark fw-bold d-flex align-items-center gap-1"

                onClick={handleAutoPackAll}

                style={{ fontSize: '12px', padding: '6px 12px', borderRadius: '6px' }}

                title="Auto-fill materials into packaging"

              >

                <i className="fas fa-magic text-warning"></i> Auto-Fill

              </button>

            </div>

          </div>



          <div className="asn-card-bd" style={{ padding: '18px 20px' }}>

            {/* Live Quantity Alerts */}

            {totalShipNowQty > 0 && !isPackageMatch && (

              <div style={{

                background: (hasMaterialMismatch || hasBoxBatchMismatch) ? '#fef2f2' : '#fffbeb',

                border: (hasMaterialMismatch || hasBoxBatchMismatch) ? '1.5px solid #fecaca' : '1.5px solid #fde68a',

                borderRadius: '8px',

                padding: '12px 16px',

                marginBottom: '16px',

                display: 'flex',

                alignItems: 'center',

                justifyContent: 'space-between',

                gap: '12px',

                flexWrap: 'wrap'

              }}>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>

                  <i className={`fas ${(hasMaterialMismatch || hasBoxBatchMismatch) ? 'fa-times-circle text-danger' : 'fa-exclamation-triangle text-warning'}`} style={{ fontSize: '18px' }}></i>

                  <span style={{ fontSize: '13px', color: (hasMaterialMismatch || hasBoxBatchMismatch) ? '#991b1b' : '#92400e', fontWeight: 500 }}>

                    {hasBoxBatchMismatch ? (

                      <>

                        <strong>Batch Packaging Rule Violation:</strong> {boxBatchViolations[0]}

                      </>

                    ) : hasMaterialMismatch ? (

                      <>

                        <strong>Material Quantity Mismatch:</strong> Individual material packed quantities do not match Ship Now quantities. Check each box to ensure no material is over-packed or omitted.

                      </>

                    ) : (

                      <>

                        <strong>Package Quantity Mismatch:</strong> Total Ship Now quantity ({fmt(totalShipNowQty)}) does not match total Packaged quantity ({fmt(totalPackagedQty)}). Submit is disabled until quantities match.

                      </>

                    )}

                  </span>

                </div>

                <span style={{

                  background: (hasMaterialMismatch || hasBoxBatchMismatch) ? '#fee2e2' : '#fef3c7',

                  border: (hasMaterialMismatch || hasBoxBatchMismatch) ? '1px solid #fca5a5' : '1px solid #fcd34d',

                  color: (hasMaterialMismatch || hasBoxBatchMismatch) ? '#991b1b' : '#b45309',

                  fontSize: '12px',

                  fontWeight: 700,

                  padding: '4px 10px',

                  borderRadius: '20px',

                  whiteSpace: 'nowrap'

                }}>

                  {hasBoxBatchMismatch ? 'Separate Batches into Different Boxes' : hasMaterialMismatch ? 'Adjust Material Quantities' : `${fmt(remainingToPack)} remaining to pack`}

                </span>

              </div>

            )}



            {totalShipNowQty > 0 && isPackageMatch && (

              <div style={{

                background: '#ecfdf5',

                border: '1.5px solid #a7f3d0',

                borderRadius: '8px',

                padding: '12px 16px',

                marginBottom: '16px',

                display: 'flex',

                alignItems: 'center',

                justifyContent: 'space-between',

                flexWrap: 'wrap',

                gap: '8px'

              }}>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>

                  <i className="fas fa-check-circle" style={{ color: '#059669', fontSize: '18px' }}></i>

                  <span style={{ fontSize: '13px', color: '#065f46', fontWeight: 500 }}>

                    <strong>All items fully packaged!</strong> Total {fmt(totalPackagedQty)} units packed across {topLevelCount} container{topLevelCount > 1 ? 's' : ''} ({cartonsCount > 0 ? `${cartonsCount} Cartons, ` : ''}{palletsCount > 0 ? `${palletsCount} Pallets, ` : ''}{boxesCount} Boxes).

                  </span>

                </div>

                <span className="badge bg-success" style={{ fontSize: '11px', padding: '5px 10px' }}>

                  ✓ Ready for Dispatch

                </span>

              </div>

            )}



            {/* TWO-COLUMN STUDIO LAYOUT */}

            <div className="pkg-studio-layout">

              {/* LEFT COLUMN: PACKAGING TREE */}

              <div className="pkg-tree-column">

                {packagingList.map((unit, unitIdx) => {

                  // 1. PALLET CONTAINER

                  if (unit.type === 'Pallet') {

                    const isDirectPallet = (!unit.cartons || unit.cartons.length === 0) && (!unit.boxes || unit.boxes.length === 0);

                    const isPalletBox = (unit.boxes && unit.boxes.length > 0) && (!unit.cartons || unit.cartons.length === 0);

                    return (

                      <div className="pkg-carton-card" key={unit.id || unitIdx} style={{ borderColor: '#bbf7d0' }}>

                        {/* Pallet Header */}

                        <div className="pkg-card-header-row" style={{ background: '#f0fdf4', borderBottom: '1.5px solid #dcfce7' }}>

                          <div className="pkg-card-header-left" onClick={() => toggleRootCollapse(unit.id)}>

                            <button type="button" className="pkg-chevron-btn" style={{ color: '#16a34a' }} title={unit.collapsed ? 'Expand Pallet' : 'Collapse Pallet'}>

                              <i className={`fas fa-chevron-${unit.collapsed ? 'right' : 'down'}`}></i>

                            </button>

                            <span className="pkg-check-badge green"><i className="fas fa-check"></i></span>

                            <img src="/icons/packaging/pallet.png" alt="Pallet" className="pkg-type-img-icon" style={{ width: '38px', height: '34px', objectFit: 'contain' }} />

                            <span className="pkg-card-title" style={{ color: '#14532d' }}>

                              Pallet {unit.number || (unitIdx + 1)}

                            </span>

                            <span className="badge bg-white text-success border border-success border-opacity-25" style={{ fontSize: '11px', fontWeight: 600 }}>

                              (Contains {getUnitTotalQty(unit)} materials)

                            </span>

                          </div>



                          <div className="pkg-card-header-right">

                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Pallet Qty <span className="req">*</span></span>

                              <div className="pkg-input-addon">

                                <input

                                  type="number"

                                  min="1"

                                  value={unit.qty || 1}

                                  onChange={e => handleUpdateRootField(unit.id, 'qty', e.target.value)}

                                />

                                <span className="pkg-addon-badge">Pallet</span>

                              </div>

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Net Wt (kg)</span>

                              <input

                                type="number"

                                step="0.01"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '75px' }}

                                placeholder="e.g. 20.00"

                                value={unit.netWeight || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'netWeight', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Gross Wt (kg)</span>

                              <input

                                type="number"

                                step="0.01"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '75px' }}

                                placeholder="e.g. 22.00"

                                value={unit.grossWeight || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'grossWeight', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">L (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 120"

                                value={unit.length || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'length', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">W (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 100"

                                value={unit.width || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'width', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">H (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 50"

                                value={unit.height || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'height', e.target.value)}

                              />

                            </div>



                            {packagingList.length > 1 && (

                              <button

                                type="button"

                                className="btn-mat-row-del"

                                title="Delete Pallet"

                                onClick={() => handleDeleteRootUnit(unit.id)}

                              >

                                <i className="fas fa-trash-alt"></i>

                              </button>

                            )}

                          </div>

                        </div>



                        {/* Pallet Body */}

                        {!unit.collapsed && (

                          <div className="pkg-carton-body" style={{ padding: isDirectPallet ? '0' : undefined }}>

                            {isDirectPallet ? (

                              renderMaterialsTable(unit.materials || [], unit.id, null, null)

                            ) : isPalletBox ? (

                              <div className="pkg-tree-carton-guide">

                                {(unit.boxes || []).map((box, boxIdx) => (

                                  <div className="pkg-box-card" key={box.id || boxIdx} style={{ borderColor: '#fed7aa' }}>

                                    <div className="pkg-card-header-row" style={{ background: '#fffbeb', borderBottom: '1px solid #fef3c7' }}>

                                      <div className="pkg-card-header-left" onClick={() => toggleBoxCollapse(unit.id, null, box.id)}>

                                        <button type="button" className="pkg-chevron-btn" style={{ color: '#d97706' }}>

                                          <i className={`fas fa-chevron-${box.collapsed ? 'right' : 'down'}`}></i>

                                        </button>

                                        <span className="pkg-check-badge teal"><i className="fas fa-check"></i></span>

                                        <img src="/icons/packaging/box.png" alt="Box" className="pkg-type-img-icon" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />

                                        <span className="pkg-card-title" style={{ color: '#78350f' }}>

                                          Box {box.number || (boxIdx + 1)} <span style={{ fontSize: '11.5px', fontWeight: 500, color: '#6b7280' }}>(in Pallet {unit.number || (unitIdx + 1)})</span>

                                        </span>

                                        <span className="badge bg-white text-dark border border-warning border-opacity-50" style={{ fontSize: '11px', fontWeight: 600 }}>

                                          ({getBoxTotalQty(box)} materials)

                                        </span>

                                      </div>



                                      <div className="pkg-card-header-right">

                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Box Qty <span className="req">*</span></span>

                                          <div className="pkg-input-addon">

                                            <input

                                              type="number"

                                              min="1"

                                              value={box.qty || 1}

                                              onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'qty', e.target.value)}

                                            />

                                            <span className="pkg-addon-badge">Box</span>

                                          </div>

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Net Wt (kg)</span>

                                          <input

                                            type="number"

                                            step="0.01"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '75px' }}

                                            placeholder={unit.netWeight && (unit.boxes || []).length > 0 ? (parseFloat(unit.netWeight) / (unit.boxes || []).length).toFixed(2) : "e.g. 10.00"}

                                            value={box.netWeight || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'netWeight', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Gross Wt (kg)</span>

                                          <input

                                            type="number"

                                            step="0.01"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '75px' }}

                                            placeholder={unit.grossWeight && (unit.boxes || []).length > 0 ? (parseFloat(unit.grossWeight) / (unit.boxes || []).length).toFixed(2) : "e.g. 12.00"}

                                            value={box.grossWeight || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'grossWeight', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">L (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="30"

                                            value={box.length || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'length', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">W (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="20"

                                            value={box.width || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'width', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">H (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="15"

                                            value={box.height || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'height', e.target.value)}

                                          />

                                        </div>



                                        {(unit.boxes || []).length > 1 && (

                                          <button

                                            type="button"

                                            className="btn-mat-row-del"

                                            title="Delete Box"

                                            onClick={() => handleDeleteBox(unit.id, null, box.id)}

                                          >

                                            <i className="fas fa-trash-alt"></i>

                                          </button>

                                        )}

                                      </div>

                                    </div>



                                    {!box.collapsed && renderMaterialsTable(box.materials || [], unit.id, null, box.id)}

                                  </div>

                                ))}



                                <div>

                                  <button

                                    type="button"

                                    className="btn-pkg-action"

                                    onClick={() => handleAddBoxToPallet(unit.id)}

                                  >

                                    <i className="fas fa-plus"></i> Add Box

                                  </button>

                                </div>

                              </div>

                            ) : (

                              <div className="pkg-tree-carton-guide">

                                {(unit.cartons || []).map((carton, ctnIdx) => (

                                  <div className="pkg-carton-inner-card" key={carton.id || ctnIdx} style={{ borderColor: '#cbd5e1' }}>

                                    <div className="pkg-card-header-row" style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>

                                      <div className="pkg-card-header-left" onClick={() => toggleCartonCollapse(unit.id, carton.id)}>

                                        <button type="button" className="pkg-chevron-btn" style={{ color: '#2563eb' }}>

                                          <i className={`fas fa-chevron-${carton.collapsed ? 'right' : 'down'}`}></i>

                                        </button>

                                        <span className="pkg-check-badge green"><i className="fas fa-check"></i></span>

                                        <img src="/icons/packaging/carton.png" alt="Carton" className="pkg-type-img-icon" style={{ width: '36px', height: '34px', objectFit: 'contain' }} />

                                        <span className="pkg-card-title" style={{ color: '#1e293b' }}>

                                          Carton {carton.number || (ctnIdx + 1)} <span style={{ fontSize: '12px', fontWeight: 500, color: '#64748b' }}>(in Pallet {unit.number || (unitIdx + 1)})</span>

                                        </span>

                                        <span className="badge bg-white text-dark border" style={{ fontSize: '11px', fontWeight: 600 }}>

                                          ({getCartonTotalQty(carton)} materials)

                                        </span>

                                      </div>



                                      <div className="pkg-card-header-right">

                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Carton Qty <span className="req">*</span></span>

                                          <div className="pkg-input-addon">

                                            <input

                                              type="number"

                                              min="1"

                                              value={carton.qty || 1}

                                              onChange={e => handleUpdateCartonField(unit.id, carton.id, 'qty', e.target.value)}

                                            />

                                            <span className="pkg-addon-badge">Carton</span>

                                          </div>

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Net Wt (kg)</span>

                                          <input

                                            type="number"

                                            step="0.01"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '75px' }}

                                            placeholder={unit.netWeight && (unit.cartons || []).length > 0 ? (parseFloat(unit.netWeight) / (unit.cartons || []).length).toFixed(2) : "e.g. 25.00"}

                                            value={carton.netWeight || ''}

                                            onChange={e => handleUpdateCartonField(unit.id, carton.id, 'netWeight', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Gross Wt (kg)</span>

                                          <input

                                            type="number"

                                            step="0.01"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '75px' }}

                                            placeholder={unit.grossWeight && (unit.cartons || []).length > 0 ? (parseFloat(unit.grossWeight) / (unit.cartons || []).length).toFixed(2) : "e.g. 30.00"}

                                            value={carton.grossWeight || ''}

                                            onChange={e => handleUpdateCartonField(unit.id, carton.id, 'grossWeight', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">L (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="60"

                                            value={carton.length || ''}

                                            onChange={e => handleUpdateCartonField(unit.id, carton.id, 'length', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">W (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="40"

                                            value={carton.width || ''}

                                            onChange={e => handleUpdateCartonField(unit.id, carton.id, 'width', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">H (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="30"

                                            value={carton.height || ''}

                                            onChange={e => handleUpdateCartonField(unit.id, carton.id, 'height', e.target.value)}

                                          />

                                        </div>



                                        {(unit.cartons || []).length > 1 && (

                                          <button

                                            type="button"

                                            className="btn-mat-row-del"

                                            title="Delete Carton"

                                            onClick={() => handleDeleteCarton(unit.id, carton.id)}

                                          >

                                            <i className="fas fa-trash-alt"></i>

                                          </button>

                                        )}

                                      </div>

                                    </div>



                                    {!carton.collapsed && (

                                      <div className="pkg-carton-body" style={{ padding: '12px 14px' }}>

                                        <div className="pkg-tree-box-guide">

                                          {(carton.boxes || []).map((box, boxIdx) => (

                                            <div className="pkg-box-card" key={box.id || boxIdx} style={{ borderColor: '#fed7aa' }}>

                                              <div className="pkg-card-header-row" style={{ background: '#fffbeb', borderBottom: '1px solid #fef3c7' }}>

                                                <div className="pkg-card-header-left" onClick={() => toggleBoxCollapse(unit.id, carton.id, box.id)}>

                                                  <button type="button" className="pkg-chevron-btn" style={{ color: '#d97706' }}>

                                                    <i className={`fas fa-chevron-${box.collapsed ? 'right' : 'down'}`}></i>

                                                  </button>

                                                  <span className="pkg-check-badge teal"><i className="fas fa-check"></i></span>

                                                  <img src="/icons/packaging/box.png" alt="Box" className="pkg-type-img-icon" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />

                                                  <span className="pkg-card-title" style={{ color: '#78350f' }}>

                                                    Box {box.number || (boxIdx + 1)} <span style={{ fontSize: '11.5px', fontWeight: 500, color: '#6b7280' }}>(in Carton {carton.number || (ctnIdx + 1)})</span>

                                                  </span>

                                                  <span className="badge bg-white text-dark border border-warning border-opacity-50" style={{ fontSize: '11px', fontWeight: 600 }}>

                                                    ({getBoxTotalQty(box)} materials)

                                                  </span>

                                                </div>



                                                <div className="pkg-card-header-right">

                                                  <div className="pkg-field-group">

                                                    <span className="pkg-field-label">Box Qty <span className="req">*</span></span>

                                                    <div className="pkg-input-addon">

                                                      <input

                                                        type="number"

                                                        min="1"

                                                        value={box.qty || 1}

                                                        onChange={e => handleUpdateBoxField(unit.id, carton.id, box.id, 'qty', e.target.value)}

                                                      />

                                                      <span className="pkg-addon-badge">Box</span>

                                                    </div>

                                                  </div>



                                                  <div className="pkg-field-group">

                                                    <span className="pkg-field-label">Net Wt (kg)</span>

                                                    <input

                                                      type="number"

                                                      step="0.01"

                                                      min="0"

                                                      className="pkg-dim-input"

                                                      style={{ width: '75px' }}

                                                      placeholder={carton.netWeight && (carton.boxes || []).length > 0 ? (parseFloat(carton.netWeight) / (carton.boxes || []).length).toFixed(2) : "e.g. 10.00"}

                                                      value={box.netWeight || ''}

                                                      onChange={e => handleUpdateBoxField(unit.id, carton.id, box.id, 'netWeight', e.target.value)}

                                                    />

                                                  </div>



                                                  <div className="pkg-field-group">

                                                    <span className="pkg-field-label">Gross Wt (kg)</span>

                                                    <input

                                                      type="number"

                                                      step="0.01"

                                                      min="0"

                                                      className="pkg-dim-input"

                                                      style={{ width: '75px' }}

                                                      placeholder={carton.grossWeight && (carton.boxes || []).length > 0 ? (parseFloat(carton.grossWeight) / (carton.boxes || []).length).toFixed(2) : "e.g. 12.00"}

                                                      value={box.grossWeight || ''}

                                                      onChange={e => handleUpdateBoxField(unit.id, carton.id, box.id, 'grossWeight', e.target.value)}

                                                    />

                                                  </div>



                                                  <div className="pkg-field-group">

                                                    <span className="pkg-field-label">L (cm)</span>

                                                    <input

                                                      type="number"

                                                      step="0.1"

                                                      min="0"

                                                      className="pkg-dim-input"

                                                      style={{ width: '50px' }}

                                                      placeholder="30"

                                                      value={box.length || ''}

                                                      onChange={e => handleUpdateBoxField(unit.id, carton.id, box.id, 'length', e.target.value)}

                                                    />

                                                  </div>



                                                  <div className="pkg-field-group">

                                                    <span className="pkg-field-label">W (cm)</span>

                                                    <input

                                                      type="number"

                                                      step="0.1"

                                                      min="0"

                                                      className="pkg-dim-input"

                                                      style={{ width: '50px' }}

                                                      placeholder="20"

                                                      value={box.width || ''}

                                                      onChange={e => handleUpdateBoxField(unit.id, carton.id, box.id, 'width', e.target.value)}

                                                    />

                                                  </div>



                                                  <div className="pkg-field-group">

                                                    <span className="pkg-field-label">H (cm)</span>

                                                    <input

                                                      type="number"

                                                      step="0.1"

                                                      min="0"

                                                      className="pkg-dim-input"

                                                      style={{ width: '50px' }}

                                                      placeholder="15"

                                                      value={box.height || ''}

                                                      onChange={e => handleUpdateBoxField(unit.id, carton.id, box.id, 'height', e.target.value)}

                                                    />

                                                  </div>



                                                  {(carton.boxes || []).length > 1 && (

                                                    <button

                                                      type="button"

                                                      className="btn-mat-row-del"

                                                      title="Delete Box"

                                                      onClick={() => handleDeleteBox(unit.id, carton.id, box.id)}

                                                    >

                                                      <i className="fas fa-trash-alt"></i>

                                                    </button>

                                                  )}

                                                </div>

                                              </div>



                                              {!box.collapsed && renderMaterialsTable(box.materials || [], unit.id, carton.id, box.id)}

                                            </div>

                                          ))}



                                          <div>

                                            <button

                                              type="button"

                                              className="btn-pkg-action"

                                              onClick={() => handleAddBoxToCarton(unit.id, carton.id)}

                                            >

                                              <i className="fas fa-plus"></i> Add Box

                                            </button>

                                          </div>

                                        </div>

                                      </div>

                                    )}

                                  </div>

                                ))}



                                <div>

                                  <button

                                    type="button"

                                    className="btn-pkg-action"

                                    onClick={() => handleAddCartonToPallet(unit.id)}

                                  >

                                    <i className="fas fa-plus"></i> Add Carton

                                  </button>

                                </div>

                              </div>

                            )}

                          </div>

                        )}

                      </div>

                    );

                  }



                  // 2. ROOT CARTON CONTAINER

                  if (unit.type === 'Carton') {

                    const isDirectCarton = !unit.boxes || unit.boxes.length === 0;

                    return (

                      <div className="pkg-carton-card" key={unit.id || unitIdx}>

                        {/* Root Carton Header */}

                        <div className="pkg-card-header-row" style={{ background: '#f8fafc', borderBottom: '1.5px solid #e2e8f0' }}>

                          <div className="pkg-card-header-left" onClick={() => toggleRootCollapse(unit.id)}>

                            <button type="button" className="pkg-chevron-btn" title={unit.collapsed ? 'Expand Carton' : 'Collapse Carton'}>

                              <i className={`fas fa-chevron-${unit.collapsed ? 'right' : 'down'}`}></i>

                            </button>

                            <img src="/icons/packaging/carton.png" alt="Carton" className="pkg-type-img-icon" style={{ width: '38px', height: '36px', objectFit: 'contain' }} />

                            <span className="pkg-card-title">

                              Carton {unit.number || (unitIdx + 1)}

                            </span>

                            <span className="badge bg-white text-dark border" style={{ fontSize: '11px', fontWeight: 600 }}>

                              (Contains {getUnitTotalQty(unit)} materials)

                            </span>

                          </div>



                          <div className="pkg-card-header-right">

                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Carton Qty <span className="req">*</span></span>

                              <div className="pkg-input-addon">

                                <input

                                  type="number"

                                  min="1"

                                  value={unit.qty || 1}

                                  onChange={e => handleUpdateRootField(unit.id, 'qty', e.target.value)}

                                />

                                <span className="pkg-addon-badge">Carton</span>

                              </div>

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Net Wt (kg)</span>

                              <input

                                type="number"

                                step="0.01"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '75px' }}

                                placeholder="e.g. 25.00"

                                value={unit.netWeight || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'netWeight', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Gross Wt (kg)</span>

                              <input

                                type="number"

                                step="0.01"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '75px' }}

                                placeholder="e.g. 30.00"

                                value={unit.grossWeight || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'grossWeight', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">L (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 60"

                                value={unit.length || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'length', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">W (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 40"

                                value={unit.width || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'width', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">H (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 30"

                                value={unit.height || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'height', e.target.value)}

                              />

                            </div>



                            {packagingList.length > 1 && (

                              <button

                                type="button"

                                className="btn-mat-row-del"

                                title="Delete Carton"

                                onClick={() => handleDeleteRootUnit(unit.id)}

                              >

                                <i className="fas fa-trash-alt"></i>

                              </button>

                            )}

                          </div>

                        </div>



                        {/* Root Carton Body */}

                        {!unit.collapsed && (

                          isDirectCarton ? (

                            renderMaterialsTable(unit.materials || [], unit.id, null, null)

                          ) : (

                            <div className="pkg-carton-body" style={{ padding: '16px 18px' }}>

                              <div className="pkg-tree-box-guide">

                                {(unit.boxes || []).map((box, boxIdx) => (

                                  <div className="pkg-box-card" key={box.id || boxIdx} style={{ borderColor: '#fed7aa' }}>

                                    <div className="pkg-card-header-row" style={{ background: '#fffbeb', borderBottom: '1px solid #fef3c7' }}>

                                      <div className="pkg-card-header-left" onClick={() => toggleBoxCollapse(unit.id, null, box.id)}>

                                        <button type="button" className="pkg-chevron-btn" style={{ color: '#d97706' }}>

                                          <i className={`fas fa-chevron-${box.collapsed ? 'right' : 'down'}`}></i>

                                        </button>

                                        <span className="pkg-check-badge teal"><i className="fas fa-check"></i></span>

                                        <img src="/icons/packaging/box.png" alt="Box" className="pkg-type-img-icon" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />

                                        <span className="pkg-card-title" style={{ color: '#78350f' }}>

                                          Box {box.number || (boxIdx + 1)} <span style={{ fontSize: '11.5px', fontWeight: 500, color: '#6b7280' }}>(in Carton {unit.number || (unitIdx + 1)})</span>

                                        </span>

                                        <span className="badge bg-white text-dark border border-warning border-opacity-50" style={{ fontSize: '11px', fontWeight: 600 }}>

                                          ({getBoxTotalQty(box)} materials)

                                        </span>

                                      </div>



                                      <div className="pkg-card-header-right">

                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Box Qty <span className="req">*</span></span>

                                          <div className="pkg-input-addon">

                                            <input

                                              type="number"

                                              min="1"

                                              value={box.qty || 1}

                                              onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'qty', e.target.value)}

                                            />

                                            <span className="pkg-addon-badge">Box</span>

                                          </div>

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Net Wt (kg)</span>

                                          <input

                                            type="number"

                                            step="0.01"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '75px' }}

                                            placeholder={unit.netWeight && (unit.boxes || []).length > 0 ? (parseFloat(unit.netWeight) / (unit.boxes || []).length).toFixed(2) : "e.g. 10.00"}

                                            value={box.netWeight || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'netWeight', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">Gross Wt (kg)</span>

                                          <input

                                            type="number"

                                            step="0.01"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '75px' }}

                                            placeholder={unit.grossWeight && (unit.boxes || []).length > 0 ? (parseFloat(unit.grossWeight) / (unit.boxes || []).length).toFixed(2) : "e.g. 12.00"}

                                            value={box.grossWeight || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'grossWeight', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">L (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="30"

                                            value={box.length || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'length', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">W (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="20"

                                            value={box.width || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'width', e.target.value)}

                                          />

                                        </div>



                                        <div className="pkg-field-group">

                                          <span className="pkg-field-label">H (cm)</span>

                                          <input

                                            type="number"

                                            step="0.1"

                                            min="0"

                                            className="pkg-dim-input"

                                            style={{ width: '50px' }}

                                            placeholder="15"

                                            value={box.height || ''}

                                            onChange={e => handleUpdateBoxField(unit.id, null, box.id, 'height', e.target.value)}

                                          />

                                        </div>



                                        {(unit.boxes || []).length > 1 && (

                                          <button

                                            type="button"

                                            className="btn-mat-row-del"

                                            title="Delete Box"

                                            onClick={() => handleDeleteBox(unit.id, null, box.id)}

                                          >

                                            <i className="fas fa-trash-alt"></i>

                                          </button>

                                        )}

                                      </div>

                                    </div>



                                    {!box.collapsed && renderMaterialsTable(box.materials || [], unit.id, null, box.id)}

                                  </div>

                                ))}



                                <div>

                                  <button

                                    type="button"

                                    className="btn-pkg-action"

                                    onClick={() => handleAddBoxToCarton(unit.id, null)}

                                  >

                                    <i className="fas fa-plus"></i> Add Box

                                  </button>

                                </div>

                              </div>

                            </div>

                          )

                        )}

                      </div>

                    );

                  }



                  // 3. ROOT BOX CONTAINER

                  if (unit.type === 'Box') {

                    return (

                      <div className="pkg-carton-card" key={unit.id || unitIdx} style={{ borderColor: '#fed7aa' }}>

                        {/* Root Box Header */}

                        <div className="pkg-card-header-row" style={{ background: '#fffbeb', borderBottom: '1.5px solid #fef3c7' }}>

                          <div className="pkg-card-header-left" onClick={() => toggleRootCollapse(unit.id)}>

                            <button type="button" className="pkg-chevron-btn" style={{ color: '#d97706' }}>

                              <i className={`fas fa-chevron-${unit.collapsed ? 'right' : 'down'}`}></i>

                            </button>

                            <span className="pkg-check-badge teal"><i className="fas fa-check"></i></span>

                            <img src="/icons/packaging/box.png" alt="Box" className="pkg-type-img-icon" style={{ width: '32px', height: '32px', objectFit: 'contain' }} />

                            <span className="pkg-card-title" style={{ color: '#78350f' }}>

                              Box {unit.number || (unitIdx + 1)}

                            </span>

                            <span className="badge bg-white text-dark border border-warning border-opacity-50" style={{ fontSize: '11px', fontWeight: 600 }}>

                              (Contains {getUnitTotalQty(unit)} materials)

                            </span>

                          </div>



                          <div className="pkg-card-header-right">

                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Box Qty <span className="req">*</span></span>

                              <div className="pkg-input-addon">

                                <input

                                  type="number"

                                  min="1"

                                  value={unit.qty || 1}

                                  onChange={e => handleUpdateRootField(unit.id, 'qty', e.target.value)}

                                />

                                <span className="pkg-addon-badge">Box</span>

                              </div>

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Net Wt (kg)</span>

                              <input

                                type="number"

                                step="0.01"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '75px' }}

                                placeholder="e.g. 10.00"

                                value={unit.netWeight || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'netWeight', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">Gross Wt (kg)</span>

                              <input

                                type="number"

                                step="0.01"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '75px' }}

                                placeholder="e.g. 12.00"

                                value={unit.grossWeight || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'grossWeight', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">L (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 30"

                                value={unit.length || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'length', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">W (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 20"

                                value={unit.width || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'width', e.target.value)}

                              />

                            </div>



                            <div className="pkg-field-group">

                              <span className="pkg-field-label">H (cm)</span>

                              <input

                                type="number"

                                step="0.1"

                                min="0"

                                className="pkg-dim-input"

                                style={{ width: '50px' }}

                                placeholder="e.g. 15"

                                value={unit.height || ''}

                                onChange={e => handleUpdateRootField(unit.id, 'height', e.target.value)}

                              />

                            </div>



                            {packagingList.length > 1 && (

                              <button

                                type="button"

                                className="btn-mat-row-del"

                                title="Delete Box"

                                onClick={() => handleDeleteRootUnit(unit.id)}

                              >

                                <i className="fas fa-trash-alt"></i>

                              </button>

                            )}

                          </div>

                        </div>



                        {/* Root Box Body: Materials Table Directly */}

                        {!unit.collapsed && renderMaterialsTable(unit.materials || [], unit.id, null, unit.id)}

                      </div>

                    );

                  }



                  return null;

                })}

              </div>



              {/* RIGHT COLUMN: PACKING SUMMARY PANEL */}

              <div className="pkg-summary-column">

                <div className="pkg-summary-panel">

                  <div className="pkg-summary-main-title">

                    <i className="fas fa-clipboard-check text-primary"></i> PACKING SUMMARY

                  </div>



                  {/* Pallets Summary Card */}

                  {(palletsCount > 0 || selPackaging.includes('Pallet')) && (

                    <div className="pkg-summary-card pallet">

                      <div className="pkg-summary-card-hd">

                        <div className="pkg-summary-icon"><img src="/icons/packaging/pallet.png" alt="Pallets" className="pkg-summary-card-img" style={{ width: '42px', height: '42px', objectFit: 'contain' }} /></div>

                        <div className="pkg-summary-card-info">

                          <div className="pkg-summary-card-title">Pallets &nbsp;{palletsCount}</div>

                          <div className="pkg-summary-card-sub">{totalMaterialsInPallets} Materials</div>

                        </div>

                      </div>

                      <div className="pkg-summary-sublines">

                        {(totalCartonsInPallets > 0 || selPackaging.includes('Carton')) && (

                          <div className="pkg-summary-subline-row">

                            <span>Total Cartons</span>

                            <span className="pkg-summary-subline-val">{totalCartonsInPallets}</span>

                          </div>

                        )}

                        {(totalBoxesInPallets > 0 || selPackaging.includes('Box')) && (

                          <div className="pkg-summary-subline-row">

                            <span>Total Boxes</span>

                            <span className="pkg-summary-subline-val">{totalBoxesInPallets}</span>

                          </div>

                        )}

                        <div className="pkg-summary-subline-row">

                          <span>Total Materials</span>

                          <span className="pkg-summary-subline-val">{totalMaterialsInPallets}</span>

                        </div>

                      </div>

                    </div>

                  )}



                  {/* Cartons Summary Card */}

                  {(totalCartonsOverall > 0 || selPackaging.includes('Carton')) && (

                    <div className="pkg-summary-card carton">

                      <div className="pkg-summary-card-hd">

                        <div className="pkg-summary-icon"><img src="/icons/packaging/carton.png" alt="Cartons" className="pkg-summary-card-img" style={{ width: '42px', height: '42px', objectFit: 'contain' }} /></div>

                        <div className="pkg-summary-card-info">

                          <div className="pkg-summary-card-title">Cartons &nbsp;{totalCartonsOverall}</div>

                          <div className="pkg-summary-card-sub">{totalMaterialsInPallets + totalMaterialsInRootCartons} Materials</div>

                        </div>

                      </div>

                      <div className="pkg-summary-sublines">

                        {((totalBoxesInPallets + totalBoxesInRootCartons) > 0 || selPackaging.includes('Box')) && (

                          <div className="pkg-summary-subline-row">

                            <span>Total Boxes</span>

                            <span className="pkg-summary-subline-val">{totalBoxesInPallets + totalBoxesInRootCartons}</span>

                          </div>

                        )}

                        <div className="pkg-summary-subline-row">

                          <span>Total Materials</span>

                          <span className="pkg-summary-subline-val">{totalMaterialsInPallets + totalMaterialsInRootCartons}</span>

                        </div>

                      </div>

                    </div>

                  )}



                  {/* Boxes Summary Card */}

                  {(totalBoxesOverall > 0 || selPackaging.includes('Box')) && (

                    <div className="pkg-summary-card box">

                      <div className="pkg-summary-card-hd">

                        <div className="pkg-summary-icon"><img src="/icons/packaging/box.png" alt="Boxes" className="pkg-summary-card-img" style={{ width: '38px', height: '38px', objectFit: 'contain' }} /></div>

                        <div className="pkg-summary-card-info">

                          <div className="pkg-summary-card-title">Boxes &nbsp;{totalBoxesOverall}</div>

                          <div className="pkg-summary-card-sub">{totalPackagedQty} Materials</div>

                        </div>

                      </div>

                      <div className="pkg-summary-sublines">

                        <div className="pkg-summary-subline-row">

                          <span>Total Boxes</span>

                          <span className="pkg-summary-subline-val">{totalBoxesOverall}</span>

                        </div>

                        <div className="pkg-summary-subline-row">

                          <span>Total Materials</span>

                          <span className="pkg-summary-subline-val">{totalPackagedQty}</span>

                        </div>

                        {/* Batch packing breakdown */}

                        {lines.map((l, idx) => {

                          if (!l || isClosed(l)) return null;

                          const shipQty = parseFloat(lineState[idx]?.qty) || 0;

                          if (shipQty <= 0) return null;

                          const batchVal = (lineState[idx]?.batch || l.batch || '').trim();

                          const packedForBatch = allPackedMaterials

                            .filter(m => {

                              if (m.lineIndex !== undefined && m.lineIndex !== null) return m.lineIndex === idx;

                              return m.part === l.part && ((m.batch || '').trim() === batchVal || (!m.batch && !batchVal));

                            })

                            .reduce((sum, m) => sum + (Number(m.qty) || 0), 0);

                          return (

                            <div key={`batch-sum-${idx}`} className="pkg-summary-subline-row" style={{ fontSize: '11px', paddingTop: '2px', borderTop: '1px dashed #e2e8f0' }}>

                              <span style={{ color: '#475569' }}>

                                Batch {batchVal || 'N/A'}:

                              </span>

                              <span className="pkg-summary-subline-val" style={{ color: Math.abs(packedForBatch - shipQty) < 0.0001 ? '#16a34a' : '#d97706', fontWeight: 600 }}>

                                {packedForBatch}/{shipQty} {l.uom || 'KG'}

                              </span>

                            </div>

                          );

                        })}

                      </div>

                    </div>

                  )}



                  {/* Total Packed Materials */}

                  <div className="pkg-summary-total-card">

                    <div className="pkg-summary-total-left">

                      <i className="fas fa-layer-group text-primary" style={{ fontSize: '18px' }}></i>

                      <div className="pkg-summary-total-title">Total Packed Materials</div>

                    </div>

                    <div className="pkg-summary-total-val">{totalPackagedQty}</div>

                  </div>

                </div>

              </div>

            </div>

          </div>

        </div>



        <div className="asn-card">

          <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>

            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>

              <h2 style={{ margin: 0 }}>Documents</h2>

              <span className="pill grey">{isImport ? 'Import documents' : 'Required documents'}</span>

            </div>

            {/* Testing Toggle */}

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', background: skipOcrValidation ? '#fef3c7' : '#f1f5f9', padding: '4px 10px', borderRadius: '20px', border: skipOcrValidation ? '1px solid #f59e0b' : '1px solid #cbd5e1' }}>

              <span style={{ fontSize: '11px', fontWeight: 600, color: skipOcrValidation ? '#b45309' : '#475569' }}>

                <i className="fas fa-flask me-1"></i> Testing Mode (Skip OCR & Validation)

              </span>

              <div className="form-check form-switch mb-0" style={{ minHeight: 'auto' }}>

                <input

                  className="form-check-input"

                  type="checkbox"

                  role="switch"

                  id="toggleSkipOcr"

                  checked={skipOcrValidation}

                  onChange={(e) => handleToggleSkipOcr(e.target.checked)}

                  style={{ cursor: 'pointer', width: '2rem', height: '1.1rem' }}

                  title="Turn ON to upload Tax Invoice without AI OCR or validation blocks (works like before)"

                />

              </div>

            </div>

          </div>

          <div className="asn-card-bd" style={{ paddingTop: '4px' }}>

            {skipOcrValidation && (

              <div style={{ padding: '7px 12px', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '6px', color: '#92400e', fontSize: '11.5px', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '8px' }}>

                <i className="fas fa-info-circle text-warning"></i>

                <span><strong>Testing Mode Active:</strong> Tax Invoice AI OCR extraction and validation checks are skipped. Invoices can be uploaded directly without validation blocks (works like before).</span>

              </div>

            )}

            {isImport ? (

              <>

                {renderDocRow('Commercial invoice', 'PDF format required — replaces Tax Invoice', 'taxInvoiceAttached', true)}

                {renderDocRow('Packing list', 'Optional — box-wise, item-wise packing list', 'packingListAttached', false)}

                {renderDocRow('Bill of lading (B/L)', 'Optional — ocean bill of lading or airway bill copy (can be uploaded by employee at Pre-Clearance)', 'billOfLadingAttached', false)}

                {renderDocRow('Certificate of origin', 'Optional — country of origin certificate', 'certOfOriginAttached', false)}

                {renderDocRow('Insurance certificate', 'Optional — marine/cargo insurance cover', 'insuranceCertAttached', false)}

                {renderDocRow('Pre-dispatch inspection report', 'PDIR document', 'pdirAttached', false)}

                {renderDocRow('Deviation approval', 'Optional — attach only if shipping against a concession', 'deviationAttached', false)}

                {renderMultiDocRow('Others', 'Any other supporting documents', 'othersAttached', false)}

              </>

            ) : (

              <>

                {renderDocRow('Tax invoice', 'PDF format required', 'taxInvoiceAttached', true)}

                {isEwayBillRequired && renderDocRow('E-way bill', 'Required for road transports', 'ewayBillAttached', true)}

                {renderDocRow('Packing list', 'Optional — attach if you have a separate packing list', 'packingListAttached', false)}

                {renderDocRow('Pre-dispatch inspection report', 'PDIR document', 'pdirAttached', false)}

                {renderDocRow('Deviation approval', 'Optional — attach only if shipping against a concession', 'deviationAttached', false)}

                {renderMultiDocRow('Others', 'Any other supporting documents', 'othersAttached', false)}

              </>

            )}

          </div>

        </div>



        {/* Tax Invoice Validation Panel (Sections 9.B & 9.C) */}

        {!isImport && !skipOcrValidation && (invoiceExtracting || invoiceExtraction || invoiceExtractionError) && (

          <div className="asn-card" style={{ marginTop: '16px' }}>

            <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>

              <div>

                <h2>Tax Invoice Validation</h2>

                <div style={{ fontSize: '12px', color: '#64748b', marginTop: '2px' }}>

                  AI verification of Tax Invoice details against Purchase Order <strong>{poDetails.poNumber}</strong>

                </div>

              </div>

              <div>

                {invoiceExtracting ? (

                  <span className="badge bg-primary" style={{ padding: '6px 12px', fontSize: '12px' }}>

                    <span className="spinner-border spinner-border-sm me-1" style={{ width: '12px', height: '12px' }}></span> Validating...

                  </span>

                ) : invoiceValidation?.isFailed ? (

                  <span className="badge bg-danger" style={{ padding: '6px 12px', fontSize: '12px' }}>

                    <i className="fas fa-times-circle me-1"></i> Validation Failed

                  </span>

                ) : invoiceValidation ? (

                  <span className="badge bg-success" style={{ padding: '6px 12px', fontSize: '12px' }}>

                    <i className="fas fa-check-circle me-1"></i> All Validations Passed

                  </span>

                ) : null}

              </div>

            </div>



            <div className="asn-card-bd" style={{ paddingTop: '12px' }}>

              {/* Validation Summary Table */}

              <div style={{ overflowX: 'auto', marginBottom: '20px' }}>

                <table className="table table-sm table-bordered align-middle" style={{ marginBottom: 0, fontSize: '12.5px' }}>

                  <thead style={{ background: '#f8fafc', color: '#475569' }}>

                    <tr>

                      <th style={{ width: '220px' }}>Validation</th>

                      <th style={{ width: '140px' }}>Status</th>

                      <th>Details / Explanation</th>

                    </tr>

                  </thead>

                  <tbody>

                    <tr>

                      <td><strong>PO Number Matching</strong></td>

                      <td>

                        <span className={`badge ${invoiceValidation?.poStatus === 'Passed' ? 'bg-success' : invoiceValidation?.poStatus === 'Failed' ? 'bg-danger' : 'bg-warning text-dark'}`}>

                          {invoiceValidation?.poStatus || (invoiceExtracting ? 'Checking...' : 'Pending')}

                        </span>

                      </td>

                      <td style={{ color: invoiceValidation?.poStatus === 'Failed' ? '#dc2626' : '#334155' }}>

                        {invoiceValidation?.poMessage || (invoiceExtracting ? 'Extracting PO number from invoice...' : '—')}

                      </td>

                    </tr>

                    <tr>

                      <td><strong>Supplier Matching</strong></td>

                      <td>

                        <span className={`badge ${invoiceValidation?.supplierStatus === 'Passed' ? 'bg-success' : invoiceValidation?.supplierStatus === 'Failed' ? 'bg-danger' : 'bg-warning text-dark'}`}>

                          {invoiceValidation?.supplierStatus || (invoiceExtracting ? 'Checking...' : 'Pending')}

                        </span>

                      </td>

                      <td style={{ color: '#334155' }}>

                        {invoiceValidation?.supplierMessage || (invoiceExtracting ? 'Verifying supplier details...' : '—')}

                      </td>

                    </tr>

                    <tr>

                      <td><strong>HSN/SAC Matching</strong></td>

                      <td>

                        <span className={`badge ${invoiceValidation?.hsnStatus === 'Passed' ? 'bg-success' : invoiceValidation?.hsnStatus === 'Failed' ? 'bg-danger' : 'bg-warning text-dark'}`}>

                          {invoiceValidation?.hsnStatus || (invoiceExtracting ? 'Checking...' : 'Pending')}

                        </span>

                      </td>

                      <td style={{ color: invoiceValidation?.hsnStatus === 'Failed' ? '#dc2626' : '#334155' }}>

                        {invoiceValidation?.hsnStatus === 'Passed'

                          ? 'All invoice line HSN/SAC codes match corresponding PO items.'

                          : invoiceValidation?.hsnStatus === 'Failed'

                            ? 'One or more line items have mismatched HSN/SAC codes.'

                            : 'Pending verification'}

                      </td>

                    </tr>

                    <tr>

                      <td><strong>Material Matching</strong></td>

                      <td>

                        <span className={`badge ${invoiceValidation?.materialStatus === 'Passed' ? 'bg-success' : invoiceValidation?.materialStatus === 'Failed' ? 'bg-danger' : 'bg-warning text-dark'}`}>

                          {invoiceValidation?.materialStatus || (invoiceExtracting ? 'Checking...' : 'Pending')}

                        </span>

                      </td>

                      <td style={{ color: invoiceValidation?.materialStatus === 'Failed' ? '#dc2626' : '#334155' }}>

                        {invoiceValidation?.materialStatus === 'Passed'

                          ? 'Invoice materials match selected PO materials.'

                          : invoiceValidation?.materialStatus === 'Failed'

                            ? 'Invoice materials could not be reconciled with the selected PO.'

                            : 'Pending verification'}

                      </td>

                    </tr>

                    <tr>

                      <td><strong>Quantity Matching</strong></td>

                      <td>

                        <span className={`badge ${invoiceValidation?.qtyStatus === 'Passed' ? 'bg-success' : invoiceValidation?.qtyStatus === 'Failed' ? 'bg-danger' : 'bg-warning text-dark'}`}>

                          {invoiceValidation?.qtyStatus || (invoiceExtracting ? 'Checking...' : 'Pending')}

                        </span>

                      </td>

                      <td style={{ color: invoiceValidation?.qtyStatus === 'Failed' ? '#dc2626' : '#334155' }}>

                        {invoiceValidation?.qtyStatus === 'Passed'

                          ? 'Invoice quantities do not exceed PO ordered or remaining balances.'

                          : invoiceValidation?.qtyStatus === 'Failed'

                            ? 'Invoice quantity exceeds permissible PO quantity.'

                            : 'Pending verification'}

                      </td>

                    </tr>

                    <tr>

                      <td><strong>UOM Matching</strong></td>

                      <td>

                        <span className={`badge ${invoiceValidation?.uomStatus === 'Passed' ? 'bg-success' : invoiceValidation?.uomStatus === 'Failed' ? 'bg-danger' : 'bg-warning text-dark'}`}>

                          {invoiceValidation?.uomStatus || (invoiceExtracting ? 'Checking...' : 'Pending')}

                        </span>

                      </td>

                      <td style={{ color: '#334155' }}>

                        {invoiceValidation?.uomStatus === 'Passed' ? 'Units of Measurement are compatible.' : 'Pending or differing units.'}

                      </td>

                    </tr>

                    <tr>

                      <td><strong>Invoice Value</strong></td>

                      <td>

                        <span className={`badge ${invoiceValidation?.invoiceValueStatus === 'Passed' ? 'bg-success' : invoiceValidation?.invoiceValueStatus === 'Failed' ? 'bg-danger' : 'bg-warning text-dark'}`}>

                          {invoiceValidation?.invoiceValueStatus || (invoiceExtracting ? 'Checking...' : 'Pending')}

                        </span>

                      </td>

                      <td style={{ color: '#334155' }}>

                        {invoiceValidation?.invoiceValueMessage || 'Pending reconciliation'}

                      </td>

                    </tr>

                  </tbody>

                </table>

              </div>



              {/* Material Comparison Table (Section 9.C) */}

              {invoiceValidation?.materialComparisons && invoiceValidation.materialComparisons.length > 0 && (

                <div style={{ marginTop: '16px' }}>

                  <div style={{ fontWeight: 600, fontSize: '13px', color: '#1e293b', marginBottom: '8px' }}>

                    Material Comparison

                  </div>

                  <div style={{ overflowX: 'auto' }}>

                    <table className="table table-sm table-bordered align-middle" style={{ marginBottom: 0, fontSize: '12px' }}>

                      <thead style={{ background: '#f1f5f9', color: '#475569' }}>

                        <tr>

                          <th>Material</th>

                          <th style={{ width: '110px' }}>PO HSN</th>

                          <th style={{ width: '110px' }}>Invoice HSN</th>

                          <th style={{ width: '90px', textAlign: 'right' }}>PO Qty</th>

                          <th style={{ width: '90px', textAlign: 'right' }}>Invoice Qty</th>

                          <th style={{ width: '130px' }}>Status</th>

                        </tr>

                      </thead>

                      <tbody>

                        {invoiceValidation.materialComparisons.map((row, rIdx) => {

                          const isRowMismatch = row.status !== 'Matched';

                          return (

                            <tr key={rIdx} style={{ background: isRowMismatch ? '#fef2f2' : 'transparent' }}>

                              <td>

                                <div style={{ fontWeight: 600, color: '#1e293b' }}>{row.materialCode}</div>

                                <div style={{ fontSize: '11px', color: '#64748b' }}>{row.material}</div>

                                {row.reason && (

                                  <div style={{ fontSize: '10.5px', color: '#dc2626', marginTop: '2px' }}>

                                    <i className="fas fa-exclamation-triangle me-1"></i>{row.reason}

                                  </div>

                                )}

                              </td>

                              <td className="mono">{row.poHsn}</td>

                              <td className="mono" style={{ color: row.poHsn !== row.invHsn && row.invHsn !== '—' ? '#dc2626' : 'inherit', fontWeight: row.poHsn !== row.invHsn ? 600 : 'normal' }}>

                                {row.invHsn}

                              </td>

                              <td style={{ textAlign: 'right' }}>{row.poQty}</td>

                              <td style={{ textAlign: 'right', fontWeight: 600, color: row.invQty > row.poQty ? '#dc2626' : 'inherit' }}>

                                {row.invQty}

                              </td>

                              <td>

                                <span className={`badge ${row.status === 'Matched' ? 'bg-success' : 'bg-danger'}`}>

                                  {row.status}

                                </span>

                              </td>

                            </tr>

                          );

                        })}

                      </tbody>

                    </table>

                  </div>

                </div>

              )}

            </div>

          </div>

        )}

      </div>



      {/* History Drawer */}

      <div className={`scrim ${drawerOpen ? 'on' : ''}`} onClick={() => setDrawerOpen(false)}></div>

      <aside className={`drawer ${drawerOpen ? 'on' : ''}`} role="dialog" aria-modal="true" aria-label="ASN history for this purchase order">

        <div className="drawer-hd">

          <div>

            <h3>ASN history — {poDetails.poNumber}</h3>

            <div className="sub">{asnHistory.length} notices raised since {poDetails.poDate}</div>

          </div>

          <button className="x" onClick={() => setDrawerOpen(false)} aria-label="Close">×</button>

        </div>

        <div className="drawer-bd">

          <div className="rollup">

            <h4>How the balance was reached</h4>

            <table>

              <thead><tr><th>Line</th><th>Ordered</th><th>Received</th><th>On live ASN</th><th>Available</th></tr></thead>

              <tbody>

                {allPoLines.map((l, index) => (

                  <tr key={l.uid}>

                    <td>{index + 1} · {l.part}</td>

                    <td>{fmt(l.ordered)}</td>

                    <td>{fmt(l.received)}</td>

                    <td>{fmt(l.onLive)}</td>

                    <td style={{ color: avail(l) > 0 ? 'var(--teal-dk)' : 'var(--muted)' }}>{fmt(Math.max(avail(l), 0))}</td>

                  </tr>

                ))}

              </tbody>

            </table>

          </div>



          {asnHistoryLoading ? (

            <div className="p-4 text-center text-muted">

              <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div> Loading history...

            </div>

          ) : asnHistory.length === 0 ? (

            <div className="p-4 text-center text-muted">No ASN history found.</div>

          ) : asnHistory.map((asn) => (

            <div className="hist" key={asn.asnId || asn.asnNumber}>

              <div className="hist-hd">

                <span className="id">{formatAsnNumber(asn.asnNumber || asn.asnId || asn.id)}</span><span className="dt">{asn.dispatchDate}</span>

                <span className={`pill ${asn.status === 'RECEIVED' ? 'done' : asn.status === 'CANCELLED' ? 'dead' : 'open'}`}>

                  <span className="dot"></span>{asn.status === 'RECEIVED' ? 'Received' : asn.status === 'CANCELLED' ? 'Cancelled' : 'In transit'}

                </span>

                <span className={`eff ${asn.effect === 'CONSUMED' ? 'consumed' : asn.effect === 'RELEASED_BACK' ? 'released' : 'holds'}`}>

                  {asn.effect === 'CONSUMED' ? 'Consumed' : asn.effect === 'RELEASED_BACK' ? 'Released back' : 'Holding quantity'}

                </span>

              </div>

              <div className="hist-bd">

                <table className="hist-lines">

                  <thead><tr><th>Line</th><th>Part</th><th style={{ textAlign: 'right' }}>Qty</th><th style={{ textAlign: 'right' }}>GRN qty</th></tr></thead>

                  <tbody>

                    {asn.lines?.map(l => (

                      <tr key={l.lineNumber}>

                        <td>{l.lineNumber}</td><td>{l.partNumber}</td><td className="q">{fmt(l.quantity)}</td>

                        <td className="q">{l.grnQuantity ? fmt(l.grnQuantity) : '—'}</td>

                      </tr>

                    ))}

                  </tbody>

                </table>

                <div className="hist-meta">

                  {asn.grnNumber && <span>GRN <b>{asn.grnNumber}</b></span>}

                  {asn.invoiceNumber && <span>Invoice <b>{asn.invoiceNumber}</b>{asn.status === 'CANCELLED' ? ' cancelled' : ''}</span>}

                  {asn.ewayBill && <span>EWB <b>{asn.ewayBill}</b>{asn.status === 'CANCELLED' ? ' cancelled' : ''}</span>}

                  {asn.vehicleNumber && <span>Vehicle <b>{asn.vehicleNumber}</b></span>}

                  {asn.eta && <span>ETA <b>{asn.eta}</b></span>}

                </div>

                {asn.documents && asn.documents.length > 0 && (

                  <div className="docrow">

                    {asn.documents.map((doc, idx) => (

                      <span className="chip" key={idx}>{doc.name} <span className="ext">PDF</span></span>

                    ))}

                  </div>

                )}

                {asn.remarks && <div className="reason">{asn.remarks}</div>}

              </div>

            </div>

          ))}

        </div>

      </aside>



      {/* Sticky Footer */}

      <div className="foot">

        <div className="foot-in">

          <div className="tot">

            <div><div className="k">Lines on this ASN</div><div className="v">{tLines}</div></div>

            <div><div className="k">Total quantity</div><div className="v">{fmt(tQty)}</div></div>

            <div><div className="k">Handling units</div><div className="v">{tHu}</div></div>

          </div>

          <div className="blockers">

            {tLines === 0 ? (

              <span style={{ color: 'var(--muted)' }}>Enter a quantity on at least one line.</span>

            ) : blocked.length > 0 ? (

              <><b>Cannot submit —</b> {[...new Set(blocked)].join(", ")}.</>

            ) : (

              <span style={{ color: 'var(--green)' }}><b>Ready.</b> PO stays open after this shipment.</span>

            )}

          </div>

          <div className="foot-actions">

            {draftReferenceCode && (

              <span style={{ fontSize: '12px', background: '#e0f2fe', color: '#0369a1', padding: '5px 10px', borderRadius: '4px', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '5px' }}>

                <i className="bi bi-bookmark-check-fill"></i> Ref: {draftReferenceCode}

              </span>

            )}

            <button type="button" className="btn-asn" disabled={savingDraft} onClick={handleSaveDraft}>

              {savingDraft ? 'Saving Draft...' : 'Save draft'}

            </button>

            <button className="btn-asn btn-asn-primary" disabled={!canSubmit || loading} onClick={handleSubmit}>

              {loading ? 'Submitting...' : 'Submit ASN'}

            </button>

          </div>

        </div>

      </div>







      {/* PLMS label-print preview: an interactive HTML page (not a static document), so it stays

          a plain iframe -- SecureDocumentViewer only knows how to render a PDF/image onto canvas. */}

      {previewFile && (

        <div className="custom-modal-overlay" style={{ zIndex: 9999 }}>

          <div className="custom-modal-content" style={{ maxWidth: '800px', height: '80vh', display: 'flex', flexDirection: 'column' }}>

            <div className="custom-modal-header bg-light">

              <h5 className="custom-modal-title text-dark fw-bold">

                Preview: {previewTitle}

              </h5>

              <button className="custom-modal-close-btn" onClick={() => {

                setPreviewFile(null);

                if (isGeneratedAsn) {

                  onSuccess(successMsg);

                }

              }}>&times;</button>

            </div>

            <div className="custom-modal-body p-0" style={{ flex: 1 }}>

              <iframe src={previewFile} style={{ width: '100%', height: '100%', border: 'none' }} title="PDF Preview" />

            </div>

          </div>

        </div>

      )}



      {/* Tax Invoice Mismatch Error Modal (Section 9.D) */}

      {showMismatchModal && invoiceValidation && invoiceValidation.isFailed && (

        <div className="custom-modal-overlay" style={{ zIndex: 10000, background: 'rgba(15, 23, 42, 0.65)' }}>

          <div className="custom-modal-content" style={{ maxWidth: '580px', borderRadius: '10px', overflow: 'hidden', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)' }}>

            <div style={{ background: '#ef4444', color: '#fff', padding: '16px 20px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>

                <i className="fas fa-exclamation-triangle" style={{ fontSize: '20px' }}></i>

                <h5 style={{ margin: 0, fontWeight: 700, fontSize: '16px', color: '#fff' }}>Tax Invoice Validation Failed</h5>

              </div>

              <button

                type="button"

                onClick={() => setShowMismatchModal(false)}

                style={{ background: 'transparent', border: 'none', color: '#fff', fontSize: '20px', cursor: 'pointer', lineHeight: 1 }}

              >

                &times;

              </button>

            </div>

            <div style={{ padding: '20px', background: '#fff' }}>

              <p style={{ color: '#334155', fontSize: '13.5px', marginBottom: '16px' }}>

                The uploaded Tax Invoice contains information that does not match the selected Purchase Order.

              </p>



              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '8px', padding: '12px 16px', marginBottom: '16px', fontSize: '13px' }}>

                <div style={{ display: 'grid', gridTemplateColumns: '140px 1fr', rowGap: '8px' }}>

                  <span style={{ color: '#64748b' }}>Selected PO:</span>

                  <strong style={{ color: '#1e293b' }}>{poDetails.poNumber}</strong>



                  <span style={{ color: '#64748b' }}>Invoice PO:</span>

                  <strong style={{ color: '#dc2626' }}>{invoiceExtraction?.poNumber || 'Not Mentioned'}</strong>



                  <span style={{ color: '#64748b' }}>Invoice Number:</span>

                  <strong style={{ color: '#1e293b' }}>{invoiceExtraction?.invoiceNumber || '—'}</strong>



                  {invoiceValidation.poStatus === 'Failed' && (

                    <>

                      <span style={{ color: '#64748b' }}>Mismatch Detail:</span>

                      <span style={{ color: '#dc2626', fontWeight: 600 }}>{invoiceValidation.poMessage}</span>

                    </>

                  )}

                </div>

              </div>



              <div style={{ background: '#fffbeb', border: '1px solid #fef3c7', borderRadius: '8px', padding: '12px', fontSize: '12.5px', color: '#92400e', marginBottom: '20px' }}>

                <strong>Recommended Action:</strong>

                <ul style={{ margin: '4px 0 0 16px', padding: 0 }}>

                  <li>Ensure you have uploaded the correct invoice for PO <strong>{poDetails.poNumber}</strong>.</li>

                  <li>Click <strong>Replace Tax Invoice</strong> below to choose the correct PDF.</li>

                  <li>Contact the Aequim team if you believe the PO number or HSN on the invoice is correct.</li>

                </ul>

              </div>



              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>

                <label

                  htmlFor="file-taxInvoiceAttached"

                  className="btn btn-primary"

                  onClick={() => setShowMismatchModal(false)}

                  style={{ marginBottom: 0, cursor: 'pointer', padding: '8px 16px', fontSize: '13px', fontWeight: 600 }}

                >

                  <i className="fas fa-upload me-1"></i> Replace Tax Invoice

                </label>

                <button

                  type="button"

                  className="btn btn-outline-secondary"

                  onClick={() => setShowMismatchModal(false)}

                  style={{ padding: '8px 16px', fontSize: '13px' }}

                >

                  Close &amp; Review

                </button>

              </div>

            </div>

          </div>

        </div>

      )}



      <SecureDocumentViewer

        show={!!previewLocalFile}

        file={previewLocalFile}

        title={previewTitle}

        onClose={() => setPreviewLocalFile(null)}

      />

    </div>

  );

};



export default NewAsnWizard;