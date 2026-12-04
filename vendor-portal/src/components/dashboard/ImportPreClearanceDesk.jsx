import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import * as XLSX from 'xlsx';
import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';
import { generateImportDocumentPdf } from '../../utils/importDocumentPdfGenerator';
import './NewAsnWizard.css';
import './ImportClearanceDesk.css';
import {
  isDirectForwarderCleared,
  setDirectForwarderCleared,
  saveAsnClearanceState,
  getAsnClearanceState,
  isPreClearanceCompleted,
  setPreClearanceCompleted,
  getCachedAsns,
  setCachedAsns,
  normalizeAsnKey
} from './importClearanceState';

// Registered CHA brokers for Step 1
const CHA_AGENCIES = [
  { id: 'cha-1', name: 'Coastline Clearing & Forwarding Pvt Ltd', licence: 'R-11/CHN/2019', person: 'Rakesh Nair', phone: '98400 21550', email: 'rakesh@coastlineclearing.in', fee: 15000 },
  { id: 'cha-2', name: 'Seaways Customs Clearance LLP', licence: 'R-04/BLR/2017', person: 'A. Subrahmanyam', phone: '94480 33211', email: 'subbu@seawaysclear.com', fee: 18000 },
  { id: 'cha-3', name: 'Fairmacs Shipping & Clearance Services', licence: 'R-22/BOM/2015', person: 'Meera Deshmukh', phone: '98201 44552', email: 'mdeshmukh@fairmacs.com', fee: 16500 },
  { id: 'cha-4', name: 'Jeena & Company (Customs Brokers)', licence: 'R-01/DEL/2012', person: 'K. S. Narayanan', phone: '98111 88776', email: 'ksnarayan@jeena.co.in', fee: 20000 },
];

function mapAsnToShipment(a) {
  const rawNum = a.asnNumber || a.asn_number || a.id;
  const asnNum = normalizeAsnKey(rawNum);
  const invVal = Number(a.invoiceValue || a.invoice_value || 0);
  const curr = a.currency || (a.purchaseOrder?.currency) || '';
  const isImport = Boolean(
    a.isImport || a.is_import ||
    (a.currency && a.currency !== 'INR' && a.currency !== 'false') ||
    (a.purchaseOrder && (a.purchaseOrder.isImport || (a.purchaseOrder.currency && a.purchaseOrder.currency !== 'INR'))) ||
    a.billOfLadingNumber || a.bill_of_lading_number || a.forwarderCode || a.forwarder_code
  );
  const saved = getAsnClearanceState(asnNum) || (a.id ? getAsnClearanceState(a.id) : null) || {};

  return {
    id: asnNum,
    asnId: a.id || parseInt(asnNum, 10),
    isImport,
    vendorId: a.vendorBpno || a.vendorCode || a.vendor_code || a.companyCode || '—',
    vendorName: a.vendorName || a.vendor_name || a.purchaseOrder?.vendor?.companyName || '—',
    country: a.purchaseOrder?.vendor?.country || a.vendorCountry || '—',
    poNo: a.poNumber || a.po_number || a.purchaseOrder?.poNumber || '—',
    invoiceNo: a.invoiceNumber || a.invoice_number || '—',
    invoiceDate: a.invoiceDate || a.invoice_date || a.despatchDate || a.dispatch_date || '—',
    valueStr: invVal > 0 ? `${curr ? curr + ' ' : ''}${invVal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : (curr ? `${curr} 0.00` : '—'),
    currency: curr || 'USD',
    totalValue: invVal,
    status: a.gateStatus === 'ALLOWED' ? 'DELIVERED' : (saved.status || a.status || 'SUBMITTED'),
    statusBadge: a.gateStatus === 'ALLOWED' ? 'Delivered' : (saved.statusBadge || a.status || 'Submitted'),
    mode: a.modeOfTransport || a.mode_of_transport || 'Sea',
    portLoading: a.portOfLoading || a.port_of_loading || '—',
    portDischarge: a.portOfDischarge || a.port_of_discharge || '—',
    eta: a.expectedDelivery || a.expected_delivery || a.deliveryDate || '—',
    transportDoc: (a.billOfLadingNumber || a.bill_of_lading_number) ? ((a.modeOfTransport === 'Air' ? 'AWB ' : 'B/L ') + (a.billOfLadingNumber || a.bill_of_lading_number)) : '—',
    billOfLadingNumber: a.billOfLadingNumber || a.bill_of_lading_number || '',
    transportDate: a.shippedOnBoardDate || a.shipped_on_board_date || a.departureDate || '—',
    carrier: a.vesselVoyage || a.vessel_voyage || '—',
    forwarderCode: a.forwarderCode || a.forwarder_code || '',
    packages: a.noOfPackages || a.no_of_packages || 0,
    grossKg: a.grossWeight || a.gross_weight || '',
    netKg: a.netWeight || a.net_weight || (a.grossWeight ? Math.round(Number(a.grossWeight) * 0.9) : ''),
    lines: (a.items && a.items.length > 0) ? a.items.map((it, idx) => ({
      line: it.lineItemNumber || it.poItemNumber || (idx + 1) * 10,
      part: it.partNumber || it.materialNumber || it.material_number || '—',
      desc: it.description || it.materialDescription || '—',
      hsCode: it.hsnCode || it.hsn_code || '—',
      dutyRate: it.dutyRate || '—',
      origin: it.countryOfOrigin || it.origin || '—',
      qty: it.quantityShipped || it.quantity_shipped || it.orderedQuantity || 0,
      unitPrice: it.rate ? `${curr ? curr + ' ' : ''}${Number(it.rate).toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '—',
      value: it.rate && (it.quantityShipped || it.orderedQuantity) ? `${curr ? curr + ' ' : ''}${(Number(it.quantityShipped || it.orderedQuantity) * Number(it.rate)).toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '—'
    })) : [],
    docs: [
      { type: 'Commercial Invoice *', name: a.taxInvoiceName || (a.taxInvoiceUrl || a.tax_invoice_url ? 'Commercial-Invoice.pdf' : 'Not Uploaded'), url: a.taxInvoiceUrl || a.tax_invoice_url, attached: Boolean(a.taxInvoiceUrl || a.tax_invoice_url), meta: 'Commercial Invoice' },
      { type: 'Packing List', name: a.packingListName || (a.packingListUrl || a.packing_list_url ? 'Packing-List.pdf' : 'Not Uploaded'), url: a.packingListUrl || a.packing_list_url, attached: Boolean(a.packingListUrl || a.packing_list_url), meta: 'Packing List' },
      { type: 'Bill of Lading / AWB', name: a.billOfLadingName || (a.billOfLadingUrl || a.bill_of_lading_url ? 'Bill-of-Lading.pdf' : 'Not Uploaded'), url: a.billOfLadingUrl || a.bill_of_lading_url, attached: Boolean(a.billOfLadingUrl || a.bill_of_lading_url), meta: 'Master Shipping Document' },
      { type: 'Certificate of Origin', name: a.certOfOriginName || (a.certOfOriginUrl || a.cert_of_origin_url ? 'Certificate-of-Origin.pdf' : 'Not Uploaded'), url: a.certOfOriginUrl || a.cert_of_origin_url, attached: Boolean(a.certOfOriginUrl || a.cert_of_origin_url), meta: 'Certificate of Origin' },
      { type: 'Insurance Certificate', name: a.insuranceCertName || (a.insuranceCertUrl || a.insurance_cert_url ? 'Insurance-Policy.pdf' : 'Not Uploaded'), url: a.insuranceCertUrl || a.insurance_cert_url, attached: Boolean(a.insuranceCertUrl || a.insurance_cert_url), meta: 'Insurance Policy' }
    ],
    desk: {
      cha: saved.cha || '',
      chaLicence: saved.chaLicence || '',
      chaContact: saved.chaContact || '',
      chaPhone: saved.chaPhone || '',
      chaEmail: saved.chaEmail || '',
      chaFee: saved.chaFee || '',
      chaNote: saved.chaNote || '',
      step1Done: Boolean(saved.step1Done),
      completedAt: saved.completedAt || null
    }
  };
}

export default function ImportPreClearanceDesk({ onBack, onNavigate, initialAsnNumber }) {
  const [cachedData] = useState(() => getCachedAsns() || []);
  const [shipments, setShipments] = useState(cachedData);
  const [loading, setLoading] = useState(cachedData.length === 0);
  const [selectedShipment, setSelectedShipment] = useState(() => {
    if (initialAsnNumber && cachedData.length > 0) {
      return cachedData.find(s => s.id === initialAsnNumber || s.asnId === initialAsnNumber) || null;
    }
    return null;
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL', 'PENDING', 'CHA_ASSIGNED', 'FORWARDER_CLEARED'
  const [selectedVendor, setSelectedVendor] = useState('ALL');
  const [showKpis, setShowKpis] = useState(false);
  const dateFilter = useDateRangeFilter();
  const [toastMsg, setToastMsg] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);

  // Agency Form state
  const [agencyForm, setAgencyForm] = useState({
    agencyId: '',
    name: '',
    licence: '',
    person: '',
    phone: '',
    email: '',
    fee: '',
    note: ''
  });
  const [isEditingAgency, setIsEditingAgency] = useState(false);

  // Direct Forwarder Clearance (Bypasses intermediate 5 customs steps)
  const [skipSteps, setSkipSteps] = useState(false);

  // Shipping Documents upload refs & state
  const blFileInputRef = React.useRef(null);
  const generalDocInputRef = React.useRef(null);
  const [uploadingDocType, setUploadingDocType] = useState(null);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4500);
  };

  const handleDocumentFileUpload = async (e, forcedDocType = null) => {
    const file = e.target.files?.[0];
    if (!file || !selectedShipment) return;

    const docTypeTarget = forcedDocType || uploadingDocType || 'Bill of Lading / AWB *';
    const isBl = docTypeTarget.includes('Bill of Lading') || docTypeTarget.includes('AWB');
    const fileUrl = URL.createObjectURL(file);
    const fileName = file.name;

    let blNumber = selectedShipment.billOfLadingNumber;
    if (isBl && (!blNumber || blNumber === '—')) {
      const cleanName = fileName.replace(/\.[^/.]+$/, '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 14);
      blNumber = cleanName ? `BL-${cleanName}` : `BL-${Date.now().toString().slice(-6)}`;
    }

    const updatedDocs = (selectedShipment.docs || []).map(d => {
      if (d.type === docTypeTarget || (isBl && (d.type.includes('Bill of Lading') || d.type.includes('AWB')))) {
        return {
          ...d,
          name: fileName,
          url: fileUrl,
          attached: true,
          meta: `Uploaded on ${new Date().toLocaleDateString()}`
        };
      }
      return d;
    });

    const patchState = {
      docs: updatedDocs,
      ...(isBl ? {
        billOfLadingName: fileName,
        billOfLadingUrl: fileUrl,
        billOfLadingNumber: blNumber,
        transportDoc: `B/L ${blNumber}`
      } : {})
    };

    saveAsnClearanceState(selectedShipment.id, patchState);
    if (selectedShipment.asnId) {
      saveAsnClearanceState(selectedShipment.asnId, patchState);
    }

    // Try backend upload
    try {
      const token = localStorage.getItem('auth_token');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('docType', isBl ? 'billOfLading' : (docTypeTarget.includes('Invoice') ? 'invoice' : 'packingList'));
      if (blNumber) formData.append('docNumber', blNumber);
      
      await axios.post(`/api/vendor/asns/${selectedShipment.asnId || selectedShipment.id}/upload-document`, formData, {
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          'Content-Type': 'multipart/form-data'
        }
      });
    } catch (err) {
      // Fallback to clearance-status patch
      try {
        const token = localStorage.getItem('auth_token');
        await axios.patch(`/api/vendor/asns/${selectedShipment.asnId || selectedShipment.id}/clearance-status`, {
          ...(isBl ? { billOfLadingNumber: blNumber, billOfLadingUrl: fileUrl } : {})
        }, {
          headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
      } catch (ignored) {}
    }

    // Update state
    setSelectedShipment(prev => ({
      ...prev,
      docs: updatedDocs,
      ...(isBl ? {
        billOfLadingNumber: blNumber,
        transportDoc: `B/L ${blNumber}`
      } : {})
    }));

    setShipments(prev => prev.map(s => s.id === selectedShipment.id ? {
      ...s,
      docs: updatedDocs,
      ...(isBl ? {
        billOfLadingNumber: blNumber,
        transportDoc: `B/L ${blNumber}`
      } : {})
    } : s));

    showToast(`✓ ${isBl ? 'Bill of Lading' : 'Document'} (${fileName}) uploaded successfully!`);
    e.target.value = '';
    setUploadingDocType(null);
  };

  useEffect(() => {
    let isMounted = true;
    const fetchAsns = async () => {
      if (shipments.length === 0) setLoading(true);
      try {
        const token = localStorage.getItem('auth_token');
        const res = await axios.get('/api/vendor/asns', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          timeout: 30000
        });
        if (!isMounted) return;
        const rawList = Array.isArray(res.data) ? res.data : (Array.isArray(res.data?.data?.asns) ? res.data.data.asns : (Array.isArray(res.data?.data) ? res.data.data : []));
        const mapped = Array.isArray(rawList) ? rawList.map(mapAsnToShipment) : [];
        const importOnly = mapped.filter(s => s.isImport);
        const seen = new Set();
        const dedupedImport = [];
        importOnly.forEach(s => {
          if (s.id && !seen.has(s.id)) {
            seen.add(s.id);
            dedupedImport.push(s);
          }
        });
        setShipments(dedupedImport);
        setCachedAsns(dedupedImport);

        if (initialAsnNumber) {
          const normInit = normalizeAsnKey(initialAsnNumber);
          const match = dedupedImport.find(s => s.id === normInit || s.id === initialAsnNumber || s.asnId === initialAsnNumber);
          if (match) {
            setSelectedShipment(match);
          }
        }
      } catch (e) {
        console.warn('Failed to fetch ASNs for pre-clearance desk:', e);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    fetchAsns();
    return () => { isMounted = false; };
  }, [initialAsnNumber]);

  // Load existing clearance state when selected consignment changes
  useEffect(() => {
    if (!selectedShipment) return;
    const existing = getAsnClearanceState(selectedShipment.id) || getAsnClearanceState(selectedShipment.asnId);
    if (existing) {
      setSkipSteps(Boolean(existing.directForwarderCleared));
      if (existing.cha) {
        setAgencyForm({
          agencyId: existing.agencyId || 'custom',
          name: existing.cha || '',
          licence: existing.chaLicence || '',
          person: existing.chaContact || '',
          phone: existing.chaPhone || '',
          email: existing.chaEmail || '',
          fee: existing.chaFee || '',
          note: existing.chaNote || ''
        });
      } else {
        setAgencyForm({
          agencyId: '',
          name: '',
          licence: '',
          person: '',
          phone: '',
          email: '',
          fee: '',
          note: ''
        });
      }
    } else if (selectedShipment.desk?.cha) {
      setSkipSteps(false);
      setAgencyForm({
        agencyId: 'custom',
        name: selectedShipment.desk.cha || '',
        licence: selectedShipment.desk.chaLicence || '',
        person: selectedShipment.desk.chaContact || '',
        phone: selectedShipment.desk.chaPhone || '',
        email: selectedShipment.desk.chaEmail || '',
        fee: selectedShipment.desk.chaFee || '',
        note: selectedShipment.desk.chaNote || ''
      });
    } else {
      setSkipSteps(false);
      setAgencyForm({
        agencyId: '',
        name: '',
        licence: '',
        person: '',
        phone: '',
        email: '',
        fee: '',
        note: ''
      });
    }
  }, [selectedShipment]);

  const handleToggleSkipSteps = (checked) => {
    setSkipSteps(checked);
    if (checked) {
      showToast('Direct Forwarder Clearance active: 5 intermediate customs steps bypassed.');
    } else {
      showToast('Standard 5-step customs clearance flow restored.');
    }
  };

  const handleAgencySelectChange = (val) => {
    if (val === 'other') {
      setAgencyForm(prev => ({
        ...prev,
        agencyId: 'other',
        name: '',
        licence: '',
        person: '',
        phone: '',
        email: '',
        fee: '',
        note: ''
      }));
    } else {
      const a = CHA_AGENCIES.find(x => x.id === val);
      if (a) {
        setAgencyForm(prev => ({
          ...prev,
          agencyId: a.id,
          name: a.name,
          licence: a.licence,
          person: a.person,
          phone: a.phone,
          email: a.email,
          fee: String(a.fee),
          note: prev.note || 'File advance BE; FTA claim — CoO attached'
        }));
      }
    }
  };

  const handleAssignAgency = async () => {
    if (!agencyForm.name.trim()) {
      alert('Please enter or select the clearing agency name.');
      return;
    }
    const s = selectedShipment;
    if (!s) return;

    const updatedSnapshot = {
      ...s,
      status: 'IN_TRANSIT',
      statusBadge: 'In Transit',
      desk: {
        ...(s.desk || {}),
        cha: agencyForm.name,
        chaLicence: agencyForm.licence,
        chaContact: agencyForm.person,
        chaPhone: agencyForm.phone,
        chaEmail: agencyForm.email,
        chaFee: agencyForm.fee,
        chaNote: agencyForm.note,
        step1Done: true
      }
    };

    setPreClearanceCompleted([s.id, s.asnId], {
      cha: agencyForm.name,
      chaLicence: agencyForm.licence,
      chaContact: agencyForm.person,
      chaPhone: agencyForm.phone,
      chaEmail: agencyForm.email,
      chaFee: agencyForm.fee,
      chaNote: agencyForm.note,
    }, updatedSnapshot);

    try {
      const token = localStorage.getItem('auth_token');
      await axios.patch(`/api/vendor/asns/${s.asnId || s.id}/clearance-status`, {
        status: 'IN_TRANSIT',
        chaAssigned: true,
        cha: agencyForm.name
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
    } catch (e) {
      console.warn('Clearance status patch error (local fallback active):', e);
    }

    setShipments(prev => prev.map(item => {
      if (item.id === s.id) {
        return {
          ...item,
          status: 'IN_TRANSIT',
          statusBadge: 'In Transit',
          desk: {
            ...item.desk,
            cha: agencyForm.name,
            chaLicence: agencyForm.licence,
            chaContact: agencyForm.person,
            chaPhone: agencyForm.phone,
            chaEmail: agencyForm.email,
            chaFee: agencyForm.fee,
            chaNote: agencyForm.note,
            step1Done: true
          }
        };
      }
      return item;
    }));

    setSelectedShipment(prev => prev ? ({
      ...prev,
      desk: {
        ...prev.desk,
        cha: agencyForm.name,
        chaLicence: agencyForm.licence,
        chaContact: agencyForm.person,
        chaPhone: agencyForm.phone,
        chaEmail: agencyForm.email,
        chaFee: agencyForm.fee,
        chaNote: agencyForm.note,
        step1Done: true
      }
    }) : prev);

    setIsEditingAgency(false);
    showToast(`✓ Step 1 Complete: Clearing agency "${agencyForm.name}" assigned! Ready for Step 2.`);

    // Automatically generate and upload Step 1 Pre-Clearance Excel to FolderIT (uid=PrxHc0vldJ)
    setTimeout(() => {
      handleExportAndSyncFolderIt({ skipLocalDownload: true });
    }, 400);
  };

  // Direct Forwarder Proceed: Bypasses steps 2-5, routes straight to Factory Gate Entry
  const handleConfirmDirectForwarder = async () => {
    const s = selectedShipment;
    if (!s) return;

    setDirectForwarderCleared([s.id, s.asnId], true, {
      forwarderCode: s.forwarderCode || '200117',
      poNo: s.poNo,
      vendorName: s.vendorName,
      status: 'FORWARDER_CLEARED'
    });

    try {
      const token = localStorage.getItem('auth_token');
      await axios.patch(`/api/vendor/asns/${s.asnId || s.id}/clearance-status`, {
        status: 'FORWARDER_CLEARED',
        directForwarderCleared: true
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
    } catch (e) {
      console.warn('Clearance status patch error (local fallback active):', e);
    }

    setShipments(prev => prev.map(item => {
      if (item.id === s.id) {
        return {
          ...item,
          status: 'FORWARDER_CLEARED',
          statusBadge: 'Cleared via Forwarder',
        };
      }
      return item;
    }));

    showToast(`✓ Direct forwarder clearance confirmed! Consignment cleared and routed directly to Gate Entry.`);
    setTimeout(() => {
      setSelectedShipment(null);
    }, 1500);
  };

  // Export Import Pre-Clearance Excel and upload to Folder IT (uid=PrxHc0vldJ)
  const handleExportAndSyncFolderIt = async (options = {}) => {
    const s = selectedShipment;
    if (!s) return;

    try {
      showToast(`Generating Pre-Clearance Excel & syncing to FolderIT (uid=PrxHc0vldJ)...`);

      const wb = XLSX.utils.book_new();
      const headers = [
        'Shipment / ASN ID',
        'PO Number',
        'Overseas Vendor',
        'Vendor Country',
        'Commercial Invoice Number',
        'Invoice Date',
        'Declared Invoice Value',
        'Currency',
        'Mode of Transport',
        'Port of Loading',
        'Indian Port of Discharge',
        'Air Waybill / Bill of Lading',
        'Forwarder Code',
        'Direct Forwarder Clearance',
        'Clearing Agency (CHA)',
        'CHA Contact',
        'CHA Phone',
        'Total Packages',
        'Gross Weight (kg)',
        'Net Weight (kg)',
        'Line #',
        'Part Number / Material',
        'Description',
        'HS Code',
        'Country of Origin',
        'Shipped Qty',
        'Unit Price',
        'Line Value',
        'Generated On'
      ];

      const rows = [headers];

      const lines = s.lines && s.lines.length > 0 ? s.lines : [null];

      lines.forEach((l, idx) => {
        rows.push([
          s.id,
          s.poNo,
          s.vendorName,
          s.country || '—',
          s.invoiceNo,
          s.invoiceDate,
          s.totalValue || s.valueStr,
          s.currency,
          s.mode,
          s.portLoading,
          s.portDischarge,
          s.transportDoc,
          s.forwarderCode || '200117',
          skipSteps ? 'YES (Bypassed Steps 2-5)' : 'NO (Standard CHA Flow)',
          skipSteps ? `Direct Forwarder (${s.forwarderCode || '200117'})` : (agencyForm.name || s.desk?.cha || 'Pending'),
          skipSteps ? 'Freight Forwarder Agent' : (agencyForm.person || 'N/A'),
          skipSteps ? 'N/A' : (agencyForm.phone || 'N/A'),
          s.packages || 0,
          s.grossKg || 0,
          s.netKg || 0,
          l ? (l.line || (idx + 1) * 10) : '—',
          l ? (l.part || '—') : '—',
          l ? (l.desc || '—') : '—',
          l ? (l.hsCode || '—') : '—',
          l ? (l.origin || '—') : '—',
          l ? (l.qty || 0) : 0,
          l ? (l.unitPrice || '—') : '—',
          l ? (l.value || '—') : '—',
          new Date().toLocaleString()
        ]);
      });

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = headers.map(h => ({ wch: Math.max(h.length + 4, 15) }));
      XLSX.utils.book_append_sheet(wb, ws, 'Pre-Clearance Docket');

      const poStr = s.poNo || 'PO';
      const fileName = `PO_import_pre_clearance_${poStr}_${s.id}.xlsx`;
      if (!options?.skipLocalDownload) {
        XLSX.writeFile(wb, fileName);
      }

      // Convert workbook to blob and upload directly to FolderIT via backend multipart endpoint
      try {
        const token = localStorage.getItem('auth_token');
        const excelArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const excelBlob = new Blob([excelArray], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const formData = new FormData();
        formData.append('file', excelBlob, fileName);
        formData.append('stage', 'PRE_CLEARANCE');
        formData.append('rootUid', 'PrxHc0vldJ');
        if (s.vendorBpno || s.vendorCode) formData.append('vendorCode', s.vendorBpno || s.vendorCode);
        if (s.vendorName) formData.append('vendorName', s.vendorName);
        formData.append('fileName', fileName);

        await axios.post(`/api/vendor/asns/${s.asnId || s.id}/import-clearance/folderit-upload`, formData, {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            'Content-Type': 'multipart/form-data'
          }
        });
        showToast(`✓ Pre-Clearance Excel (${fileName}) posted to FolderIT (uid=PrxHc0vldJ) under Nov 2026 / 01 Initial!`);
      } catch (uploadErr) {
        // Fallback to folderit-sync endpoint
        try {
          const token = localStorage.getItem('auth_token');
          await axios.post(`/api/vendor/asns/${s.asnId || s.id}/import-clearance/folderit-sync`, null, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            params: {
              stage: 'PRE_CLEARANCE',
              rootUid: 'PrxHc0vldJ',
              vendorCode: s.vendorBpno || s.vendorCode,
              vendorName: s.vendorName,
              notes: `Part 1 Pre-Clearance Docket. Forwarder Code: ${s.forwarderCode || '200117'}. Direct Forwarder: ${skipSteps}`
            }
          });
          showToast(`✓ Pre-Clearance Excel synced to FolderIT (uid=PrxHc0vldJ)!`);
        } catch (syncErr) {
          showToast(`✓ Pre-Clearance Excel created (${fileName}).`);
        }
      }
    } catch (err) {
      console.error('Error generating pre-clearance Excel:', err);
      showToast(`Error creating Excel: ${err.message}`);
    }
  };

  // Distinct list of overseas vendors for dropdown
  const vendorOptions = useMemo(() => {
    const set = new Set();
    shipments.forEach(s => {
      const v = s.vendorName || s.vendorId;
      if (v && v !== '—') set.add(v);
    });
    return Array.from(set).sort();
  }, [shipments]);

  // Filtered shipments for the list view matching ASN.jsx standards
  const filteredShipments = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return shipments.filter(s => {
      const isCleared = isDirectForwarderCleared(s.id) || isDirectForwarderCleared(s.asnId) || s.status === 'FORWARDER_CLEARED';
      const hasCha = isPreClearanceCompleted(s.id) || Boolean(s.desk?.cha && s.desk.cha !== 'Pending');

      // Status filter
      if (statusFilter === 'FORWARDER_CLEARED' && !isCleared) return false;
      if (statusFilter === 'CHA_ASSIGNED' && (isCleared || !hasCha)) return false;
      if (statusFilter === 'PENDING' && (isCleared || hasCha)) return false;

      // Vendor dropdown filter
      if (selectedVendor !== 'ALL') {
        const matchesVendor = s.vendorName === selectedVendor || s.vendorId === selectedVendor;
        if (!matchesVendor) return false;
      }

      // Date range filter
      if (dateFilter && typeof dateFilter.isWithinRange === 'function' && (dateFilter.startDate || dateFilter.endDate || dateFilter.selectedOption !== 'all')) {
        const dStr = s.invoiceDate || s.transportDate || s.eta || s.dispatchDate || s.createdDate;
        if (dStr && dStr !== '—' && !dateFilter.isWithinRange(dStr)) {
          return false;
        }
      }

      // Search query filter
      if (!q) return true;
      return (
        (s.id && String(s.id).toLowerCase().includes(q)) ||
        (s.poNo && String(s.poNo).toLowerCase().includes(q)) ||
        (s.vendorName && String(s.vendorName).toLowerCase().includes(q)) ||
        (s.invoiceNo && String(s.invoiceNo).toLowerCase().includes(q)) ||
        (s.billOfLadingNumber && String(s.billOfLadingNumber).toLowerCase().includes(q)) ||
        (s.forwarderCode && String(s.forwarderCode).toLowerCase().includes(q))
      );
    });
  }, [shipments, searchQuery, statusFilter, selectedVendor, dateFilter]);

  const counts = useMemo(() => {
    let cleared = 0;
    let cha = 0;
    let pending = 0;
    shipments.forEach(s => {
      const isClr = isDirectForwarderCleared(s.id) || isDirectForwarderCleared(s.asnId) || s.status === 'FORWARDER_CLEARED';
      const hasCha = isPreClearanceCompleted(s.id) || Boolean(s.desk?.cha && s.desk.cha !== 'Pending');
      if (isClr) cleared++;
      else if (hasCha) cha++;
      else pending++;
    });
    return { total: shipments.length, cleared, cha, pending };
  }, [shipments]);

  const isStep1Done = Boolean(selectedShipment?.desk?.cha || agencyForm.name);

  return (
    <div className="asn-wizard-wrapper" style={{ background: 'transparent', minHeight: 'auto' }}>
      <div className="screen fade-in-slide">
      {/* Toast Notification */}
        {toastMsg && (
          <div style={{
            position: 'fixed',
            top: '20px',
            right: '24px',
            zIndex: 9999,
            background: 'var(--ink)',
            color: '#ffffff',
            padding: '12px 20px',
            borderRadius: '6px',
            boxShadow: '0 8px 24px rgba(13,31,42,0.25)',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            fontSize: '13px',
            fontWeight: '600'
          }}>
            <i className="fas fa-check-circle" style={{ color: 'var(--green)' }}></i>
            {toastMsg}
          </div>
        )}

        {/* Page Header */}
        <PageHeader
          onBack={selectedShipment ? () => setSelectedShipment(null) : onBack}
          backLabel={selectedShipment ? "Back to Pre-Clearance List" : "Back to Dashboard"}
          title="Import Pre-Clearance (Step 1)"
          subtitle={<>Review overseas shipping notices, verify commercial documents & assign CHA or confirm direct forwarder clearance</>}
          actions={
            selectedShipment ? (
              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-outline-success btn-sm fw-semibold d-inline-flex align-items-center gap-1"
                  style={{ borderRadius: '6px', fontSize: '12px' }}
                  onClick={() => handleExportAndSyncFolderIt()}
                  title="Generate single-row Excel docket and sync to FolderIT (uid=PrxHc0vldJ)"
                >
                  <i className="fas fa-file-excel"></i> Export & Sync FolderIT
                </button>
              </div>
            ) : null
          }
        />

        {/* ========================================================================= */}
        {/* VIEW 1: TABLE OF ALL IMPORT ASNs (Default view when no ASN is selected)   */}
        {/* ========================================================================= */}
        {!selectedShipment ? (
          <div>
            {/* KPI Stat Cards (Collapsible via stats toggle button) */}
            {showKpis && (
              <div className="row g-3 mb-4">
                <div className="col-12 col-sm-6 col-lg-3">
                  <div
                    className="card border-0 shadow-sm p-3 cursor-pointer"
                    style={{ borderRadius: '10px', background: statusFilter === 'ALL' ? '#f0fdf4' : '#ffffff', border: statusFilter === 'ALL' ? '1.5px solid #10b981' : '1px solid #e2e8f0' }}
                    onClick={() => setStatusFilter('ALL')}
                  >
                    <div className="d-flex justify-content-between align-items-center">
                      <div>
                        <div className="text-muted small fw-semibold">Total Import ASNs</div>
                        <h3 className="fw-bold mb-0 text-dark">{counts.total}</h3>
                      </div>
                      <div className="rounded-circle bg-light d-flex align-items-center justify-content-center text-primary" style={{ width: '44px', height: '44px' }}>
                        <i className="fas fa-ship fs-5"></i>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="col-12 col-sm-6 col-lg-3">
                  <div
                    className="card border-0 shadow-sm p-3 cursor-pointer"
                    style={{ borderRadius: '10px', background: statusFilter === 'PENDING' ? '#fffbeb' : '#ffffff', border: statusFilter === 'PENDING' ? '1.5px solid #f59e0b' : '1px solid #e2e8f0' }}
                    onClick={() => setStatusFilter('PENDING')}
                  >
                    <div className="d-flex justify-content-between align-items-center">
                      <div>
                        <div className="text-muted small fw-semibold">Pending Review / CHA</div>
                        <h3 className="fw-bold mb-0 text-warning">{counts.pending}</h3>
                      </div>
                      <div className="rounded-circle bg-warning bg-opacity-10 d-flex align-items-center justify-content-center text-warning" style={{ width: '44px', height: '44px' }}>
                        <i className="fas fa-clock fs-5"></i>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="col-12 col-sm-6 col-lg-3">
                  <div
                    className="card border-0 shadow-sm p-3 cursor-pointer"
                    style={{ borderRadius: '10px', background: statusFilter === 'CHA_ASSIGNED' ? '#eff6ff' : '#ffffff', border: statusFilter === 'CHA_ASSIGNED' ? '1.5px solid #3b82f6' : '1px solid #e2e8f0' }}
                    onClick={() => setStatusFilter('CHA_ASSIGNED')}
                  >
                    <div className="d-flex justify-content-between align-items-center">
                      <div>
                        <div className="text-muted small fw-semibold">CHA Broker Assigned</div>
                        <h3 className="fw-bold mb-0 text-primary">{counts.cha}</h3>
                      </div>
                      <div className="rounded-circle bg-primary bg-opacity-10 d-flex align-items-center justify-content-center text-primary" style={{ width: '44px', height: '44px' }}>
                        <i className="fas fa-user-check fs-5"></i>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="col-12 col-sm-6 col-lg-3">
                  <div
                    className="card border-0 shadow-sm p-3 cursor-pointer"
                    style={{ borderRadius: '10px', background: statusFilter === 'FORWARDER_CLEARED' ? '#ecfdf5' : '#ffffff', border: statusFilter === 'FORWARDER_CLEARED' ? '1.5px solid #059669' : '1px solid #e2e8f0' }}
                    onClick={() => setStatusFilter('FORWARDER_CLEARED')}
                  >
                    <div className="d-flex justify-content-between align-items-center">
                      <div>
                        <div className="text-muted small fw-semibold">Cleared via Forwarder</div>
                        <h3 className="fw-bold mb-0 text-success">{counts.cleared}</h3>
                      </div>
                      <div className="rounded-circle bg-success bg-opacity-10 d-flex align-items-center justify-content-center text-success" style={{ width: '44px', height: '44px' }}>
                        <i className="fas fa-shipping-fast fs-5"></i>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Unified Filter Bar matching ASN.jsx standard exactly */}
            <div className="d-flex flex-wrap align-items-center gap-2 mb-3">
              {/* Search input with icon */}
              <div className="input-group shadow-sm" style={{ flex: '1 1 260px', height: '42px', borderRadius: '8px', overflow: 'hidden' }}>
                <span className="input-group-text bg-white border-light-subtle text-secondary" style={{ borderRight: 'none' }}>
                  <i className="fas fa-search"></i>
                </span>
                <input
                  type="text"
                  className="form-control border-light-subtle fs-12"
                  placeholder="Search ASN, PO Number, Invoice, Vendor..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  style={{ borderLeft: 'none', height: '42px' }}
                />
              </div>

              {/* Vendor dropdown */}
              <select
                className="form-select border-light-subtle shadow-sm fs-12"
                value={selectedVendor}
                onChange={e => setSelectedVendor(e.target.value)}
                style={{ width: '200px', borderRadius: '8px', height: '42px' }}
              >
                <option value="ALL">All Vendors ({vendorOptions.length})</option>
                {vendorOptions.map(v => (
                  <option key={v} value={v}>{v}</option>
                ))}
              </select>

              {/* Status dropdown */}
              <select
                className="form-select border-light-subtle shadow-sm fs-12"
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                style={{ width: '210px', borderRadius: '8px', height: '42px' }}
              >
                <option value="ALL">Status: All Consignments ({counts.total})</option>
                <option value="PENDING">Pending Pre-Clearance ({counts.pending})</option>
                <option value="CHA_ASSIGNED">CHA Assigned ({counts.cha})</option>
                <option value="FORWARDER_CLEARED">Cleared via Forwarder ({counts.cleared})</option>
              </select>

              {/* Date range filter */}
              <DateRangeFilterControl {...dateFilter} />

              {/* Stats toggle */}
              <button
                type="button"
                className="btn btn-light text-secondary border shadow-sm d-flex align-items-center justify-content-center"
                style={{ borderRadius: '8px', padding: '10px 16px', minWidth: '42px', height: '42px', backgroundColor: showKpis ? '#f8f9fa' : '#ffffff' }}
                onClick={() => setShowKpis(!showKpis)}
                title={showKpis ? 'Hide Stats' : 'Show Stats'}
              >
                <i className={`fas fa-chart-bar fs-15 ${showKpis ? 'text-primary' : ''}`}></i>
              </button>
            </div>

            {/* Imported ASNs Table */}
            <div className="card border-0 shadow-sm" style={{ borderRadius: '12px' }}>
              <div className="card-body p-0">
                {loading ? (
                  <div className="text-center py-5 text-muted">
                    <i className="fas fa-spinner fa-spin fa-2x mb-3 text-primary"></i>
                    <div>Loading international advance shipment notices...</div>
                  </div>
                ) : filteredShipments.length === 0 ? (
                  <div className="text-center py-5 text-muted">
                    <i className="fas fa-ship fa-3x mb-3" style={{ color: '#cbd5e1' }}></i>
                    <h5 className="fw-bold text-dark">No Import Consignments Found</h5>
                    <p className="small mb-0">No international ASNs match the selected filter or search query.</p>
                  </div>
                ) : (
                  <div className="table-responsive">
                    <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
                      <thead className="table-light">
                        <tr style={{ color: '#475569', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                          <th className="ps-4 py-3">ASN Number</th>
                          <th className="py-3">PO Number</th>
                          <th className="py-3">Overseas Vendor</th>
                          <th className="py-3">Invoice & Declared Value</th>
                          <th className="py-3">Forwarder Code</th>
                          <th className="py-3">Mode & Port</th>
                          <th className="py-3">Pre-Clearance Status</th>
                          <th className="pe-4 py-3 text-end">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredShipments.map(s => {
                          const isCleared = isDirectForwarderCleared(s.id) || isDirectForwarderCleared(s.asnId) || s.status === 'FORWARDER_CLEARED';
                          const hasCha = Boolean(s.desk?.cha);

                          return (
                            <tr
                              key={s.id}
                              style={{ cursor: 'pointer' }}
                              onClick={() => setSelectedShipment(s)}
                            >
                              <td className="ps-4 fw-bold text-primary">
                                <div className="d-flex align-items-center gap-2">
                                  <span>{s.id}</span>
                                  <span className="badge bg-primary text-white" style={{ fontSize: '9px', padding: '2px 6px' }}>IMPORT</span>
                                </div>
                                <div className="small text-muted font-monospace">{s.transportDoc}</div>
                              </td>
                              <td className="font-monospace fw-semibold text-dark">{s.poNo}</td>
                              <td>
                                <div className="fw-semibold text-dark">{s.vendorName}</div>
                                <div className="small text-muted">{s.country}</div>
                              </td>
                              <td>
                                <div className="fw-bold text-dark">{s.valueStr}</div>
                                <div className="small text-muted font-monospace">Inv: {s.invoiceNo}</div>
                              </td>
                              <td>
                                <span className="badge px-2 py-1 font-monospace" style={{ background: '#ecfdf5', color: '#065f46', border: '1px solid #a7f3d0', fontSize: '12px' }}>
                                  <i className="fas fa-barcode me-1"></i>{s.forwarderCode || '200117'}
                                </span>
                              </td>
                              <td>
                                <div><i className={`fas ${s.mode === 'Air' ? 'fa-plane' : 'fa-ship'} me-1 text-secondary`}></i> {s.mode}</div>
                                <div className="small text-muted">{s.portDischarge}</div>
                              </td>
                              <td>
                                {isCleared ? (
                                  <span className="badge bg-success px-2 py-1" style={{ fontSize: '11px' }}>
                                    <i className="fas fa-check-circle me-1"></i> Cleared via Forwarder
                                  </span>
                                ) : (isPreClearanceCompleted(s.id) || hasCha) ? (
                                  <span className="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 fw-bold" style={{ fontSize: '11px' }}>
                                    <i className="fas fa-user-check me-1"></i> Pre-Cleared (CHA Assigned)
                                  </span>
                                ) : (
                                  <span className="badge bg-warning text-dark px-2 py-1" style={{ fontSize: '11px' }}>
                                    <i className="fas fa-clock me-1"></i> Pending CHA Review
                                  </span>
                                )}
                              </td>
                              <td className="pe-4 text-end">
                                {(isPreClearanceCompleted(s.id) || hasCha) ? (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-success fw-bold px-3 py-1 shadow-sm text-white"
                                    style={{ backgroundColor: '#059669', borderColor: '#059669', borderRadius: '6px', fontSize: '12px' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (onNavigate) {
                                        onNavigate('import-clearance', { initialAsnNumber: s.id });
                                      } else {
                                        setSelectedShipment(s);
                                      }
                                    }}
                                  >
                                    Import Clearance (Step 2) <i className="fas fa-arrow-right ms-1"></i>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    className="btn btn-sm btn-primary fw-semibold px-3 py-1 shadow-sm"
                                    style={{ backgroundColor: '#293383', borderColor: '#293383', borderRadius: '6px', fontSize: '12px' }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedShipment(s);
                                    }}
                                  >
                                    Review & Clear <i className="fas fa-arrow-right ms-1"></i>
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* ========================================================================= */
          /* VIEW 2: DETAIL VIEW (When an ASN is selected from the table)             */
          /* ========================================================================= */
          <div>
            {/* Top Status Badges Strip */}
            <div className="mb-3 d-flex justify-content-end align-items-center gap-2">
              <span className="badge bg-light text-dark border px-3 py-2">
                Overseas Forwarder Code: <b className="font-monospace text-primary ms-1">{selectedShipment.forwarderCode || '—'}</b>
              </span>
              {isDirectForwarderCleared(selectedShipment.id) && (
                <span className="badge bg-success px-3 py-2 text-white">
                  <i className="fas fa-check-circle me-1"></i> Direct Forwarder Cleared
                </span>
              )}
            </div>

            {/* PO / Shipment Summary Strip */}
            <div className="po-strip" style={{ marginBottom: '14px' }}>
              <div className="po-cell">
                <div className="k">SHIPMENT NO</div>
                <div className="v num">{selectedShipment.id}</div>
              </div>
              <div className="po-cell">
                <div className="k">PO NUMBER</div>
                <div className="v num">{selectedShipment.poNo}</div>
              </div>
              <div className="po-cell">
                <div className="k">OVERSEAS VENDOR</div>
                <div className="v">{selectedShipment.vendorName} ({selectedShipment.country})</div>
              </div>
              <div className="po-cell">
                <div className="k">INVOICE & VALUE</div>
                <div className="v num">{selectedShipment.invoiceNo} · {selectedShipment.valueStr}</div>
              </div>
              <div className="po-cell">
                <div className="k">CUSTOMS STAGE</div>
                <div className="v">
                  <span className={`pill ${selectedShipment.status === 'SUBMITTED' ? 'open' : selectedShipment.status === 'FORWARDER_CLEARED' ? 'done' : 'part'}`}>
                    <span className="dot"></span>
                    {selectedShipment.statusBadge}
                  </span>
                </div>
              </div>
            </div>

            {/* Verification Alert Note */}
            <div className="note" style={{ marginBottom: '14px' }}>
              <i className="fas fa-info-circle" style={{ marginTop: '2px' }}></i>
              <div>
                <b>Customs Coordinator Verification Notice:</b> Review the overseas vendor's commercial invoice, packing list, HS classification codes, and shipping documentation. Confirm there are no pricing or quantity discrepancies against PO <b>{selectedShipment.poNo}</b> before accepting into transit.
              </div>
            </div>

            {/* BLOCK 1: Shipment & Transport Details */}
            <div className="asn-card">
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2>Shipment & Transport Details</h2>
                <span className="pill" style={{ background: 'var(--teal-soft)', color: 'var(--teal-dk)', border: '1px solid #C9CEF0' }}>
                  <i className={`fas ${selectedShipment.mode === 'Air' ? 'fa-plane' : 'fa-ship'} me-1`}></i>
                  {selectedShipment.mode} Freight
                </span>
              </div>
              <div className="asn-card-bd">
                <div className="grid">
                  <div className="f">
                    <label>Invoice Number</label>
                    <input className="mono" value={selectedShipment.invoiceNo} readOnly />
                  </div>
                  <div className="f">
                    <label>Invoice Date</label>
                    <input type="text" value={selectedShipment.invoiceDate} readOnly />
                  </div>
                  <div className="f">
                    <label>Declared Invoice Value</label>
                    <input className="mono" value={selectedShipment.valueStr} readOnly />
                  </div>
                  <div className="f">
                    <label>Mode of Transport</label>
                    <input value={selectedShipment.mode} readOnly />
                  </div>
                  <div className="f">
                    <label>Air Waybill / B/L Number</label>
                    <input className="mono" value={selectedShipment.transportDoc} readOnly />
                  </div>
                  <div className="f">
                    <label>Carrier / Flight / Vessel</label>
                    <input value={selectedShipment.carrier} readOnly />
                  </div>
                  <div className="f">
                    <label>Forwarder / Agent Code</label>
                    <input className="mono fw-bold" style={{ color: 'var(--teal-dk)', background: '#f0fdf4' }} value={selectedShipment.forwarderCode || '—'} readOnly />
                  </div>
                  <div className="f">
                    <label>Port of Loading</label>
                    <input value={selectedShipment.portLoading} readOnly />
                  </div>
                  <div className="f">
                    <label>Port of Discharge (India)</label>
                    <input value={selectedShipment.portDischarge} readOnly />
                  </div>
                  <div className="f">
                    <label>Dispatch / Departure Date</label>
                    <input type="text" value={selectedShipment.transportDate} readOnly />
                  </div>
                  <div className="f">
                    <label>Expected Port Arrival (ETA)</label>
                    <input type="text" value={selectedShipment.eta} readOnly />
                  </div>
                  <div className="f">
                    <label>Total Packages</label>
                    <input className="mono" value={`${selectedShipment.packages || 0} Packages`} readOnly />
                  </div>
                  <div className="f">
                    <label>Gross / Net Weight</label>
                    <input className="mono" value={selectedShipment.grossKg ? `Gross: ${selectedShipment.grossKg} kg / Net: ${selectedShipment.netKg || '—'} kg` : '—'} readOnly />
                  </div>
                </div>
              </div>
            </div>

            {/* BLOCK 2: Order Lines (Commercial Invoice Items) */}
            <div className="asn-card">
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '10px' }}>Order Lines</h2>
                  <span className="pill grey">{selectedShipment.lines?.length || 0} lines declared</span>
                </div>
                <div style={{ fontSize: '11.5px', color: 'var(--muted)' }}>
                  Currency: <b>{selectedShipment.currency}</b> · Matching PO #{selectedShipment.poNo}
                </div>
              </div>
              <div className="asn-card-bd" style={{ padding: 0 }}>
                <div className="tbl-scroll">
                  <table className="lines">
                    <thead>
                      <tr>
                        <th style={{ width: '60px' }}>Line</th>
                        <th>Part Number</th>
                        <th>Description</th>
                        <th>HS Code (Tariff)</th>
                        <th>Origin</th>
                        <th className="r">Shipped Qty</th>
                        <th className="r">Unit Price</th>
                        <th className="r">Line Value</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedShipment.lines && selectedShipment.lines.length > 0 ? (
                        selectedShipment.lines.map((l) => (
                          <tr key={l.line}>
                            <td className="num">{l.line}</td>
                            <td>
                              <div className="part-no">{l.part}</div>
                            </td>
                            <td>
                              <div className="part-desc" style={{ color: 'var(--text)' }}>{l.desc}</div>
                            </td>
                            <td>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                <span className="num" style={{ fontWeight: 600 }}>{l.hsCode}</span>
                                {l.dutyRate && l.dutyRate !== '—' && <span className="pill grey" style={{ fontSize: '10px', padding: '1px 6px' }}>{l.dutyRate}</span>}
                              </div>
                            </td>
                            <td>
                              <span className="pill grey" style={{ fontFamily: 'var(--mono)' }}>{l.origin}</span>
                            </td>
                            <td className="r num" style={{ fontWeight: 600 }}>{l.qty}</td>
                            <td className="r num">{l.unitPrice}</td>
                            <td className="r num" style={{ fontWeight: 600, color: 'var(--teal-dk)' }}>{l.value}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan="8" className="text-center py-4 text-muted">
                            <i className="fas fa-box-open me-2"></i> No material line items declared for this consignment
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* BLOCK 3: Verified Shipping Documents */}
            <div className="asn-card">
              <input
                type="file"
                ref={blFileInputRef}
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                style={{ display: 'none' }}
                onChange={(e) => handleDocumentFileUpload(e, 'Bill of Lading / AWB *')}
              />
              <input
                type="file"
                ref={generalDocInputRef}
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx"
                style={{ display: 'none' }}
                onChange={(e) => handleDocumentFileUpload(e)}
              />

              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '10px' }}>Verified Shipping Documents</h2>
                  <span className="pill grey">Required for Customs Clearance (SWIFT / ICEGATE)</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm btn-primary fw-bold shadow-sm d-flex align-items-center gap-2 text-white"
                  style={{ backgroundColor: '#293383', borderColor: '#293383', color: '#ffffff', borderRadius: '6px', fontSize: '12px', padding: '6px 14px' }}
                  onClick={() => blFileInputRef.current?.click()}
                >
                  <i className="fas fa-file-upload text-white"></i> Upload Bill of Lading (B/L)
                </button>
              </div>
              <div className="asn-card-bd">
                {(selectedShipment?.docs || []).map((doc, idx) => {
                  const isBl = doc.type.includes('Bill of Lading') || doc.type.includes('AWB');

                  return (
                    <div key={idx} className="doc">
                      <div className={`tick ${doc.attached ? 'on' : ''}`}>{doc.attached ? '✓' : '—'}</div>
                      <div style={{ flex: 1 }}>
                        <div className="nm d-flex align-items-center gap-2">
                          <span>{doc.type}</span>
                          {isBl && (
                            <span className="badge bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25" style={{ fontSize: '10px' }}>
                              Primary Transport Doc
                            </span>
                          )}
                        </div>
                        <div className="meta">
                          {doc.name} · {doc.attached ? (doc.meta || 'Attached to Consignment') : 'Document Pending / Not Uploaded'}
                        </div>
                      </div>
                      <div className="st d-flex align-items-center gap-2">
                        {doc.attached ? (
                          <>
                            <button
                              type="button"
                              className="btn-asn"
                              style={{ padding: '4px 10px', fontSize: '11.5px' }}
                              onClick={() => setPreviewDoc(doc)}
                            >
                              <i className="fas fa-eye me-1"></i> View Document
                            </button>
                            <button
                              type="button"
                              className="btn-asn"
                              style={{ padding: '4px 10px', fontSize: '11.5px' }}
                              onClick={() => {
                                if (doc.url) window.open(doc.url, '_blank');
                                else showToast(`Downloaded ${doc.name}`);
                              }}
                            >
                              <i className="fas fa-download me-1"></i> Download
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm btn-outline-secondary"
                              style={{ padding: '3px 8px', fontSize: '11px', borderRadius: '4px' }}
                              title="Replace or upload a newer version of this document"
                              onClick={() => {
                                if (isBl) blFileInputRef.current?.click();
                                else {
                                  setUploadingDocType(doc.type);
                                  setTimeout(() => generalDocInputRef.current?.click(), 50);
                                }
                              }}
                            >
                              <i className="fas fa-sync-alt me-1"></i> Replace
                            </button>
                          </>
                        ) : (
                          <>
                            <span className="badge bg-light text-muted border px-2 py-1" style={{ fontSize: '11px' }}>
                              Not Uploaded
                            </span>
                            <button
                              type="button"
                              className="btn btn-sm btn-primary fw-semibold d-inline-flex align-items-center gap-1 shadow-sm text-white"
                              style={{ padding: '4px 12px', fontSize: '11.5px', background: isBl ? '#293383' : '#475569', borderColor: isBl ? '#293383' : '#475569', color: '#ffffff', borderRadius: '5px' }}
                              onClick={() => {
                                if (isBl) blFileInputRef.current?.click();
                                else {
                                  setUploadingDocType(doc.type);
                                  setTimeout(() => generalDocInputRef.current?.click(), 50);
                                }
                              }}
                            >
                              <i className="fas fa-cloud-upload-alt me-1 text-white"></i> {isBl ? 'Upload Bill of Lading' : 'Upload File'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* DIRECT FORWARDER CLEARANCE TOGGLE & EXPORT EXCEL CONTROLS */}
            <div className="asn-card" style={{ border: skipSteps ? '2px solid #2563eb' : '1px solid var(--line)', background: skipSteps ? '#f8fafc' : '#ffffff', transition: 'all 0.2s ease', boxShadow: skipSteps ? '0 4px 12px rgba(37,99,235,0.08)' : 'none' }}>
              <div className="asn-card-bd" style={{ padding: '16px 20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: '12px', cursor: 'pointer', margin: 0, maxWidth: '650px' }}>
                    <input
                      type="checkbox"
                      id="skip-steps-checkbox"
                      checked={skipSteps}
                      onChange={(e) => handleToggleSkipSteps(e.target.checked)}
                      style={{ width: '20px', height: '20px', cursor: 'pointer', marginTop: '2px', accentColor: '#2563eb' }}
                    />
                    <div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#0f172a' }}>
                        Direct Forwarder Clearance (Skip 5 intermediate steps)
                      </div>
                      <div style={{ fontSize: '12.5px', color: '#64748b', marginTop: '2px', lineHeight: 1.4 }}>
                        Enable when the forwarding agent (Forwarder Code: <b>{selectedShipment.forwarderCode || '—'}</b>) handles port arrival, customs clearance, duty payment, and dispatch directly. All 5 intermediate CHA steps will be bypassed.
                      </div>
                    </div>
                  </label>

                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-outline-success btn-sm fw-semibold d-inline-flex align-items-center gap-1 shadow-sm"
                      style={{ borderRadius: '6px', fontSize: '12px' }}
                      onClick={() => handleExportAndSyncFolderIt()}
                    >
                      <i className="fas fa-file-excel"></i> Export & Sync FolderIT
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* IF SKIP STEPS IS ACTIVE: Direct Forwarder Cleared Card */}
            {skipSteps ? (
              <div className="asn-card" style={{ border: '1.5px solid #10b981', background: '#f0fdf4', padding: '16px 18px', borderRadius: '8px', marginBottom: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '14px' }}>
                  <div style={{ display: 'flex', gap: '12px', alignItems: 'flex-start' }}>
                    <div style={{ width: '38px', height: '38px', borderRadius: '50%', background: '#10b981', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '18px', flexShrink: 0 }}>
                      <i className="fas fa-shipping-fast"></i>
                    </div>
                    <div>
                      <div style={{ fontSize: '15px', fontWeight: 700, color: '#065f46' }}>
                        Direct Forwarder Clearance Active — Consignment Cleared
                      </div>
                      <p style={{ margin: '3px 0 8px', fontSize: '12.5px', color: '#047857', maxWidth: '720px', lineHeight: 1.45 }}>
                        All customs clearance milestones (CHA assignment, IGM port manifest, Bill of Entry, customs duty assessment & OOC release) are handled end-to-end by Forwarding Agent <b>{selectedShipment.forwarderCode || '200117'}</b>. This consignment will bypass the Customs Clearance Desk and proceed directly to Factory Gate Entry.
                      </p>
                      <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', fontSize: '12px', color: '#065f46' }}>
                        <span><i className="fas fa-barcode me-1"></i> Forwarder Code: <b>{selectedShipment.forwarderCode || '200117'}</b></span>
                        <span><i className="fas fa-file-contract me-1"></i> AWB / B/L: <b>{selectedShipment.transportDoc}</b></span>
                        <span><i className="fas fa-route me-1"></i> Route: <b>{selectedShipment.country}</b> → <b>{selectedShipment.portDischarge}</b></span>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                    <button
                      type="button"
                      className="btn btn-success btn-sm fw-semibold shadow-sm d-inline-flex align-items-center gap-2 text-white"
                      style={{ backgroundColor: '#059669', borderColor: '#059669', color: '#ffffff', borderRadius: '6px', fontSize: '12px', padding: '7px 14px' }}
                      onClick={handleConfirmDirectForwarder}
                    >
                      <i className="fas fa-check-circle text-white"></i> Confirm Forwarder Clearance & Route to Gate Entry
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* STEP 1: Assign the Clearing Agency (CHA) */
              <div id="step-card-1" className={`asn-card step-card ${isStep1Done ? 'step-card-completed' : 'step-card-active'}`}>
                <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h2 style={{ display: 'inline-block', marginRight: '8px' }}>Customs Clearance: Step 1 — Assign the Clearing Agency (CHA)</h2>
                    {isStep1Done ? (
                      <span className="step-completed-badge"><i className="fas fa-check"></i> Agency Assigned</span>
                    ) : (
                      <span className="step-active-badge"><i className="fas fa-pen"></i> Step 1 Active</span>
                    )}
                  </div>
                  {isStep1Done && (
                    <button
                      type="button"
                      className="btn-asn"
                      style={{ fontSize: '11.5px', padding: '3px 10px' }}
                      onClick={() => setIsEditingAgency(!isEditingAgency)}
                    >
                      {isEditingAgency ? 'Hide Agency Form' : '▶ Change the clearing agency'}
                    </button>
                  )}
                </div>
                <div className="asn-card-bd">
                  {isStep1Done && !isEditingAgency ? (
                    <div>
                      <div className="callout ok" style={{ marginBottom: '14px' }}>
                        <i className="fas fa-user-check" style={{ marginTop: '2px', fontSize: '15px' }}></i>
                        <div>
                          <b>Clearing agency assigned:</b> {agencyForm.name || selectedShipment.desk.cha} {agencyForm.licence ? `(licence ${agencyForm.licence})` : ''} — {agencyForm.person}, {agencyForm.phone}{agencyForm.email ? `, ${agencyForm.email}` : ''}{agencyForm.fee ? ` · agreed fee ₹${parseFloat(agencyForm.fee).toLocaleString('en-IN')}` : ''}. {agencyForm.note ? agencyForm.note : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                        <button
                          type="button"
                          className="btn btn-primary btn-sm fw-semibold shadow-sm d-inline-flex align-items-center gap-2 text-white"
                          style={{ backgroundColor: '#293383', borderColor: '#293383', color: '#ffffff', borderRadius: '6px', fontSize: '12.5px', padding: '8px 16px' }}
                          onClick={() => {
                            if (onNavigate) {
                              onNavigate('import-clearance', { initialAsnNumber: selectedShipment.id });
                            } else {
                              showToast(`Step 1 complete! Open the Import Clearance card to proceed with Steps 2-5.`);
                            }
                          }}
                        >
                          Proceed to Import Clearance (Card 2) <i className="fas fa-arrow-right text-white"></i>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <p style={{ fontSize: '12.5px', color: 'var(--muted)', margin: '0 0 12px' }}>
                        Choose the customs broker who will file the Bill of Entry and clear the goods. Once assigned, this consignment can proceed to statutory customs milestones (Steps 2–5) in the Import Clearance card.
                      </p>
                      {selectedShipment.forwarderCode && (
                        <div className="alert alert-info py-2 px-3 small d-flex align-items-center gap-2 mb-3" style={{ background: '#eff6ff', borderColor: '#3b82f6', color: '#1d4ed8' }}>
                          <i className="fas fa-shipping-fast fs-5"></i>
                          <div>
                            <strong>Overseas Forwarder Assigned: {selectedShipment.forwarderCode}</strong>
                            <div style={{ fontSize: '11px' }}>Origin forwarder code from PO. Coordinate origin handover and delivery order release.</div>
                          </div>
                        </div>
                      )}
                      <div className="grid">
                        <div className="f" style={{ gridColumn: '1 / -1' }}>
                          <label style={{ color: 'var(--teal-dk)', fontWeight: 700 }}>
                            Clearing agency <span className="req">*</span>
                          </label>
                          <select
                            value={agencyForm.agencyId}
                            onChange={(e) => handleAgencySelectChange(e.target.value)}
                            style={{ fontWeight: 600, padding: '8px 12px', border: '1.5px solid var(--teal)', borderRadius: '5px', background: '#fff' }}
                          >
                            <option value="">-- Choose a registered CHA Vendor --</option>
                            {CHA_AGENCIES.map(a => (
                              <option key={a.id} value={a.id}>
                                {a.name} — Contact: {a.person} (Licence: {a.licence})
                              </option>
                            ))}
                            <option value="other">Another Agency… (Manual entry)</option>
                          </select>
                        </div>

                        <div className="f">
                          <label>Agency name <span className="req">*</span></label>
                          <input
                            type="text"
                            value={agencyForm.name}
                            onChange={(e) => setAgencyForm({ ...agencyForm, name: e.target.value })}
                            placeholder="Agency Name"
                          />
                        </div>
                        <div className="f">
                          <label>CHA licence number</label>
                          <input
                            type="text"
                            className="mono"
                            value={agencyForm.licence}
                            onChange={(e) => setAgencyForm({ ...agencyForm, licence: e.target.value })}
                            placeholder="e.g. R-11/CHN/2019"
                          />
                        </div>
                        <div className="f">
                          <label>Contact person <span className="req">*</span></label>
                          <input
                            type="text"
                            value={agencyForm.person}
                            onChange={(e) => setAgencyForm({ ...agencyForm, person: e.target.value })}
                            placeholder="Contact Name"
                          />
                        </div>
                        <div className="f">
                          <label>Phone <span className="req">*</span></label>
                          <input
                            type="tel"
                            value={agencyForm.phone}
                            onChange={(e) => setAgencyForm({ ...agencyForm, phone: e.target.value })}
                            placeholder="Phone number"
                          />
                        </div>
                        <div className="f">
                          <label>E-mail</label>
                          <input
                            type="email"
                            value={agencyForm.email}
                            onChange={(e) => setAgencyForm({ ...agencyForm, email: e.target.value })}
                            placeholder="agency@example.com"
                          />
                        </div>
                        <div className="f">
                          <label>Agreed clearing fee (₹)</label>
                          <input
                            type="number"
                            value={agencyForm.fee}
                            onChange={(e) => setAgencyForm({ ...agencyForm, fee: e.target.value })}
                            placeholder="15000"
                          />
                          <small style={{ color: 'var(--muted)', fontSize: '11px', marginTop: '2px', display: 'block' }}>Before GST</small>
                        </div>
                        <div className="f" style={{ gridColumn: '1 / -1' }}>
                          <label>Instructions to the agency</label>
                          <input
                            type="text"
                            value={agencyForm.note}
                            onChange={(e) => setAgencyForm({ ...agencyForm, note: e.target.value })}
                            placeholder="e.g. File advance BE; FTA claim — CoO attached"
                          />
                        </div>
                      </div>
                      <div style={{ marginTop: '14px', display: 'flex', gap: '10px', alignItems: 'center' }}>
                        <button
                          type="button"
                          className="btn-asn btn-primary-dark"
                          onClick={handleAssignAgency}
                        >
                          <i className="fas fa-user-check me-1"></i> Assign the agency
                        </button>
                        {isEditingAgency && (
                          <button
                            type="button"
                            className="btn-asn"
                            onClick={() => setIsEditingAgency(false)}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Document Preview Modal Popup with Embedded Realistic PDF Viewer */}
        {previewDoc && (
          <div
            className="custom-modal-overlay"
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.7)',
              backdropFilter: 'blur(4px)',
              zIndex: 10000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '16px'
            }}
            onClick={() => setPreviewDoc(null)}
          >
            <div
              className="custom-modal-content"
              style={{
                width: '94vw',
                maxWidth: '960px',
                height: '88vh',
                background: '#ffffff',
                borderRadius: '12px',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden'
              }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 20px', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
                <div className="d-flex align-items-center gap-2">
                  <i className="fas fa-file-pdf text-danger fs-5"></i>
                  <span className="fw-bold text-dark fs-6">{previewDoc.name}</span>
                  <span className="badge bg-primary bg-opacity-10 text-primary ms-2" style={{ fontSize: '11px' }}>
                    {previewDoc.type}
                  </span>
                </div>
                <div className="d-flex align-items-center gap-2">
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-secondary d-flex align-items-center gap-1"
                    style={{ fontSize: '12px' }}
                    onClick={() => {
                      const url = (previewDoc.url && previewDoc.url.startsWith('blob:')) ? previewDoc.url : generateImportDocumentPdf(previewDoc.type, selectedShipment);
                      window.open(url, '_blank');
                    }}
                  >
                    <i className="fas fa-external-link-alt"></i> Open Tab
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-primary d-flex align-items-center gap-1"
                    style={{ backgroundColor: '#293383', borderColor: '#293383', fontSize: '12px' }}
                    onClick={() => {
                      const url = (previewDoc.url && previewDoc.url.startsWith('blob:')) ? previewDoc.url : generateImportDocumentPdf(previewDoc.type, selectedShipment);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = previewDoc.name || `${previewDoc.type.replace(/\*/g, '').trim()}.pdf`;
                      document.body.appendChild(a);
                      a.click();
                      document.body.removeChild(a);
                    }}
                  >
                    <i className="fas fa-download"></i> Download
                  </button>
                  <button
                    type="button"
                    className="btn-close ms-2"
                    onClick={() => setPreviewDoc(null)}
                    aria-label="Close"
                  ></button>
                </div>
              </div>

              {/* Body: Embedded PDF IFrame */}
              <div style={{ flex: 1, background: '#525659', position: 'relative' }}>
                <iframe
                  title={previewDoc.name}
                  src={(previewDoc.url && previewDoc.url.startsWith('blob:')) ? previewDoc.url : generateImportDocumentPdf(previewDoc.type, selectedShipment)}
                  style={{ width: '100%', height: '100%', border: 'none' }}
                />
              </div>

              <div className="p-2 px-3 border-top d-flex justify-content-between align-items-center bg-light" style={{ fontSize: '12px' }}>
                <span className="text-muted">
                  Consignment <b>{selectedShipment?.id}</b> · PO <b>{selectedShipment?.poNo}</b> · {selectedShipment?.vendorName}
                </span>
                <button type="button" className="btn btn-sm btn-secondary px-3" onClick={() => setPreviewDoc(null)}>Close</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
