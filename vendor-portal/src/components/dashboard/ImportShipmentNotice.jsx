import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import BackButton from '../common/BackButton';
import './ImportShipmentNotice.css';

const DEFAULT_INDIAN_PORTS = [
  { value: '', label: 'Choose...' },
  { value: 'INNSA', label: 'Nhava Sheva (JNPT) - INNSA' },
  { value: 'INMAA1', label: 'Chennai Sea Port - INMAA1' },
  { value: 'INMUN1', label: 'Mundra Port - INMUN1' },
  { value: 'INCCU1', label: 'Kolkata Port - INCCU1' },
  { value: 'INCOK1', label: 'Cochin Port - INCOK1' },
  { value: 'INBLR4', label: 'Bengaluru Air Cargo - INBLR4' },
  { value: 'INDEL4', label: 'Delhi Air Cargo - INDEL4' },
  { value: 'INBOM4', label: 'Mumbai Air Cargo - INBOM4' },
  { value: 'INMAA4', label: 'Chennai Air Cargo - INMAA4' },
  { value: 'INHYD4', label: 'Hyderabad Air Cargo - INHYD4' }
];

const DEFAULT_ORIGIN_COUNTRIES = [
  'China',
  'Taiwan',
  'Germany',
  'United States',
  'Japan',
  'South Korea',
  'Vietnam',
  'Singapore',
  'Malaysia',
  'Thailand',
  'India',
  'United Kingdom',
  'France',
  'Italy'
];

const SAMPLE_ORDERS = [
  {
    poNumber: '4500020114',
    label: '4500020114 - FOB Shenzhen ($50,000)',
    currency: 'USD',
    incoterm: 'FOB — Free on board',
    portOfLoading: 'Shenzhen Port',
    originCountry: 'China',
    lines: [
      {
        line: 10,
        part: 'RTM-4G-220',
        desc: '4G router modules',
        openQty: 500,
        qtyNow: 0,
        unitPrice: 12.4,
        hsCode: '85176290',
        origin: 'China'
      },
      {
        line: 20,
        part: 'PSU-24V-60',
        desc: '24 V 60 W power supplies',
        openQty: 250,
        qtyNow: 0,
        unitPrice: 3.15,
        hsCode: '85044090',
        origin: 'China'
      }
    ]
  },
  {
    poNumber: '4500020118',
    label: '4500020118 - CIF Hamburg ($78,200)',
    currency: 'EUR',
    incoterm: 'CIF — Cost, Insurance & Freight',
    portOfLoading: 'Hamburg Port',
    originCountry: 'Germany',
    lines: [
      {
        line: 10,
        part: 'DRV-SERVO-800',
        desc: 'Industrial Servo Drive 800W',
        openQty: 100,
        qtyNow: 0,
        unitPrice: 320.0,
        hsCode: '85015200',
        origin: 'Germany'
      },
      {
        line: 20,
        part: 'ENC-OPT-5000',
        desc: 'High Precision Optical Encoders',
        openQty: 150,
        qtyNow: 0,
        unitPrice: 65.5,
        hsCode: '90318000',
        origin: 'Germany'
      }
    ]
  },
  {
    poNumber: '4500020125',
    label: '4500020125 - EXW Taipei ($32,400)',
    currency: 'USD',
    incoterm: 'EXW — Ex Works',
    portOfLoading: 'Taipei Port',
    originCountry: 'Taiwan',
    lines: [
      {
        line: 10,
        part: 'MCU-ARM-STM32',
        desc: '32-bit Microcontroller ICs',
        openQty: 2000,
        qtyNow: 0,
        unitPrice: 4.8,
        hsCode: '85423100',
        origin: 'Taiwan'
      }
    ]
  }
];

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
        className="import-input-control"
        style={{
          width: '100%',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          minHeight: '34px',
          backgroundColor: '#fff',
          border: isOpen ? '1px solid #293383' : '1px solid #cbd5e1'
        }}
        onClick={() => setIsOpen(!isOpen)}
      >
        {(!selectedValues || selectedValues.length === 0) ? (
          <span style={{ color: '#94a3b8', fontSize: '12px' }}>{placeholder}</span>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', padding: '2px 0', width: '100%' }}>
            {selectedValues.map(val => (
              <span
                key={val}
                style={{
                  background: '#eef0fb',
                  border: '1px solid #293383',
                  padding: '2px 6px',
                  borderRadius: '4px',
                  fontSize: '11px',
                  color: '#1f2766',
                  fontWeight: 500
                }}
              >
                {options.find(o => o.value === val)?.label || val}
              </span>
            ))}
          </div>
        )}
      </div>
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            background: '#fff',
            border: '1px solid #cbd5e1',
            zIndex: 1000,
            maxHeight: '200px',
            overflowY: 'auto',
            boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
            borderRadius: '6px',
            marginTop: '2px'
          }}
        >
          {options.length === 0 ? (
            <div style={{ padding: '8px 12px', fontSize: '12px', color: '#94a3b8', textAlign: 'center' }}>
              No shipping materials available
            </div>
          ) : (
            options.map(opt => (
              <div
                key={opt.value}
                style={{
                  padding: '8px 12px',
                  borderBottom: '1px solid #f1f5f9',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  background: (selectedValues || []).includes(opt.value) ? '#eef0fb' : '#fff'
                }}
                onClick={() => toggle(opt.value)}
              >
                <input
                  type="checkbox"
                  checked={(selectedValues || []).includes(opt.value)}
                  readOnly
                  style={{ cursor: 'pointer' }}
                />
                <span style={{ fontSize: '12px', userSelect: 'none', color: '#1e293b' }}>{opt.label}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};

export default function ImportShipmentNotice({ onBack, onSuccess }) {
  // Generate a realistic Notice Code like IMP-261013-JXDT
  const [noticeCode] = useState(() => {
    const today = new Date();
    const yy = String(today.getFullYear()).slice(-2);
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    const randLetters = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `IMP-${yy}${mm}${dd}-${randLetters}`;
  });

  // User identity
  const [userName, setUserName] = useState('Wei Zhang');
  const [vendorOrg, setVendorOrg] = useState('Shenzhen Brightline Electronics Co., Ltd');

  useEffect(() => {
    try {
      const userStr = localStorage.getItem('user_data');
      if (userStr) {
        const u = JSON.parse(userStr);
        if (u.name || u.username) setUserName(u.name || u.username);
        if (u.vendor_name || u.company_name) setVendorOrg(u.vendor_name || u.company_name);
      }
    } catch (e) { }
  }, []);

  // Available POs (combining samples with any real POs if fetched)
  const [orders, setOrders] = useState(SAMPLE_ORDERS);
  const [selectedPoNumber, setSelectedPoNumber] = useState(SAMPLE_ORDERS[0].poNumber);

  // Section 1: Order and invoice state
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [incoterm, setIncoterm] = useState('FOB — Free on board');

  // Section 2: Lines shipping state
  const [lines, setLines] = useState(SAMPLE_ORDERS[0].lines);

  // Section 3: Transport state
  const [transportMode, setTransportMode] = useState('Sea');
  const [portOfLoading, setPortOfLoading] = useState('');
  const [portOfDischarge, setPortOfDischarge] = useState('');
  const [blNumber, setBlNumber] = useState('');
  const [shippedOnBoardDate, setShippedOnBoardDate] = useState('');
  const [vesselVoyage, setVesselVoyage] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [departsDate, setDepartsDate] = useState('');
  const [arrivesDate, setArrivesDate] = useState('');
  const [packagesCount, setPackagesCount] = useState('');
  const [grossWeight, setGrossWeight] = useState('');
  const [netWeight, setNetWeight] = useState('');
  const [showChecklist, setShowChecklist] = useState(false);

  // Package Details state
  const [packageDetails, setPackageDetails] = useState([]);

  const handlePackagesCountChange = (val) => {
    setPackagesCount(val);
    const num = parseInt(val, 10);
    if (!isNaN(num) && num > 0) {
      setPackageDetails(prev => {
        const newPackages = [...prev];
        while (newPackages.length < num) {
          newPackages.push({
            packageNumber: newPackages.length + 1,
            materialDetails: [],
            quantities: {},
            netWeight: '',
            grossWeight: '',
            length: '',
            height: '',
            breadth: ''
          });
        }
        if (newPackages.length > num) {
          newPackages.length = num;
        }
        return newPackages;
      });
    } else {
      setPackageDetails([]);
    }
  };

  const handlePackageChange = (index, field, value) => {
    setPackageDetails(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };

      // Auto-recalculate gross/net weight
      if (field === 'grossWeight' || field === 'netWeight') {
        const totalGross = updated.reduce((sum, p) => sum + (parseFloat(p.grossWeight) || 0), 0);
        const totalNet = updated.reduce((sum, p) => sum + (parseFloat(p.netWeight) || 0), 0);
        if (totalGross > 0) setGrossWeight(String(totalGross));
        if (totalNet > 0) setNetWeight(String(totalNet));
      }
      return updated;
    });
  };

  const handleAddPackage = () => {
    setPackageDetails(prev => {
      const nextNum = prev.length + 1;
      const updated = [
        ...prev,
        {
          packageNumber: nextNum,
          materialDetails: [],
          quantities: {},
          netWeight: '',
          grossWeight: '',
          length: '',
          height: '',
          breadth: ''
        }
      ];
      setPackagesCount(String(updated.length));
      return updated;
    });
  };

  const handleRemovePackage = (index) => {
    setPackageDetails(prev => {
      const filtered = prev.filter((_, idx) => idx !== index).map((p, idx) => ({
        ...p,
        packageNumber: idx + 1
      }));
      setPackagesCount(String(filtered.length));
      return filtered;
    });
  };

  const getAvailableOptionsForPackage = (pkgIndex) => {
    return lines
      .filter(l => l && (parseFloat(l.qtyNow) > 0 || l.openQty > 0))
      .map(l => ({
        value: `${l.part}`,
        label: `${l.part} - ${l.desc}`
      }));
  };

  // Section 4: Documents state
  const [docs, setDocs] = useState({
    commercialInvoice: null,
    packingList: null,
    billOfLading: null,
    certOfOrigin: null,
    insuranceCert: null,
    otherDocs: null
  });

  // UI state
  const [touched, setTouched] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [toastMsg, setToastMsg] = useState(null);
  const [showSuccessModal, setShowSuccessModal] = useState(false);

  // Load real POs if available from backend
  useEffect(() => {
    const fetchPOs = async () => {
      try {
        const token = localStorage.getItem('auth_token');
        const res = await axios.get('/api/vendor/purchase-orders', {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        const fetched = res.data?.orders || res.data?.content || res.data || [];
        if (Array.isArray(fetched) && fetched.length > 0) {
          const formatted = fetched.map(po => {
            const num = po.poNumber || po.po_number || po.id;
            const cur = po.currency || 'USD';
            const inc = po.incoterm || 'FOB — Free on board';
            const mappedLines = (po.items || po.lines || []).map((it, idx) => ({
              line: it.lineItemNumber || it.lineNumber || (idx + 1) * 10,
              part: it.materialNumber || it.partNumber || it.part_number || `PART-${idx + 1}`,
              desc: it.description || it.materialDescription || 'Component item',
              openQty: parseFloat(it.openQuantity || it.quantity || 100),
              qtyNow: 0,
              unitPrice: parseFloat(it.unitPrice || it.rate || 10.0),
              hsCode: it.hsCode || it.hsnCode || '85176290',
              origin: 'China'
            }));
            return {
              poNumber: String(num),
              label: `${num} - ${inc} (${cur})`,
              currency: cur,
              incoterm: inc,
              portOfLoading: '',
              originCountry: 'China',
              lines: mappedLines.length > 0 ? mappedLines : SAMPLE_ORDERS[0].lines
            };
          });
          // Merge fetched POs with sample POs
          setOrders([...formatted, ...SAMPLE_ORDERS]);
        }
      } catch (e) {
        // Fallback to sample orders
      }
    };
    fetchPOs();
  }, []);

  // When PO changes, sync lines and details
  const handlePoChange = (poNum) => {
    setSelectedPoNumber(poNum);
    const order = orders.find(o => o.poNumber === poNum);
    if (order) {
      setCurrency(order.currency || 'USD');
      setIncoterm(order.incoterm || 'FOB — Free on board');
      if (order.portOfLoading && !portOfLoading) {
        setPortOfLoading(order.portOfLoading);
      }
      setLines(order.lines.map(l => ({ ...l, qtyNow: 0 })));
    }
  };

  const handleQtyChange = (index, val) => {
    const num = Math.max(0, parseFloat(val) || 0);
    setLines(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], qtyNow: num };
      return copy;
    });
  };

  const handleLineFieldChange = (index, field, val) => {
    setLines(prev => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: val };
      return copy;
    });
  };

  const handleAddLine = () => {
    const nextLineNum = (lines.length + 1) * 10;
    setLines(prev => [
      ...prev,
      {
        line: nextLineNum,
        part: `NEW-PART-${nextLineNum}`,
        desc: 'Additional shipping item',
        openQty: 100,
        qtyNow: 0,
        unitPrice: 10.0,
        hsCode: '85176290',
        origin: 'China',
        isCustom: true
      }
    ]);
  };

  const handleRemoveLine = (index) => {
    setLines(prev => prev.filter((_, idx) => idx !== index));
  };

  // Document attachment helpers
  const fileInputRefs = {
    commercialInvoice: useRef(null),
    packingList: useRef(null),
    billOfLading: useRef(null),
    certOfOrigin: useRef(null),
    insuranceCert: useRef(null),
    otherDocs: useRef(null)
  };

  const handleFileUpload = (docKey, e) => {
    const file = e.target.files?.[0];
    if (file) {
      if (file.size > 20 * 1024 * 1024) {
        alert('File size exceeds the 20 MB limit.');
        return;
      }
      setDocs(prev => ({ ...prev, [docKey]: file }));
    }
  };

  const handleRemoveDoc = (docKey) => {
    setDocs(prev => ({ ...prev, [docKey]: null }));
    if (fileInputRefs[docKey].current) {
      fileInputRefs[docKey].current.value = '';
    }
  };

  // Mark a field as touched on blur/interaction
  const markTouched = (fieldName) => {
    setTouched(prev => ({ ...prev, [fieldName]: true }));
  };

  // Total lines with qty > 0
  const shippingLinesCount = lines.filter(l => (parseFloat(l.qtyNow) || 0) > 0).length;
  const totalShippingQty = lines.reduce((acc, l) => acc + (parseFloat(l.qtyNow) || 0), 0);
  const totalInvoiceVal = lines.reduce((acc, l) => acc + ((parseFloat(l.qtyNow) || 0) * (parseFloat(l.unitPrice) || 0)), 0);

  // Field validations
  const isInvoiceNumValid = invoiceNumber.trim().length > 0;
  const isInvoiceDateValid = invoiceDate.trim().length > 0;
  const isShippingQtyValid = shippingLinesCount > 0;
  const isPortOfLoadingValid = portOfLoading.trim().length > 0;
  const isPortOfDischargeValid = portOfDischarge.trim().length > 0;
  const isBlNumberValid = /^[a-zA-Z0-9\-_]{6,20}$/.test(blNumber.trim());
  const isShippedDateValid = shippedOnBoardDate.trim().length > 0;
  const isVesselValid = vesselVoyage.trim().length > 0;
  const isDepartsValid = departsDate.trim().length > 0;
  const isArrivesValid = arrivesDate.trim().length > 0;
  const isPackagesValid = parseFloat(packagesCount) > 0;
  const isGrossWeightValid = parseFloat(grossWeight) > 0;
  const isDocInvoiceValid = !!docs.commercialInvoice;
  const isDocPackingValid = !!docs.packingList;
  const isDocBlValid = !!docs.billOfLading;

  // The 15 Rules Checklist
  const checklist = [
    {
      id: 'invNum',
      label: 'Enter the commercial invoice number.',
      valid: isInvoiceNumValid,
      targetRef: 'ref-invoiceNumber'
    },
    {
      id: 'invDate',
      label: 'Enter the commercial invoice date.',
      valid: isInvoiceDateValid,
      targetRef: 'ref-invoiceDate'
    },
    {
      id: 'lineQty',
      label: 'Ship at least one line — enter a quantity.',
      valid: isShippingQtyValid,
      targetRef: 'ref-shippingTable'
    },
    {
      id: 'loadingPort',
      label: 'Enter the port or airport of loading.',
      valid: isPortOfLoadingValid,
      targetRef: 'ref-portOfLoading'
    },
    {
      id: 'dischargePort',
      label: 'Choose the Indian port of discharge.',
      valid: isPortOfDischargeValid,
      targetRef: 'ref-portOfDischarge'
    },
    {
      id: 'blNum',
      label: 'The bill of lading number must be 6–20 letters or digits.',
      valid: isBlNumberValid,
      targetRef: 'ref-blNumber'
    },
    {
      id: 'shippedDate',
      label: 'Enter the shipped-on-board date.',
      valid: isShippedDateValid,
      targetRef: 'ref-shippedDate'
    },
    {
      id: 'vessel',
      label: 'Enter the vessel and voyage.',
      valid: isVesselValid,
      targetRef: 'ref-vesselVoyage'
    },
    {
      id: 'departDate',
      label: 'Enter the departure date.',
      valid: isDepartsValid,
      targetRef: 'ref-departsDate'
    },
    {
      id: 'arriveDate',
      label: 'Enter the expected arrival date.',
      valid: isArrivesValid,
      targetRef: 'ref-arrivesDate'
    },
    {
      id: 'packages',
      label: 'Enter the number of packages.',
      valid: isPackagesValid,
      targetRef: 'ref-packagesCount'
    },
    {
      id: 'grossWt',
      label: 'Enter the gross weight.',
      valid: isGrossWeightValid,
      targetRef: 'ref-grossWeight'
    },
    {
      id: 'docInvoice',
      label: 'Attach the commercial invoice.',
      valid: isDocInvoiceValid,
      targetRef: 'ref-docInvoice'
    },
    {
      id: 'docPacking',
      label: 'Attach the packing list.',
      valid: isDocPackingValid,
      targetRef: 'ref-docPacking'
    },
    {
      id: 'docBl',
      label: 'Attach the bill of lading.',
      valid: isDocBlValid,
      targetRef: 'ref-docBl'
    }
  ];

  const pendingIssues = checklist.filter(item => !item.valid);
  const fixCount = pendingIssues.length;
  const isFormComplete = fixCount === 0;

  // Scroll to field on checklist item click
  const scrollToField = (refId) => {
    const el = document.getElementById(refId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus?.();
    }
  };

  // Draft saving
  const handleSaveDraft = () => {
    const draftData = {
      noticeCode,
      selectedPoNumber,
      invoiceNumber,
      invoiceDate,
      currency,
      incoterm,
      lines,
      transportMode,
      portOfLoading,
      portOfDischarge,
      blNumber,
      shippedOnBoardDate,
      vesselVoyage,
      departsDate,
      arrivesDate,
      packagesCount,
      grossWeight,
      netWeight,
      packageDetails,
      savedAt: new Date().toISOString()
    };
    try {
      localStorage.setItem(`import_draft_${noticeCode}`, JSON.stringify(draftData));
      setToastMsg('Draft saved successfully to this browser.');
      setTimeout(() => setToastMsg(null), 3500);
    } catch (e) {
      alert('Could not save draft locally.');
    }
  };

  // Submit action
  const handleSubmit = async () => {
    // Validate key fields
    if (!invoiceNumber.trim()) {
      alert('Please enter the Commercial Invoice Number.');
      scrollToField('ref-invoiceNumber');
      return;
    }
    if (shippingLinesCount === 0) {
      alert('Please ship at least one line — enter a quantity in Section 2.');
      scrollToField('ref-shippingTable');
      return;
    }
    if (!vehicleNumber.trim()) {
      alert('Please enter the Vehicle Number (e.g. HR 26 KA 7845) in Section 3 for Gate Entry.');
      scrollToField('ref-vehicleNumber');
      return;
    }
    if (!docs.commercialInvoice) {
      alert('Please attach the Commercial Invoice in Section 4.');
      scrollToField('ref-docInvoice');
      return;
    }

    setSubmitting(true);
    const token = localStorage.getItem('auth_token');
    const userDataStr = localStorage.getItem('user_data');
    let userId = 1;
    let vendorBp = '';
    if (userDataStr) {
      try {
        const userData = JSON.parse(userDataStr);
        userId = userData.id || userData.userId || 1;
        vendorBp = userData.bpNo || userData.vendorBpno || userData.companyCode || '';
      } catch (e) { }
    }

    // Build payload matching backend ASN structure
    const payload = {
      po_id: selectedPoNumber,
      vendor_bpno: selectedPo?.vendorBpno || selectedPo?.vendorCode || vendorBp || '',
      shipment_details: {
        invoice_number: invoiceNumber,
        invoice_date: invoiceDate,
        dispatch_date: departsDate,
        expected_delivery: arrivesDate,
        vehicle_number: vehicleNumber ? vehicleNumber.trim() : null,
        packaging: 'Packages',
        no_of_packages: packagesCount ? parseInt(packagesCount, 10) : packageDetails.length,
        gross_weight: grossWeight ? `${grossWeight} KG` : null,
        net_weight: netWeight ? `${netWeight} KG` : null,
        is_import: true,
        mode_of_transport: transportMode,
        port_of_loading: portOfLoading,
        port_of_discharge: portOfDischarge,
        bill_of_lading_number: blNumber,
        shipped_on_board_date: shippedOnBoardDate,
        vessel_voyage: vesselVoyage
      },
      packages: packageDetails.map(p => ({
        package_number: p.packageNumber,
        material_details: Array.isArray(p.materialDetails) ? p.materialDetails.join(', ') : p.materialDetails,
        quantity: Object.values(p.quantities || {}).reduce((sum, q) => sum + (parseFloat(q) || 0), 0),
        net_weight: p.netWeight ? parseFloat(p.netWeight) : null,
        gross_weight: p.grossWeight ? parseFloat(p.grossWeight) : null,
        length: p.length ? parseFloat(p.length) : null,
        height: p.height ? parseFloat(p.height) : null,
        breadth: p.breadth ? parseFloat(p.breadth) : null
      })),
      items: lines
        .filter(l => (parseFloat(l.qtyNow) || 0) > 0)
        .map(l => ({
          line_number: l.line,
          part_number: l.part,
          description: l.desc,
          quantity_shipped: parseFloat(l.qtyNow),
          unit_price: parseFloat(l.unitPrice) || null,
          hs_code: l.hsCode,
          origin_country: l.origin
        }))
    };

    try {
      const submitFormData = new FormData();
      submitFormData.append('asnData', JSON.stringify(payload));
      if (docs.commercialInvoice) {
        submitFormData.append('commercialInvoice', docs.commercialInvoice);
        submitFormData.append('taxInvoiceAttached', docs.commercialInvoice);
      }
      if (docs.packingList) {
        submitFormData.append('packingList', docs.packingList);
        submitFormData.append('packingListAttached', docs.packingList);
      }
      if (docs.billOfLading) submitFormData.append('billOfLading', docs.billOfLading);
      if (docs.certOfOrigin) submitFormData.append('certOfOrigin', docs.certOfOrigin);
      if (docs.insuranceCert) submitFormData.append('insuranceCert', docs.insuranceCert);

      // Save to backend
      await axios.post('/api/vendor/asns', submitFormData, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'X-User-Id': userId,
          'Content-Type': 'multipart/form-data'
        }
      });

      setShowSuccessModal(true);
    } catch (err) {
      console.error('Import ASN submission failed:', err);
      const errMsg = err.response?.data?.statusMsg || err.response?.data?.message || err.message;
      alert('An error occurred while submitting: ' + errMsg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="import-desk-container fade-in-slide">
      {/* Main Content Wrap */}
      <div className="import-page-wrapper">
        <BackButton onClick={onBack} label="Back to ASNs" className="mb-3" />
        {/* Toast Alert */}
        {toastMsg && (
          <div className="alert alert-success d-flex align-items-center mb-4 shadow-sm" role="alert">
            <i className="fas fa-check-circle me-2"></i>
            <div>{toastMsg}</div>
          </div>
        )}

        {/* Page Title */}
        <div className="import-page-header">
          <div className="import-header-title-row">
            <h1 className="import-main-title">Shipment notice</h1>
            <span className="import-notice-code-pill">{noticeCode}</span>
          </div>
          <div className="import-header-subtitle">
            Tell us what is shipping against which order, enter vehicle details for gate entry, and attach the shipping documents.
          </div>
        </div>

        {/* Form Grid */}
        <div className={`import-grid-layout ${showChecklist ? 'with-sidebar' : ''}`}>
          {/* Left Column: Sections 1-4 */}
          <div className="import-form-column">
            {/* 1. Order and invoice */}
            <div className="import-card-section">
              <div className="import-section-header">
                <div className="import-section-title-wrap">
                  <span className="import-section-num">1</span>
                  <h2 className="import-section-title">Order and invoice</h2>
                </div>
              </div>
              <div className="import-section-body">
                <div className="row g-3">
                  <div className="col-md-6 col-12">
                    <div className="import-form-group">
                      <label className="import-form-label">Purchase order</label>
                      <select
                        id="ref-purchaseOrder"
                        className="import-input-control"
                        value={selectedPoNumber}
                        onChange={(e) => handlePoChange(e.target.value)}
                      >
                        {orders.map((po) => (
                          <option key={po.poNumber} value={po.poNumber}>
                            {po.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="col-md-6 col-12">
                    <div className="import-form-group">
                      <label className="import-form-label">Commercial invoice number</label>
                      <input
                        id="ref-invoiceNumber"
                        type="text"
                        placeholder="e.g. INV-2026-8890"
                        className={`import-input-control ${!isInvoiceNumValid && (touched.invNum || invoiceNumber) ? 'has-error' : ''}`}
                        value={invoiceNumber}
                        onChange={(e) => setInvoiceNumber(e.target.value)}
                        onBlur={() => markTouched('invNum')}
                      />
                      {!isInvoiceNumValid && touched.invNum && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the commercial invoice number.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-6 col-12">
                    <div className="import-form-group">
                      <label className="import-form-label">Invoice date</label>
                      <input
                        id="ref-invoiceDate"
                        type="date"
                        className={`import-input-control ${!isInvoiceDateValid && (touched.invDate || invoiceDate) ? 'has-error' : ''}`}
                        value={invoiceDate}
                        onChange={(e) => setInvoiceDate(e.target.value)}
                        onBlur={() => markTouched('invDate')}
                      />
                      {!isInvoiceDateValid && touched.invDate && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the commercial invoice date.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-6 col-12">
                    <div className="import-form-group">
                      <label className="import-form-label">Currency</label>
                      <select
                        className="import-input-control"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                      >
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                        <option value="CNY">CNY (¥)</option>
                        <option value="JPY">JPY (¥)</option>
                        <option value="INR">INR (₹)</option>
                        <option value="SGD">SGD (S$)</option>
                      </select>
                    </div>
                  </div>

                  <div className="col-md-12 col-12">
                    <div className="import-form-group mb-0">
                      <label className="import-form-label">Incoterm</label>
                      <select
                        className="import-input-control"
                        value={incoterm}
                        onChange={(e) => setIncoterm(e.target.value)}
                      >
                        <option value="FOB — Free on board">FOB — Free on board</option>
                        <option value="CIF — Cost, Insurance & Freight">CIF — Cost, Insurance & Freight</option>
                        <option value="EXW — Ex Works">EXW — Ex Works</option>
                        <option value="CFR — Cost and Freight">CFR — Cost and Freight</option>
                        <option value="CIP — Carriage and Insurance Paid">CIP — Carriage and Insurance Paid</option>
                        <option value="DAP — Delivered at Place">DAP — Delivered at Place</option>
                        <option value="DDP — Delivered Duty Paid">DDP — Delivered Duty Paid</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 2. What is shipping */}
            <div className="import-card-section" id="ref-shippingTable">
              <div className="import-section-header">
                <div>
                  <div className="import-section-title-wrap">
                    <span className="import-section-num">2</span>
                    <h2 className="import-section-title">What is shipping</h2>
                  </div>
                  <div className="import-section-subtitle">
                    Enter the quantity on this shipment for each order line. Leave 0 for lines not shipping now.
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary fw-semibold"
                  style={{ fontSize: '12px' }}
                  onClick={handleAddLine}
                >
                  <i className="fas fa-plus me-1"></i> Add item
                </button>
              </div>

              <div className="import-section-body p-0">
                <div className="import-table-wrap m-0 border-0">
                  <table className="import-table">
                    <thead>
                      <tr>
                        <th style={{ width: '50px' }}>Line</th>
                        <th>Part</th>
                        <th className="text-end" style={{ width: '110px' }}>Open on order</th>
                        <th className="text-center" style={{ width: '100px' }}>Qty now</th>
                        <th className="text-end" style={{ width: '110px' }}>Unit price ({currency})</th>
                        <th style={{ width: '110px' }}>HS code</th>
                        <th style={{ width: '130px' }}>Origin</th>
                        {lines.some(l => l.isCustom) && <th style={{ width: '40px' }}></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l, index) => (
                        <tr key={index}>
                          <td className="fw-semibold text-muted">{l.line}</td>
                          <td>
                            <div className="import-part-code">{l.part}</div>
                            <div className="import-part-desc">{l.desc}</div>
                          </td>
                          <td className="text-end fw-semibold text-dark">{l.openQty}</td>
                          <td className="text-center">
                            <input
                              type="number"
                              min="0"
                              max={l.openQty}
                              className={`import-input-control import-qty-input ${parseFloat(l.qtyNow) > 0 ? 'border-primary' : ''}`}
                              value={l.qtyNow}
                              onChange={(e) => handleQtyChange(index, e.target.value)}
                              onBlur={() => markTouched('lineQty')}
                            />
                          </td>
                          <td className="text-end fw-medium">{parseFloat(l.unitPrice).toFixed(2)}</td>
                          <td>
                            <input
                              type="text"
                              className="import-input-control py-1 px-2 text-center"
                              style={{ width: '95px', fontSize: '12px' }}
                              value={l.hsCode}
                              onChange={(e) => handleLineFieldChange(index, 'hsCode', e.target.value)}
                            />
                          </td>
                          <td>
                            <select
                              className="import-input-control py-1 px-2"
                              style={{ fontSize: '12px' }}
                              value={l.origin}
                              onChange={(e) => handleLineFieldChange(index, 'origin', e.target.value)}
                            >
                              {DEFAULT_ORIGIN_COUNTRIES.map((c) => (
                                <option key={c} value={c}>{c}</option>
                              ))}
                            </select>
                          </td>
                          {lines.some(l => l.isCustom) && (
                            <td className="text-center">
                              {l.isCustom && (
                                <button
                                  type="button"
                                  className="btn btn-sm text-danger p-0 border-0"
                                  onClick={() => handleRemoveLine(index)}
                                  title="Remove line"
                                >
                                  <i className="fas fa-trash-alt"></i>
                                </button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="import-table-footer">
                  <div className="d-flex align-items-center gap-3">
                    <span className="text-muted small">
                      Shipping Lines: <strong className="text-dark">{shippingLinesCount}</strong>
                    </span>
                    <span className="text-muted small">
                      Total Units: <strong className="text-dark">{totalShippingQty}</strong>
                    </span>
                  </div>
                  <div>
                    <span className="text-muted small me-2">Invoice Subtotal:</span>
                    <strong className="text-primary fs-14">
                      {currency} {totalInvoiceVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </strong>
                  </div>
                </div>

                {!isShippingQtyValid && touched.lineQty && (
                  <div className="p-3 pt-2">
                    <div className="import-field-error">
                      <i className="fas fa-exclamation-circle"></i> Ship at least one line — enter a quantity.
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* 3. Transport */}
            <div className="import-card-section">
              <div className="import-section-header">
                <div className="import-section-title-wrap">
                  <span className="import-section-num">3</span>
                  <h2 className="import-section-title">Transport</h2>
                </div>
              </div>
              <div className="import-section-body">
                <div className="row g-3">
                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">Mode</label>
                      <select
                        className="import-input-control"
                        value={transportMode}
                        onChange={(e) => setTransportMode(e.target.value)}
                      >
                        <option value="Sea">Sea</option>
                        <option value="Air">Air</option>
                        <option value="Road">Road</option>
                        <option value="Rail">Rail</option>
                        <option value="Courier">Courier / Express</option>
                      </select>
                    </div>
                  </div>

                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">
                        Vehicle No. <span className="text-danger">*</span>
                      </label>
                      <input
                        id="ref-vehicleNumber"
                        type="text"
                        placeholder="e.g. HR 26 KA 7845"
                        className="import-input-control"
                        value={vehicleNumber}
                        onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                      />
                      <small className="text-muted" style={{ fontSize: '11px', display: 'block', marginTop: '2px' }}>
                        For Gate Entry verification
                      </small>
                    </div>
                  </div>

                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">Port of loading</label>
                      <input
                        id="ref-portOfLoading"
                        type="text"
                        placeholder="e.g. Shenzhen Port"
                        className={`import-input-control ${!isPortOfLoadingValid && touched.loadingPort ? 'has-error' : ''}`}
                        value={portOfLoading}
                        onChange={(e) => setPortOfLoading(e.target.value)}
                        onBlur={() => markTouched('loadingPort')}
                      />
                      {!isPortOfLoadingValid && touched.loadingPort && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the port or airport of loading.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">Indian port of discharge</label>
                      <select
                        id="ref-portOfDischarge"
                        className={`import-input-control ${!isPortOfDischargeValid && touched.dischargePort ? 'has-error' : ''}`}
                        value={portOfDischarge}
                        onChange={(e) => setPortOfDischarge(e.target.value)}
                        onBlur={() => markTouched('dischargePort')}
                      >
                        {DEFAULT_INDIAN_PORTS.map((p) => (
                          <option key={p.value} value={p.value}>{p.label}</option>
                        ))}
                      </select>
                      {!isPortOfDischargeValid && touched.dischargePort && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Choose the Indian port of discharge.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">Bill of lading number</label>
                      <input
                        id="ref-blNumber"
                        type="text"
                        placeholder="6-20 alphanumeric"
                        className={`import-input-control ${!isBlNumberValid && touched.blNum ? 'has-error' : ''}`}
                        value={blNumber}
                        onChange={(e) => setBlNumber(e.target.value)}
                        onBlur={() => markTouched('blNum')}
                      />
                      {!isBlNumberValid && touched.blNum && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> The bill of lading number must be 6–20 letters or digits.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">Shipped-on-board date</label>
                      <input
                        id="ref-shippedDate"
                        type="date"
                        className={`import-input-control ${!isShippedDateValid && touched.shippedDate ? 'has-error' : ''}`}
                        value={shippedOnBoardDate}
                        onChange={(e) => setShippedOnBoardDate(e.target.value)}
                        onBlur={() => markTouched('shippedDate')}
                      />
                      {!isShippedDateValid && touched.shippedDate && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the shipped-on-board date.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">Vessel and voyage</label>
                      <input
                        id="ref-vesselVoyage"
                        type="text"
                        placeholder="e.g. EVER GIVEN / V.042W"
                        className={`import-input-control ${!isVesselValid && touched.vessel ? 'has-error' : ''}`}
                        value={vesselVoyage}
                        onChange={(e) => setVesselVoyage(e.target.value)}
                        onBlur={() => markTouched('vessel')}
                      />
                      {!isVesselValid && touched.vessel && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the vessel and voyage.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">Departs</label>
                      <input
                        id="ref-departsDate"
                        type="date"
                        className={`import-input-control ${!isDepartsValid && touched.departDate ? 'has-error' : ''}`}
                        value={departsDate}
                        onChange={(e) => setDepartsDate(e.target.value)}
                        onBlur={() => markTouched('departDate')}
                      />
                      {!isDepartsValid && touched.departDate && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the departure date.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-3 col-6">
                    <div className="import-form-group">
                      <label className="import-form-label">Arrives in India</label>
                      <input
                        id="ref-arrivesDate"
                        type="date"
                        className={`import-input-control ${!isArrivesValid && touched.arriveDate ? 'has-error' : ''}`}
                        value={arrivesDate}
                        onChange={(e) => setArrivesDate(e.target.value)}
                        onBlur={() => markTouched('arriveDate')}
                      />
                      {!isArrivesValid && touched.arriveDate && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the expected arrival date.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-4 col-12">
                    <div className="import-form-group mb-0">
                      <label className="import-form-label">Packages</label>
                      <input
                        id="ref-packagesCount"
                        type="number"
                        min="1"
                        placeholder="e.g. 10"
                        className={`import-input-control ${!isPackagesValid && touched.packages ? 'has-error' : ''}`}
                        value={packagesCount}
                        onChange={(e) => handlePackagesCountChange(e.target.value)}
                        onBlur={() => markTouched('packages')}
                      />
                      {!isPackagesValid && touched.packages && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the number of packages.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-4 col-6">
                    <div className="import-form-group mb-0">
                      <label className="import-form-label">Gross weight (kg)</label>
                      <input
                        id="ref-grossWeight"
                        type="number"
                        step="0.01"
                        min="0.1"
                        placeholder="e.g. 450.5"
                        className={`import-input-control ${!isGrossWeightValid && touched.grossWt ? 'has-error' : ''}`}
                        value={grossWeight}
                        onChange={(e) => setGrossWeight(e.target.value)}
                        onBlur={() => markTouched('grossWt')}
                      />
                      {!isGrossWeightValid && touched.grossWt && (
                        <div className="import-field-error">
                          <i className="fas fa-exclamation-circle"></i> Enter the gross weight.
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="col-md-4 col-6">
                    <div className="import-form-group mb-0">
                      <label className="import-form-label">Net weight (kg)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.1"
                        placeholder="e.g. 420.0"
                        className="import-input-control"
                        value={netWeight}
                        onChange={(e) => setNetWeight(e.target.value)}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* PACKAGE DETAILS */}
            <div className="import-card-section" id="ref-packageDetails">
              <div className="import-section-header">
                <div className="import-section-title-wrap">
                  <span className="import-section-num" style={{ fontSize: '14px' }}>📦</span>
                  <h2 className="import-section-title" style={{ fontSize: '13px', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                    PACKAGE DETAILS
                  </h2>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-outline-primary fw-semibold"
                  style={{ fontSize: '12px' }}
                  onClick={handleAddPackage}
                >
                  <i className="fas fa-plus me-1"></i> Add Package
                </button>
              </div>

              <div className="import-section-body p-0">
                <div className="import-table-wrap m-0 border-0">
                  <table className="import-table" style={{ tableLayout: 'fixed', width: '100%' }}>
                    <thead>
                      <tr>
                        <th style={{ width: '70px' }}>PKG #</th>
                        <th>MATERIAL DETAILS</th>
                        <th style={{ width: '220px' }}>QUANTITY</th>
                        <th style={{ width: '110px' }}>NET WT (KG)</th>
                        <th style={{ width: '110px' }}>GROSS WT (KG)</th>
                        <th style={{ width: '85px' }}>LENGTH</th>
                        <th style={{ width: '85px' }}>HEIGHT</th>
                        <th style={{ width: '85px' }}>WIDTH</th>
                        <th style={{ width: '40px' }}></th>
                      </tr>
                    </thead>
                    <tbody>
                      {packageDetails.length === 0 ? (
                        <tr>
                          <td colSpan="9" className="text-center py-4 text-muted">
                            <i className="fas fa-box-open me-2"></i>
                            No packages added yet. Enter the number of packages above in Transport or click "Add Package".
                          </td>
                        </tr>
                      ) : (
                        packageDetails.map((pkg, i) => (
                          <tr key={i}>
                            <td style={{ verticalAlign: 'middle' }}>
                              <b className="fs-13 text-dark">{pkg.packageNumber}</b>
                            </td>
                            <td style={{ verticalAlign: 'middle', maxWidth: '0' }}>
                              <MultiSelectDropdown
                                options={getAvailableOptionsForPackage(i)}
                                selectedValues={pkg.materialDetails || []}
                                onChange={(vals) => handlePackageChange(i, 'materialDetails', vals)}
                              />
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              {pkg.materialDetails && pkg.materialDetails.length > 0 ? (
                                pkg.materialDetails.map(mat => (
                                  <div key={mat} style={{ display: 'flex', alignItems: 'center', marginBottom: '4px' }}>
                                    <span
                                      style={{
                                        fontSize: '11px',
                                        width: '110px',
                                        overflow: 'hidden',
                                        textOverflow: 'ellipsis',
                                        whiteSpace: 'nowrap',
                                        marginRight: '6px',
                                        fontWeight: 600
                                      }}
                                      title={mat}
                                    >
                                      {mat}
                                    </span>
                                    <input
                                      type="number"
                                      min="0"
                                      className="import-input-control py-1 px-2"
                                      style={{ flex: 1, fontSize: '12px' }}
                                      placeholder="Qty"
                                      value={(pkg.quantities && pkg.quantities[mat]) || ''}
                                      onChange={e => {
                                        const newQties = { ...(pkg.quantities || {}) };
                                        newQties[mat] = e.target.value;
                                        handlePackageChange(i, 'quantities', newQties);
                                      }}
                                    />
                                  </div>
                                ))
                              ) : (
                                <span style={{ fontSize: '12px', color: '#94a3b8' }}>Select materials</span>
                              )}
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                className="import-input-control py-1 px-2"
                                style={{ fontSize: '12px' }}
                                placeholder="e.g. 45"
                                value={pkg.netWeight || ''}
                                onChange={e => handlePackageChange(i, 'netWeight', e.target.value)}
                              />
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <input
                                type="number"
                                step="0.001"
                                min="0"
                                className="import-input-control py-1 px-2"
                                style={{ fontSize: '12px' }}
                                placeholder="e.g. 50"
                                value={pkg.grossWeight || ''}
                                onChange={e => handlePackageChange(i, 'grossWeight', e.target.value)}
                              />
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="import-input-control py-1 px-2"
                                style={{ fontSize: '12px' }}
                                placeholder="L"
                                value={pkg.length || ''}
                                onChange={e => handlePackageChange(i, 'length', e.target.value)}
                              />
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="import-input-control py-1 px-2"
                                style={{ fontSize: '12px' }}
                                placeholder="H"
                                value={pkg.height || ''}
                                onChange={e => handlePackageChange(i, 'height', e.target.value)}
                              />
                            </td>
                            <td style={{ verticalAlign: 'middle' }}>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="import-input-control py-1 px-2"
                                style={{ fontSize: '12px' }}
                                placeholder="W"
                                value={pkg.breadth || ''}
                                onChange={e => handlePackageChange(i, 'breadth', e.target.value)}
                              />
                            </td>
                            <td style={{ verticalAlign: 'middle' }} className="text-center">
                              <button
                                type="button"
                                className="btn btn-sm text-danger p-0 border-0"
                                onClick={() => handleRemovePackage(i)}
                                title="Remove Package"
                              >
                                <i className="fas fa-trash-alt"></i>
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* 4. Documents */}
            <div className="import-card-section">
              <div className="import-section-header">
                <div>
                  <div className="import-section-title-wrap">
                    <span className="import-section-num">4</span>
                    <h2 className="import-section-title">Documents</h2>
                  </div>
                  <div className="import-section-subtitle">
                    PDF or images, up to 20 MB each.
                  </div>
                </div>
              </div>

              <div className="import-section-body">
                <div className="import-doc-list">
                  {/* Commercial invoice */}
                  <div className="import-doc-row" id="ref-docInvoice">
                    <div className="import-doc-info">
                      <span className="import-doc-name">Commercial invoice</span>
                      <span className="import-badge-needed">needed</span>
                    </div>
                    <div>
                      {docs.commercialInvoice ? (
                        <div className="import-attached-file">
                          <i className="fas fa-file-pdf"></i>
                          <span>{docs.commercialInvoice.name}</span>
                          <button
                            type="button"
                            className="import-remove-file-btn"
                            onClick={() => handleRemoveDoc('commercialInvoice')}
                            title="Remove file"
                          >
                            &times;
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="file"
                            ref={fileInputRefs.commercialInvoice}
                            style={{ display: 'none' }}
                            accept=".pdf,image/*"
                            onChange={(e) => handleFileUpload('commercialInvoice', e)}
                          />
                          <button
                            type="button"
                            className="import-attach-btn"
                            onClick={() => fileInputRefs.commercialInvoice.current?.click()}
                          >
                            <i className="fas fa-paperclip"></i> Attach
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Packing list */}
                  <div className="import-doc-row" id="ref-docPacking">
                    <div className="import-doc-info">
                      <span className="import-doc-name">Packing list</span>
                      <span className="import-badge-needed">needed</span>
                    </div>
                    <div>
                      {docs.packingList ? (
                        <div className="import-attached-file">
                          <i className="fas fa-file-pdf"></i>
                          <span>{docs.packingList.name}</span>
                          <button
                            type="button"
                            className="import-remove-file-btn"
                            onClick={() => handleRemoveDoc('packingList')}
                            title="Remove file"
                          >
                            &times;
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="file"
                            ref={fileInputRefs.packingList}
                            style={{ display: 'none' }}
                            accept=".pdf,image/*"
                            onChange={(e) => handleFileUpload('packingList', e)}
                          />
                          <button
                            type="button"
                            className="import-attach-btn"
                            onClick={() => fileInputRefs.packingList.current?.click()}
                          >
                            <i className="fas fa-paperclip"></i> Attach
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Bill of lading (B/L) */}
                  <div className="import-doc-row" id="ref-docBl">
                    <div className="import-doc-info">
                      <span className="import-doc-name">Bill of lading (B/L)</span>
                      <span className="import-badge-needed">needed</span>
                    </div>
                    <div>
                      {docs.billOfLading ? (
                        <div className="import-attached-file">
                          <i className="fas fa-file-pdf"></i>
                          <span>{docs.billOfLading.name}</span>
                          <button
                            type="button"
                            className="import-remove-file-btn"
                            onClick={() => handleRemoveDoc('billOfLading')}
                            title="Remove file"
                          >
                            &times;
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="file"
                            ref={fileInputRefs.billOfLading}
                            style={{ display: 'none' }}
                            accept=".pdf,image/*"
                            onChange={(e) => handleFileUpload('billOfLading', e)}
                          />
                          <button
                            type="button"
                            className="import-attach-btn"
                            onClick={() => fileInputRefs.billOfLading.current?.click()}
                          >
                            <i className="fas fa-paperclip"></i> Attach
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Certificate of origin */}
                  <div className="import-doc-row">
                    <div className="import-doc-info">
                      <span className="import-doc-name">Certificate of origin</span>
                      <span className="import-badge-optional">optional</span>
                    </div>
                    <div>
                      {docs.certOfOrigin ? (
                        <div className="import-attached-file">
                          <i className="fas fa-file-pdf"></i>
                          <span>{docs.certOfOrigin.name}</span>
                          <button
                            type="button"
                            className="import-remove-file-btn"
                            onClick={() => handleRemoveDoc('certOfOrigin')}
                            title="Remove file"
                          >
                            &times;
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="file"
                            ref={fileInputRefs.certOfOrigin}
                            style={{ display: 'none' }}
                            accept=".pdf,image/*"
                            onChange={(e) => handleFileUpload('certOfOrigin', e)}
                          />
                          <button
                            type="button"
                            className="import-attach-btn"
                            onClick={() => fileInputRefs.certOfOrigin.current?.click()}
                          >
                            <i className="fas fa-paperclip"></i> Attach
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Insurance certificate */}
                  <div className="import-doc-row">
                    <div className="import-doc-info">
                      <span className="import-doc-name">Insurance certificate</span>
                      <span className="import-badge-optional">optional</span>
                    </div>
                    <div>
                      {docs.insuranceCert ? (
                        <div className="import-attached-file">
                          <i className="fas fa-file-pdf"></i>
                          <span>{docs.insuranceCert.name}</span>
                          <button
                            type="button"
                            className="import-remove-file-btn"
                            onClick={() => handleRemoveDoc('insuranceCert')}
                            title="Remove file"
                          >
                            &times;
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="file"
                            ref={fileInputRefs.insuranceCert}
                            style={{ display: 'none' }}
                            accept=".pdf,image/*"
                            onChange={(e) => handleFileUpload('insuranceCert', e)}
                          />
                          <button
                            type="button"
                            className="import-attach-btn"
                            onClick={() => fileInputRefs.insuranceCert.current?.click()}
                          >
                            <i className="fas fa-paperclip"></i> Attach
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Other documents */}
                  <div className="import-doc-row">
                    <div className="import-doc-info">
                      <span className="import-doc-name">Other (test certificates, catalogues)</span>
                      <span className="import-badge-optional">optional</span>
                    </div>
                    <div>
                      {docs.otherDocs ? (
                        <div className="import-attached-file">
                          <i className="fas fa-file-pdf"></i>
                          <span>{docs.otherDocs.name}</span>
                          <button
                            type="button"
                            className="import-remove-file-btn"
                            onClick={() => handleRemoveDoc('otherDocs')}
                            title="Remove file"
                          >
                            &times;
                          </button>
                        </div>
                      ) : (
                        <>
                          <input
                            type="file"
                            ref={fileInputRefs.otherDocs}
                            style={{ display: 'none' }}
                            accept=".pdf,image/*"
                            onChange={(e) => handleFileUpload('otherDocs', e)}
                          />
                          <button
                            type="button"
                            className="import-attach-btn"
                            onClick={() => fileInputRefs.otherDocs.current?.click()}
                          >
                            <i className="fas fa-paperclip"></i> Attach
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="import-bottom-actions d-flex align-items-center gap-3">
              <button
                type="button"
                className="btn btn-primary px-4 py-2 d-flex align-items-center gap-2 fw-semibold shadow-sm"
                style={{ backgroundColor: '#293383', borderColor: '#293383' }}
                disabled={submitting}
                onClick={handleSubmit}
              >
                {submitting ? (
                  <>
                    <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                    <span>Submitting...</span>
                  </>
                ) : (
                  <>
                    <i className="fas fa-paper-plane"></i>
                    <span>Send to the import desk</span>
                  </>
                )}
              </button>
              <button type="button" className="import-btn-draft" onClick={handleSaveDraft}>
                <i className="fas fa-save me-1"></i> Save draft
              </button>
              <button type="button" className="import-btn-close" onClick={onBack}>
                Close
              </button>
            </div>
          </div>

          {/* Right Column: Sticky Validation Sidebar ("15 things to fix") - Hidden for now */}
          {showChecklist && (
            <aside className="import-sidebar-column">
              <div className="import-sidebar-sticky">
                <div className={`import-sidebar-header ${fixCount > 0 ? 'has-issues' : 'all-clear'}`}>
                  <h3 className="import-sidebar-title">
                    {fixCount > 0 ? (
                      <>
                        <i className="fas fa-exclamation-triangle"></i>
                        <span>{fixCount} things to fix</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-check-circle"></i>
                        <span>All 15 checks clear!</span>
                      </>
                    )}
                  </h3>
                </div>

                <div className="import-checklist-body">
                  {checklist.map((item) => (
                    <div
                      key={item.id}
                      className={`import-check-item ${item.valid ? 'is-valid' : 'is-invalid'}`}
                      onClick={() => scrollToField(item.targetRef)}
                      title={item.valid ? 'Completed' : 'Click to jump to this field'}
                    >
                      <span className={`import-check-icon ${item.valid ? 'icon-valid' : 'icon-invalid'}`}>
                        {item.valid ? '✓' : '✕'}
                      </span>
                      <span className="import-check-text">{item.label}</span>
                    </div>
                  ))}
                </div>

                <div className="import-sidebar-footer">
                  <button
                    type="button"
                    className="import-submit-btn"
                    disabled={!isFormComplete || submitting}
                    onClick={handleSubmit}
                  >
                    {submitting ? (
                      <>
                        <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <i className="fas fa-paper-plane"></i>
                        <span>Send to the import desk</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </aside>
          )}
        </div>
      </div>
      {/*  */}
      {/* Success Modal */}
      {
        showSuccessModal && (
          <div className="custom-modal-overlay" style={{ zIndex: 10000 }}>
            <div className="custom-modal-content" style={{ maxWidth: '480px', borderRadius: '12px' }}>
              <div className="p-4 text-center">
                <div
                  className="d-inline-flex align-items-center justify-content-center rounded-circle mb-3"
                  style={{ width: '64px', height: '64px', background: '#ecfdf5', color: '#059669', fontSize: '28px' }}
                >
                  <i className="fas fa-check"></i>
                </div>
                <h4 className="fw-bold text-dark mb-2">Shipment Notice Submitted!</h4>
                <p className="text-muted fs-13 mb-3">
                  Your import shipment notice <strong className="text-dark">{noticeCode}</strong> against PO{' '}
                  <strong className="text-dark">{selectedPoNumber}</strong> has been transmitted to the Import Desk.
                </p>
                <div className="bg-light p-3 rounded text-start fs-12 mb-4">
                  <div className="d-flex justify-content-between mb-1">
                    <span className="text-muted">Port of Loading:</span>
                    <strong>{portOfLoading}</strong>
                  </div>
                  <div className="d-flex justify-content-between mb-1">
                    <span className="text-muted">Indian Discharge Port:</span>
                    <strong>{portOfDischarge}</strong>
                  </div>
                  <div className="d-flex justify-content-between mb-1">
                    <span className="text-muted">B/L or Waybill Number:</span>
                    <strong>{blNumber}</strong>
                  </div>
                  <div className="d-flex justify-content-between">
                    <span className="text-muted">Expected Arrival:</span>
                    <strong>{arrivesDate}</strong>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary w-100 py-2 fw-semibold"
                  style={{ background: 'var(--primary)', borderColor: 'var(--primary)', borderRadius: '6px' }}
                  onClick={() => {
                    setShowSuccessModal(false);
                    if (onSuccess) {
                      onSuccess(`Import Notice ${noticeCode} submitted successfully.`);
                    } else {
                      onBack();
                    }
                  }}
                >
                  Done & Return to ASNs
                </button>
              </div>
            </div>
          </div>
        )
      }
    </div >
  );
}
