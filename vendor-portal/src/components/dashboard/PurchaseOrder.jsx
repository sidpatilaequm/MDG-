import React, { useState, useEffect, useRef, useMemo } from 'react';

import axios from 'axios';

import { useAuth } from '../../context/AuthContext';

import PageHeader from '../common/PageHeader';

import SecureDocumentViewer from '../common/SecureDocumentViewer';

import { formatAsnNumber } from '../../utils/formatters';

import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';



export const formatCurrency = (n, curr = 'INR') => {

  const safeCurr = curr && curr !== 'false' && curr !== '' ? curr.trim().toUpperCase() : 'INR';

  try {

    return new Intl.NumberFormat(safeCurr === 'INR' ? 'en-IN' : 'en-US', {

      style: 'currency',

      currency: safeCurr,

      maximumFractionDigits: 0

    }).format(n || 0);

  } catch (e) {

    return `${safeCurr} ${Number(n || 0).toLocaleString()}`;

  }

};

const formatDate = (d) => d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '-';



const getStatusBadge = (s) => {

  const status = (s || '').toUpperCase();

  if (status === 'DELIVERED' || status === 'COMPLETED' || status === 'CLOSED' || status === 'GR DONE') return 'bg-success bg-opacity-10 text-success';

  if (status === 'ISSUED' || status === 'RELEASED' || status === 'OPEN') return 'bg-primary bg-opacity-10 text-primary';

  if (status === 'CREATED') return 'bg-info bg-opacity-10 text-info';

  if (status === 'REJECTED') return 'bg-danger bg-opacity-10 text-danger border border-danger border-opacity-25';

  if (status === 'ACKNOWLEDGED') return 'bg-success bg-opacity-10 text-success border border-success border-opacity-25';

  return 'bg-secondary bg-opacity-10 text-secondary';

};



const REJECTION_PRESETS = [

  'Price mismatch with agreed quote',

  'Delivery schedule cannot be met',

  'Capacity / Material shortage',

  'Drawing / Spec mismatch',

  'Duplicate Purchase Order',

  'Commercial / Payment terms discrepancy'

];



export const DOC_TYPE_CONFIG = {

  ZFNB: {

    code: 'ZFNB',

    label: 'Products',

    color: '#293383',

    bg: 'rgba(41, 51, 131, 0.08)',

    border: 'rgba(41, 51, 131, 0.25)',

    activeBg: '#293383',

    activeText: '#ffffff'

  },

  ZFCP: {

    code: 'ZFCP',

    label: 'Capital Goods',

    color: '#0284c7',

    bg: 'rgba(2, 132, 199, 0.08)',

    border: 'rgba(2, 132, 199, 0.25)',

    activeBg: '#0284c7',

    activeText: '#ffffff'

  },

  ZFRM: {

    code: 'ZFRM',

    label: 'Raw Material',

    color: '#0d9488',

    bg: 'rgba(13, 148, 136, 0.08)',

    border: 'rgba(13, 148, 136, 0.25)',

    activeBg: '#0d9488',

    activeText: '#ffffff'

  },

  ZFSC: {

    code: 'ZFSC',

    label: 'Subcontracting',

    color: '#d97706',

    bg: 'rgba(217, 119, 6, 0.08)',

    border: 'rgba(217, 119, 6, 0.25)',

    activeBg: '#d97706',

    activeText: '#ffffff'

  },

  ZFSR: {

    code: 'ZFSR',

    label: 'Services',

    color: '#7c3aed',

    bg: 'rgba(124, 58, 237, 0.08)',

    border: 'rgba(124, 58, 237, 0.25)',

    activeBg: '#7c3aed',

    activeText: '#ffffff'

  },

  ZFLP: {

    code: 'ZFLP',

    label: 'Scheduling Agreement',

    color: '#4f46e5',

    bg: 'rgba(79, 70, 229, 0.08)',

    border: 'rgba(79, 70, 229, 0.25)',

    activeBg: '#4f46e5',

    activeText: '#ffffff'

  },

  NB: {

    code: 'NB',

    label: 'Products',

    color: '#293383',

    bg: 'rgba(41, 51, 131, 0.08)',

    border: 'rgba(41, 51, 131, 0.25)',

    activeBg: '#293383',

    activeText: '#ffffff'

  },

  ZCAP: {

    code: 'ZCAP',

    label: 'Capital Goods',

    color: '#0284c7',

    bg: 'rgba(2, 132, 199, 0.08)',

    border: 'rgba(2, 132, 199, 0.25)',

    activeBg: '#0284c7',

    activeText: '#ffffff'

  },

  FOREIGN_PO: {

    code: 'FOREIGN_PO',

    label: 'Foreign PO',

    color: '#0284c7',

    bg: 'rgba(2, 132, 199, 0.08)',

    border: 'rgba(2, 132, 199, 0.25)',

    activeBg: '#0284c7',

    activeText: '#ffffff'

  }

};



export const getDocTypeInfo = (rawCode) => {

  const code = (rawCode || '').trim().toUpperCase();

  if (DOC_TYPE_CONFIG[code]) {

    return DOC_TYPE_CONFIG[code];

  }

  return {

    code: code || '—',

    label: code || 'Other',

    color: '#475569',

    bg: 'rgba(71, 85, 105, 0.08)',

    border: 'rgba(71, 85, 105, 0.25)',

    activeBg: '#475569',

    activeText: '#ffffff'

  };

};



const isPoRowService = (po) => getDocTypeInfo(po.purchasingDocType).label === 'Services';



// Determine whether PO items have Inter-State (IGST) or Intra-State (CGST + SGST) taxes.

// Service POs are resolved from the HSN/SAC rate sheet server-side same as product POs

// (PortalPurchaseOrderServiceImpl.mapToResponse) -- no reason to hide the columns for them.

const getPoGstMode = (po) => {

  if (!po) return 'none';

  const items = po.items || [];

  const hasIgst = items.some(it => (it.igstPercent != null && it.igstPercent > 0) || (it.igstAmount != null && it.igstAmount > 0));

  const hasCgstSgst = items.some(it => (it.cgstPercent != null && it.cgstPercent > 0) || (it.sgstPercent != null && it.sgstPercent > 0) || (it.cgstAmount != null && it.cgstAmount > 0));

  if (hasIgst && !hasCgstSgst) return 'inter'; // Inter-state: Show IGST

  if (hasCgstSgst && !hasIgst) return 'intra'; // Intra-state: Show CGST + SGST

  // If neither or both are non-zero, check GSTINs state codes if available

  const vendorGstin = po.vendor?.gstin;

  // If we can determine from GSTIN prefix

  return hasIgst ? 'inter' : 'intra';

};



// tile (optional, vendor only): 'products' / 'services' / 'subcontracting' / 'scheduling'. Set

// when opened from that dashboard tile's "Purchase Orders" link — restricts the list server-side

// to POs of that business type (see PortalPurchaseOrderServiceImpl.getPOsForVendor). Undefined

// when opened from the sidebar's own link, which stays unfiltered.

const TILE_LABELS = {

  products: 'Products',

  services: 'Services',

  subcontracting: 'Subcontracting',

  scheduling: 'Scheduling agreement',

};



// allowDelete: only the true-admin entry point (AdminLauncher's Master Data > Purchase Orders)

// passes this -- the Employee Dashboard's own "Purchase Orders" tile (DashboardLayout.jsx's

// `case 'po'`) renders this same component without it, so employees never see the Delete

// button at all. The backend's AdminAuthChecker.isAdmin() would reject a plain EMPLOYEE role

// either way, but showing a button that just fails for most non-vendor roles is bad UX -- this

// keeps it hidden from anyone who can't actually use it.

const PurchaseOrder = ({ onBack, tile, allowDelete = false }) => {

  const [isVendorUser, setIsVendorUser] = useState(() => {

    try {

      const userStr = localStorage.getItem('user_data');

      if (userStr) {

        const user = JSON.parse(userStr);

        return String(user.role).toUpperCase() === 'VENDOR';

      }

    } catch (e) { }

    return false;

  });



  const [appliedVendorCode, setAppliedVendorCode] = useState('');



  const [vendorCodeInput, setVendorCodeInput] = useState('');



  const [search, setSearch] = useState('');

  const [statusFilter, setStatusFilter] = useState('RELEASED');

  const [selectedDocType, setSelectedDocType] = useState('All');

  const [selectedVendor, setSelectedVendor] = useState('');

  const [vendorSearch, setVendorSearch] = useState('');

  const [vendorDropdownOpen, setVendorDropdownOpen] = useState(false);

  const [allVendors, setAllVendors] = useState([]);

  const vendorDropdownRef = useRef(null);



  // Time / Date Range Filter (for both Employee and Vendor) -- shared with every other screen,

  // see ../common/DateRangeFilter.

  const dateFilter = useDateRangeFilter();



  // Rejection modal state

  const [rejectModalOpen, setRejectModalOpen] = useState(false);

  const [rejectPoTarget, setRejectPoTarget] = useState(null);

  const [rejectReason, setRejectReason] = useState('');

  const [rejectQuickReason, setRejectQuickReason] = useState('');

  const [rejectError, setRejectError] = useState('');

  const [rejectSubmitting, setRejectSubmitting] = useState(false);

  const [toastMessage, setToastMessage] = useState(null);



  // Admin "delete PO" modal state -- deleteImpact is the dependency preview fetched before the

  // admin ever sees a delete button they can actually click, so the warning is never stale.

  const [deletePoTarget, setDeletePoTarget] = useState(null);

  const [deleteImpact, setDeleteImpact] = useState(null);

  const [deleteImpactLoading, setDeleteImpactLoading] = useState(false);

  const [deleteImpactError, setDeleteImpactError] = useState('');

  const [deleteSubmitting, setDeleteSubmitting] = useState(false);



  // Focus ref for search

  const mainSearchRef = useRef(null);



  useEffect(() => {

    if (!rejectModalOpen) {

      const timer = setTimeout(() => {

        mainSearchRef.current?.focus();

      }, 100);

      return () => clearTimeout(timer);

    }

  }, [rejectModalOpen]);



  useEffect(() => {

    if (toastMessage) {

      const timer = setTimeout(() => setToastMessage(null), 4000);

      return () => clearTimeout(timer);

    }

  }, [toastMessage]);



  useEffect(() => {

    if (!isVendorUser) {

      const fetchVendors = async () => {

        try {

          const token = localStorage.getItem('auth_token');

          const res = await axios.get('/api/vendors/all', {

            headers: { 'Authorization': `Bearer ${token}` }

          });

          const raw = res.data?.data || res.data?.vendors || res.data;

          setAllVendors(Array.isArray(raw) ? raw : []);

        } catch (e) {

          setAllVendors([]);

        }

      };

      fetchVendors();

    }

  }, [isVendorUser]);



  useEffect(() => {

    const handleClickOutside = (e) => {

      if (vendorDropdownRef.current && !vendorDropdownRef.current.contains(e.target)) {

        setVendorDropdownOpen(false);

      }

    };

    document.addEventListener('mousedown', handleClickOutside);

    return () => document.removeEventListener('mousedown', handleClickOutside);

  }, []);

  const [expandedIdx, setExpandedIdx] = useState(null);

  const [data, setData] = useState(null);

  const [loading, setLoading] = useState(false);

  const [error, setError] = useState('');

  const [showKpis, setShowKpis] = useState(false);

  const [actionLoading, setActionLoading] = useState({ id: null, action: null });

  const [previewPo, setPreviewPo] = useState(null); // { url, title } | null

  const { selectedCompanyCode, currentUser } = useAuth();



  useEffect(() => {

    if (currentUser?.role) {

      setIsVendorUser(String(currentUser.role).toUpperCase() === 'VENDOR');

    }

  }, [currentUser]);



  useEffect(() => {

    fetchData();

  }, [appliedVendorCode, isVendorUser, selectedCompanyCode, tile]);





  const fetchData = async () => {

    setLoading(true);

    setError('');

    try {

      const token = localStorage.getItem('auth_token');



      let endpoint = isVendorUser ? '/api/vendor/purchase-orders' : '/api/purchase-orders';



      if (isVendorUser) {

        const params = new URLSearchParams();

        if (selectedCompanyCode) params.set('company_code', selectedCompanyCode);

        if (tile) params.set('tile', tile);

        if ([...params].length) endpoint += `?${params.toString()}`;

      }



      const response = await axios.get(endpoint, {

        headers: { 'Authorization': `Bearer ${token}` }

      });



      let rawOrders = [];

      if (Array.isArray(response.data)) {

        rawOrders = response.data;

      } else if (response.data && response.data.orders) {

        rawOrders = response.data.orders;

      }



      if (!isVendorUser && appliedVendorCode) {

        const searchUpper = appliedVendorCode.toUpperCase();

        rawOrders = rawOrders.filter(o =>

          (o.vendorCode && o.vendorCode.toUpperCase().includes(searchUpper)) ||

          (o.sapVendorCode && o.sapVendorCode.toUpperCase().includes(searchUpper)) ||

          (o.vendorName && o.vendorName.toUpperCase().includes(searchUpper))

        );

      }



      const totalPOs = rawOrders.length;

      const poIssued = rawOrders.filter(p => ['CREATED', 'ISSUED', 'OPEN', 'RELEASED', 'APPROVED'].includes((p.status || p.poStatus || '').toUpperCase())).length;

      const poDelivered = rawOrders.filter(p => ['DELIVERED', 'COMPLETED', 'CLOSED', 'GR DONE', 'FULLY_SHIPPED'].includes((p.status || p.poStatus || '').toUpperCase())).length;



      const finalData = {

        vendorInfo: {},

        summary: {

          totalPOs,

          poIssued,

          poDelivered,

          poInProcess: totalPOs - poDelivered

        },

        orders: rawOrders.map(o => {

          let s = o.poStatus || o.status;

          if (s === 'CREATED' || s === 'APPROVED') s = 'RELEASED';

          return {

            ...o,

            poStatus: s

          };

        })

      };



      setData(finalData);

      setExpandedIdx(null); // Reset expansion on new fetch

    } catch (err) {

      setError(err.response?.data?.detail || 'Failed to fetch Purchase Orders.');

      setData(null);

    } finally {

      setLoading(false);

    }

  };



  const handleApplyVendorCode = () => {

    if (vendorCodeInput.trim() !== '') {

      setAppliedVendorCode(vendorCodeInput.trim());

    }

  };



  const handleExpand = async (idx, poId) => {

    if (expandedIdx === idx) {

      setExpandedIdx(null);

      return;

    }

    setExpandedIdx(idx);



    // idx is this row's position within the FILTERED list (search/status filter applied below),

    // not within data.orders -- the two only coincidentally line up when nothing's filtered out.

    // With any filter active, data.orders[idx] silently targets a different PO than the one just

    // clicked, fetching and storing its details onto the wrong row while the one actually expanded

    // never gets its items/history set at all (what showed as "No items available" even though the

    // fetch for the clicked PO succeeded fine). Resolve the real row by poId instead.

    const realIdx = data.orders.findIndex(o => o.poId === poId);

    if (realIdx === -1) return;



    const token = localStorage.getItem('auth_token');

    const poNumber = data.orders[realIdx].poNumber;



    const needsItems = !data.orders[realIdx].items;

    const needsHistory = !data.orders[realIdx].asnHistory;



    if (needsItems || needsHistory) {

      try {

        const [itemsRes, historyRes] = await Promise.all([

          needsItems ? axios.get(isVendorUser ? `/api/vendor/purchase-orders/${poId}` : `/api/purchase-orders/${poId}`, { headers: { 'Authorization': `Bearer ${token}` } }) : Promise.resolve({ data: { items: data.orders[realIdx].items } }),

          needsHistory ? axios.get(isVendorUser ? `/api/vendor/purchase-orders/${poNumber}/asns` : `/api/purchase-orders/${poNumber}/asns`, { headers: { 'Authorization': `Bearer ${token}` } }) : Promise.resolve({ data: data.orders[realIdx].asnHistory })

        ]);



        const updatedOrders = [...data.orders];

        updatedOrders[realIdx] = {

          ...updatedOrders[realIdx],

          requestedDeliveryDate: itemsRes.data.requestedDeliveryDate,

          items: itemsRes.data.items || itemsRes.data,

          asnHistory: Array.isArray(historyRes.data)

            ? historyRes.data

            : (historyRes.data?.data?.asns || historyRes.data?.asns || [])

        };

        setData({ ...data, orders: updatedOrders });

      } catch (err) {

        console.error('Failed to fetch PO details/history:', err);

      }

    }

  };



  const handleOpenRejectModal = (po) => {

    setRejectPoTarget(po);

    setRejectReason('');

    setRejectQuickReason('');

    setRejectError('');

    setRejectModalOpen(true);

  };



  const handleSelectPreset = (preset) => {

    setRejectQuickReason(preset);

    setRejectReason(preset);

    setRejectError('');

  };



  const handleConfirmReject = async () => {

    const finalReason = rejectReason.trim() || rejectQuickReason.trim();

    if (!finalReason) {

      setRejectError('Please select or enter a reason for rejecting this Purchase Order.');

      return;

    }



    setRejectSubmitting(true);

    setRejectError('');

    try {

      const token = localStorage.getItem('auth_token');

      const url = isVendorUser

        ? `/api/vendor/purchase-orders/${rejectPoTarget.poId}/reject`

        : `/api/purchase-orders/${rejectPoTarget.poId}/reject`;



      await axios.post(url, { reason: finalReason }, {

        headers: { 'Authorization': `Bearer ${token}` }

      });



      // Update local state

      const updatedOrders = (data?.orders || []).map(o => {

        if (o.poId === rejectPoTarget.poId) {

          return { ...o, poStatus: 'REJECTED', status: 'REJECTED', remarks: finalReason };

        }

        return o;

      });

      setData({ ...data, orders: updatedOrders });

      setToastMessage({

        type: 'success',

        text: `Purchase Order #${rejectPoTarget.poNumber} was rejected successfully.`

      });

      setRejectModalOpen(false);

      setRejectPoTarget(null);

    } catch (err) {

      console.error('Failed to reject PO:', err);

      setRejectError(err.response?.data?.message || err.response?.data?.error || 'Failed to reject Purchase Order.');

    } finally {

      setRejectSubmitting(false);

    }

  };



  const handleAction = async (poId, action) => {

    if (action === 'reject') {

      const target = (data?.orders || []).find(o => o.poId === poId);

      if (target) {

        handleOpenRejectModal(target);

        return;

      }

    }

    setActionLoading({ id: poId, action });

    try {

      const token = localStorage.getItem('auth_token');

      const url = isVendorUser

        ? `/api/vendor/purchase-orders/${poId}/${action}`

        : `/api/purchase-orders/${poId}/${action}`;

      await axios.post(url, {}, {

        headers: { 'Authorization': `Bearer ${token}` }

      });

      // Update local state

      const updatedOrders = data.orders.map(o => {

        if (o.poId === poId) {

          return { ...o, poStatus: action === 'acknowledge' ? 'ACKNOWLEDGED' : 'REJECTED' };

        }

        return o;

      });

      setData({ ...data, orders: updatedOrders });

      if (action === 'acknowledge') {

        setToastMessage({

          type: 'success',

          text: `Purchase Order acknowledged successfully.`

        });

      }

    } catch (err) {

      console.error(`Failed to ${action} PO:`, err);

      alert(`Failed to ${action} Purchase Order`);

    } finally {

      setActionLoading({ id: null, action: null });

    }

  };



  const handleOpenDeleteModal = async (po) => {

    setDeletePoTarget(po);

    setDeleteImpact(null);

    setDeleteImpactError('');

    setDeleteImpactLoading(true);

    try {

      const token = localStorage.getItem('auth_token');

      const { data: impact } = await axios.get(`/api/purchase-orders/${po.poId}/delete-impact`, {

        headers: { 'Authorization': `Bearer ${token}` }

      });

      setDeleteImpact(impact);

    } catch (err) {

      console.error('Failed to load delete impact:', err);

      setDeleteImpactError(err.response?.data?.message || err.response?.data || 'Could not check what this PO affects. Try again.');

    } finally {

      setDeleteImpactLoading(false);

    }

  };



  const handleConfirmDelete = async () => {

    if (!deletePoTarget) return;

    setDeleteSubmitting(true);

    try {

      const token = localStorage.getItem('auth_token');

      await axios.delete(`/api/purchase-orders/${deletePoTarget.poId}`, {

        headers: { 'Authorization': `Bearer ${token}` }

      });

      setData(prev => ({ ...prev, orders: (prev?.orders || []).filter(o => o.poId !== deletePoTarget.poId) }));

      setToastMessage({ type: 'success', text: `Purchase Order #${deletePoTarget.poNumber} and everything under it was deleted.` });

      setDeletePoTarget(null);

      setDeleteImpact(null);

    } catch (err) {

      console.error('Failed to delete PO:', err);

      setDeleteImpactError(err.response?.data?.message || err.response?.data || 'Could not delete this Purchase Order. Try again.');

    } finally {

      setDeleteSubmitting(false);

    }

  };



  // SecureDocumentViewer does its own authenticated fetch given a URL (poDate is embedded in the

  // query string here since the viewer only takes a single fetchUrl, not a separate params object).

  const handleViewDocument = (po) => {

    const url = `/api/master-purchase-orders/${po.poNumber}/pdf-preview-stream?poDate=${encodeURIComponent(po.poDate || '')}`;

    setPreviewPo({ url, title: `PO ${po.poNumber}` });

  };



  const vendor = data?.vendorInfo || {};

  const summary = data?.summary || {};

  const rows = data?.orders || [];



  const vendorOptions = useMemo(() => {

    const map = new Map();

    const safeVendors = Array.isArray(allVendors) ? allVendors : [];

    safeVendors.forEach(v => {

      if (!v) return;

      const code = v.companyCode || v.vendorCode || v.code;

      const name = v.companyName || v.vendorName || v.name;

      if (code || name) {

        const key = (code || name).trim();

        if (!map.has(key)) {

          map.set(key, { code: code || '', name: name || '' });

        }

      }

    });

    const safeOrders = Array.isArray(data?.orders) ? data.orders : [];

    safeOrders.forEach(o => {

      if (!o) return;

      const code = o.vendorCode || o.sapVendorCode;

      const name = o.vendorName || o.sapVendorName;

      if (code || name) {

        const key = (code || name).trim();

        if (!map.has(key)) {

          map.set(key, { code: code || '', name: name || '' });

        } else if (name && !map.get(key).name) {

          map.get(key).name = name;

        }

      }

    });

    return Array.from(map.values()).sort((a, b) => (a.name || a.code).localeCompare(b.name || b.code));

  }, [allVendors, data?.orders]);



  const displaySummary = useMemo(() => {

    const relevant = rows.filter(r => dateFilter.isWithinRange(r.poDate));

    const totalPOs = relevant.length;

    const poIssued = relevant.filter(p => ['CREATED', 'ISSUED', 'OPEN', 'RELEASED', 'APPROVED'].includes((p.status || p.poStatus || '').toUpperCase())).length;

    const poDelivered = relevant.filter(p => ['DELIVERED', 'COMPLETED', 'CLOSED', 'GR DONE', 'FULLY_SHIPPED'].includes((p.status || p.poStatus || '').toUpperCase())).length;

    return {

      totalPOs,

      poIssued,

      poDelivered,

      poInProcess: totalPOs - poDelivered

    };

  }, [rows, dateFilter.isWithinRange]);



  const isForeignVendor = isVendorUser && (

    rows.some(r => r.isImport || (r.currency && r.currency !== 'INR' && r.currency !== 'false')) ||

    (() => {

      try {

        const u = JSON.parse(localStorage.getItem('user_data') || '{}');

        return u.vendorType === 'FOREIGN' || u.vendor_type === 'FOREIGN' || (u.email && (u.email.includes('kitty.bp403') || u.email.includes('tristar')));

      } catch (e) { return false; }

    })()

  );



  const availableDocTypes = useMemo(() => {

    if (isForeignVendor) {

      return ['All', 'FOREIGN_PO'];

    }

    const types = new Set(['ZFNB', 'ZFCP', 'ZFRM']);

    (rows || []).forEach(r => {

      const dt = (r.purchasingDocType || '').trim().toUpperCase();

      if (dt) types.add(dt);

    });

    const primary = ['ZFNB', 'ZFCP', 'ZFRM'];

    const others = Array.from(types).filter(t => !primary.includes(t) && t !== 'FOREIGN_PO').sort();

    const hasForeign = (rows || []).some(r => r.isImport || (r.currency && r.currency !== 'INR' && r.currency !== 'false'));

    if (!isVendorUser || hasForeign) {

      return ['All', ...primary, 'FOREIGN_PO', ...others];

    }

    return ['All', ...primary, ...others];

  }, [rows, isForeignVendor, isVendorUser]);



  const docTypeCounts = useMemo(() => {

    const counts = { ALL: 0, ZFNB: 0, ZFCP: 0, ZFRM: 0, FOREIGN_PO: 0 };

    const baseList = rows.filter(r => {

      const needle = search.toLowerCase();

      const matchSearch = search === ''

        || (r.poNumber || '').toLowerCase().includes(needle)

        || (r.vendorName || '').toLowerCase().includes(needle);

      const matchStatus = statusFilter === 'All' || r.poStatus === statusFilter;

      const matchVendor = !selectedVendor ||

        (r.vendorCode && r.vendorCode.toLowerCase() === selectedVendor.toLowerCase()) ||

        (r.sapVendorCode && r.sapVendorCode.toLowerCase() === selectedVendor.toLowerCase()) ||

        (r.vendorName && r.vendorName.toLowerCase() === selectedVendor.toLowerCase()) ||

        (r.vendorName && r.vendorName.toLowerCase().includes(selectedVendor.toLowerCase()));

      const matchDate = dateFilter.isWithinRange(r.poDate);

      return matchSearch && matchStatus && matchVendor && matchDate;

    });



    counts.ALL = baseList.length;

    baseList.forEach(r => {

      if (isForeignVendor || r.isImport || (r.currency && r.currency !== 'INR' && r.currency !== 'false')) {
        counts.FOREIGN_PO = (counts.FOREIGN_PO || 0) + 1;
      }

      const dt = (r.purchasingDocType || '').trim().toUpperCase();

      if (dt) {

        counts[dt] = (counts[dt] || 0) + 1;

      }

    });

    return counts;

  }, [rows, search, statusFilter, selectedVendor, dateFilter.isWithinRange]);



  const filtered = sortByDateDesc(rows.filter(r => {

    const needle = search.toLowerCase();

    const matchSearch = search === ''

      || (r.poNumber || '').toLowerCase().includes(needle)

      || (r.vendorName || '').toLowerCase().includes(needle);

    const matchStatus = statusFilter === 'All' || r.poStatus === statusFilter;

    const matchVendor = !selectedVendor ||

      (r.vendorCode && r.vendorCode.toLowerCase() === selectedVendor.toLowerCase()) ||

      (r.sapVendorCode && r.sapVendorCode.toLowerCase() === selectedVendor.toLowerCase()) ||

      (r.vendorName && r.vendorName.toLowerCase() === selectedVendor.toLowerCase()) ||

      (r.vendorName && r.vendorName.toLowerCase().includes(selectedVendor.toLowerCase()));

    const matchDate = dateFilter.isWithinRange(r.poDate);



    let matchDocType = false;

    if (selectedDocType === 'All') {

      matchDocType = true;

    } else if (selectedDocType.toUpperCase() === 'FOREIGN_PO') {
      matchDocType = isForeignVendor ? true : Boolean(r.isImport || (r.currency && r.currency !== 'INR' && r.currency !== 'false'));

    } else {

      const dt = (r.purchasingDocType || '').trim().toUpperCase();

      matchDocType = dt === selectedDocType.toUpperCase();

    }

    return matchSearch && matchStatus && matchVendor && matchDocType && matchDate;

  }), 'poDate');



  const exportCSV = () => {

    const headers = ['PO Number', 'PO Date', 'Doc Type', 'Grand Total', 'PO Status', ...(!isVendorUser ? ['Vendor Name'] : []), 'Material Number', 'Quantity', 'Unit Price', 'Total Value', 'Delivery Date'];

    const csvRows = [];

    filtered.forEach(po => {

      const vCol = !isVendorUser ? [`"${(po.vendorName || po.sapVendorName || po.vendorCode || '').replace(/"/g, '""')}"`] : [];

      const dtInfo = getDocTypeInfo(po.purchasingDocType);

      const docTypeLabel = `"${dtInfo.label} (${dtInfo.code})"`;

      if (po.items && po.items.length > 0) {

        po.items.forEach(item => {

          csvRows.push([

            po.poNumber, po.poDate, docTypeLabel, po.grandTotal, po.poStatus,

            ...vCol,

            item.materialNumber, item.quantity, item.unitPrice, item.totalValue, item.confirmedDeliveryDate

          ].join(','));

        });

      } else {

        csvRows.push([po.poNumber, po.poDate, docTypeLabel, po.grandTotal, po.poStatus, ...vCol, '', '', '', '', ''].join(','));

      }

    });

    const blob = new Blob([[headers.join(','), ...csvRows].join('\n')], { type: 'text/csv' });

    const a = document.createElement('a');

    a.href = URL.createObjectURL(blob);

    a.download = `purchase_orders_${new Date().toISOString().split('T')[0]}.csv`;

    a.click();

  };



  return (

    <div className="screen fade-in-slide">

      <PageHeader

        onBack={onBack}

        title="Purchase Orders"

        subtitle={(

          <div className="d-flex align-items-center gap-2 flex-wrap text-muted small mt-1">

            {isVendorUser && tile ? <span>Showing {TILE_LABELS[tile] || tile} orders only</span> : <span>Showing Purchase Orders</span>}

            {dateFilter.rangeSubtext && <span>•</span>}

            {dateFilter.rangeSubtext && (

              <span className="fw-semibold text-primary d-inline-flex align-items-center">

                <i className="fas fa-calendar-day me-1"></i>{dateFilter.rangeSubtext}

              </span>

            )}

          </div>

        )}

        actions={(

          <>

            {/* <div>

            <label className="form-label text-muted fw-semibold mb-1" style={{ fontSize: '12px' }}>Vendor Code</label>

            <input

              type="text"

              value={vendorCodeInput}

              onChange={e => setVendorCodeInput(e.target.value)}

              onBlur={handleApplyVendorCode}

              onKeyDown={e => e.key === 'Enter' && handleApplyVendorCode()}

              className="form-control form-control-sm border-light-subtle bg-white shadow-sm"

              style={{ borderRadius: '6px' }}

            />

          </div> */}



            {/* <button onClick={exportCSV} className="btn btn-sm btn-dark shadow-sm px-4 fw-bold" style={{ backgroundColor: '#293383', borderRadius: '6px', height: '31px' }}>

            Export CSV

          </button> */}



            {!isVendorUser && (

              <div className="d-flex align-items-center">

                <input

                  type="file"

                  id="poUploadInput"

                  accept=".xlsx, .xls"

                  style={{ display: 'none' }}

                  onChange={async (e) => {

                    const file = e.target.files[0];

                    if (!file) return;

                    const formData = new FormData();

                    formData.append('file', file);

                    setLoading(true);

                    try {

                      const token = localStorage.getItem('auth_token');

                      await axios.post('/api/master-purchase-orders/upload', formData, {

                        headers: {

                          'Authorization': `Bearer ${token}`,

                          'Content-Type': 'multipart/form-data'

                        }

                      });

                      alert('PO Excel Uploaded Successfully!');

                      fetchData(); // Refresh the list

                    } catch (err) {

                      console.error(err);

                      alert('Upload failed: ' + (err.response?.data?.error || err.message));

                    } finally {

                      setLoading(false);

                      e.target.value = null;

                    }

                  }}

                />

                {/* <button

                  onClick={() => document.getElementById('poUploadInput').click()}

                  className="btn btn-sm btn-primary shadow-sm px-3 fw-bold me-2"

                  style={{ borderRadius: '6px', height: '31px' }}

                >

                  <i className="fas fa-upload me-2"></i> Upload SAP PO

                </button> */}

                {/* <button

                  onClick={async () => {

                    const uid = window.prompt("Enter FolderIt File UID:");

                    if (!uid) return;

                    setLoading(true);

                    try {

                      const token = localStorage.getItem('auth_token');

                      await axios.post(`/api/master-purchase-orders/sync-folderit?uid=${uid}`, null, {

                        headers: { 'Authorization': `Bearer ${token}` }

                      });

                      alert('PO Synced from FolderIt Successfully!');

                      fetchData();

                    } catch (err) {

                      console.error(err);

                      alert('Sync failed: ' + (err.response?.data?.error || err.message));

                    } finally {

                      setLoading(false);

                    }

                  }}

                  className="btn btn-sm shadow-sm px-3 fw-bold me-2 text-white"

                  style={{ borderRadius: '6px', height: '31px', backgroundColor: '#0ea5e9', border: 'none' }}

                >

                  <i className="fas fa-sync-alt me-2"></i> Sync FolderIt

                </button> */}

              </div>

            )}

          </>

        )}

      />



      {toastMessage && (

        <div

          className={`alert ${toastMessage.type === 'success' ? 'alert-success' : 'alert-danger'} shadow-sm border-0 mb-3 py-2 px-3 d-flex align-items-center justify-content-between fade show`}

          style={{ borderRadius: '8px' }}

        >

          <div className="d-flex align-items-center small fw-semibold">

            <i className={`fas ${toastMessage.type === 'success' ? 'fa-check-circle text-success' : 'fa-exclamation-circle text-danger'} me-2 fs-6`}></i>

            <span>{toastMessage.text}</span>

          </div>

          <button type="button" className="btn-close" style={{ fontSize: '10px' }} onClick={() => setToastMessage(null)}></button>

        </div>

      )}



      {error && (

        <div className="alert alert-danger shadow-sm border-0 mb-4 py-2 px-3 d-flex align-items-center" style={{ borderRadius: '8px' }}>

          <i className="fas fa-exclamation-circle me-2"></i>

          <span className="small fw-medium">{error}</span>

        </div>

      )}



      {/* Vendor Info Block */}



      {/*

      <div className="card border-0 shadow-sm mb-4" style={{ borderRadius: '12px' }}>

        <div className="card-body p-4">

          <div className="row">

            <div className="col-md-4">

              <p className="text-muted text-uppercase fw-bold mb-1" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>SAP Vendor Code</p>

              <p className="fw-bold text-dark mb-0 fs-5">{vendor.sapVendorCode || '-'}</p>

            </div>

            <div className="col-md-4 mt-3 mt-md-0">

              <p className="text-muted text-uppercase fw-bold mb-1" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>SAP Vendor Name</p>

              <p className="fw-bold text-dark mb-0 fs-5">{vendor.sapVendorName || '-'}</p>

            </div>

            <div className="col-md-4 mt-3 mt-md-0">

              <p className="text-muted text-uppercase fw-bold mb-1" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>Company Code</p>

              <p className="fw-bold text-dark mb-0 fs-5">{vendor.companyCode || '-'}</p>

            </div>

          </div>

        </div>

      </div>

      */}



      {/* Filter and Search */}

      <div className="d-flex flex-column flex-md-row gap-3 mb-4 align-items-center">

        <div className="flex-grow-1 position-relative text-start w-100" style={{ minWidth: '220px' }}>

          {/* <span className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted">

            <i className="fas fa-search"></i>

          </span> */}

          <input

            ref={mainSearchRef}

            type="text"

            placeholder={isVendorUser ? 'Filter by PO Number...' : 'Filter by PO Number or Vendor Name...'}

            value={search}

            onChange={e => setSearch(e.target.value)}

            className="form-control border-light-subtle bg-white shadow-sm ps-3 text-start"

            style={{ borderRadius: '8px', padding: '10px 16px', height: '42px' }}

          />

        </div>



        {!isVendorUser && (

          <div className="position-relative" style={{ minWidth: '250px' }} ref={vendorDropdownRef}>

            <div

              tabIndex={0}

              role="button"

              aria-label="Filter by vendor"

              aria-expanded={vendorDropdownOpen}

              className="form-select border-light-subtle shadow-sm d-flex justify-content-between align-items-center bg-white"

              style={{ borderRadius: '8px', padding: '10px 16px', cursor: 'pointer', height: '42px' }}

              onClick={() => {

                setVendorDropdownOpen(!vendorDropdownOpen);

                setVendorSearch('');

              }}

              onKeyDown={(e) => {

                if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {

                  e.preventDefault();

                  setVendorDropdownOpen(!vendorDropdownOpen);

                  setVendorSearch('');

                }

              }}

            >

              <span className="text-truncate" style={{ maxWidth: '210px', fontSize: '13px' }}>

                {selectedVendor ? (

                  (() => {

                    const found = vendorOptions.find(v => v.code === selectedVendor || v.name === selectedVendor);

                    return found ? `${found.code ? found.code + ' - ' : ''}${found.name || found.code}` : selectedVendor;

                  })()

                ) : (

                  <span className="text-muted">All Vendors</span>

                )}

              </span>

              {selectedVendor && (

                <i

                  className="fas fa-times-circle text-muted ms-2"

                  style={{ cursor: 'pointer', fontSize: '12px' }}

                  onClick={(e) => {

                    e.stopPropagation();

                    setSelectedVendor('');

                  }}

                  title="Clear Vendor Filter"

                ></i>

              )}

            </div>



            {vendorDropdownOpen && (

              <div

                className="position-absolute bg-white shadow-lg border rounded-3 p-2"

                style={{

                  top: '100%',

                  left: 0,

                  right: 0,

                  zIndex: 1050,

                  marginTop: '4px',

                  minWidth: '280px',

                  maxHeight: '320px',

                  display: 'flex',

                  flexDirection: 'column'

                }}

              >

                <div className="input-group input-group-sm mb-2">

                  <span className="input-group-text bg-light border-end-0">

                    <i className="fas fa-search text-muted" style={{ fontSize: '11px' }}></i>

                  </span>

                  <input

                    type="text"

                    className="form-control border-start-0"

                    placeholder="Search vendor code or name..."

                    value={vendorSearch}

                    onChange={(e) => setVendorSearch(e.target.value)}

                    autoFocus

                    style={{ fontSize: '12px' }}

                  />

                </div>

                <div style={{ overflowY: 'auto', maxHeight: '240px' }}>

                  <div

                    className={`dropdown-item py-2 px-2 rounded ${!selectedVendor ? 'bg-primary-subtle text-primary fw-bold' : ''}`}

                    style={{ fontSize: '12px', cursor: 'pointer' }}

                    onClick={() => {

                      setSelectedVendor('');

                      setVendorDropdownOpen(false);

                    }}

                  >

                    All Vendors

                  </div>

                  {vendorOptions

                    .filter(v => {

                      const q = vendorSearch.toLowerCase();

                      return !q || (v.code && v.code.toLowerCase().includes(q)) || (v.name && v.name.toLowerCase().includes(q));

                    })

                    .map((v, i) => {

                      const isSel = selectedVendor === (v.code || v.name);

                      return (

                        <div

                          key={i}

                          className={`dropdown-item py-2 px-2 rounded ${isSel ? 'bg-primary-subtle text-primary fw-bold' : ''}`}

                          style={{ fontSize: '12px', cursor: 'pointer' }}

                          onClick={() => {

                            setSelectedVendor(v.code || v.name);

                            setVendorDropdownOpen(false);

                          }}

                        >

                          {v.code && <span className="font-monospace fw-semibold me-1">{v.code}</span>}

                          {v.name && <span className="text-secondary">{v.code ? `- ${v.name}` : v.name}</span>}

                        </div>

                      );

                    })}

                  {vendorOptions.filter(v => {

                    const q = vendorSearch.toLowerCase();

                    return !q || (v.code && v.code.toLowerCase().includes(q)) || (v.name && v.name.toLowerCase().includes(q));

                  }).length === 0 && (

                      <div className="text-center py-2 text-muted" style={{ fontSize: '11px' }}>No vendors found</div>

                    )}

                </div>

              </div>

            )}

          </div>

        )}



        {/* Time / Date Range Filter (for both Employee and Vendor) -- shared component, see ../common/DateRangeFilter */}

        <DateRangeFilterControl {...dateFilter} />



        <select

          value={statusFilter}

          onChange={e => setStatusFilter(e.target.value)}

          className="form-select border-light-subtle shadow-sm"

          style={{ width: '200px', borderRadius: '8px', padding: '10px 16px', height: '42px' }}

        >

          <option value="All">All Statuses</option>

          <option value="RELEASED">Released</option>

          <option value="ACKNOWLEDGED">Acknowledged</option>

          <option value="REJECTED">Rejected</option>

          <option value="PARTIAL_DISPATCH">Partial Dispatch</option>

          <option value="FULLY_SHIPPED">Fully Shipped</option>

        </select>

        <button

          className="btn btn-light text-secondary border shadow-sm d-flex align-items-center justify-content-center"

          style={{ borderRadius: '8px', padding: '10px 16px', minWidth: '48px', height: '42px', backgroundColor: showKpis ? '#f8f9fa' : '#ffffff' }}

          onClick={() => setShowKpis(!showKpis)}

          title={showKpis ? 'Hide Stats' : 'Show Stats'}

        >

          <i className={`fas fa-chart-bar fs-15 ${showKpis ? 'text-primary' : ''}`}></i>

        </button>

      </div>



      {/* DocType Capsule Filters (Capsule Way) -- doesn't make sense on a tile already scoped to

          one doc type server-side (e.g. Services, Scheduling, Subcontracting), so hidden there

          same as the Doc Type column. */}

      <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3 px-1">

        <div className="d-flex align-items-center flex-wrap gap-2">

          {!['services', 'scheduling', 'subcontracting'].includes(tile) && (

          <>

          <span className="text-muted fw-bold small me-1 d-flex align-items-center" style={{ fontSize: '12px', letterSpacing: '0.4px' }}>

            <i className="fas fa-layer-group text-primary me-2"></i>DOC TYPE:

          </span>

          {availableDocTypes.map(dt => {

            const isSelected = selectedDocType.toUpperCase() === dt.toUpperCase();

            const count = dt === 'All' ? (docTypeCounts.ALL || 0) : (docTypeCounts[dt.toUpperCase()] || 0);

            const info = dt === 'All' ? null : getDocTypeInfo(dt);

            return (

              <button

                key={dt}

                type="button"

                onClick={() => setSelectedDocType(dt)}

                className={`btn btn-sm rounded-pill d-inline-flex align-items-center gap-2 px-3 py-1 fw-bold transition-all ${

                  isSelected

                    ? 'shadow-sm text-white'

                    : 'bg-white text-secondary'

                }`}

                style={{

                  fontSize: '12px',

                  backgroundColor: isSelected ? (info ? info.activeBg : '#293383') : '#ffffff',

                  borderColor: isSelected ? (info ? info.activeBg : '#293383') : (info ? info.border : '#e2e8f0'),

                  borderWidth: '1px',

                  borderStyle: 'solid',

                  color: isSelected ? '#ffffff' : (info ? info.color : '#475569'),

                  transition: 'all 0.18s ease-in-out',

                  cursor: 'pointer',

                  transform: isSelected ? 'scale(1.02)' : 'scale(1)'

                }}

              >

                {dt === 'All' ? (

                  <span>All</span>

                ) : dt === 'FOREIGN_PO' ? (

                  <span><i className="fas fa-globe me-1"></i>Foreign PO</span>

                ) : (

                  <span>

                    {info.label} <span style={{ opacity: isSelected ? 0.85 : 0.65, fontSize: '11px', fontFamily: 'monospace' }}>({info.code})</span>

                  </span>

                )}

                <span

                  className="badge rounded-pill"

                  style={{

                    fontSize: '10px',

                    padding: '2px 7px',

                    backgroundColor: isSelected ? 'rgba(255, 255, 255, 0.25)' : (info ? info.bg : '#f1f5f9'),

                    color: isSelected ? '#ffffff' : (info ? info.color : '#64748b')

                  }}

                >

                  {count}

                </span>

              </button>

            );

          })}

          </>

          )}

        </div>



        <div className="d-flex align-items-center gap-2 flex-wrap">

          {dateFilter.rangeSubtext && (

            <span className="badge rounded-pill bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25 px-3 py-1 font-monospace" style={{ fontSize: '11px' }}>

              <i className="fas fa-calendar-day me-1"></i>{dateFilter.rangeSubtext}

            </span>

          )}

          {!['services', 'scheduling', 'subcontracting'].includes(tile) && selectedDocType !== 'All' && (

            <div className="small text-muted d-flex align-items-center">

              <span>Showing <strong>{selectedDocType === 'FOREIGN_PO' ? 'Foreign PO' : getDocTypeInfo(selectedDocType).label}</strong> orders only</span>

              <button

                className="btn btn-link btn-sm text-decoration-none p-0 ms-2 text-primary fw-semibold"

                style={{ fontSize: '11px' }}

                onClick={() => setSelectedDocType('All')}

              >

                <i className="fas fa-times-circle me-1"></i>Show All

              </button>

            </div>

          )}

        </div>

      </div>



      {/* KPIs */}

      <div className="row g-3 mb-4" style={{ display: showKpis ? 'flex' : 'none' }}>

        <div className="col-md-3 col-6">

          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>

            <div className="card-body p-4 text-center">

              <h2 className="fw-bold text-dark mb-1">{displaySummary.totalPOs || 0}</h2>

              <p className="text-muted small fw-medium mb-0">Total POs</p>

            </div>

          </div>

        </div>

        <div className="col-md-3 col-6">

          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>

            <div className="card-body p-4 text-center">

              <h2 className="fw-bold text-primary mb-1">{displaySummary.poIssued || 0}</h2>

              <p className="text-muted small fw-medium mb-0">PO Issued</p>

            </div>

          </div>

        </div>

        <div className="col-md-3 col-6">

          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>

            <div className="card-body p-4 text-center">

              <h2 className="fw-bold text-success mb-1">{displaySummary.poDelivered || 0}</h2>

              <p className="text-muted small fw-medium mb-0">PO Delivered</p>

            </div>

          </div>

        </div>

        <div className="col-md-3 col-6">

          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>

            <div className="card-body p-4 text-center">

              <h2 className="fw-bold text-warning mb-1">{displaySummary.poInProcess || 0}</h2>

              <p className="text-muted small fw-medium mb-0">PO In Process</p>

            </div>

          </div>

        </div>

      </div>



      {/* Table */}

      <div className="card border-0 shadow-sm" style={{ borderRadius: '12px', overflow: 'hidden' }}>

        <div className="card-body p-0">

          <div className="table-responsive">

            <table className="table table-hover align-middle mb-0 text-start">

              <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>

                <tr>

                  <th style={{ width: '40px' }}></th>

                  <th className="py-3">PO Number</th>

                  <th>PO Date</th>

                  <th className="text-end">Grand Total</th>

                  <th className="text-center pe-4">PO Status</th>

                  {!isVendorUser && <th className="py-3">Vendor Name</th>}

                  <th className="text-center">Action</th>

                </tr>

              </thead>

              <tbody>

                {loading ? (

                  <tr>

                    <td colSpan={isVendorUser ? 6 : 7} className="text-center py-5">

                      <div className="spinner-border text-success" role="status"></div>

                      <p className="mt-2 text-muted">Loading Purchase Orders...</p>

                    </td>

                  </tr>

                ) : filtered.length === 0 ? (

                  <tr>

                    <td colSpan={isVendorUser ? 6 : 7} className="text-center py-5 text-muted">

                      {error ? "Could not load data." : "No purchase orders found."}

                    </td>

                  </tr>

                ) : (

                  filtered.map((r, idx) => (

                    <React.Fragment key={idx}>

                      <tr className="align-middle">

                        <td className="ps-3 text-center">

                          <button

                            className="btn btn-sm btn-link text-secondary p-0"

                            onClick={() => handleExpand(idx, r.poId)}

                          >

                            <i className={`fas fa-chevron-${expandedIdx === idx ? 'up' : 'down'}`}></i>

                          </button>

                        </td>

                        <td className="fw-bold text-primary font-monospace" style={{ fontSize: '13px' }}>

                          {r.poNumber}

                          {(r.isImport || (r.currency && r.currency !== 'INR' && r.currency !== 'false')) && (

                            <span className="badge rounded-pill bg-info-subtle text-info border border-info-subtle ms-2 px-2 py-0.5" style={{ fontSize: '10px' }}>

                              <i className="fas fa-globe me-1"></i>Foreign PO

                            </span>

                          )}

                        </td>

                        <td>{formatDate(r.poDate)}</td>

                        <td className="text-end fw-semibold text-dark">{formatCurrency(r.grandTotal, r.currency)}</td>

                        <td className="text-center pe-4">

                          <span className={`badge rounded-pill px-3 py-2 text-uppercase fw-bold ${getStatusBadge(r.poStatus)}`} style={{ fontSize: '10px' }}>

                            {r.poStatus}

                          </span>

                          {r.poStatus === 'REJECTED' && r.remarks && (

                            <div

                              className="mt-1 small text-danger text-truncate d-flex align-items-center justify-content-center mx-auto"

                              style={{ maxWidth: '160px', fontSize: '10px' }}

                              title={`Rejection Reason: ${r.remarks}`}

                            >

                              <i className="fas fa-comment-dots me-1 flex-shrink-0"></i>

                              <span className="text-truncate">{r.remarks}</span>

                            </div>

                          )}

                        </td>

                        {!isVendorUser && (

                          <td className="fw-medium text-dark" style={{ maxWidth: '220px' }}>

                            <div className="text-truncate fw-semibold" title={r.vendorName || r.sapVendorName || r.vendorCode || '—'}>

                              {r.vendorName || r.sapVendorName || r.vendorCode || '—'}

                            </div>

                            {r.vendorCode && (r.vendorName || r.sapVendorName) && (

                              <div className="font-monospace text-muted small" style={{ fontSize: '10px' }}>

                                {r.vendorCode}

                              </div>

                            )}

                          </td>

                        )}

                        <td className="text-center">

                          <div className="d-flex flex-column align-items-center gap-2">

                            {isVendorUser && r.poStatus === 'RELEASED' && (

                              <div className="d-flex flex-column align-items-center gap-1">

                                <div className="d-flex justify-content-center gap-2">

                                  {!r.hsnMissing && (

                                    <button

                                      className="btn btn-sm btn-outline-success rounded-pill fw-bold d-flex align-items-center"

                                      style={{ fontSize: '11px', padding: '4px 12px' }}

                                      onClick={() => handleAction(r.poId, 'acknowledge')}

                                      disabled={actionLoading.id === r.poId}

                                    >

                                      {actionLoading.id === r.poId && actionLoading.action === 'acknowledge' && (

                                        <span className="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>

                                      )}

                                      Acknowledge

                                    </button>

                                  )}

                                  <button

                                    className="btn btn-sm btn-outline-danger rounded-pill fw-bold d-flex align-items-center"

                                    style={{ fontSize: '11px', padding: '4px 12px' }}

                                    onClick={() => handleOpenRejectModal(r)}

                                    disabled={actionLoading.id === r.poId}

                                  >

                                    Reject

                                  </button>

                                </div>

                                {r.hsnMissing && (

                                  <span className="badge bg-warning bg-opacity-10 text-warning border border-warning border-opacity-25" style={{ fontSize: '9.5px' }}>

                                    <i className="fas fa-exclamation-triangle me-1"></i>HSN missing

                                  </span>

                                )}

                              </div>

                            )}

                            {r.poStatus === 'REJECTED' && (

                              <span className="badge bg-danger bg-opacity-10 text-danger border border-danger border-opacity-25 rounded-pill px-3 py-1" style={{ fontSize: '10.5px' }}>

                                <i className="fas fa-ban me-1"></i>Rejected

                              </span>

                            )}

                            <button

                              className="btn btn-sm btn-outline-primary rounded-pill fw-bold d-flex align-items-center justify-content-center"

                              style={{ fontSize: '11px', padding: '4px 12px' }}

                              onClick={() => handleViewDocument(r)}

                            >

                              <i className="fas fa-file-pdf me-1"></i> View Document

                            </button>

                            {!isVendorUser && allowDelete && (

                              <button

                                className="btn btn-sm btn-outline-danger rounded-pill fw-bold d-flex align-items-center justify-content-center"

                                style={{ fontSize: '11px', padding: '4px 12px' }}

                                onClick={() => handleOpenDeleteModal(r)}

                              >

                                <i className="fas fa-trash-alt me-1"></i> Delete

                              </button>

                            )}

                          </div>

                        </td>

                      </tr>

                      {expandedIdx === idx && (

                        <tr>

                          <td colSpan={isVendorUser ? 6 : 7} className="p-3 bg-light border-bottom">

                            <div className="card border-0 shadow-sm rounded-3">

                              <div className="card-body p-3">

                                <h6 className="text-uppercase fw-bold text-dark mb-2" style={{ fontSize: '11px', letterSpacing: '0.5px' }}>

                                  <i className="fas fa-boxes me-2 text-primary"></i>Item Details

                                </h6>

                                <div style={{ width: '100%', overflowX: 'hidden' }}>

                                  <table className="table table-sm table-bordered align-middle mb-0 w-100" style={{ fontSize: '11px', tableLayout: 'fixed' }}>

                                    <thead className="table-light text-muted text-uppercase text-nowrap" style={{ fontSize: '10px' }}>

                                      <tr>

                                        <th style={{ width: getPoGstMode(r) === 'intra' ? '10%' : (getPoGstMode(r) === 'inter' ? '11%' : '13%') }} className="ps-2 py-2">{isPoRowService(r) ? 'Service No.' : 'Material No.'}</th>

                                        <th style={{ width: getPoGstMode(r) === 'intra' ? '11%' : (getPoGstMode(r) === 'inter' ? '13%' : '15%') }} className="py-2">Description</th>

                                        <th style={{ width: '6%' }} className="text-end py-2">Quantity</th>

                                        <th style={{ width: '8%' }} className="pe-2 py-2 text-center">Delivery Date</th>

                                        <th style={{ width: '5%' }} className="text-center py-2">HSN</th>

                                        {getPoGstMode(r) === 'intra' && (

                                          <>

                                            <th style={{ width: '4%' }} className="text-end py-2" title="Central GST">CGST</th>

                                            <th style={{ width: '4%' }} className="text-end py-2" title="State GST">SGST</th>

                                          </>

                                        )}

                                        {getPoGstMode(r) === 'inter' && (

                                          <th style={{ width: '5%' }} className="text-end py-2" title="Integrated GST">GST</th>

                                        )}

                                        {isPoRowService(r) && (

                                          <th style={{ width: '8%' }} className="text-end py-2" title="Tax Deducted at Source">TDS</th>

                                        )}

                                        <th style={{ width: '10%' }} className="text-end py-2" title="Line Item Total (Before Tax)">{isPoRowService(r) ? 'Service Price' : 'Line Total'}</th>

                                        <th style={{ width: '10%' }} className="text-end py-2 text-primary" title="Line Item Total + GST (CGST/SGST/IGST, or the PO's own tax amount if no HSN-resolved breakdown exists)">Total with GSTs</th>

                                      </tr>

                                    </thead>

                                    <tbody className="text-nowrap">

                                      {r.items && r.items.length > 0 ? (

                                        r.items.map((item, i) => {

                                          const lineTotal = Number(item.totalValue != null ? item.totalValue : ((item.quantity || 0) * (item.unitPrice || 0))) || 0;

                                          const hsnGstAmount = (Number(item.cgstAmount) || 0) + (Number(item.sgstAmount) || 0) + (Number(item.igstAmount) || 0);

                                          const gstAmount = hsnGstAmount > 0 ? hsnGstAmount : (Number(item.taxAmount) || 0);

                                          const totalWithTax = Math.round(lineTotal + gstAmount);

                                          return (

                                            <tr key={i}>

                                              <td className="ps-2 fw-semibold text-primary font-monospace text-truncate" title={item.materialNumber}>{item.materialNumber ? item.materialNumber.replace(/^0+(?=\d)/, '') : item.materialNumber}</td>

                                              <td className="text-truncate" title={item.materialDescription}>{item.materialDescription}</td>

                                              <td className="text-end fw-medium">{item.quantity} {item.uom}</td>

                                              <td className="pe-2 text-center">{formatDate(item.confirmedDeliveryDate || r.requestedDeliveryDate)}</td>

                                              <td className="text-center">{item.hsnCode || '-'}</td>

                                              {getPoGstMode(r) === 'intra' && (

                                                <>

                                                  <td className="text-end" title={item.cgstAmount ? `Amount: ₹${item.cgstAmount}` : ''}>

                                                    {item.cgstPercent != null ? `${item.cgstPercent}%` : '-'}

                                                  </td>

                                                  <td className="text-end" title={item.sgstAmount ? `Amount: ₹${item.sgstAmount}` : ''}>

                                                    {item.sgstPercent != null ? `${item.sgstPercent}%` : '-'}

                                                  </td>

                                                </>

                                              )}

                                              {getPoGstMode(r) === 'inter' && (

                                                <td className="text-end" title={item.igstAmount ? `Amount: ₹${item.igstAmount}` : ''}>

                                                  {item.igstPercent != null ? `${item.igstPercent}%` : '-'}

                                                </td>

                                              )}

                                              {isPoRowService(r) && (

                                                <td className="text-end">

                                                  {item.tdsPct != null ? `${item.tdsSection ? item.tdsSection + ' @ ' : ''}${item.tdsPct}%` : '-'}

                                                </td>

                                              )}

                                              <td className="text-end fw-semibold">{formatCurrency(lineTotal, r.currency)}</td>

                                              <td className="text-end fw-bold text-primary">{formatCurrency(totalWithTax, r.currency)}</td>

                                            </tr>

                                          );

                                        })

                                      ) : (

                                        <tr><td colSpan={16} className="text-center py-3 text-muted">No items available</td></tr>

                                      )}

                                    </tbody>

                                  </table>

                                </div>

                                {r.asnHistory && r.asnHistory.length > 0 && (

                                  <div className="mt-4">

                                    <h6 className="text-uppercase fw-bold text-dark mb-3" style={{ fontSize: '12px', letterSpacing: '0.5px' }}>

                                      <i className="fas fa-history me-2 text-primary"></i>ASN History (Partial Shipments)

                                    </h6>

                                    <div className="table-responsive">

                                      <table className="table table-sm table-bordered mb-0" style={{ fontSize: '12px' }}>

                                        <thead className="table-light text-muted text-uppercase">

                                          <tr>

                                            <th className="ps-3 py-2">ASN Number</th>

                                            <th className="py-2">Despatch Date</th>

                                            <th className="py-2">Status</th>

                                            <th className="py-2">E-Way Bill</th>

                                            <th className="py-2 pe-3">Invoice No.</th>

                                          </tr>

                                        </thead>

                                        <tbody>

                                          {r.asnHistory.map((asn, i) => (

                                            <tr key={i}>

                                              <td className="ps-3 fw-semibold text-success font-monospace">

                                                {formatAsnNumber(asn.asnNumber || asn.display_number || asn.asn_number || asn.asnId || asn.id, asn.dispatchDate || asn.despatch_date)}

                                              </td>

                                              <td>{asn.dispatchDate || asn.despatch_date || '—'}</td>

                                              <td>

                                                <span className={`badge bg-soft-${asn.status_badge || (asn.status === 'DELIVERED' || asn.status === 'RECEIVED' ? 'success' : 'info')} text-${asn.status_badge || (asn.status === 'DELIVERED' || asn.status === 'RECEIVED' ? 'success' : 'info')}`}>{asn.status}</span>

                                                {asn.isPartial && <span className="ms-2 badge bg-warning text-dark">Partial</span>}

                                              </td>

                                              <td>{asn.ewayBill || asn.eway_bill || '—'}</td>

                                              <td className="pe-3">{asn.invoiceNumber || asn.invoice_number || '—'}</td>

                                            </tr>

                                          ))}

                                        </tbody>

                                      </table>

                                    </div>

                                  </div>

                                )}

                              </div>

                            </div>

                          </td>

                        </tr>

                      )}

                    </React.Fragment>

                  ))

                )}

              </tbody>

            </table>

          </div>

        </div>

      </div>

      <p className="text-muted text-end mt-3 mb-5" style={{ fontSize: '12px' }}>

        Showing {filtered.length} of {rows.length} records

      </p>



      <SecureDocumentViewer

        show={!!previewPo}

        fetchUrl={previewPo?.url}

        title={previewPo?.title}

        onClose={() => setPreviewPo(null)}

      />



      {/* Rejection Confirmation Modal with Reason */}

      {rejectModalOpen && rejectPoTarget && (

        <>

          <div className="modal-backdrop fade show" style={{ zIndex: 1050 }}></div>

          <div

            className="modal fade show d-block"

            tabIndex="-1"

            role="dialog"

            style={{ backgroundColor: 'rgba(15, 23, 42, 0.65)', zIndex: 1055 }}

            onClick={() => !rejectSubmitting && setRejectModalOpen(false)}

          >

            <div

              className="modal-dialog modal-dialog-centered"

              role="document"

              style={{ maxWidth: '520px' }}

              onClick={(e) => e.stopPropagation()}

            >

              <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">

                {/* Header */}

                <div className="modal-header border-0 pb-0 pt-4 px-4 d-flex align-items-start">

                  <div className="d-flex align-items-center gap-3">

                    <div

                      className="rounded-circle d-flex align-items-center justify-content-center text-danger"

                      style={{ width: '48px', height: '48px', backgroundColor: '#fee2e2' }}

                    >

                      <i className="fas fa-exclamation-triangle fs-5"></i>

                    </div>

                    <div>

                      <h5 className="modal-title fw-bold text-dark mb-1">Reject Purchase Order</h5>

                      <p className="text-muted small mb-0">Confirm rejection for PO #{rejectPoTarget.poNumber}</p>

                    </div>

                  </div>

                  <button

                    type="button"

                    className="btn-close"

                    aria-label="Close"

                    disabled={rejectSubmitting}

                    onClick={() => setRejectModalOpen(false)}

                  ></button>

                </div>



                {/* Body */}

                <div className="modal-body px-4 py-3">

                  {/* PO Summary Card */}

                  <div className="p-3 mb-3 rounded-3 border bg-light-subtle" style={{ borderColor: '#e2e8f0' }}>

                    <div className="row g-2 small">

                      <div className="col-6">

                        <span className="text-muted d-block" style={{ fontSize: '11px' }}>PO NUMBER</span>

                        <span className="fw-bold font-monospace text-primary">{rejectPoTarget.poNumber}</span>

                      </div>

                      <div className="col-6">

                        <span className="text-muted d-block" style={{ fontSize: '11px' }}>DOC TYPE</span>

                        {(() => {

                          const dtInfo = getDocTypeInfo(rejectPoTarget.purchasingDocType);

                          return (

                            <span

                              className="badge rounded-pill font-monospace px-2 py-1"

                              style={{

                                backgroundColor: dtInfo.bg,

                                color: dtInfo.color,

                                border: `1px solid ${dtInfo.border}`,

                                fontSize: '11px'

                              }}

                            >

                              {dtInfo.label} ({dtInfo.code})

                            </span>

                          );

                        })()}

                      </div>

                      <div className="col-6 mt-2">

                        <span className="text-muted d-block" style={{ fontSize: '11px' }}>PO DATE</span>

                        <span className="fw-medium text-dark">{formatDate(rejectPoTarget.poDate)}</span>

                      </div>

                      <div className="col-6 mt-2">

                        <span className="text-muted d-block" style={{ fontSize: '11px' }}>GRAND TOTAL</span>

                        <span className="fw-bold text-dark">{formatCurrency(rejectPoTarget.grandTotal, rejectPoTarget.currency)}</span>

                      </div>

                    </div>

                  </div>



                  {/* Quick Reason Presets */}

                  <div className="mb-3">

                    <label className="form-label fw-bold small text-dark mb-2">

                      Quick Select Reason <span className="text-muted fw-normal">(click to apply)</span>

                    </label>

                    <div className="d-flex flex-wrap gap-2">

                      {REJECTION_PRESETS.map((preset) => {

                        const isPresetActive = rejectQuickReason === preset;

                        return (

                          <button

                            key={preset}

                            type="button"

                            disabled={rejectSubmitting}

                            onClick={() => handleSelectPreset(preset)}

                            className={`btn btn-sm rounded-pill transition-all ${

                              isPresetActive

                                ? 'btn-danger text-white shadow-sm'

                                : 'btn-outline-secondary bg-white text-secondary'

                            }`}

                            style={{

                              fontSize: '11px',

                              padding: '3px 10px',

                              borderColor: isPresetActive ? '#dc3545' : '#cbd5e1'

                            }}

                          >

                            {preset}

                          </button>

                        );

                      })}

                    </div>

                  </div>



                  {/* Detailed Reason Textarea */}

                  <div className="mb-2">

                    <label className="form-label fw-bold small text-dark mb-1">

                      Reason for Rejection <span className="text-danger">*</span>

                    </label>

                    <textarea

                      className={`form-control ${rejectError ? 'is-invalid' : ''}`}

                      rows={3}

                      placeholder="Provide specific reason or details explaining why this PO cannot be fulfilled..."

                      value={rejectReason}

                      disabled={rejectSubmitting}

                      onChange={(e) => {

                        setRejectReason(e.target.value);

                        setRejectError('');

                      }}

                      style={{ fontSize: '13px', borderRadius: '8px' }}

                    />

                    {rejectError && (

                      <div className="invalid-feedback d-block mt-1 small">

                        <i className="fas fa-exclamation-circle me-1"></i>{rejectError}

                      </div>

                    )}

                  </div>



                  <p className="text-muted mb-0" style={{ fontSize: '11px' }}>

                    <i className="fas fa-info-circle me-1 text-primary"></i>

                    Once rejected, the status will be set to <strong>REJECTED</strong> and your reason will be recorded.

                  </p>

                </div>



                {/* Footer */}

                <div className="modal-footer border-0 pt-0 px-4 pb-4">

                  <button

                    type="button"

                    className="btn btn-light rounded-pill px-4 fw-semibold border"

                    style={{ fontSize: '12px' }}

                    disabled={rejectSubmitting}

                    onClick={() => setRejectModalOpen(false)}

                  >

                    Cancel

                  </button>

                  <button

                    type="button"

                    className="btn btn-danger rounded-pill px-4 fw-bold shadow-sm d-flex align-items-center gap-2"

                    style={{ fontSize: '12px' }}

                    disabled={rejectSubmitting}

                    onClick={handleConfirmReject}

                  >

                    {rejectSubmitting && (

                      <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>

                    )}

                    Confirm Rejection

                  </button>

                </div>

              </div>

            </div>

          </div>

        </>

      )}



      {deletePoTarget && (

        <>

          <div className="modal-backdrop fade show" style={{ zIndex: 1050 }}></div>

          <div

            className="modal fade show d-block"

            tabIndex="-1"

            role="dialog"

            style={{ backgroundColor: 'rgba(15, 23, 42, 0.65)', zIndex: 1055 }}

            onClick={() => !deleteSubmitting && setDeletePoTarget(null)}

          >

            <div

              className="modal-dialog modal-dialog-centered"

              role="document"

              style={{ maxWidth: '520px' }}

              onClick={(e) => e.stopPropagation()}

            >

              <div className="modal-content border-0 shadow-lg rounded-4 overflow-hidden">

                {/* Header */}

                <div className="modal-header border-0 pb-0 pt-4 px-4 d-flex align-items-start">

                  <div className="d-flex align-items-center gap-3">

                    <div

                      className="rounded-circle d-flex align-items-center justify-content-center text-danger"

                      style={{ width: '48px', height: '48px', backgroundColor: '#fee2e2' }}

                    >

                      <i className="fas fa-trash-alt fs-5"></i>

                    </div>

                    <div>

                      <h5 className="modal-title fw-bold text-dark mb-1">Delete Purchase Order</h5>

                      <p className="text-muted small mb-0">Confirm deletion for PO #{deletePoTarget.poNumber}</p>

                    </div>

                  </div>

                  <button

                    type="button"

                    className="btn-close"

                    aria-label="Close"

                    disabled={deleteSubmitting}

                    onClick={() => setDeletePoTarget(null)}

                  ></button>

                </div>



                {/* Body */}

                <div className="modal-body px-4 py-3">

                  {deleteImpactLoading && (

                    <div className="d-flex align-items-center gap-2 text-muted py-3">

                      <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>

                      Checking what this PO affects…

                    </div>

                  )}



                  {!deleteImpactLoading && deleteImpactError && !deleteImpact && (

                    <div className="alert alert-danger small mb-0">

                      <i className="fas fa-exclamation-circle me-1"></i>{deleteImpactError}

                    </div>

                  )}



                  {!deleteImpactLoading && deleteImpact && (

                    <>

                      <p className="small text-dark mb-2">Deleting this PO will also permanently delete:</p>

                      <ul className="small mb-3 ps-3" style={{ lineHeight: 1.9 }}>

                        <li>The Purchase Order itself (<span className="fw-semibold">{deleteImpact.status}</span>)</li>

                        {deleteImpact.asnCount > 0 && (

                          <li>{deleteImpact.asnCount} ASN{deleteImpact.asnCount === 1 ? '' : 's'}</li>

                        )}

                        {deleteImpact.gateEntryCount > 0 && (

                          <li>{deleteImpact.gateEntryCount} Gate Entry record{deleteImpact.gateEntryCount === 1 ? '' : 's'}</li>

                        )}

                        {deleteImpact.goodsReceiptCount > 0 && (

                          <li>{deleteImpact.goodsReceiptCount} Material Inward record{deleteImpact.goodsReceiptCount === 1 ? '' : 's'}</li>

                        )}

                        {deleteImpact.serviceEntrySheetCount > 0 && (

                          <li>{deleteImpact.serviceEntrySheetCount} Service Entry Sheet{deleteImpact.serviceEntrySheetCount === 1 ? '' : 's'}</li>

                        )}

                      </ul>



                      {deleteImpact.sheetsWithPendingWorkflowCount > 0 && (

                        <div className="alert alert-warning small py-2 px-3 mb-2">

                          <i className="fas fa-exclamation-triangle me-1"></i>

                          {deleteImpact.sheetsWithPendingWorkflowCount} of those Service Entry Sheet{deleteImpact.sheetsWithPendingWorkflowCount === 1 ? '' : 's'} have a pending WorkFlow approval that will be left orphaned — it won't be cleaned up automatically.

                        </div>

                      )}



                      {(deleteImpact.advisoryInvoiceMatches > 0 || deleteImpact.advisoryCreditNoteMatches > 0) && (

                        <div className="alert alert-secondary small py-2 px-3 mb-2">

                          <i className="fas fa-info-circle me-1"></i>

                          {deleteImpact.advisoryInvoiceMatches > 0 && `${deleteImpact.advisoryInvoiceMatches} invoice(s)`}

                          {deleteImpact.advisoryInvoiceMatches > 0 && deleteImpact.advisoryCreditNoteMatches > 0 && ' and '}

                          {deleteImpact.advisoryCreditNoteMatches > 0 && `${deleteImpact.advisoryCreditNoteMatches} credit note(s)`}

                          {' '}textually reference this PO number — not deleted, verify manually.

                        </div>

                      )}



                      <p className="text-danger fw-semibold small mb-0">

                        <i className="fas fa-exclamation-circle me-1"></i>This cannot be undone.

                      </p>



                      {deleteImpactError && (

                        <div className="alert alert-danger small mt-2 mb-0">

                          <i className="fas fa-exclamation-circle me-1"></i>{deleteImpactError}

                        </div>

                      )}

                    </>

                  )}

                </div>



                {/* Footer */}

                <div className="modal-footer border-0 pt-0 px-4 pb-4">

                  <button

                    type="button"

                    className="btn btn-light rounded-pill px-4 fw-semibold border"

                    style={{ fontSize: '12px' }}

                    disabled={deleteSubmitting}

                    onClick={() => setDeletePoTarget(null)}

                  >

                    Cancel

                  </button>

                  <button

                    type="button"

                    className="btn btn-danger rounded-pill px-4 fw-bold shadow-sm d-flex align-items-center gap-2"

                    style={{ fontSize: '12px' }}

                    disabled={deleteSubmitting || deleteImpactLoading || !deleteImpact}

                    onClick={handleConfirmDelete}

                  >

                    {deleteSubmitting && (

                      <span className="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>

                    )}

                    Yes, delete it

                  </button>

                </div>

              </div>

            </div>

          </div>

        </>

      )}

    </div>

  );

};



export default PurchaseOrder;

