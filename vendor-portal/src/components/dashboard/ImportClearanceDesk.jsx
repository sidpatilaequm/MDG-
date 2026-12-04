import React, { useState, useEffect, useMemo } from 'react';
import axios from 'axios';
import * as XLSX from 'xlsx';
import PageHeader from '../common/PageHeader';
import { generateImportDocumentPdf } from '../../utils/importDocumentPdfGenerator';
import {
  isDirectForwarderCleared,
  isPreClearanceCompleted,
  getAsnClearanceState,
  saveAsnClearanceState,
  getCachedAsns,
  setCachedAsns,
  getPreClearedConsignmentsFromState,
  getClearedHistoryConsignmentsFromState,
  normalizeAsnKey
} from './importClearanceState';
import { useDateRangeFilter, DateRangeFilterControl } from '../common/DateRangeFilter';
import './NewAsnWizard.css';
import './ImportClearanceDesk.css';

// Canonical Indian Customs Clearance Stages (5 core clearance milestones)
const CUSTOMS_STAGES = [
  { key: 'ASSIGN_CHA', num: '1', title: 'CHA Assigned', sub: 'Completed in Part 1' },
  { key: 'PORT_BOE', num: '2', title: 'Port Arrival & BOE', sub: 'IGM & Bill of Entry' },
  { key: 'DUTY_PAID', num: '3', title: 'Duty Paid', sub: 'Assessed & paid' },
  { key: 'OUT_OF_CHARGE', num: '4', title: 'Out of Charge', sub: 'Customs release & SAP' },
  { key: 'DISPATCHED', num: '5', title: 'Dispatched to Plant', sub: 'Truck & E-Way Bill' },
];

const STAGE_KEYS = CUSTOMS_STAGES.map(s => s.key);

// Standard Clearing Agencies (CHA)
const CHA_AGENCIES = [
  { id: 'coastline', name: 'Coastline Clearing & Forwarding Pvt Ltd', licence: 'R-11/CHN/2019', person: 'Rakesh Nair', phone: '+91 98400 21550', email: 'rakesh@coastlineclearing.in', fee: 15000 },
  { id: 'westbay', name: 'Westbay Customs Brokers LLP', licence: 'R-07/MUM/2016', person: 'Sunil Patil', phone: '+91 98200 44871', email: 'ops@westbaycb.in', fee: 18000 },
  { id: 'skycargo', name: 'SkyCargo Clearing Services', licence: 'R-23/BLR/2021', person: 'Anitha Rao', phone: '+91 98450 63012', email: 'anitha@skycargocs.in', fee: 14000 },
];

const EXCHANGE_RATES = [
  { cur: 'EUR', name: 'Euro', cbicRate: '90.25', rbiRefRate: '90.12', effectiveFrom: '2026-10-01' },
  { cur: 'USD', name: 'US Dollar', cbicRate: '83.95', rbiRefRate: '83.88', effectiveFrom: '2026-10-01' },
  { cur: 'JPY', name: 'Japanese Yen (100)', cbicRate: '56.40', rbiRefRate: '56.32', effectiveFrom: '2026-10-01' },
  { cur: 'GBP', name: 'British Pound', cbicRate: '107.50', rbiRefRate: '107.41', effectiveFrom: '2026-10-01' },
  { cur: 'CNY', name: 'Chinese Yuan', cbicRate: '11.85', rbiRefRate: '11.81', effectiveFrom: '2026-10-01' },
];

// Helper to map backend ASN DTO to clearance desk consignment object
function mapAsnToShipment(a) {
  const rawNum = a.asnNumber || a.asn_number || a.id;
  const asnNum = normalizeAsnKey(rawNum);
  const invVal = Number(a.invoiceValue || a.invoice_value || 0);
  const curr = a.currency || (a.purchaseOrder?.currency) || 'USD';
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
      { type: 'Packing List *', name: a.packingListName || (a.packingListUrl || a.packing_list_url ? 'Packing-List.pdf' : 'Not Uploaded'), url: a.packingListUrl || a.packing_list_url, attached: Boolean(a.packingListUrl || a.packing_list_url), meta: 'Packing List' },
      { type: 'Bill of Lading / AWB *', name: a.billOfLadingName || (a.billOfLadingUrl || a.bill_of_lading_url ? 'Bill-of-Lading.pdf' : 'Not Uploaded'), url: a.billOfLadingUrl || a.bill_of_lading_url, attached: Boolean(a.billOfLadingUrl || a.bill_of_lading_url), meta: 'Master Shipping Document' },
      { type: 'Certificate of Origin', name: a.certOfOriginName || (a.certOfOriginUrl || a.cert_of_origin_url ? 'Certificate-of-Origin.pdf' : 'Not Uploaded'), url: a.certOfOriginUrl || a.cert_of_origin_url, attached: Boolean(a.certOfOriginUrl || a.cert_of_origin_url), meta: 'Certificate of Origin' },
      { type: 'Insurance Certificate', name: a.insuranceCertName || (a.insuranceCertUrl || a.insurance_cert_url ? 'Insurance-Policy.pdf' : 'Not Uploaded'), url: a.insuranceCertUrl || a.insurance_cert_url, attached: Boolean(a.insuranceCertUrl || a.insurance_cert_url), meta: 'Insurance Policy' }
    ],
    desk: {
      acceptedOn: saved.acceptedOn || null,
      arrivedOn: saved.arrivedOn || null,
      igmNo: saved.igmNo || '',
      doNo: saved.doNo || '',
      doDate: saved.doDate || '',
      beNo: saved.beNo || '',
      beDate: saved.beDate || '',
      beType: saved.beType || 'HOME',
      cha: saved.cha || '',
      chaLicence: saved.chaLicence || '',
      chaContact: saved.chaContact || '',
      chaPhone: saved.chaPhone || '',
      chaFee: saved.chaFee || '',
      rms: saved.rms || '',
      dutyChallan: saved.dutyChallan || '',
      dutyAmount: saved.dutyAmount || '',
      dutyPaidOn: saved.dutyPaidOn || null,
      oocNo: saved.oocNo || '',
      oocDate: saved.oocDate || '',
      ewayBill: saved.ewayBill || '',
      ewayValidTill: saved.ewayValidTill || '',
      plantTruckNo: saved.plantTruckNo || '',
      driverPhone: saved.driverPhone || '',
      dispatchDate: saved.dispatchDate || '',
      vehicleNo: saved.vehicleNo || '',
      transporter: saved.transporter || '',
      ewbNo: saved.ewbNo || ''
    },
    events: saved.events || [
      { at: (a.createdDate || new Date().toISOString()).substring(0, 16).replace('T', ' '), by: `${a.vendorName || 'Vendor'}`, text: 'International advance shipment notice submitted with Commercial Invoice & Waybill.' }
    ]
  };
}

export default function ImportClearanceDesk({ onBack, onNavigate, initialAsnNumber }) {
  const [activeTab, setActiveTab] = useState('shipments'); // 'shipments', 'deadlines', 'rates'

  const isImportConsignment = (s) => Boolean(s && (s.isImport || s.is_import || s.forwarderCode || s.billOfLadingNumber || s.portDischarge || (s.currency && s.currency !== 'INR')));

  // Pre-load cached consignments and pre-cleared snapshots instantly (0ms)
  const [cachedData] = useState(() => {
    const cached = getCachedAsns() || [];
    const fromState = getPreClearedConsignmentsFromState();
    const map = new Map();
    cached.forEach(s => map.set(s.id, s));
    fromState.forEach(s => map.set(s.id, s));
    const all = Array.from(map.values());
    const importOnly = all.filter(isImportConsignment);
    const customsShipments = importOnly.filter(s => {
      const directCleared = isDirectForwarderCleared(s.id) || isDirectForwarderCleared(s.asnId) || s.status === 'FORWARDER_CLEARED' || s.gateStatus === 'ALLOWED';
      if (directCleared) return false;
      const preCleared = isPreClearanceCompleted(s.id) || isPreClearanceCompleted(s.asnId) || Boolean(s.desk?.cha && s.desk.cha !== 'Pending');
      return preCleared;
    });
    return { all, customs: customsShipments };
  });

  const [shipments, setShipments] = useState(cachedData.customs);
  const [allFetchedAsns, setAllFetchedAsns] = useState(cachedData.all);
  const [loadingShipments, setLoadingShipments] = useState(cachedData.all.length === 0 && cachedData.customs.length === 0);
  const [selectedId, setSelectedId] = useState(initialAsnNumber || '');
  const [showSelectModal, setShowSelectModal] = useState(false);
  const [asnSearchQuery, setAsnSearchQuery] = useState('');
  const [modalFilter, setModalFilter] = useState('import'); // 'import', 'all'
  const [showKpis, setShowKpis] = useState(false);
  const [filterStage, setFilterStage] = useState('all');
  const [selectedVendor, setSelectedVendor] = useState('ALL');
  const dateFilter = useDateRangeFilter();
  const [showRatesModal, setShowRatesModal] = useState(false);
  const [showDeadlinesModal, setShowDeadlinesModal] = useState(false);

  useEffect(() => {
    let isMounted = true;
    const fetchImportAsns = async () => {
      if (shipments.length === 0) setLoadingShipments(true);
      try {
        const token = localStorage.getItem('auth_token');
        if (!token) {
          if (isMounted) setLoadingShipments(false);
          return;
        }
        const res = await axios.get('/api/vendor/asns', {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 30000
        });
        if (!isMounted) return;
        const rawList = Array.isArray(res.data) ? res.data : (Array.isArray(res.data?.data?.asns) ? res.data.data.asns : (Array.isArray(res.data?.data) ? res.data.data : []));
        
        const mappedAll = Array.isArray(rawList) ? rawList.map(a => mapAsnToShipment(a)) : [];
        const fromState = getPreClearedConsignmentsFromState();
        
        const mergedMap = new Map();
        mappedAll.forEach(s => {
          const key = normalizeAsnKey(s.id);
          mergedMap.set(key, { ...s, id: key });
        });
        fromState.forEach(s => {
          const key = normalizeAsnKey(s.id);
          const existing = mergedMap.get(key);
          if (existing) {
            mergedMap.set(key, {
              ...s,
              ...existing,
              desk: { ...(existing.desk || {}), ...(s.desk || {}) },
              billOfLadingNumber: existing.billOfLadingNumber || s.billOfLadingNumber,
              poNo: existing.poNo && existing.poNo !== '—' ? existing.poNo : s.poNo,
              vendorName: existing.vendorName && existing.vendorName !== '—' && existing.vendorName !== 'International Vendor' ? existing.vendorName : s.vendorName,
              invoiceNo: existing.invoiceNo && existing.invoiceNo !== '—' ? existing.invoiceNo : s.invoiceNo,
              valueStr: existing.valueStr && existing.valueStr !== '—' ? existing.valueStr : s.valueStr
            });
          } else {
            mergedMap.set(key, { ...s, id: key });
          }
        });
        
        const finalAll = Array.from(mergedMap.values());
        setAllFetchedAsns(finalAll);
        setCachedAsns(finalAll);

        const importOnly = finalAll.filter(isImportConsignment);
        const customsShipments = importOnly.filter(s => {
          const directCleared = isDirectForwarderCleared(s.id) || isDirectForwarderCleared(s.asnId) || s.status === 'FORWARDER_CLEARED' || s.gateStatus === 'ALLOWED';
          if (directCleared) return false;
          const preCleared = isPreClearanceCompleted(s.id) || isPreClearanceCompleted(s.asnId) || Boolean(s.desk?.cha && s.desk.cha !== 'Pending');
          return preCleared;
        });
        setShipments(customsShipments);

        if (initialAsnNumber) {
          const normInit = normalizeAsnKey(initialAsnNumber);
          const match = customsShipments.find(s => s.id === normInit || s.id === initialAsnNumber || s.asnId === initialAsnNumber)
            || finalAll.find(s => (s.id === normInit || s.id === initialAsnNumber || s.asnId === initialAsnNumber) && !isDirectForwarderCleared(s.id));
          if (match) {
            setSelectedId(match.id);
          }
        }
      } catch (err) {
        console.warn('Failed to fetch import ASNs:', err);
      } finally {
        if (isMounted) setLoadingShipments(false);
      }
    };
    fetchImportAsns();
    return () => { isMounted = false; };
  }, [initialAsnNumber]);
  
  // Review inputs & toast
  const [reviewNote, setReviewNote] = useState('');
  const [toastMsg, setToastMsg] = useState(null);



  // Edit mode toggles for completed steps
  const [isEditingAgency, setIsEditingAgency] = useState(false);
  const [isEditingBoe, setIsEditingBoe] = useState(false);
  const [isEditingDuty, setIsEditingDuty] = useState(false);

  // Form states matching import-clearance-desk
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
  const [arrivalForm, setArrivalForm] = useState({ date: new Date().toISOString().split('T')[0], igm: '' });
  const [boeForm, setBoeForm] = useState({ no: '', date: new Date().toISOString().split('T')[0], type: 'HOME', freight: '', insurance: '' });
  const [dutyForm, setDutyForm] = useState({ challanNo: '', amount: '', date: new Date().toISOString().split('T')[0], assessedDate: new Date().toISOString().split('T')[0] });
  const [oocForm, setOocForm] = useState({ oocNo: '', date: new Date().toISOString().split('T')[0] });
  const [dispatchForm, setDispatchForm] = useState({ doNo: '', gatePass: '', date: new Date().toISOString().split('T')[0], transporter: '', vehicleNo: '', lrNo: '', ewbNo: '', km: '' });

  // Document preview modal
  const [previewDoc, setPreviewDoc] = useState(null);

  useEffect(() => {
    if (initialAsnNumber) {
      setSelectedId(initialAsnNumber);
    }
  }, [initialAsnNumber]);

  // Cleared and dispatched consignments history
  const historyShipments = useMemo(() => {
    const listFromState = getClearedHistoryConsignmentsFromState();
    const map = new Map();
    listFromState.forEach(s => map.set(s.id, s));

    allFetchedAsns.forEach(s => {
      const isCleared = s.status === 'DISPATCHED' || s.status === 'FORWARDER_CLEARED' || s.status === 'CLEARED' || s.gateStatus === 'ALLOWED' || Boolean(s.desk?.dispatchedOn) || Boolean(s.desk?.oocNo) || isDirectForwarderCleared(s.id) || isDirectForwarderCleared(s.asnId);
      if (isCleared) {
        const existing = map.get(s.id) || {};
        map.set(s.id, {
          ...s,
          ...existing,
          status: s.status || existing.status || 'DISPATCHED',
          statusBadge: s.statusBadge || existing.statusBadge || (s.status === 'FORWARDER_CLEARED' ? 'Forwarder Cleared' : 'Dispatched to Plant'),
          desk: {
            ...(s.desk || {}),
            ...(existing.desk || {})
          }
        });
      }
    });

    return Array.from(map.values());
  }, [allFetchedAsns, shipments]);

  const [historySearchQuery, setHistorySearchQuery] = useState('');
  const filteredHistoryShipments = useMemo(() => {
    const q = historySearchQuery.toLowerCase().trim();
    if (!q) return historyShipments;
    return historyShipments.filter(s => (
      (s.id && s.id.toLowerCase().includes(q)) ||
      (s.poNo && String(s.poNo).toLowerCase().includes(q)) ||
      (s.vendorName && s.vendorName.toLowerCase().includes(q)) ||
      (s.invoiceNo && s.invoiceNo.toLowerCase().includes(q)) ||
      (s.transportDoc && s.transportDoc.toLowerCase().includes(q)) ||
      (s.desk?.cha && s.desk.cha.toLowerCase().includes(q)) ||
      (s.desk?.beNo && s.desk.beNo.toLowerCase().includes(q)) ||
      (s.desk?.vehicleNo && s.desk.vehicleNo.toLowerCase().includes(q)) ||
      (s.desk?.ewbNo && s.desk.ewbNo.toLowerCase().includes(q))
    ));
  }, [historyShipments, historySearchQuery]);

  const selectedShipment = useMemo(() => {
    if (!selectedId) return null;
    const raw = shipments.find(s => s.id === selectedId || s.asnId === selectedId)
      || historyShipments.find(s => s.id === selectedId || s.asnId === selectedId)
      || allFetchedAsns.find(s => s.id === selectedId || s.asnId === selectedId)
      || getAsnClearanceState(selectedId)?.shipmentSnapshot
      || null;

    if (!raw) return null;

    return {
      ...raw,
      lines: Array.isArray(raw.lines) ? raw.lines : [],
      docs: Array.isArray(raw.docs) && raw.docs.length > 0 ? raw.docs : [
        { type: 'Commercial Invoice *', name: raw.taxInvoiceName || 'Commercial-Invoice.pdf', attached: true, meta: 'Commercial Invoice' },
        { type: 'Packing List', name: 'Packing-List.pdf', attached: false, meta: 'Packing List' },
        { type: 'Bill of Lading / AWB', name: raw.billOfLadingNumber ? `BL-${raw.billOfLadingNumber}.pdf` : 'Bill-of-Lading.pdf', attached: Boolean(raw.billOfLadingNumber), meta: 'Master Shipping Document' },
        { type: 'Certificate of Origin', name: 'Certificate-of-Origin.pdf', attached: false, meta: 'Certificate of Origin' },
        { type: 'Insurance Certificate', name: 'Insurance-Policy.pdf', attached: false, meta: 'Insurance Policy' }
      ],
      events: Array.isArray(raw.events) ? raw.events : [
        { at: new Date().toISOString().substring(0, 16).replace('T', ' '), by: `${raw.vendorName || 'Vendor'}`, text: 'International advance shipment notice registered.' }
      ],
      desk: raw.desk || {}
    };
  }, [selectedId, shipments, historyShipments, allFetchedAsns]);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3800);
  };

  // Sync form states whenever selected shipment changes
  useEffect(() => {
    if (selectedShipment) {
      const today = new Date().toISOString().split('T')[0];
      const d = selectedShipment.desk || {};
      setAgencyForm({
        agencyId: d.cha ? 'custom' : '',
        name: d.cha || '',
        licence: d.chaLicence || '',
        person: d.chaContact || '',
        phone: d.chaPhone || '',
        email: d.chaEmail || '',
        fee: d.chaFee || '',
        note: d.chaNote || ''
      });
      setArrivalForm({
        date: d.arrivedOn || today,
        igm: d.igmNo || ''
      });
      setBoeForm({
        no: d.beNo || '',
        date: d.beDate || today,
        type: d.beType || 'HOME',
        freight: d.freight || '',
        insurance: d.insurance || ''
      });
      setDutyForm({
        challanNo: d.dutyChallan || '',
        amount: d.dutyAmount || '',
        date: d.dutyPaidOn || today,
        assessedDate: d.assessedOn || today
      });
      setOocForm({
        oocNo: d.oocNo || '',
        date: d.oocDate || today
      });
      setDispatchForm({
        doNo: d.doNo || '',
        gatePass: d.gatePassNo || '',
        date: d.dispatchedOn || today,
        transporter: d.transporter || selectedShipment.carrier || '',
        vehicleNo: d.vehicleNo || '',
        lrNo: d.lrNo || '',
        ewbNo: d.ewbNo || '',
        km: d.km || ''
      });
    }
  }, [selectedShipment?.id]);

  // Reset clearance desk stages for the selected consignment
  const handleResetConsignmentSteps = () => {
    if (!selectedShipment) return;
    const targetList = shipments.some(s => s.id === selectedShipment.id) ? shipments : allFetchedAsns;
    const updated = targetList.map(s => {
      if (s.id === selectedShipment.id) {
        return {
          ...s,
          status: 'SUBMITTED',
          statusBadge: 'Submitted',
          desk: {
            acceptedOn: null,
            arrivedOn: null,
            igmNo: '',
            doNo: '',
            doDate: '',
            beNo: '',
            beDate: '',
            beType: 'HOME',
            cha: '',
            chaLicence: '',
            chaContact: '',
            chaPhone: '',
            chaFee: '',
            rms: '',
            dutyChallan: '',
            dutyAmount: '',
            dutyPaidOn: null,
            oocNo: '',
            oocDate: '',
            ewayBill: '',
            ewayValidTill: '',
            plantTruckNo: '',
            driverPhone: '',
            dispatchDate: '',
            vehicleNo: '',
            transporter: '',
            ewbNo: ''
          },
          events: [
            { at: new Date().toISOString().substring(0, 16).replace('T', ' '), by: 'Customs Coordinator', text: 'Reset customs clearance desk stages back to Step 1 (SUBMITTED).' },
            ...(s.events || [])
          ]
        };
      }
      return s;
    });
    if (shipments.some(s => s.id === selectedShipment.id)) {
      setShipments(updated);
    } else {
      setAllFetchedAsns(updated);
    }
    setIsEditingAgency(false);
    setIsEditingBoe(false);
    setIsEditingDuty(false);
    setReviewNote('');
    showToast(`Reset clearance stages for ${selectedShipment.id}.`);
  };

  // Dynamic deadlines derived from real pending shipments
  const deadlinesData = useMemo(() => {
    const list = shipments.length > 0 ? shipments : allFetchedAsns;
    return list
      .filter(s => s.status === 'SUBMITTED' || s.status === 'IN_TRANSIT')
      .map(s => ({
        sev: 'warn',
        sevLabel: 'Action Due',
        shipmentId: s.id,
        vendor: s.vendorName,
        text: `Review overseas vendor shipping documents & file advance Bill of Entry for PO ${s.poNo}`,
        who: 'Customs Coordinator',
        date: s.eta || s.invoiceDate || 'Immediate',
        penalty: 'Demurrage / storage charges run out upon arrival'
      }));
  }, [shipments, allFetchedAsns]);

  // Modal filtering for ASN picker: strictly excludes consignments cleared via direct forwarder
  const displayedModalShipments = (modalFilter === 'import' ? shipments : allFetchedAsns)
    .filter(s => !isDirectForwarderCleared(s.id) && !isDirectForwarderCleared(s.asnId) && s.status !== 'FORWARDER_CLEARED');
  const filteredModalShipments = displayedModalShipments.filter(s => {
    if (isDirectForwarderCleared(s.id) || isDirectForwarderCleared(s.asnId) || s.status === 'FORWARDER_CLEARED') return false;
    if (!asnSearchQuery.trim()) return true;
    const q = asnSearchQuery.toLowerCase().trim();
    return (
      (s.id && s.id.toLowerCase().includes(q)) ||
      (s.poNo && String(s.poNo).toLowerCase().includes(q)) ||
      (s.vendorName && s.vendorName.toLowerCase().includes(q)) ||
      (s.invoiceNo && s.invoiceNo.toLowerCase().includes(q)) ||
      (s.transportDoc && s.transportDoc.toLowerCase().includes(q)) ||
      (s.carrier && s.carrier.toLowerCase().includes(q)) ||
      (s.forwarderCode && String(s.forwarderCode).toLowerCase().includes(q))
    );
  });

  // Smooth scroll to an inline step on the page
  const scrollToStep = (stepNumber) => {
    const cardMap = {
      '1': 'step-card-1',
      '2': 'step-card-2',
      '3': 'step-card-3',
      '4': 'step-card-4',
      '5': 'step-card-5',
    };
    const targetId = cardMap[String(stepNumber)] || 'step-card-1';
    const el = document.getElementById(targetId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  // Determine milestone progression index among the 5 clearance stages
  const getStageIndex = (s) => {
    if (!s || !s.desk) return 0;
    if (s.desk.dispatchedOn) return 5;
    if (s.desk.oocNo) return 4;
    if (s.desk.dutyPaidOn) return 3;
    if (s.desk.beNo) return 2;
    if (s.desk.cha) return 1;
    return 0;
  };
  const currentStageIdx = getStageIndex(selectedShipment);

  const stepCounts = useMemo(() => {
    let step2 = 0;
    let step3 = 0;
    let step4_5 = 0;
    shipments.forEach(s => {
      const idx = getStageIndex(s);
      if (idx <= 1) step2++;
      else if (idx === 2) step3++;
      else step4_5++;
    });
    return { total: shipments.length, step2, step3, step4_5 };
  }, [shipments]);

  const vendorOptions = useMemo(() => {
    const set = new Set();
    shipments.forEach(s => {
      const v = s.vendorName || s.vendorId;
      if (v && v !== '—') set.add(v);
    });
    return Array.from(set).sort();
  }, [shipments]);

  const filteredShipments = useMemo(() => {
    const q = asnSearchQuery.toLowerCase().trim();
    return shipments.filter(s => {
      const idx = getStageIndex(s);
      if (filterStage === 'step2' && idx > 1) return false;
      if (filterStage === 'step3' && idx !== 2) return false;
      if (filterStage === 'step4_5' && idx < 3) return false;

      // Vendor filter
      if (selectedVendor && selectedVendor !== 'ALL') {
        const matchesVendor = s.vendorName === selectedVendor || s.vendorId === selectedVendor;
        if (!matchesVendor) return false;
      }

      // Date range filter
      if (dateFilter && typeof dateFilter.isWithinRange === 'function' && (dateFilter.startDate || dateFilter.endDate || dateFilter.selectedOption !== 'all')) {
        const dStr = s.invoiceDate || s.arrivalDate || s.transportDate || s.eta || s.dispatchDate;
        if (dStr && dStr !== '—' && !dateFilter.isWithinRange(dStr)) return false;
      }

      if (!q) return true;
      return (
        (s.id && s.id.toLowerCase().includes(q)) ||
        (s.poNo && String(s.poNo).toLowerCase().includes(q)) ||
        (s.vendorName && s.vendorName.toLowerCase().includes(q)) ||
        (s.invoiceNo && s.invoiceNo.toLowerCase().includes(q)) ||
        (s.transportDoc && s.transportDoc.toLowerCase().includes(q)) ||
        (s.carrier && s.carrier.toLowerCase().includes(q)) ||
        (s.desk?.cha && s.desk.cha.toLowerCase().includes(q)) ||
        (s.desk?.beNo && s.desk.beNo.toLowerCase().includes(q)) ||
        (s.forwarderCode && String(s.forwarderCode).toLowerCase().includes(q))
      );
    });
  }, [shipments, asnSearchQuery, filterStage, selectedVendor, dateFilter]);

  // Trigger SAP Excel download (Single row header, tabular format)
  const handleDownloadSapFile = (s) => {
    if (!s) return;
    const wb = XLSX.utils.book_new();
    const headers = [
      'Shipment / ASN ID', 'PO Number', 'Overseas Vendor', 'Vendor Country', 'Forwarder Code',
      'Invoice Number', 'Invoice Date', 'Declared Invoice Value', 'Currency', 'Mode of Transport',
      'Port of Loading', 'Indian Port of Discharge', 'Bill of Lading / Air Waybill',
      'Bill of Entry Number', 'Bill of Entry Date', 'Assessable Value (INR)', 'Total Duty Amount (INR)',
      'Customs Status', 'OOC Number', 'Dispatched Truck No', 'Factory Receiving Status'
    ];
    const dataRow = [
      s.id, s.poNo, s.vendorName, s.country || '—', s.forwarderCode || '—',
      s.invoiceNo, s.invoiceDate, s.totalValue || s.valueStr || '—', s.currency || 'USD', s.mode || 'Sea',
      s.portLoading || '—', s.portDischarge || '—', s.transportDoc || '—',
      s.desk?.beNo || 'Pending', s.desk?.beDate || 'Pending', s.desk?.assessableValue || s.totalValue || '—',
      s.desk?.dutyAmount || 'Pending', s.statusBadge || 'Submitted', s.desk?.oocNo || 'Pending',
      s.desk?.vehicleNo || 'Pending', 'Ready for Gate Entry & Material Inward'
    ];
    const ws = XLSX.utils.aoa_to_sheet([headers, dataRow]);
    ws['!cols'] = headers.map(h => ({ wch: Math.max(h.length + 4, 16) }));
    XLSX.utils.book_append_sheet(wb, ws, 'SAP Customs Data');
    const fileName = `SAP_CUSTOMS_${s.desk?.beNo || s.id}_${s.poNo}_${new Date().toISOString().slice(0, 10).replace(/-/g, '')}.xlsx`;
    XLSX.writeFile(wb, fileName);
    showToast(`SAP Excel created: ${fileName}`);
  };

  // Export clearance history audit table to Excel
  const handleExportHistoryExcel = () => {
    if (historyShipments.length === 0) {
      alert('No cleared consignments in history to export.');
      return;
    }
    const rows = historyShipments.map(s => {
      const d = s.desk || {};
      return {
        'ASN Number': s.id,
        'PO Number': s.poNo,
        'Overseas Vendor': s.vendorName,
        'Country': s.country,
        'Invoice No': s.invoiceNo,
        'Invoice Value': s.valueStr,
        'B/L or AWB No': d.billOfLadingNumber || s.billOfLadingNumber || s.transportDoc,
        'Clearing Agency (CHA)': d.cha || (d.directForwarderCleared ? 'Direct Forwarder' : '—'),
        'Bill of Entry No': d.beNo || 'N/A',
        'BOE Date': d.beDate || 'N/A',
        'Customs Duty (INR)': d.dutyAmount || 'N/A',
        'ICEGATE Challan': d.dutyChallan || 'N/A',
        'Duty Paid Date': d.dutyPaidOn || 'N/A',
        'Out of Charge (OOC) No': d.oocNo || 'N/A',
        'OOC Date': d.oocDate || 'N/A',
        'Dispatched Truck No': d.vehicleNo || 'N/A',
        'E-Way Bill No': d.ewbNo || 'N/A',
        'Dispatch Date': d.dispatchedOn || 'N/A',
        'Clearance Status': s.statusBadge || s.status || 'CLEARED'
      };
    });
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Clearance History');
    XLSX.writeFile(wb, `Import_Clearance_History_${new Date().toISOString().slice(0, 10)}.xlsx`);
    showToast('Exported Import Clearance History to Excel');
  };

  // Export Import Clearance Excel Docket & Sync with FolderIT (Step 2 root UID: YN-_50FgM_)
  const handleExportImportClearanceExcel = async (options = {}) => {
    const s = selectedShipment;
    if (!s) return;

    try {
      const wb = XLSX.utils.book_new();

      const headers = [
        'Shipment / ASN ID',
        'PO Number',
        'Overseas Vendor',
        'Vendor Country',
        'Forwarder Code',
        'Direct Forwarder Clearance',
        'Invoice Number',
        'Invoice Date',
        'Declared Invoice Value',
        'Currency',
        'Mode of Transport',
        'Port of Loading',
        'Indian Port of Discharge',
        'Bill of Lading / Air Waybill',
        'Carrier / Vessel / Flight',
        'Total Packages',
        'Gross Weight (kg)',
        'Net Weight (kg)',
        'Customs / Forwarder Status',
        'Factory Receiving Status',
        'Line #',
        'Part Number / Material',
        'Description',
        'HS Code',
        'Country of Origin',
        'Shipped Qty',
        'Unit Price',
        'Line Value',
        'Clearing Agency / Forwarder',
        'Bill of Entry / Manifest Ref',
        'Bill of Entry Date',
        'Assessable Value (INR)',
        'Customs Duty Amount (INR)',
        'Duty Challan / Ref',
        'Duty Paid Date',
        'Customs Out of Charge (OOC) No',
        'OOC Date',
        'Delivery Order (DO) Ref',
        'Dispatched Truck / Vehicle No',
        'Transport E-Way Bill No',
        'Dispatch Date',
        'Coordinator Verification Notes',
        'Generated On'
      ];

      const rows = [headers];

      const lines = s.lines && s.lines.length > 0 ? s.lines : [null];

      lines.forEach((ln, idx) => {
        rows.push([
          s.id,
          s.poNo,
          s.vendorName,
          s.country || '—',
          s.forwarderCode || '—',
          isDirectForwarderCleared(s.id) || s.status === 'FORWARDER_CLEARED' ? 'YES (Bypassed Steps 2-5)' : 'NO (Standard CHA Flow)',
          s.invoiceNo,
          s.invoiceDate,
          s.totalValue || s.valueStr || '—',
          s.currency || 'USD',
          s.mode || 'Sea',
          s.portLoading || '—',
          s.portDischarge || '—',
          s.transportDoc || '—',
          s.carrier || '—',
          s.packages || 0,
          s.grossKg || 0,
          s.netKg || 0,
          s.statusBadge || 'Submitted',
          'Ready for Gate Entry & Material Inward',
          ln ? (ln.line || (idx + 1) * 10) : '—',
          ln ? (ln.part || '—') : '—',
          ln ? (ln.desc || '—') : '—',
          ln ? (ln.hsCode || '—') : '—',
          ln ? (ln.origin || '—') : '—',
          ln ? (ln.qty || 0) : 0,
          ln ? (ln.unitPrice || '—') : '—',
          ln ? (ln.value || '—') : '—',
          s.desk?.cha || agencyForm.name || 'ABC',
          s.desk?.beNo || boeForm.no || 'Pending',
          s.desk?.beDate || boeForm.date || 'Pending',
          s.desk?.assessableValue || s.totalValue || '—',
          s.desk?.dutyAmount || dutyForm.amount || 'Pending',
          s.desk?.dutyChallan || dutyForm.challanNo || 'Pending',
          s.desk?.dutyDate || dutyForm.date || 'Pending',
          s.desk?.oocNo || oocForm.oocNo || 'Pending',
          s.desk?.oocDate || oocForm.date || 'Pending',
          s.desk?.doNo || dispatchForm.doNo || 'Pending',
          s.desk?.vehicleNo || dispatchForm.vehicleNo || 'Pending',
          s.desk?.ewbNo || dispatchForm.ewbNo || 'Pending',
          s.desk?.dispatchDate || dispatchForm.date || 'Pending',
          reviewNote || 'All shipping documents and PO pricing verified. Cleared for factory gate inward.',
          new Date().toLocaleString()
        ]);
      });

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = headers.map(h => ({ wch: Math.max(h.length + 4, 15) }));

      XLSX.utils.book_append_sheet(wb, ws, 'Import Clearance');
      const exportFileName = `PO_import_clearance_step2_${s.poNo || 'PO'}_${s.id}.xlsx`;
      if (!options?.skipLocalDownload) {
        XLSX.writeFile(wb, exportFileName);
      }
      showToast(`Generating Step 2 Excel & Posting to FolderIT (uid=YN-_50FgM_)...`);

      try {
        const token = localStorage.getItem('auth_token');
        const excelArray = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        const excelBlob = new Blob([excelArray], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        const formData = new FormData();
        formData.append('file', excelBlob, exportFileName);
        formData.append('stage', 'IMPORT_CLEARANCE_STEP2');
        formData.append('rootUid', 'YN-_50FgM_');
        if (s.vendorBpno || s.vendorCode) formData.append('vendorCode', s.vendorBpno || s.vendorCode);
        if (s.vendorName) formData.append('vendorName', s.vendorName);
        formData.append('fileName', exportFileName);

        await axios.post(`/api/vendor/asns/${s.asnId || s.id}/import-clearance/folderit-upload`, formData, {
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            'Content-Type': 'multipart/form-data'
          }
        });
        showToast(`✓ Step 2 Clearance Excel posted to FolderIT (uid=YN-_50FgM_) under Nov 2026 / 01 Initial!`);
      } catch (uploadErr) {
        try {
          const token = localStorage.getItem('auth_token');
          const syncRes = await axios.post(`/api/vendor/asns/${s.asnId || s.id}/import-clearance/folderit-sync`, null, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            params: {
              stage: 'IMPORT_CLEARANCE_STEP2',
              rootUid: 'YN-_50FgM_',
              vendorCode: s.vendorBpno || s.vendorCode,
              vendorName: s.vendorName,
              notes: `Step 2 Statutory Clearance & Dispatch. BOE: ${s.desk?.beNo || boeForm.no || ''}. OOC: ${s.desk?.oocNo || oocForm.oocNo || ''}. Truck: ${s.desk?.vehicleNo || dispatchForm.vehicleNo || ''}`
            }
          });
          if (syncRes.data?.status === 'SUCCESS') {
            showToast(`✓ Step 2 Clearance Excel posted to FolderIT (uid=YN-_50FgM_)!`);
          } else {
            showToast(`Import Clearance Excel saved: ${exportFileName}`);
          }
        } catch (backendErr) {
          console.warn('FolderIT sync error:', backendErr);
          showToast(`Import Clearance Excel exported: ${exportFileName}`);
        }
      }
    } catch (err) {
      console.error('Error generating import clearance excel:', err);
      showToast('Export failed. Please check details.');
    }
  };

  // Agency Dropdown Selection Handler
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

  // Action Step 1: Assign Agency
  const handleAssignAgency = () => {
    if (!agencyForm.name.trim()) {
      alert('Please enter or select the clearing agency name.');
      return;
    }
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const updated = shipments.map(s => {
      if (s.id === selectedShipment.id) {
        return {
          ...s,
          status: s.status === 'SUBMITTED' ? 'IN_TRANSIT' : s.status,
          statusBadge: s.status === 'SUBMITTED' ? 'In Transit' : s.statusBadge,
          desk: {
            ...s.desk,
            cha: agencyForm.name,
            chaLicence: agencyForm.licence,
            chaContact: agencyForm.person,
            chaPhone: agencyForm.phone,
            chaEmail: agencyForm.email,
            chaFee: agencyForm.fee,
            chaNote: agencyForm.note,
            assignedOn: '2026-10-14'
          },
          events: [
            { at: nowStr, by: 'Deepa Iyer (Import Coordinator)', text: `Assigned clearing agency: ${agencyForm.name} (${agencyForm.person}, ${agencyForm.phone})` },
            ...(s.events || [])
          ]
        };
      }
      return s;
    });
    setShipments(updated);
    setIsEditingAgency(false);
    showToast(`Clearing agency assigned: ${agencyForm.name}`);
  };

  // Action Step 2A: Record Arrival
  const handleRecordArrival = () => {
    if (!arrivalForm.igm.trim()) {
      alert('Please enter the IGM number.');
      return;
    }
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const patch = {
      arrivedOn: arrivalForm.date,
      igmNo: arrivalForm.igm,
      status: 'ARRIVED',
      statusBadge: 'Arrived at Port'
    };
    saveAsnClearanceState(selectedShipment.id, patch);
    if (selectedShipment.asnId) saveAsnClearanceState(selectedShipment.asnId, patch);

    const updated = shipments.map(s => {
      if (s.id === selectedShipment.id) {
        return {
          ...s,
          status: s.status === 'IN_TRANSIT' ? 'ARRIVED' : s.status,
          statusBadge: s.status === 'IN_TRANSIT' ? 'Arrived at Port' : s.statusBadge,
          desk: {
            ...s.desk,
            ...patch
          },
          events: [
            { at: nowStr, by: `${agencyForm.person || selectedShipment?.desk?.chaContact || 'CHA'} (CHA)`, text: `Port arrival recorded — IGM #${arrivalForm.igm} on ${arrivalForm.date}` },
            ...(s.events || [])
          ]
        };
      }
      return s;
    });
    setShipments(updated);
    showToast(`Port arrival recorded: IGM #${arrivalForm.igm}`);
  };

  // Action Step 2B: Record Bill of Entry
  const handleRecordBoe = () => {
    if (!boeForm.no.trim()) {
      alert('Please enter the 7-digit Bill of Entry number.');
      return;
    }
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const patch = {
      beNo: boeForm.no,
      beDate: boeForm.date,
      beType: boeForm.type,
      freight: boeForm.freight,
      insurance: boeForm.insurance,
      arrivedOn: selectedShipment?.desk?.arrivedOn || arrivalForm.date,
      igmNo: selectedShipment?.desk?.igmNo || arrivalForm.igm,
      status: 'BE_FILED',
      statusBadge: 'Bill of Entry Filed'
    };
    saveAsnClearanceState(selectedShipment.id, patch);
    if (selectedShipment.asnId) saveAsnClearanceState(selectedShipment.asnId, patch);

    const updated = shipments.map(s => {
      if (s.id === selectedShipment.id) {
        return {
          ...s,
          status: 'BE_FILED',
          statusBadge: 'Bill of Entry Filed',
          desk: {
            ...s.desk,
            ...patch
          },
          events: [
            { at: nowStr, by: `${selectedShipment?.desk?.chaContact || agencyForm.person || 'CHA'} (CHA)`, text: `Bill of Entry #${boeForm.no} filed on ICEGATE (${boeForm.type === 'HOME' ? 'Home consumption' : 'Into bond'})` },
            ...(s.events || [])
          ]
        };
      }
      return s;
    });
    setShipments(updated);
    setIsEditingBoe(false);
    showToast(`Bill of Entry #${boeForm.no} filed on ICEGATE`);
  };

  // Action Step 3: Record Duty Paid
  const handleRecordDutyPaid = () => {
    if (!dutyForm.challanNo.trim()) {
      alert('Please enter the ICEGATE duty challan number.');
      return;
    }
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const patch = {
      dutyChallan: dutyForm.challanNo,
      dutyAmount: dutyForm.amount,
      dutyPaidOn: dutyForm.date,
      assessedOn: dutyForm.assessedDate,
      status: 'DUTY_PAID',
      statusBadge: 'Duty Paid'
    };
    saveAsnClearanceState(selectedShipment.id, patch);
    if (selectedShipment.asnId) saveAsnClearanceState(selectedShipment.asnId, patch);

    const updated = shipments.map(s => {
      if (s.id === selectedShipment.id) {
        return {
          ...s,
          status: 'DUTY_PAID',
          statusBadge: 'Duty Paid',
          desk: {
            ...s.desk,
            ...patch
          },
          events: [
            { at: nowStr, by: 'Finance / Treasury', text: `Customs duty paid: ₹ ${dutyForm.amount} (Challan #${dutyForm.challanNo})` },
            ...(s.events || [])
          ]
        };
      }
      return s;
    });
    setShipments(updated);
    setIsEditingDuty(false);
    showToast(`Customs duty paid: ₹ ${dutyForm.amount}`);
  };

  // Action Step 4: Record Out of Charge & Send to SAP
  const handleRecordOoc = () => {
    if (!oocForm.oocNo.trim()) {
      alert('Please enter the Out of Charge (OOC) number.');
      return;
    }
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const patch = {
      oocNo: oocForm.oocNo,
      oocDate: oocForm.date,
      oocOn: oocForm.date,
      status: 'CLEARED',
      statusBadge: 'Out of Charge'
    };
    saveAsnClearanceState(selectedShipment.id, patch);
    if (selectedShipment.asnId) saveAsnClearanceState(selectedShipment.asnId, patch);

    const updated = shipments.map(s => {
      if (s.id === selectedShipment.id) {
        return {
          ...s,
          status: 'CLEARED',
          statusBadge: 'Out of Charge',
          desk: {
            ...s.desk,
            ...patch
          },
          events: [
            { at: nowStr, by: 'Customs Officer', text: `Out of charge granted (OOC #${oocForm.oocNo}). Cargo released for dispatch.` },
            ...(s.events || [])
          ]
        };
      }
      return s;
    });
    setShipments(updated);
    handleDownloadSapFile(selectedShipment);
    showToast(`Out of charge granted! SAP Excel file downloaded.`);

    // Automatically sync Step 2 clearance docket to FolderIT (uid=YN-_50FgM_)
    setTimeout(() => {
      handleExportImportClearanceExcel({ skipLocalDownload: true });
    }, 400);
  };

  // Action Step 5: Record Dispatch & E-Way Bill
  const handleRecordDispatch = async () => {
    if (!dispatchForm.vehicleNo.trim()) {
      alert('Please enter the truck registration number (e.g. KA-01-AB-1234).');
      return;
    }
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const dispatchPayload = {
      doNo: dispatchForm.doNo,
      gatePassNo: dispatchForm.gatePass,
      dispatchedOn: dispatchForm.date,
      transporter: dispatchForm.transporter,
      vehicleNo: dispatchForm.vehicleNo,
      lrNo: dispatchForm.lrNo,
      ewbNo: dispatchForm.ewbNo,
      km: dispatchForm.km,
      status: 'DISPATCHED',
      statusBadge: 'On the Road'
    };

    saveAsnClearanceState(selectedShipment.id, dispatchPayload);
    if (selectedShipment.asnId) {
      saveAsnClearanceState(selectedShipment.asnId, dispatchPayload);
    }

    try {
      const token = localStorage.getItem('auth_token');
      await axios.patch(`/api/vendor/asns/${selectedShipment.asnId || selectedShipment.id}/clearance-status`, {
        status: 'DISPATCHED',
        vehicleNumber: dispatchForm.vehicleNo,
        ewayBill: dispatchForm.ewbNo,
        transporterCode: dispatchForm.transporter,
        lrNumber: dispatchForm.lrNo || dispatchForm.doNo,
        dispatchDate: dispatchForm.date || new Date().toISOString().split('T')[0]
      }, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
    } catch (e) {
      console.warn('Dispatch clearance status patch error:', e);
    }

    const updated = shipments.map(s => {
      if (s.id === selectedShipment.id) {
        return {
          ...s,
          status: 'DISPATCHED',
          statusBadge: 'On the Road',
          desk: {
            ...s.desk,
            ...dispatchPayload
          },
          events: [
            { at: nowStr, by: `${selectedShipment?.desk?.chaContact || 'CHA'} / Logistics`, text: `Dispatched from port — Truck ${dispatchForm.vehicleNo} (${dispatchForm.transporter || 'Transporter'}), E-Way Bill #${dispatchForm.ewbNo}` },
            ...(s.events || [])
          ]
        };
      }
      return s;
    });
    setShipments(updated);
    showToast(`✓ Port Gate-Out Recorded! Truck ${dispatchForm.vehicleNo} dispatched to factory.`);

    // Automatically sync completed Step 2 clearance docket with truck and e-way bill to FolderIT (uid=YN-_50FgM_)
    setTimeout(() => {
      handleExportImportClearanceExcel({ skipLocalDownload: true });
    }, 400);
  };



  // Action: Return to Vendor
  const handleReturnToVendor = () => {
    if (!selectedShipment) return;
    if (!reviewNote.trim()) {
      alert('Please specify why this shipment notice is being returned to the vendor.');
      return;
    }
    const nowStr = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const updated = shipments.map(s => {
      if (s.id === selectedShipment.id) {
        return {
          ...s,
          status: 'RETURNED',
          statusBadge: 'Returned to Vendor',
          events: [
            { at: nowStr, by: 'Deepa Iyer (Import Coordinator)', text: `Returned to vendor: ${reviewNote}` },
            ...(s.events || [])
          ]
        };
      }
      return s;
    });
    setShipments(updated);
    setReviewNote('');
    showToast(`Shipment ${selectedShipment.id} returned to vendor.`);
  };

  // Dynamic next step computation for the footer bar
  const getNextAction = (s) => {
    if (!s) {
      return {
        label: 'Select Import Consignment (ASN)',
        handler: () => setShowSelectModal(true),
        icon: 'fa-search',
        hint: 'Choose an international ASN to begin customs clearance'
      };
    }
    if (!s.desk?.arrivedOn) {
      return {
        label: 'Step 2: Record Port Arrival (IGM)',
        handler: () => scrollToStep('2'),
        icon: 'fa-plane-arrival',
        hint: 'Enter flight arrival date and IGM number'
      };
    }
    if (!s.desk?.arrivedOn) {
      return {
        label: 'Step 2: Record Port Arrival (IGM)',
        handler: () => scrollToStep('2'),
        icon: 'fa-plane-arrival',
        hint: 'Enter flight arrival date and IGM number'
      };
    }
    if (!s.desk?.beNo) {
      return {
        label: 'Step 2: Record Bill of Entry',
        handler: () => scrollToStep('2'),
        icon: 'fa-file-invoice',
        hint: 'Enter 7-digit Bill of Entry on ICEGATE'
      };
    }
    if (!s.desk?.dutyPaidOn) {
      return {
        label: 'Step 3: Record Duty Payment',
        handler: () => scrollToStep('3'),
        icon: 'fa-money-bill-wave',
        hint: 'Record ICEGATE duty challan number and payment'
      };
    }
    if (!s.desk?.oocNo) {
      return {
        label: 'Step 4: Record Out of Charge (OOC)',
        handler: () => scrollToStep('4'),
        icon: 'fa-stamp',
        hint: 'Customs releases cargo — triggers SAP Excel creation'
      };
    }
    if (!s.desk?.dispatchedOn) {
      return {
        label: 'Step 5: Record Dispatch & Truck',
        handler: () => scrollToStep('5'),
        icon: 'fa-truck',
        hint: 'Record gate pass, truck registration and 12-digit e-way bill'
      };
    }
    return {
      label: `Proceed to Factory Gate Entry (Truck ${s.desk?.vehicleNo || 'Dispatched'}) →`,
      handler: () => {
        if (onNavigate) {
          onNavigate('gate-entry', { initialAsnNumber: s.id });
        } else {
          showToast(`Customs clearance complete. Cargo dispatched to plant.`);
        }
      },
      icon: 'fa-truck-fast',
      style: { background: '#059669', borderColor: '#059669', color: '#ffffff' },
      hint: `Direct handoff to Security for gate check-in and vehicle admission`
    };
  };

  // Progressive step completion status helpers
  const isStep1Done = Boolean(selectedShipment?.desk?.cha);
  const isStep2Done = Boolean(selectedShipment?.desk?.beNo);
  const isStep3Done = Boolean(selectedShipment?.desk?.dutyPaidOn);
  const isStep4Done = Boolean(selectedShipment?.desk?.oocNo);
  const isStep5Done = Boolean(selectedShipment?.desk?.dispatchedOn);

  const nextAction = getNextAction(selectedShipment);

  // Front page view styled like ASN.jsx when no consignment is selected
  if (!selectedShipment) {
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

        {/* PageHeader matching ASN.jsx layout */}
        <PageHeader
          onBack={onBack}
          backLabel="Back to Dashboard"
          title="Import Clearance Desk (Step 2)"
          subtitle={<>Track statutory customs clearance: Port Arrival & BOE, Customs Duty Payment, OOC Release & Factory Dispatch</>}
          actions={(
            <div className="d-flex gap-2 flex-wrap align-items-center">
              <div className="btn-group shadow-sm" role="group">
                <button
                  type="button"
                  className={`btn btn-sm px-3 fw-bold ${activeTab === 'shipments' ? 'btn-primary text-white' : 'btn-outline-secondary'}`}
                  style={{
                    backgroundColor: activeTab === 'shipments' ? '#293383' : '#fff',
                    borderColor: activeTab === 'shipments' ? '#293383' : '#cbd5e1',
                    fontSize: '13px',
                    padding: '8px 14px'
                  }}
                  onClick={() => setActiveTab('shipments')}
                >
                  <i className="fas fa-boxes-packing me-1"></i> Active Consignments ({shipments.length})
                </button>
                <button
                  type="button"
                  className={`btn btn-sm px-3 fw-bold ${activeTab === 'history' ? 'btn-success text-white' : 'btn-outline-secondary'}`}
                  style={{
                    backgroundColor: activeTab === 'history' ? '#059669' : '#fff',
                    borderColor: activeTab === 'history' ? '#059669' : '#cbd5e1',
                    color: activeTab === 'history' ? '#fff' : '#059669',
                    fontSize: '13px',
                    padding: '8px 14px'
                  }}
                  onClick={() => setActiveTab('history')}
                >
                  <i className="fas fa-history me-1"></i> Clearance History ({historyShipments.length})
                </button>
              </div>

              <button
                type="button"
                className="btn btn-outline-primary fw-bold shadow-sm d-flex align-items-center gap-2"
                style={{ padding: '8px 14px', borderRadius: '8px', fontSize: '13px', background: '#fff' }}
                onClick={() => {
                  if (onNavigate) onNavigate('pre-clearance');
                  else onBack();
                }}
              >
                <i className="fas fa-ship"></i>
                Pre-Clearance (Step 1)
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary fw-semibold shadow-sm d-flex align-items-center gap-2"
                style={{ borderRadius: '8px', padding: '8px 14px', fontSize: '13px', background: '#fff' }}
                onClick={() => setShowRatesModal(true)}
              >
                <i className="fas fa-coins text-warning"></i> CBIC Rates
              </button>
              <button
                type="button"
                className="btn btn-outline-secondary fw-semibold shadow-sm d-flex align-items-center gap-2"
                style={{ borderRadius: '8px', padding: '8px 14px', fontSize: '13px', background: '#fff' }}
                onClick={() => setShowDeadlinesModal(true)}
              >
                <i className="fas fa-clock text-primary"></i> Deadlines ({deadlinesData.length})
              </button>
              <button
                type="button"
                className="btn btn-light text-secondary border shadow-sm d-flex align-items-center justify-content-center"
                style={{ borderRadius: '8px', padding: '8px 14px', height: '42px', minWidth: '42px', background: showKpis ? '#f8f9fa' : '#ffffff' }}
                onClick={() => setShowKpis(!showKpis)}
                title={showKpis ? 'Hide Stats' : 'Show Stats'}
              >
                <i className={`fas fa-chart-bar fs-15 ${showKpis ? 'text-primary' : ''}`}></i>
              </button>
            </div>
          )}
        />

        {/* ========================================================================= */}
        {/* TAB 1: CLEARANCE HISTORY (Previously Cleared & Dispatched Consignments)   */}
        {/* ========================================================================= */}
        {activeTab === 'history' ? (
          <div>
            {/* History Search & Action Bar */}
            <div className="d-flex flex-column flex-md-row gap-3 mb-4">
              <div className="flex-grow-1 position-relative text-start" style={{ minWidth: '250px' }}>
                <span className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted">
                  <i className="fas fa-search"></i>
                </span>
                <input
                  type="text"
                  className="form-control border-light-subtle bg-white shadow-sm ps-5"
                  placeholder="Search cleared ASN #, PO Number, Overseas Vendor, Bill of Entry, or Truck No..."
                  value={historySearchQuery}
                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                  style={{ borderRadius: '8px', padding: '10px 16px', height: '42px' }}
                />
                {historySearchQuery && (
                  <button
                    className="btn btn-sm text-muted position-absolute top-50 end-0 translate-middle-y me-2"
                    onClick={() => setHistorySearchQuery('')}
                  >
                    <i className="fas fa-times"></i>
                  </button>
                )}
              </div>
              <button
                type="button"
                className="btn btn-outline-success fw-bold shadow-sm d-flex align-items-center gap-2"
                style={{ borderRadius: '8px', padding: '10px 18px', height: '42px', fontSize: '13px', background: '#fff' }}
                onClick={handleExportHistoryExcel}
              >
                <i className="fas fa-file-excel"></i> Export History to Excel
              </button>
            </div>

            {/* History Table / Empty State */}
            {historyShipments.length === 0 ? (
              <div className="card border-0 shadow-sm text-center py-5 px-4" style={{ borderRadius: '12px', background: '#f8fafc' }}>
                <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: '#f1f5f9', color: '#64748b', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '28px', margin: '0 auto 16px' }}>
                  <i className="fas fa-history"></i>
                </div>
                <h4 className="fw-bold text-dark mb-2">No Clearance History Recorded Yet</h4>
                <p className="text-muted mx-auto mb-4" style={{ maxWidth: '580px', fontSize: '13.5px', lineHeight: 1.6 }}>
                  Once import consignments complete statutory customs clearance (Steps 2–5 with vehicle dispatch) or are cleared via direct forwarder, their complete audit history, BOE, duty payments, and gate records will appear here.
                </p>
                <div className="d-flex justify-content-center gap-2">
                  <button
                    type="button"
                    className="btn btn-primary fw-bold px-4 py-2 shadow-sm text-white"
                    style={{ backgroundColor: '#293383', borderColor: '#293383', color: '#ffffff', borderRadius: '8px', fontSize: '13px' }}
                    onClick={() => setActiveTab('shipments')}
                  >
                    <i className="fas fa-boxes-packing me-2 text-white"></i> View Active Consignments
                  </button>
                </div>
              </div>
            ) : filteredHistoryShipments.length === 0 ? (
              <div className="card shadow-sm border-0 p-5 text-center text-muted" style={{ borderRadius: '12px' }}>
                <i className="fas fa-search fa-2x mb-3 text-secondary"></i>
                <div className="fw-bold fs-6 text-dark">No matching historical consignments found</div>
                <div className="small text-muted mt-1">Try clearing or adjusting your search term.</div>
                <div className="mt-3">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => setHistorySearchQuery('')}
                  >
                    Clear Search
                  </button>
                </div>
              </div>
            ) : (
              <div className="card shadow-sm border-0" style={{ borderRadius: '12px' }}>
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
                    <thead className="table-light">
                      <tr style={{ color: '#475569', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                        <th className="ps-4 py-3">Consignment (ASN #)</th>
                        <th className="py-3">PO Number</th>
                        <th className="py-3">Overseas Vendor</th>
                        <th className="py-3">Customs Route</th>
                        <th className="py-3">Bill of Entry (BOE)</th>
                        <th className="py-3">Customs Duty</th>
                        <th className="py-3">Dispatch Vehicle</th>
                        <th className="py-3">Status</th>
                        <th className="pe-4 py-3 text-end">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredHistoryShipments.map(s => {
                        const d = s.desk || {};
                        const isDispatched = Boolean(d.dispatchedOn || s.status === 'DISPATCHED');
                        const isFwd = Boolean(d.directForwarderCleared || s.status === 'FORWARDER_CLEARED');

                        return (
                          <tr
                            key={s.id}
                            style={{ cursor: 'pointer' }}
                            onClick={() => setSelectedId(s.id)}
                          >
                            <td className="ps-4 fw-bold text-primary">
                              <div className="d-flex align-items-center gap-2">
                                <span>{s.id}</span>
                                <span className="badge bg-secondary text-white" style={{ fontSize: '9px', padding: '2px 6px' }}>IMPORT</span>
                              </div>
                              <div className="small text-muted font-monospace">{s.transportDoc || 'B/L Available'}</div>
                            </td>
                            <td className="font-monospace fw-semibold text-dark">{s.poNo}</td>
                            <td>
                              <div className="fw-semibold text-dark">{s.vendorName}</div>
                              <div className="small text-muted">{s.country}</div>
                            </td>
                            <td>
                              {isFwd ? (
                                <span className="badge bg-info bg-opacity-10 text-info border border-info border-opacity-25 px-2 py-1 font-monospace">
                                  <i className="fas fa-plane-departure me-1"></i> Direct Forwarder ({s.forwarderCode || '200117'})
                                </span>
                              ) : (
                                <div>
                                  <div className="fw-semibold text-dark" style={{ fontSize: '12.5px' }}>{d.cha || 'CHA Assigned'}</div>
                                  <div className="small text-muted font-monospace">{d.chaLicence ? `Lic: ${d.chaLicence}` : ''}</div>
                                </div>
                              )}
                            </td>
                            <td>
                              {d.beNo ? (
                                <div>
                                  <span className="font-monospace fw-bold text-dark">{d.beNo}</span>
                                  <div className="small text-muted">{d.beDate || 'Verified'}</div>
                                </div>
                              ) : (
                                <span className="text-muted small">Forwarder Bypassed</span>
                              )}
                            </td>
                            <td>
                              {d.dutyAmount ? (
                                <div>
                                  <span className="fw-bold text-dark font-monospace">₹{Number(d.dutyAmount).toLocaleString('en-IN')}</span>
                                  <div className="small text-success" style={{ fontSize: '11px' }}>
                                    <i className="fas fa-check-circle me-1"></i>Challan {d.dutyChallan || 'Paid'}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-muted small">—</span>
                              )}
                            </td>
                            <td>
                              {d.vehicleNo ? (
                                <div>
                                  <span className="badge bg-dark font-monospace px-2 py-1 text-white" style={{ fontSize: '11px' }}>
                                    <i className="fas fa-truck me-1"></i>{d.vehicleNo}
                                  </span>
                                  {d.ewbNo && (
                                    <div className="small text-muted font-monospace" style={{ fontSize: '10.5px' }}>
                                      EWB: {d.ewbNo}
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted small">Plant Transfer</span>
                              )}
                            </td>
                            <td>
                              <span className={`badge px-2 py-1 ${isDispatched ? 'bg-success' : isFwd ? 'bg-primary' : 'bg-info'}`} style={{ fontSize: '11px' }}>
                                <i className={`fas ${isDispatched ? 'fa-truck-fast' : 'fa-check'} me-1`}></i>
                                {s.statusBadge || (isDispatched ? 'Dispatched to Plant' : 'Cleared')}
                              </span>
                            </td>
                            <td className="pe-4 text-end">
                              <button
                                type="button"
                                className="btn btn-sm btn-outline-primary fw-semibold px-3 py-1 shadow-sm"
                                style={{ borderRadius: '6px', fontSize: '12px' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(s.id);
                                }}
                              >
                                View Summary <i className="fas fa-arrow-right ms-1"></i>
                              </button>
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
        ) : (
          /* ========================================================================= */
          /* TAB 2: ACTIVE CONSIGNMENTS (Awaiting Clearance Milestones Steps 2-5)      */
          /* ========================================================================= */
          <div>
            {/* KPI Summary Cards */}
            <div className="row g-3 mb-4 text-start" style={{ display: showKpis ? 'flex' : 'none' }}>
              <div className="col-12 col-sm-6 col-lg-3">
                <div
                  className="card shadow-sm border-0 h-100 cursor-pointer"
                  style={{ borderRadius: '12px', borderLeft: filterStage === 'all' ? '4px solid #293383' : '1px solid #e2e8f0', background: filterStage === 'all' ? '#f0f4ff' : '#fff' }}
                  onClick={() => setFilterStage('all')}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <div>
                        <p className="text-muted text-uppercase fw-bold mb-1" style={{ fontSize: '11px' }}>Pre-Cleared Consignments</p>
                        <h3 className="fw-bold mb-0 text-dark">{shipments.length}</h3>
                        <p className="text-muted small mb-0">Eligible for Step 2</p>
                      </div>
                      <div className="rounded-circle bg-primary bg-opacity-10 d-flex align-items-center justify-content-center text-primary" style={{ width: '44px', height: '44px' }}>
                        <i className="fas fa-ship fs-5"></i>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="col-12 col-sm-6 col-lg-3">
                <div
                  className="card shadow-sm border-0 h-100 cursor-pointer"
                  style={{ borderRadius: '12px', borderLeft: filterStage === 'step2' ? '4px solid #f59e0b' : '1px solid #e2e8f0', background: filterStage === 'step2' ? '#fffbeb' : '#fff' }}
                  onClick={() => setFilterStage('step2')}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <div>
                        <p className="text-muted text-uppercase fw-bold mb-1" style={{ fontSize: '11px' }}>Port Arrival & BOE</p>
                        <h3 className="fw-bold mb-0 text-warning">{stepCounts.step2}</h3>
                        <p className="text-muted small mb-0">IGM & Bill of Entry</p>
                      </div>
                      <div className="rounded-circle bg-warning bg-opacity-10 d-flex align-items-center justify-content-center text-warning" style={{ width: '44px', height: '44px' }}>
                        <i className="fas fa-plane-arrival fs-5"></i>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="col-12 col-sm-6 col-lg-3">
                <div
                  className="card shadow-sm border-0 h-100 cursor-pointer"
                  style={{ borderRadius: '12px', borderLeft: filterStage === 'step3' ? '4px solid #6366f1' : '1px solid #e2e8f0', background: filterStage === 'step3' ? '#eef2ff' : '#fff' }}
                  onClick={() => setFilterStage('step3')}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <div>
                        <p className="text-muted text-uppercase fw-bold mb-1" style={{ fontSize: '11px' }}>Customs Duty Payment</p>
                        <h3 className="fw-bold mb-0 text-primary">{stepCounts.step3}</h3>
                        <p className="text-muted small mb-0">ICEGATE Challan & Pay</p>
                      </div>
                      <div className="rounded-circle bg-info bg-opacity-10 d-flex align-items-center justify-content-center text-primary" style={{ width: '44px', height: '44px' }}>
                        <i className="fas fa-money-bill-wave fs-5"></i>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="col-12 col-sm-6 col-lg-3">
                <div
                  className="card shadow-sm border-0 h-100 cursor-pointer"
                  style={{ borderRadius: '12px', borderLeft: filterStage === 'step4_5' ? '4px solid #10b981' : '1px solid #e2e8f0', background: filterStage === 'step4_5' ? '#ecfdf5' : '#fff' }}
                  onClick={() => setFilterStage('step4_5')}
                >
                  <div className="card-body p-3">
                    <div className="d-flex justify-content-between align-items-center">
                      <div>
                        <p className="text-muted text-uppercase fw-bold mb-1" style={{ fontSize: '11px' }}>OOC & Dispatched</p>
                        <h3 className="fw-bold mb-0 text-success">{stepCounts.step4_5}</h3>
                        <p className="text-muted small mb-0">Customs release & plant</p>
                      </div>
                      <div className="rounded-circle bg-success bg-opacity-10 d-flex align-items-center justify-content-center text-success" style={{ width: '44px', height: '44px' }}>
                        <i className="fas fa-truck fs-5"></i>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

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
                  placeholder="Search ASN #, PO Number, Overseas Vendor, Bill of Entry, or CHA..."
                  value={asnSearchQuery}
                  onChange={(e) => setAsnSearchQuery(e.target.value)}
                  style={{ borderLeft: 'none', height: '42px' }}
                />
                {asnSearchQuery && (
                  <button
                    className="btn btn-sm text-muted bg-white border-light-subtle"
                    type="button"
                    style={{ borderLeft: 'none' }}
                    onClick={() => setAsnSearchQuery('')}
                  >
                    <i className="fas fa-times"></i>
                  </button>
                )}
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

              {/* Stage dropdown */}
              <select
                className="form-select border-light-subtle shadow-sm fs-12"
                value={filterStage}
                onChange={(e) => setFilterStage(e.target.value)}
                style={{ width: '240px', borderRadius: '8px', height: '42px' }}
              >
                <option value="all">Stage: All Pre-Cleared ({shipments.length})</option>
                <option value="step2">Step 2: Port Arrival & BOE ({stepCounts.step2})</option>
                <option value="step3">Step 3: Duty Payment ({stepCounts.step3})</option>
                <option value="step4_5">Steps 4–5: OOC / Dispatched ({stepCounts.step4_5})</option>
              </select>

              {/* Date range filter */}
              <DateRangeFilterControl {...dateFilter} />

              {/* Stats toggle button */}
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

            {/* Table / Empty State */}
            {loadingShipments ? (
              <div className="card shadow-sm border-0 p-5 text-center text-muted" style={{ borderRadius: '12px' }}>
                <i className="fas fa-spinner fa-spin fa-2x mb-3 text-primary"></i>
                <div className="fw-semibold">Loading import clearance consignments...</div>
              </div>
            ) : shipments.length === 0 ? (
              <div className="card border-0 shadow-sm text-center py-5 px-4" style={{ borderRadius: '12px', background: '#f8fafc' }}>
                <div style={{ width: '64px', height: '64px', borderRadius: '50%', background: historyShipments.length > 0 ? '#ecfdf5' : '#eff6ff', color: historyShipments.length > 0 ? '#059669' : '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '28px', margin: '0 auto 16px' }}>
                  <i className={`fas ${historyShipments.length > 0 ? 'fa-check-double' : 'fa-ship'}`}></i>
                </div>
                <h4 className="fw-bold text-dark mb-2">
                  {historyShipments.length > 0 ? 'No Active Consignments Awaiting Clearance' : 'No Consignments Ready for Step 2 Clearance'}
                </h4>
                <p className="text-muted mx-auto mb-4" style={{ maxWidth: '580px', fontSize: '13.5px', lineHeight: 1.6 }}>
                  {historyShipments.length > 0 ? (
                    <>
                      All cleared import consignments have completed customs milestones! You have <b>{historyShipments.length} cleared {historyShipments.length === 1 ? 'consignment' : 'consignments'}</b> recorded in your <b>Clearance History</b>.
                    </>
                  ) : (
                    <>
                      Import consignments must first complete <b>Pre-Clearance (Step 1)</b> with an assigned Clearing Broker (CHA) without direct forwarder bypass. Once CHA is assigned in Step 1, consignments appear here for statutory customs milestones (Steps 2–5).
                    </>
                  )}
                </p>
                <div className="d-flex justify-content-center gap-2 flex-wrap">
                  {historyShipments.length > 0 && (
                    <button
                      type="button"
                      className="btn btn-success fw-bold px-4 py-2 shadow-sm d-flex align-items-center gap-2 text-white"
                      style={{ borderRadius: '8px', fontSize: '13px', background: '#059669', borderColor: '#059669' }}
                      onClick={() => setActiveTab('history')}
                    >
                      <i className="fas fa-history"></i> View Clearance History ({historyShipments.length})
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary fw-bold px-4 py-2 shadow-sm text-white"
                    style={{ backgroundColor: '#293383', borderColor: '#293383', color: '#ffffff', borderRadius: '8px', fontSize: '13px' }}
                    onClick={() => {
                      if (onNavigate) onNavigate('pre-clearance');
                      else onBack();
                    }}
                  >
                    <i className="fas fa-arrow-left me-2 text-white"></i> Go to Pre-Clearance (Step 1)
                  </button>
                </div>
              </div>
            ) : filteredShipments.length === 0 ? (
              <div className="card shadow-sm border-0 p-5 text-center text-muted" style={{ borderRadius: '12px' }}>
                <i className="fas fa-search fa-2x mb-3 text-secondary"></i>
                <div className="fw-bold fs-6 text-dark">No matching consignments found</div>
                <div className="small text-muted mt-1">Try clearing or adjusting your search term or stage filter.</div>
                <div className="mt-3">
                  <button
                    type="button"
                    className="btn btn-outline-secondary btn-sm"
                    onClick={() => { setAsnSearchQuery(''); setFilterStage('all'); }}
                  >
                    Clear Search & Filter
                  </button>
                </div>
              </div>
            ) : (
              <div className="card shadow-sm border-0" style={{ borderRadius: '12px' }}>
                <div className="table-responsive">
                  <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
                    <thead className="table-light">
                      <tr style={{ color: '#475569', fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.4px' }}>
                        <th className="ps-4 py-3">ASN Number</th>
                        <th className="py-3">PO Number</th>
                        <th className="py-3">Overseas Vendor</th>
                        <th className="py-3">Assigned CHA Agency</th>
                        <th className="py-3">Invoice & Value</th>
                        <th className="py-3">Customs Stage</th>
                        <th className="pe-4 py-3 text-end">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredShipments.map(s => {
                        const stageIdx = getStageIndex(s);
                        const stageObj = CUSTOMS_STAGES[stageIdx] || CUSTOMS_STAGES[0];
                        return (
                          <tr
                            key={s.id}
                            style={{ cursor: 'pointer' }}
                            onClick={() => setSelectedId(s.id)}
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
                              <div className="fw-semibold text-dark">{s.desk?.cha || 'Customs Broker Assigned'}</div>
                              <div className="small text-muted">{s.desk?.chaContact ? `Contact: ${s.desk.chaContact}` : (s.desk?.chaLicence || 'Customs Broker')}</div>
                            </td>
                            <td>
                              <div className="fw-bold text-dark">{s.valueStr}</div>
                              <div className="small text-muted font-monospace">Inv: {s.invoiceNo} · {s.mode}</div>
                            </td>
                            <td>
                              <span className={`pill ${stageIdx >= 4 ? 'done' : stageIdx >= 2 ? 'part' : 'open'}`}>
                                <span className="dot"></span>
                                {stageObj.title}
                              </span>
                            </td>
                            <td className="pe-4 text-end">
                              <button
                                type="button"
                                className="btn btn-sm btn-primary fw-semibold px-3 py-1 shadow-sm text-white"
                                style={{ backgroundColor: '#293383', borderColor: '#293383', color: '#ffffff', borderRadius: '6px', fontSize: '12px' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(s.id);
                                }}
                              >
                                Track Clearance <i className="fas fa-arrow-right ms-1 text-white"></i>
                              </button>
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
        )}

        {/* CBIC Exchange Rates Modal */}
        {showRatesModal && (
          <div className="custom-modal-overlay" style={{ zIndex: 10000 }} onClick={() => setShowRatesModal(false)}>
            <div className="custom-modal-content" style={{ maxWidth: '780px', width: '92%', borderRadius: '12px', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
              <div className="custom-modal-header bg-light d-flex justify-content-between align-items-center px-4 py-3 border-bottom">
                <div className="d-flex align-items-center gap-2">
                  <i className="fas fa-coins text-warning fs-5"></i>
                  <div>
                    <h5 className="custom-modal-title text-dark fw-bold mb-0" style={{ fontSize: '16px' }}>CBIC Notified Customs Exchange Rates</h5>
                    <small className="text-muted">Rates used for customs duty assessment under Section 14 of Customs Act, 1962</small>
                  </div>
                </div>
                <button type="button" className="btn-close" onClick={() => setShowRatesModal(false)}></button>
              </div>
              <div className="custom-modal-body p-0">
                <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
                  <thead className="table-light">
                    <tr>
                      <th className="ps-4">Currency Code</th>
                      <th>Currency Name</th>
                      <th className="text-end">CBIC Customs Valuation Rate (INR)</th>
                      <th className="text-end">RBI Reference Rate</th>
                      <th className="pe-4 text-end">Effective From</th>
                    </tr>
                  </thead>
                  <tbody>
                    {EXCHANGE_RATES.map((r, i) => (
                      <tr key={i}>
                        <td className="ps-4 font-monospace fw-bold text-dark">{r.cur}</td>
                        <td>{r.name}</td>
                        <td className="text-end font-monospace fw-bold text-primary">₹ {r.cbicRate}</td>
                        <td className="text-end font-monospace">₹ {r.rbiRefRate}</td>
                        <td className="pe-4 text-end font-monospace text-muted">{r.effectiveFrom}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="custom-modal-footer bg-light px-4 py-3 d-flex justify-content-end border-top">
                <button type="button" className="btn btn-secondary btn-sm fw-bold px-4" onClick={() => setShowRatesModal(false)}>Close</button>
              </div>
            </div>
          </div>
        )}

        {/* Deadlines Modal */}
        {showDeadlinesModal && (
          <div className="custom-modal-overlay" style={{ zIndex: 10000 }} onClick={() => setShowDeadlinesModal(false)}>
            <div className="custom-modal-content" style={{ maxWidth: '900px', width: '92%', borderRadius: '12px', overflow: 'hidden' }} onClick={e => e.stopPropagation()}>
              <div className="custom-modal-header bg-light d-flex justify-content-between align-items-center px-4 py-3 border-bottom">
                <div className="d-flex align-items-center gap-2">
                  <i className="fas fa-clock text-primary fs-5"></i>
                  <div>
                    <h5 className="custom-modal-title text-dark fw-bold mb-0" style={{ fontSize: '16px' }}>Customs & Statutory Deadlines</h5>
                    <small className="text-muted">{deadlinesData.length} active consignments with upcoming statutory timelines</small>
                  </div>
                </div>
                <button type="button" className="btn-close" onClick={() => setShowDeadlinesModal(false)}></button>
              </div>
              <div className="custom-modal-body p-0">
                <table className="table table-hover align-middle mb-0" style={{ fontSize: '13px' }}>
                  <thead className="table-light">
                    <tr>
                      <th className="ps-4">Urgency</th>
                      <th>Shipment ID</th>
                      <th>Overseas Vendor</th>
                      <th>Action Required</th>
                      <th>Target Date</th>
                      <th className="pe-4">Risk / Penalty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deadlinesData.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="text-center py-4 text-muted">
                          <i className="fas fa-check-circle text-success me-2"></i> All customs actions and deadlines are currently up to date.
                        </td>
                      </tr>
                    ) : (
                      deadlinesData.map((d, i) => (
                        <tr key={i}>
                          <td className="ps-4">
                            <span className="badge bg-warning text-dark px-2 py-1">{d.sevLabel}</span>
                          </td>
                          <td className="font-monospace fw-bold text-dark">{d.shipmentId}</td>
                          <td>{d.vendor}</td>
                          <td>{d.text}</td>
                          <td className="font-monospace text-muted">{d.date}</td>
                          <td className="pe-4 text-danger fw-semibold">{d.penalty}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="custom-modal-footer bg-light px-4 py-3 d-flex justify-content-end border-top">
                <button type="button" className="btn btn-secondary btn-sm fw-bold px-4" onClick={() => setShowDeadlinesModal(false)}>Close</button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    );
  }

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

        {/* Standard PageHeader - Clean & Isolated Back Button */}
        <PageHeader
          onBack={() => setSelectedId('')}
          backLabel={activeTab === 'history' ? "Back to Clearance History" : "Back to Consignments List"}
          title={`Import Clearance: ${selectedShipment.id}`}
          subtitle={<>PO {selectedShipment.poNo} · {selectedShipment.vendorName} · Declared Value: {selectedShipment.valueStr}</>}
          actions={(
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm fw-semibold d-inline-flex align-items-center gap-2"
                onClick={() => setSelectedId('')}
              >
                <i className="fas fa-list"></i> All Pre-Cleared Consignments
              </button>
              <button
                type="button"
                className="btn-asn"
                style={{ background: '#059669', color: '#fff', borderColor: '#059669', fontWeight: 600 }}
                onClick={handleExportImportClearanceExcel}
              >
                <i className="fas fa-file-excel"></i> Export Clearance Excel
              </button>
              <button
                type="button"
                className="btn-asn"
                onClick={handleResetConsignmentSteps}
                title="Reset clearance stages for this consignment"
              >
                <i className="fas fa-rotate-left me-1" style={{ color: 'var(--teal)' }}></i> Reset Steps
              </button>
            </div>
          )}
        />

        {/* ================= TAB 1: SHIPMENTS & CUSTOMS CLEARANCE ================= */}
        {activeTab === 'shipments' && (
          <>
            {/* Box 0: Active Import Consignment Header Bar */}
            <div className="asn-card" style={{ marginBottom: '14px' }}>
              <div className="asn-card-bd" style={{ padding: '12px 18px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                  <span className="pill done" style={{ fontWeight: 700, fontSize: '12px' }}>
                    <i className="fas fa-ship me-1"></i> Active Consignment
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--ink)', display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <b className="mono" style={{ color: 'var(--teal-dk)', fontSize: '13.5px' }}>{selectedShipment.id}</b>
                    <span>·</span>
                    <span>{selectedShipment.vendorName}</span>
                    <span className="badge bg-light text-dark border">PO {selectedShipment.poNo}</span>
                    <span className="badge bg-light text-secondary border">{selectedShipment.mode} · {selectedShipment.valueStr}</span>
                  </span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn-asn"
                    style={{ padding: '5px 12px', fontSize: '12px', borderColor: 'var(--line)', background: '#fff', fontWeight: 600 }}
                    onClick={handleResetConsignmentSteps}
                    title="Reset clearance stages for this consignment"
                  >
                    <i className="fas fa-rotate-left me-1" style={{ color: 'var(--teal)' }}></i> Reset Steps
                  </button>
                </div>
              </div>
            </div>

            {/* PO / Shipment Summary Strip (po-strip) */}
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
                  <span className={`pill ${selectedShipment.status === 'SUBMITTED' ? 'open' : selectedShipment.status === 'CLOSED' ? 'done' : 'part'}`}>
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

            {/* BOX 1: Customs Clearance Milestones (5 Stages) */}
            <div className="asn-card">
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '8px' }}>Customs Clearance Milestones</h2>
                  <span className="pill grey">Statutory Clearance Stages (Steps 2–5)</span>
                </div>
                <button
                  type="button"
                  className="btn-asn"
                  style={{ fontSize: '11.5px', padding: '4px 10px' }}
                  onClick={nextAction.handler}
                >
                  <i className={`fas ${nextAction.icon} me-1`} style={{ color: 'var(--teal)' }}></i>
                  {nextAction.label}
                </button>
              </div>
              <div className="asn-card-bd" style={{ padding: '8px 12px 14px' }}>
                <div className="customs-stepper-wrap">
                  {CUSTOMS_STAGES.map((st, idx) => {
                    const isCompleted = currentStageIdx > idx || idx === 0;
                    const isActive = currentStageIdx === idx && idx > 0;
                    return (
                      <div
                        key={st.key}
                        className={`customs-step-col ${isCompleted ? 'completed' : ''} ${isActive ? 'active' : ''}`}
                        onClick={() => scrollToStep(st.num)}
                        title={`Stage ${st.num}: ${st.title} (${st.sub}) - Click to view step`}
                        style={{ cursor: 'pointer' }}
                      >
                        <div className="customs-step-bubble">
                          {isCompleted ? <i className="fas fa-check"></i> : st.num}
                        </div>
                        <div className="step-name">{st.title}</div>
                        <div className="step-desc">{st.sub}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* BOX 2: Shipment & Transport Details */}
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
                    <input className="mono" value={`${selectedShipment.packages} Packages`} readOnly />
                  </div>
                  <div className="f">
                    <label>Gross / Net Weight</label>
                    <input className="mono" value={`Gross: ${selectedShipment.grossKg} kg / Net: ${selectedShipment.netKg} kg`} readOnly />
                  </div>
                </div>
              </div>
            </div>

            {/* BOX 3: Order Lines (Commercial Invoice Items) */}
            <div className="asn-card">
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '10px' }}>Order Lines</h2>
                  <span className="pill grey">{selectedShipment.lines.length} lines declared</span>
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
                      {(selectedShipment?.lines || []).length === 0 ? (
                        <tr>
                          <td colSpan="6" className="text-center text-muted py-3">No individual line items declared for this consignment.</td>
                        </tr>
                      ) : (
                        (selectedShipment?.lines || []).map((l) => (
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
                                <span className="pill grey" style={{ fontSize: '10px', padding: '1px 6px' }}>{l.dutyRate}</span>
                              </div>
                            </td>
                            <td>
                              <span className="pill grey" style={{ fontFamily: 'var(--mono)' }}>{l.origin}</span>
                            </td>
                            <td className="r num" style={{ fontWeight: 600 }}>{l.qty} EA</td>
                            <td className="r num">{l.unitPrice}</td>
                            <td className="r num" style={{ fontWeight: 600, color: 'var(--teal-dk)' }}>{l.value}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* BOX 4: Documents Box */}
            <div className="asn-card">
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '10px' }}>Documents</h2>
                  <span className="pill grey">Required for Customs Clearance (SWIFT / ICEGATE)</span>
                </div>
              </div>
              <div className="asn-card-bd">
                {(selectedShipment?.docs || []).map((doc, idx) => (
                  <div key={idx} className="doc">
                    <div className="tick on">✓</div>
                    <div>
                      <div className="nm">{doc.type}</div>
                      <div className="meta">{doc.name} · {doc.meta}</div>
                    </div>
                    <div className="st">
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
                        onClick={() => showToast(`Downloaded ${doc.name}`)}
                      >
                        <i className="fas fa-download me-1"></i> Download
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* ========================================================================= */}
            {/* PROGRESSIVE INLINE CLEARANCE WORKFLOW: STEPS 1 THROUGH 8 (NO POPUPS)     */}
            {/* ========================================================================= */}

            {/* STEP 1: Clearing Agency (CHA) - Completed in Part 1 */}
            <div id="step-card-1" className="asn-card step-card step-card-completed" style={{ background: '#f8fafc', border: '1px solid #e2e8f0', marginBottom: '16px' }}>
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '8px' }}>Step 1 — Clearing Agency (CHA)</h2>
                  <span className="step-completed-badge"><i className="fas fa-check"></i> Assigned in Part 1</span>
                </div>
                <span className="badge bg-light text-dark border">
                  Forwarder Code: <b>{selectedShipment.forwarderCode || '200117'}</b>
                </span>
              </div>
              <div className="asn-card-bd">
                <div className="callout ok" style={{ margin: 0 }}>
                  <i className="fas fa-user-check" style={{ marginTop: '2px', fontSize: '15px' }}></i>
                  <div>
                    <b>Assigned Clearing Broker:</b> {selectedShipment.desk.cha || agencyForm.name || 'Customs Broker'} {selectedShipment.desk.chaLicence ? `(Licence: ${selectedShipment.desk.chaLicence})` : ''} {selectedShipment.desk.chaContact || agencyForm.person ? `— Contact: ${selectedShipment.desk.chaContact || agencyForm.person}` : ''} {selectedShipment.desk.chaPhone || agencyForm.phone ? `, ${selectedShipment.desk.chaPhone || agencyForm.phone}` : ''}. Transport Waybill: <b className="mono">{selectedShipment.transportDoc}</b>. Consignment is ready for statutory port milestones (Steps 2–5).
                  </div>
                </div>
              </div>
            </div>

            {/* STEP 2: Port Arrival (IGM) & Bill of Entry (BOE) */}
            <div id="step-card-2" className={`asn-card step-card ${!isStep1Done ? 'step-card-locked' : isStep2Done ? 'step-card-completed' : 'step-card-active'}`}>
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '8px' }}>Step 2 — Port Arrival (IGM) & Bill of Entry (BOE)</h2>
                  {!isStep1Done ? (
                    <span className="step-lock-badge"><i className="fas fa-lock"></i> Locked — Assign Agency in Step 1 First</span>
                  ) : isStep2Done ? (
                    <span className="step-completed-badge"><i className="fas fa-check"></i> Bill of Entry Filed</span>
                  ) : (
                    <span className="step-active-badge"><i className="fas fa-pen"></i> Step 2 Active</span>
                  )}
                </div>
                {isStep2Done && (
                  <button
                    type="button"
                    className="btn-asn"
                    style={{ fontSize: '11.5px', padding: '3px 10px' }}
                    onClick={() => setIsEditingBoe(!isEditingBoe)}
                  >
                    {isEditingBoe ? 'Hide Editor' : '▶ Modify Bill of Entry'}
                  </button>
                )}
              </div>
              <div className="asn-card-bd">
                {/* Port Arrival Section */}
                <div style={{ marginBottom: '16px' }}>
                  <h4 style={{ margin: '0 0 8px', fontSize: '13px', color: 'var(--ink)' }}>1. Port Arrival & Manifest (IGM)</h4>
                  {selectedShipment.desk.arrivedOn ? (
                    <div className="callout ok" style={{ margin: '0 0 10px' }}>
                      <i className="fas fa-check-circle" style={{ marginTop: '2px' }}></i>
                      <div>
                        Arrived <b>{selectedShipment.desk.arrivedOn}</b>, IGM Number: <b className="mono">#{selectedShipment.desk.igmNo || arrivalForm.igm}</b> ({selectedShipment.portDischarge})
                      </div>
                    </div>
                  ) : (
                    <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '6px', border: '1px solid var(--line)', marginBottom: '10px' }}>
                      <div className="grid">
                        <div className="f">
                          <label>Arrived on</label>
                          <input
                            type="date"
                            value={arrivalForm.date}
                            onChange={(e) => setArrivalForm({ ...arrivalForm, date: e.target.value })}
                            disabled={!isStep1Done}
                          />
                        </div>
                        <div className="f">
                          <label>IGM number</label>
                          <input
                            className="mono"
                            type="text"
                            maxLength={10}
                            value={arrivalForm.igm}
                            onChange={(e) => setArrivalForm({ ...arrivalForm, igm: e.target.value })}
                            placeholder="e.g. 2321901"
                            disabled={!isStep1Done}
                          />
                        </div>
                      </div>
                      <div style={{ marginTop: '10px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <button
                          type="button"
                          className="btn-asn btn-primary-dark"
                          onClick={handleRecordArrival}
                          disabled={!isStep1Done}
                        >
                          <i className="fas fa-plane-arrival me-1"></i> Record arrival
                        </button>
                        <span style={{ fontSize: '12px', color: 'var(--muted)' }}>Or file the Bill of Entry in advance:</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Bill of Entry Section */}
                <div>
                  <h4 style={{ margin: '0 0 8px', fontSize: '13px', color: 'var(--ink)' }}>2. Bill of Entry Filing (ICEGATE / SWIFT)</h4>
                  {isStep2Done && !isEditingBoe ? (
                    <div className="callout ok">
                      <i className="fas fa-file-invoice" style={{ marginTop: '2px' }}></i>
                      <div>
                        Bill of Entry <b className="mono">#{selectedShipment.desk.beNo}</b> of <b>{selectedShipment.desk.beDate}</b> ({selectedShipment.desk.beType === 'WAREHOUSE' ? 'Into bond (warehouse)' : 'Home consumption'}), broker: <b>{selectedShipment.desk.cha || 'Assigned Agency'}</b>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="grid">
                        <div className="f">
                          <label>Bill of Entry number *</label>
                          <input
                            className="mono"
                            type="text"
                            maxLength={7}
                            value={boeForm.no}
                            onChange={(e) => setBoeForm({ ...boeForm, no: e.target.value })}
                            placeholder="7 digits"
                            disabled={!isStep1Done}
                          />
                        </div>
                        <div className="f">
                          <label>Bill of Entry date *</label>
                          <input
                            type="date"
                            value={boeForm.date}
                            onChange={(e) => setBoeForm({ ...boeForm, date: e.target.value })}
                            disabled={!isStep1Done}
                          />
                        </div>
                        <div className="f">
                          <label>Type</label>
                          <select
                            value={boeForm.type}
                            onChange={(e) => setBoeForm({ ...boeForm, type: e.target.value })}
                            disabled={!isStep1Done}
                          >
                            <option value="HOME">Home consumption</option>
                            <option value="WAREHOUSE">Into bond (warehouse)</option>
                          </select>
                        </div>
                        <div className="f">
                          <label>Customs broker</label>
                          <input
                            type="text"
                            value={selectedShipment.desk.chaContact ? `${selectedShipment.desk.chaContact}, ${selectedShipment.desk.cha}` : (agencyForm.person ? `${agencyForm.person}, ${agencyForm.name}` : '')}
                            readOnly
                            disabled={!isStep1Done}
                          />
                          <small style={{ color: 'var(--muted)', fontSize: '11px', marginTop: '2px', display: 'block' }}>From the clearing agency</small>
                        </div>
                        <div className="f">
                          <label>Actual freight ({selectedShipment.currency})</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={boeForm.freight}
                            onChange={(e) => setBoeForm({ ...boeForm, freight: e.target.value })}
                            placeholder="e.g. 1200"
                            disabled={!isStep1Done}
                          />
                          <small style={{ color: 'var(--muted)', fontSize: '11px', marginTop: '2px', display: 'block' }}>Leave blank and Rule 10 takes 20% of FOB</small>
                        </div>
                        <div className="f">
                          <label>Actual insurance ({selectedShipment.currency})</label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={boeForm.insurance}
                            onChange={(e) => setBoeForm({ ...boeForm, insurance: e.target.value })}
                            placeholder="e.g. 350"
                            disabled={!isStep1Done}
                          />
                          <small style={{ color: 'var(--muted)', fontSize: '11px', marginTop: '2px', display: 'block' }}>Leave blank and Rule 10 takes 1.125% of FOB</small>
                        </div>
                      </div>
                      <div style={{ marginTop: '14px', display: 'flex', gap: '10px' }}>
                        <button
                          type="button"
                          className="btn-asn btn-primary-dark"
                          onClick={handleRecordBoe}
                          disabled={!isStep1Done}
                        >
                          <i className="fas fa-file-invoice me-1"></i> Record the Bill of Entry
                        </button>
                        {isEditingBoe && (
                          <button
                            type="button"
                            className="btn-asn"
                            onClick={() => setIsEditingBoe(false)}
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* STEP 3: Customs Duty Assessment & Payment */}
            <div id="step-card-3" className={`asn-card step-card ${!isStep2Done ? 'step-card-locked' : isStep3Done ? 'step-card-completed' : 'step-card-active'}`}>
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '8px' }}>Step 3 — Customs Duty Assessment & Payment</h2>
                  {!isStep2Done ? (
                    <span className="step-lock-badge"><i className="fas fa-lock"></i> Locked — File Bill of Entry in Step 2 First</span>
                  ) : isStep3Done ? (
                    <span className="step-completed-badge"><i className="fas fa-check"></i> Duty Paid</span>
                  ) : (
                    <span className="step-active-badge"><i className="fas fa-calculator"></i> Step 3 Active</span>
                  )}
                </div>
                {isStep3Done && (
                  <button
                    type="button"
                    className="btn-asn"
                    style={{ fontSize: '11.5px', padding: '3px 10px' }}
                    onClick={() => setIsEditingDuty(!isEditingDuty)}
                  >
                    {isEditingDuty ? 'Hide Editor' : '▶ Correct Duty Entry'}
                  </button>
                )}
              </div>
              <div className="asn-card-bd">
                <p style={{ fontSize: '12px', color: 'var(--muted)', margin: '0 0 10px' }}>
                  Duty assessed under Section 14 of the Customs Act, 1962 using CBIC exchange rates. BCD and SWS are added to inventory landed cost; IGST is credited as Input Tax Credit (ITC).
                </p>

                <div className="icd-kpis-grid" style={{ marginBottom: '16px' }}>
                  <div className="icd-kpi-box">
                    <div className="n">{selectedShipment.desk.dutyAmount || '₹ 2,42,850'}</div>
                    <div className="l">Total Duty Payable</div>
                  </div>
                  <div className="icd-kpi-box">
                    <div className="n" style={{ color: 'var(--green)' }}>₹ 1,84,200</div>
                    <div className="l">Input Tax Credit (IGST)</div>
                  </div>
                  <div className="icd-kpi-box">
                    <div className="n">₹ 58,650</div>
                    <div className="l">Duty to Cost (BCD + SWS)</div>
                  </div>
                  <div className="icd-kpi-box">
                    <div className="n" style={{ color: 'var(--teal)' }}>₹ 26,84,500</div>
                    <div className="l">Total Landed Cost in INR</div>
                  </div>
                </div>

                {isStep3Done && !isEditingDuty ? (
                  <div className="callout ok">
                    <i className="fas fa-receipt" style={{ marginTop: '2px' }}></i>
                    <div>
                      Customs duty assessed & paid: <b>₹ {selectedShipment.desk.dutyAmount || dutyForm.amount}</b> via ICEGATE Challan <b className="mono">#{selectedShipment.desk.dutyChallan || dutyForm.challanNo}</b> on <b>{selectedShipment.desk.dutyPaidOn || dutyForm.date}</b>. Input Tax Credit of ₹ 1,84,200 credited for GSTR-2B.
                    </div>
                  </div>
                ) : (
                  <>
                    <h4 style={{ margin: '0 0 10px', fontSize: '13px', color: 'var(--ink)' }}>Customs Duty Payment & Challan Details</h4>
                    <div className="grid">
                      <div className="f">
                        <label>Assessed on</label>
                        <input
                          type="date"
                          value={dutyForm.assessedDate}
                          onChange={(e) => setDutyForm({ ...dutyForm, assessedDate: e.target.value })}
                          disabled={!isStep2Done}
                        />
                      </div>
                      <div className="f">
                        <label>ICEGATE Duty challan number *</label>
                        <input
                          className="mono"
                          type="text"
                          value={dutyForm.challanNo}
                          onChange={(e) => setDutyForm({ ...dutyForm, challanNo: e.target.value })}
                          placeholder="e.g. CHAL-2026-10492"
                          disabled={!isStep2Done}
                        />
                      </div>
                      <div className="f">
                        <label>Total assessed duty amount (INR) *</label>
                        <input
                          className="mono"
                          type="text"
                          value={dutyForm.amount}
                          onChange={(e) => setDutyForm({ ...dutyForm, amount: e.target.value })}
                          placeholder="2,42,850"
                          disabled={!isStep2Done}
                        />
                      </div>
                      <div className="f">
                        <label>Duty paid on</label>
                        <input
                          type="date"
                          value={dutyForm.date}
                          onChange={(e) => setDutyForm({ ...dutyForm, date: e.target.value })}
                          disabled={!isStep2Done}
                        />
                      </div>
                    </div>
                    <div style={{ marginTop: '14px', display: 'flex', gap: '10px' }}>
                      <button
                        type="button"
                        className="btn-asn btn-primary-dark"
                        onClick={handleRecordDutyPaid}
                        disabled={!isStep2Done}
                      >
                        <i className="fas fa-credit-card me-1"></i> Record duty paid
                      </button>
                      {isEditingDuty && (
                        <button
                          type="button"
                          className="btn-asn"
                          onClick={() => setIsEditingDuty(false)}
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* STEP 4: Customs Out of Charge (OOC) & SAP File Creation */}
            <div id="step-card-4" className={`asn-card step-card ${!isStep3Done ? 'step-card-locked' : isStep4Done ? 'step-card-completed' : 'step-card-active'}`}>
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '8px' }}>Step 4 — Customs Out of Charge (OOC) & SAP Integration</h2>
                  {!isStep3Done ? (
                    <span className="step-lock-badge"><i className="fas fa-lock"></i> Locked — Pay Customs Duty in Step 3 First</span>
                  ) : isStep4Done ? (
                    <span className="step-completed-badge"><i className="fas fa-check"></i> Cargo Cleared (OOC)</span>
                  ) : (
                    <span className="step-active-badge"><i className="fas fa-stamp"></i> Step 4 Active</span>
                  )}
                </div>
              </div>
              <div className="asn-card-bd">
                {isStep4Done ? (
                  <>
                    <div className="callout ok">
                      <i className="fas fa-stamp" style={{ marginTop: '2px' }}></i>
                      <div>
                        Out of Charge (OOC) granted on <b>{selectedShipment.desk.oocDate || selectedShipment.desk.oocOn}</b> — Order <b className="mono">#{selectedShipment.desk.oocNo}</b>. Customs released cargo for port exit.
                      </div>
                    </div>
                    <div style={{ marginTop: '10px' }}>
                      <button
                        type="button"
                        className="btn-asn"
                        onClick={() => handleDownloadSapFile(selectedShipment)}
                      >
                        <i className="fas fa-file-excel text-success me-1"></i> Download SAP Excel File Again (SAP_CUSTOMS.xlsx)
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="callout ok" style={{ background: 'var(--teal-soft)', borderColor: '#C9CEF0', color: 'var(--teal-dk)' }}>
                      <i className="fas fa-info-circle me-1" style={{ marginTop: '2px' }}></i>
                      <div>
                        Customs grants Out of Charge (OOC) once assessment and documentation tally. Recording OOC triggers immediate creation and download of the official <b>SAP Excel</b> docket.
                      </div>
                    </div>
                    <div className="grid">
                      <div className="f">
                        <label>Customs Out of Charge (OOC) Order No *</label>
                        <input
                          className="mono"
                          type="text"
                          value={oocForm.oocNo}
                          onChange={(e) => setOocForm({ ...oocForm, oocNo: e.target.value })}
                          placeholder="e.g. OOC-BLR-88192"
                          disabled={!isStep3Done}
                        />
                      </div>
                      <div className="f">
                        <label>OOC Release Date</label>
                        <input
                          type="date"
                          value={oocForm.date}
                          onChange={(e) => setOocForm({ ...oocForm, date: e.target.value })}
                          disabled={!isStep3Done}
                        />
                      </div>
                    </div>
                    <div style={{ marginTop: '14px' }}>
                      <button
                        type="button"
                        className="btn-asn btn-primary-dark"
                        onClick={handleRecordOoc}
                        disabled={!isStep3Done}
                      >
                        <i className="fas fa-stamp me-1"></i> Record out of charge and send to SAP
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* STEP 5: Delivery Order & Truck Dispatch (E-Way Bill) */}
            <div id="step-card-5" className={`asn-card step-card ${!isStep4Done ? 'step-card-locked' : isStep5Done ? 'step-card-completed' : 'step-card-active'}`}>
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '8px' }}>Step 5 — Delivery Order & Truck Dispatch (E-Way Bill)</h2>
                  {!isStep4Done ? (
                    <span className="step-lock-badge"><i className="fas fa-lock"></i> Locked — Awaiting Out of Charge in Step 4</span>
                  ) : isStep5Done ? (
                    <span className="step-completed-badge"><i className="fas fa-check"></i> Dispatched on Road</span>
                  ) : (
                    <span className="step-active-badge"><i className="fas fa-truck-moving"></i> Step 5 Active</span>
                  )}
                </div>
              </div>
              <div className="asn-card-bd">
                {isStep5Done ? (
                  <div>
                    <div className="callout ok" style={{ marginBottom: '16px' }}>
                      <i className="fas fa-truck" style={{ marginTop: '2px', fontSize: '18px' }}></i>
                      <div style={{ flex: 1 }}>
                        <div className="fw-bold" style={{ fontSize: '14.5px' }}>
                          Truck Dispatched from Port — On the Road to Factory
                        </div>
                        <div style={{ fontSize: '13px', marginTop: '4px' }}>
                          Vehicle: <b className="mono text-dark">{selectedShipment.desk.vehicleNo || dispatchForm.vehicleNo}</b> ({selectedShipment.desk.transporter || dispatchForm.transporter || 'Transporter'}) · Gate Pass: <b className="mono">{selectedShipment.desk.gatePassNo || dispatchForm.gatePass || '—'}</b> · LR: <b className="mono">{selectedShipment.desk.lrNo || dispatchForm.lrNo || '—'}</b> · E-Way Bill: <b className="mono text-dark">#{selectedShipment.desk.ewbNo || dispatchForm.ewbNo}</b> {selectedShipment.desk.km ? `(${selectedShipment.desk.km} km)` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="d-flex align-items-center gap-2 flex-wrap mb-2">
                      <button
                        type="button"
                        className="btn-asn btn-primary-dark"
                        style={{ background: '#059669', borderColor: '#059669', color: '#fff', padding: '10px 22px', fontSize: '13.5px', fontWeight: 700, borderRadius: '6px' }}
                        onClick={() => {
                          if (onNavigate) {
                            onNavigate('gate-entry', { initialAsnNumber: selectedShipment.id });
                          } else {
                            showToast('Navigate to Gate Entry screen to check in this truck.');
                          }
                        }}
                      >
                        <i className="fas fa-truck-fast me-2"></i> Proceed to Factory Gate Entry (Truck {selectedShipment.desk.vehicleNo || dispatchForm.vehicleNo}) →
                      </button>

                      <button
                        type="button"
                        className="btn-asn"
                        style={{ padding: '10px 16px', fontSize: '13px', borderRadius: '6px' }}
                        onClick={() => setSelectedId('')}
                      >
                        <i className="fas fa-list me-1"></i> Pre-Cleared Consignments List
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p style={{ fontSize: '12.5px', color: 'var(--muted)', margin: '0 0 12px' }}>
                      Collect delivery order against OOC, get CFS terminal gate pass, load the vehicle and generate the 12-digit E-Way Bill for road transit.
                    </p>
                    <div className="grid">
                      <div className="f">
                        <label>CFS / Terminal Gate Pass No</label>
                        <input
                          className="mono"
                          type="text"
                          value={dispatchForm.gatePass}
                          onChange={(e) => setDispatchForm({ ...dispatchForm, gatePass: e.target.value })}
                          placeholder="e.g. GP-2026-551"
                          disabled={!isStep4Done}
                        />
                      </div>
                      <div className="f">
                        <label>Gate-out Date</label>
                        <input
                          type="date"
                          value={dispatchForm.date}
                          onChange={(e) => setDispatchForm({ ...dispatchForm, date: e.target.value })}
                          disabled={!isStep4Done}
                        />
                      </div>
                      <div className="f">
                        <label>Transporter Name</label>
                        <input
                          type="text"
                          value={dispatchForm.transporter}
                          onChange={(e) => setDispatchForm({ ...dispatchForm, transporter: e.target.value })}
                          placeholder="e.g. Sri Murugan Roadways"
                          disabled={!isStep4Done}
                        />
                      </div>
                      <div className="f">
                        <label>Truck Registration No *</label>
                        <input
                          className="mono"
                          type="text"
                          value={dispatchForm.vehicleNo}
                          onChange={(e) => setDispatchForm({ ...dispatchForm, vehicleNo: e.target.value })}
                          placeholder="e.g. TN 04 AQ 7712"
                          disabled={!isStep4Done}
                        />
                      </div>
                      <div className="f">
                        <label>LR / Consignment Note No</label>
                        <input
                          className="mono"
                          type="text"
                          value={dispatchForm.lrNo}
                          onChange={(e) => setDispatchForm({ ...dispatchForm, lrNo: e.target.value })}
                          placeholder="e.g. SMR-8812"
                          disabled={!isStep4Done}
                        />
                      </div>
                      <div className="f">
                        <label>E-Way Bill (12 Digits)</label>
                        <input
                          className="mono"
                          type="text"
                          maxLength={12}
                          value={dispatchForm.ewbNo}
                          onChange={(e) => setDispatchForm({ ...dispatchForm, ewbNo: e.target.value })}
                          placeholder="12-digit E-Way Bill Number"
                          disabled={!isStep4Done}
                        />
                      </div>
                      <div className="f">
                        <label>Distance to Warehouse (km)</label>
                        <input
                          type="number"
                          value={dispatchForm.km}
                          onChange={(e) => setDispatchForm({ ...dispatchForm, km: e.target.value })}
                          placeholder="e.g. 340"
                          disabled={!isStep4Done}
                        />
                      </div>
                    </div>
                    <div style={{ marginTop: '14px' }}>
                      <button
                        type="button"
                        className="btn-asn btn-primary-dark"
                        onClick={handleRecordDispatch}
                        disabled={!isStep4Done}
                      >
                        <i className="fas fa-truck me-1"></i> Record gate out and dispatch
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* ========================================================================= */}
            {/* PLANT OPERATIONS HANDOFF: GATE ENTRY & MATERIAL INWARD (READ-ONLY STATUS) */}
            {/* ========================================================================= */}
            <div id="plant-inward-card" className={`asn-card step-card ${!isStep5Done ? 'step-card-locked' : 'step-card-completed'}`}>
              <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <h2 style={{ display: 'inline-block', marginRight: '8px' }}>Plant Receiving & Material Inward Status</h2>
                  {!isStep5Done ? (
                    <span className="step-lock-badge"><i className="fas fa-lock"></i> Pending Port Gate-Out & E-Way Bill</span>
                  ) : (
                    <span className="step-completed-badge"><i className="fas fa-truck-ramp-box"></i> In Plant Inward Pipeline</span>
                  )}
                </div>
                <span className="pill grey" style={{ fontSize: '11px' }}>Processed via Gate Entry & Material Inward modules</span>
              </div>
              <div className="asn-card-bd">
                <div className="callout ok" style={{ background: '#f8fafc', borderColor: 'var(--line)', color: 'var(--text)', margin: '0 0 16px' }}>
                  <i className="fas fa-info-circle" style={{ marginTop: '2px', color: 'var(--teal)' }}></i>
                  <div>
                    <b>Standard Inward Integration:</b> Customs clearance and port exit are completed above. Once the truck reaches the factory, gate check-in is logged by Security in <b>Gate Entry</b> and physical receiving / GRN posting is executed by the warehouse team in <b>Material Inward</b> (matching the standard workflow for all incoming consignments).
                  </div>
                </div>

                <div className="grid">
                  <div className="f">
                    <label>Factory Gate Entry Status</label>
                    <input
                      value={selectedShipment.desk.gateEntryNo ? `✓ Gate Entry #${selectedShipment.desk.gateEntryNo} logged on ${selectedShipment.desk.gateInOn} (Vehicle: ${selectedShipment.desk.vehicleNo || '—'})` : (isStep5Done ? 'In transit to factory — Security check-in pending at Gate' : 'Pending dispatch from port in Step 5')}
                      readOnly
                      style={{ color: selectedShipment.desk.gateEntryNo ? 'var(--green)' : 'var(--muted)', fontWeight: selectedShipment.desk.gateEntryNo ? 600 : 400 }}
                    />
                    <small style={{ color: 'var(--muted)', fontSize: '11px', marginTop: '2px', display: 'block' }}>Managed by Security team via Gate Entry screen</small>
                  </div>

                  <div className="f">
                    <label>Warehouse Material Receipt (GRN) Status</label>
                    <input
                      value={selectedShipment.desk.grnNo ? `✓ GRN #${selectedShipment.desk.grnNo} posted in SAP on ${selectedShipment.desk.receivedOn}` : (selectedShipment.desk.gateEntryNo ? 'Unloading & physical verification in progress' : 'Pending gate entry check-in')}
                      readOnly
                      style={{ color: selectedShipment.desk.grnNo ? 'var(--green)' : 'var(--muted)', fontWeight: selectedShipment.desk.grnNo ? 600 : 400 }}
                    />
                    <small style={{ color: 'var(--muted)', fontSize: '11px', marginTop: '2px', display: 'block' }}>Managed by Warehouse team via Material Inward screen</small>
                  </div>
                </div>
              </div>
            </div>

            {/* BOX 9: Coordinator Review & Actions */}
            <div className="asn-card">
              <div className="asn-card-hd">
                <h2>Coordinator Review & Actions</h2>
              </div>
              <div className="asn-card-bd">
                <div style={{ background: 'var(--green-soft)', border: '1px solid #a7f3d0', borderRadius: '6px', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: '10px', color: '#065f46', fontSize: '12.5px', marginBottom: '14px' }}>
                  <i className="fas fa-check-circle" style={{ color: 'var(--green)', fontSize: '15px' }}></i>
                  <div>
                    <b>Automated PO Check Passed:</b> The international shipment notice lines, quantities, and pricing exactly match PO <b>{selectedShipment.poNo}</b>. Required documents (Commercial Invoice, Packing List, Waybill) are present.
                  </div>
                </div>

                <div className="f" style={{ marginBottom: '14px' }}>
                  <label>Coordinator Review Remarks / Notes (Required if returning to vendor)</label>
                  <textarea
                    rows="3"
                    value={reviewNote}
                    onChange={(e) => setReviewNote(e.target.value)}
                    placeholder="Enter verification remarks, questions for CHA, or specify corrections needed by the vendor..."
                    style={{ width: '100%', padding: '8px 11px', border: '1px solid var(--line)', borderRadius: '5px', fontFamily: 'inherit', fontSize: '12.5px' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                  <button
                    type="button"
                    className="btn-asn btn-asn-primary"
                    onClick={nextAction.handler}
                    disabled={nextAction.disabled}
                    style={{ fontWeight: 600 }}
                  >
                    <i className={`fas ${nextAction.icon} me-1`}></i> {nextAction.label}
                  </button>

                  {selectedShipment.status === 'SUBMITTED' && (
                    <button
                      type="button"
                      className="btn-asn"
                      style={{ borderColor: 'var(--red)', color: 'var(--red)' }}
                      onClick={handleReturnToVendor}
                      disabled={selectedShipment.status === 'RETURNED'}
                    >
                      <i className="fas fa-undo"></i> Return to Vendor
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn-asn"
                    onClick={() => { setIsEditingAgency(true); scrollToStep(1); }}
                  >
                    <i className="fas fa-user-tie"></i> Assign / Change CHA
                  </button>

                  <button
                    type="button"
                    className="btn-asn"
                    style={{ background: '#059669', color: '#fff', borderColor: '#059669', fontWeight: 600 }}
                    onClick={handleExportImportClearanceExcel}
                  >
                    <i className="fas fa-file-excel"></i> Export Import Clearance Excel
                  </button>

                  <button
                    type="button"
                    className="btn-asn"
                    onClick={() => handleDownloadSapFile(selectedShipment)}
                  >
                    <i className="fas fa-file-excel text-success"></i> Export SAP Docket
                  </button>

                  <button
                    type="button"
                    className="btn-asn"
                    onClick={() => scrollToStep(5)}
                  >
                    <i className="fas fa-truck"></i> View Dispatch & E-Way Bill
                  </button>
                </div>

              </div>
            </div>

            {/* BOX 10: Audit Timeline */}
            <div className="asn-card">
              <div className="asn-card-hd">
                <h2>Shipment Audit Trail</h2>
              </div>
              <div className="asn-card-bd" style={{ padding: '12px 16px' }}>
                {(selectedShipment?.events || []).map((ev, i) => (
                  <div key={i} style={{ display: 'flex', gap: '12px', padding: '8px 0', borderBottom: i === (selectedShipment?.events?.length || 1) - 1 ? 'none' : '1px solid var(--line-soft)', fontSize: '12px' }}>
                    <div className="num" style={{ color: 'var(--muted)', minWidth: '130px', fontSize: '11.5px' }}>{ev.at}</div>
                    <div>
                      <span style={{ fontWeight: 600, color: 'var(--text)' }}>{ev.by}: </span>
                      <span style={{ color: 'var(--text)' }}>{ev.text}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Sticky Action Footer Bar */}
            <div className="foot">
              <div className="foot-in">
                <div className="tot">
                  <div>
                    <div className="k">ACTIVE SHIPMENT</div>
                    <div className="v num">{selectedShipment.id}</div>
                  </div>
                  <div>
                    <div className="k">PO NUMBER</div>
                    <div className="v num">{selectedShipment.poNo}</div>
                  </div>
                  <div>
                    <div className="k">TOTAL DECLARED VALUE</div>
                    <div className="v num">{selectedShipment.valueStr}</div>
                  </div>
                  <div>
                    <div className="k">CURRENT STAGE</div>
                    <div className="v">{selectedShipment.statusBadge}</div>
                  </div>
                </div>

                <div className="foot-actions">
                  {selectedShipment.status === 'SUBMITTED' && (
                    <button
                      type="button"
                      className="btn-asn"
                      style={{ borderColor: 'var(--red)', color: 'var(--red)' }}
                      onClick={handleReturnToVendor}
                      disabled={selectedShipment.status === 'RETURNED'}
                    >
                      Return to Vendor
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn-asn btn-asn-primary"
                    onClick={nextAction.handler}
                    disabled={nextAction.disabled}
                    style={{ fontWeight: 600 }}
                  >
                    <i className={`fas ${nextAction.icon} me-1`}></i> {nextAction.label}
                  </button>
                </div>

              </div>
            </div>
          </>
        )}

        {/* ================= TAB 2: DEADLINES & PENALTIES ================= */}
        {activeTab === 'deadlines' && (
          <div className="asn-card">
            <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ display: 'inline-block', marginRight: '10px' }}>Customs & Statutory Deadlines</h2>
                <span className="pill part">{deadlinesData.length} items requiring action</span>
              </div>
            </div>
            <div className="asn-card-bd" style={{ padding: 0 }}>
              <div className="tbl-scroll">
                <table className="lines">
                  <thead>
                    <tr>
                      <th style={{ width: '100px' }}>Urgency</th>
                      <th>Shipment ID</th>
                      <th>Overseas Vendor</th>
                      <th>Action Required</th>
                      <th>Responsible Party</th>
                      <th>Target Date</th>
                      <th>Risk / Penalty</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deadlinesData.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="text-center py-4 text-muted">
                          <i className="fas fa-check-circle text-success me-2"></i> All customs actions and deadlines are currently up to date.
                        </td>
                      </tr>
                    ) : (
                      deadlinesData.map((d, i) => (
                        <tr key={i}>
                          <td>
                            <span className={`pill ${d.sev === 'bad' ? 'dead' : 'part'}`}>
                              {d.sevLabel}
                            </span>
                          </td>
                          <td className="num" style={{ fontWeight: 600 }}>{d.shipmentId}</td>
                          <td>{d.vendor}</td>
                          <td style={{ fontWeight: 500 }}>{d.text}</td>
                          <td>{d.who}</td>
                          <td className="num">{d.date}</td>
                          <td style={{ color: 'var(--red)', fontWeight: 500 }}>{d.penalty}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 3: CBIC EXCHANGE RATES ================= */}
        {activeTab === 'rates' && (
          <div className="asn-card">
            <div className="asn-card-hd" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 style={{ display: 'inline-block', marginRight: '10px' }}>CBIC Notified Customs Exchange Rates</h2>
                <span className="pill open">Official CBIC Tariff Notification</span>
              </div>
              <div style={{ fontSize: '11.5px', color: 'var(--muted)' }}>
                Rates used for customs duty assessment under Section 14 of Customs Act, 1962
              </div>
            </div>
            <div className="asn-card-bd" style={{ padding: 0 }}>
              <div className="tbl-scroll">
                <table className="lines">
                  <thead>
                    <tr>
                      <th>Currency Code</th>
                      <th>Currency Name</th>
                      <th className="r">CBIC Customs Valuation Rate (INR)</th>
                      <th className="r">RBI Reference Rate</th>
                      <th>Effective From</th>
                    </tr>
                  </thead>
                  <tbody>
                    {EXCHANGE_RATES.map((r, i) => (
                      <tr key={i}>
                        <td className="num" style={{ fontWeight: 700 }}>{r.cur}</td>
                        <td>{r.name}</td>
                        <td className="r num" style={{ fontWeight: 700, color: 'var(--teal-dk)' }}>₹ {r.cbicRate}</td>
                        <td className="r num">₹ {r.rbiRefRate}</td>
                        <td className="num">{r.effectiveFrom}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}



        {/* ================= MODAL: DOCUMENT PREVIEW POPUP (Embedded Realistic PDF Viewer) ================= */}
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
                    className="btn btn-sm btn-primary d-flex align-items-center gap-1 text-white"
                    style={{ backgroundColor: '#293383', borderColor: '#293383', color: '#ffffff', fontSize: '12px' }}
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

        {/* ================= MODAL: SELECT IMPORT CONSIGNMENT (ASN) ================= */}
        {showSelectModal && (
          <div className="custom-modal-overlay" style={{ zIndex: 10000 }}>
            <div className="custom-modal-content" style={{ maxWidth: '980px', width: '92%', borderRadius: '12px', overflow: 'hidden' }}>
              <div className="custom-modal-header bg-light d-flex justify-content-between align-items-center px-4 py-3 border-bottom">
                <div className="d-flex align-items-center gap-2">
                  <i className="fas fa-ship text-primary fs-5"></i>
                  <div>
                    <h5 className="custom-modal-title text-dark fw-bold mb-0" style={{ fontSize: '16px' }}>
                      Select Import Consignment (ASN)
                    </h5>
                    <small className="text-muted">Choose an international ASN to load into the customs clearance desk</small>
                  </div>
                </div>
                <button
                  type="button"
                  className="custom-modal-close-btn btn-close"
                  onClick={() => setShowSelectModal(false)}
                ></button>
              </div>

              <div className="custom-modal-body p-4">
                {/* Search & Filter Bar */}
                <div className="d-flex flex-column flex-md-row gap-3 mb-3">
                  <div className="input-group">
                    <span className="input-group-text bg-white border-end-0">
                      <i className="fas fa-search text-muted"></i>
                    </span>
                    <input
                      type="text"
                      className="form-control border-start-0"
                      placeholder="Search by ASN #, PO #, Vendor name, Invoice #, B/L #..."
                      value={asnSearchQuery}
                      onChange={(e) => setAsnSearchQuery(e.target.value)}
                      autoFocus
                    />
                    {asnSearchQuery && (
                      <button
                        className="btn btn-outline-secondary"
                        onClick={() => setAsnSearchQuery('')}
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="btn-group" role="group">
                    <button
                      type="button"
                      className={`btn btn-sm ${modalFilter === 'import' ? 'btn-primary' : 'btn-outline-secondary'} fw-bold px-3`}
                      onClick={() => setModalFilter('import')}
                    >
                      Import ASNs ({shipments.length})
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${modalFilter === 'all' ? 'btn-primary' : 'btn-outline-secondary'} fw-bold px-3`}
                      onClick={() => setModalFilter('all')}
                    >
                      All ASNs ({allFetchedAsns.length})
                    </button>
                  </div>
                </div>

                {/* Consignments Table */}
                <div className="table-responsive" style={{ maxHeight: '420px' }}>
                  <table className="table table-hover align-middle mb-0 text-start" style={{ fontSize: '12.5px' }}>
                    <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '11px' }}>
                      <tr>
                        <th className="ps-3 py-3">ASN Number</th>
                        <th>PO Number</th>
                        <th>Overseas Vendor</th>
                        <th>Invoice & Value</th>
                        <th>Mode / B/L</th>
                        <th>Forwarder</th>
                        <th>Status</th>
                        <th className="text-center pe-3">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loadingShipments ? (
                        <tr>
                          <td colSpan="8" className="text-center py-5 text-muted">
                            <div className="spinner-border spinner-border-sm text-primary me-2" role="status"></div>
                            Loading consignments...
                          </td>
                        </tr>
                      ) : filteredModalShipments.length === 0 ? (
                        <tr>
                          <td colSpan="8" className="text-center py-5 text-muted">
                            <i className="fas fa-info-circle fa-2x mb-2 d-block text-secondary"></i>
                            <div className="fw-bold fs-6">No matching import ASNs found.</div>
                            <div className="small text-muted mt-1">
                              {asnSearchQuery ? 'Try clearing or modifying your search query.' : 'Create an ASN against an import purchase order in the ASN creation module to populate this list.'}
                            </div>
                          </td>
                        </tr>
                      ) : (
                        filteredModalShipments.map((s) => (
                          <tr
                            key={s.id}
                            className="cursor-pointer"
                            style={{ background: selectedId === s.id ? '#f0f9ff' : 'transparent' }}
                            onClick={() => {
                              setSelectedId(s.id);
                              setShowSelectModal(false);
                              showToast(`Loaded consignment: ${s.id} (PO ${s.poNo})`);
                            }}
                          >
                            <td className="ps-3 fw-bold text-primary font-monospace">{s.id}</td>
                            <td className="fw-bold text-dark">{s.poNo}</td>
                            <td>
                              <div className="fw-semibold text-dark">{s.vendorName}</div>
                              <div className="small text-muted">{s.country}</div>
                            </td>
                            <td>
                              <div className="fw-semibold">{s.invoiceNo}</div>
                              <div className="small text-muted font-monospace">{s.valueStr}</div>
                            </td>
                            <td>
                              <span className="badge bg-light text-dark border me-1">{s.mode}</span>
                              <span className="small text-muted">{s.transportDoc}</span>
                            </td>
                            <td>
                              <span className="font-monospace fw-bold text-dark">{s.forwarderCode || '—'}</span>
                            </td>
                            <td>
                              <span className={`pill ${s.status === 'SUBMITTED' ? 'open' : s.status === 'DELIVERED' || s.status === 'CLOSED' ? 'done' : 'part'}`}>
                                {s.statusBadge || s.status}
                              </span>
                            </td>
                            <td className="text-center pe-3">
                              <button
                                type="button"
                                className="btn btn-sm btn-primary fw-bold px-3 shadow-sm text-white"
                                style={{ backgroundColor: '#293383', borderColor: '#293383', color: '#ffffff', borderRadius: '6px', fontSize: '11px' }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedId(s.id);
                                  setShowSelectModal(false);
                                  showToast(`Loaded consignment: ${s.id} (PO ${s.poNo})`);
                                }}
                              >
                                Select
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="custom-modal-footer bg-light px-4 py-3 d-flex justify-content-between align-items-center border-top">
                <div className="small text-muted">
                  Showing {filteredModalShipments.length} consignments
                </div>
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm fw-bold px-4 shadow-sm"
                  onClick={() => setShowSelectModal(false)}
                  style={{ borderRadius: '8px' }}
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>
    );
  }
