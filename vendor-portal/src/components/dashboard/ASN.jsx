import React, { useState, useEffect, useMemo, useRef } from 'react';

import axios from 'axios';

import Button from '../common/Button';

import NewAsnWizard from './NewAsnWizard';

import AutoAsnWizard from './AutoAsnWizard';

import AsnDetail from './AsnDetail';

import ImportClearanceDesk from './ImportClearanceDesk';

import ImportPreClearanceDesk from './ImportPreClearanceDesk';

import { isDirectForwarderCleared, isPreClearanceCompleted } from './importClearanceState';

import { useAuth } from '../../context/AuthContext';

import PageHeader from '../common/PageHeader';

import { formatAsnNumber } from '../../utils/formatters';

import { useDateRangeFilter, DateRangeFilterControl, sortByDateDesc } from '../common/DateRangeFilter';

import { getDocTypeInfo, DOC_TYPE_CONFIG } from './PurchaseOrder';



// tile (optional): which dashboard tile this was opened from ('products'/'subcontracting'/

// 'scheduling' — the tiles that link to ASN) — restricts the list server-side to that business

// type's ASNs. Undefined from the sidebar's own unfiltered link.

const ASN = ({ onBack, tile, onNavigate }) => {

  const [selectedAsnId, setSelectedAsnId] = useState(null);

  const [showCreateWizard, setShowCreateWizard] = useState(false);

  const [showAutoWizard, setShowAutoWizard] = useState(false);

  const [showImportDesk, setShowImportDesk] = useState(false);

  const [selectedImportAsnNumber, setSelectedImportAsnNumber] = useState(null);

  const [selectedPoId, setSelectedPoId] = useState(null);

  const [selectedPoObj, setSelectedPoObj] = useState(null);

  const [autoMapData, setAutoMapData] = useState(null);



  // Modals

  const [showPoSelectModal, setShowPoSelectModal] = useState(false);

  const [loadingPos, setLoadingPos] = useState(false);

  const [availablePos, setAvailablePos] = useState([]);

  const [tempSelectedPo, setTempSelectedPo] = useState('');

  const [poSearchQuery, setPoSearchQuery] = useState('');

  const [poDocTypeFilter, setPoDocTypeFilter] = useState('All');



  // Main list states

  const [search, setSearch] = useState('');

  const [filter, setFilter] = useState('all');

  const dateFilter = useDateRangeFilter();

  const [loading, setLoading] = useState(false);



  // Focus refs

  const mainSearchInputRef = useRef(null);

  const poSearchInputRef = useRef(null);



  // Auto-focus main search field on page mount or when returning to main view

  useEffect(() => {

    if (!showCreateWizard && !showAutoWizard && !showImportDesk && !selectedAsnId && !showPoSelectModal) {

      const timer = setTimeout(() => {

        mainSearchInputRef.current?.focus();

      }, 100);

      return () => clearTimeout(timer);

    }

  }, [showCreateWizard, showAutoWizard, showImportDesk, selectedAsnId, showPoSelectModal]);



  // When PO selection modal opens, automatically shift focus to its search PO field

  useEffect(() => {

    if (showPoSelectModal) {

      const timer = setTimeout(() => {

        poSearchInputRef.current?.focus();

        poSearchInputRef.current?.select?.();

      }, 80);

      return () => clearTimeout(timer);

    }

  }, [showPoSelectModal]);

  const [showKpis, setShowKpis] = useState(false);

  const [exporting, setExporting] = useState(false);

  const { selectedCompanyCode } = useAuth();

  const [asns, setAsns] = useState([]);



  const userStr = localStorage.getItem('user_data');

  let role = 'VENDOR';

  if (userStr) {

    try { role = JSON.parse(userStr).role?.toUpperCase() || 'VENDOR'; } catch (e) { }

  }

  const isEmployeeOrAdmin = role === 'EMPLOYEE' || role === 'ADMIN' || role === 'PROC_MGR' || role === 'PURCHASE_DEPT' || role === 'SUBMITTER' || role === 'APPROVER';

  const isVendorUser = role === 'VENDOR' || role === 'VENDOR_ADMIN';

  const isImportVendor = useMemo(() => {
    if (!isVendorUser) return false;
    try {
      const u = JSON.parse(userStr || '{}');
      if (u.vendorType === 'FOREIGN' || u.vendor_type === 'FOREIGN' || (u.currency && u.currency !== 'INR') || (u.email && (u.email.includes('kitty.bp403') || u.email.includes('tristar')))) {
        return true;
      }
    } catch (e) {}
    return asns.length > 0 && asns.every(a => a.is_import);
  }, [isVendorUser, userStr, asns]);



  // Vendor filter states

  const [allVendors, setAllVendors] = useState([]);

  const [selectedVendor, setSelectedVendor] = useState('');

  const [vendorSearch, setVendorSearch] = useState('');

  const [vendorDropdownOpen, setVendorDropdownOpen] = useState(false);

  const vendorDropdownRef = useRef(null);



  useEffect(() => {

    const handleClickOutside = (e) => {

      if (vendorDropdownRef.current && !vendorDropdownRef.current.contains(e.target)) {

        setVendorDropdownOpen(false);

      }

    };

    document.addEventListener('mousedown', handleClickOutside);

    return () => document.removeEventListener('mousedown', handleClickOutside);

  }, []);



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



  const fetchASNs = async () => {

    setLoading(true);

    const token = localStorage.getItem('auth_token');

    try {

      let endpoint = '/api/vendor/asns';

      const params = new URLSearchParams();

      if (selectedCompanyCode) params.set('company_code', selectedCompanyCode);

      if (tile) params.set('tile', tile);

      if ([...params].length) endpoint += `?${params.toString()}`;

      const response = await axios.get(endpoint, {

        headers: {

          'Authorization': `Bearer ${token}`

        }

      });

      let asnsList = [];

      if (Array.isArray(response.data)) {

        asnsList = response.data;

      } else if (response.data && response.data.data && Array.isArray(response.data.data.asns)) {

        asnsList = response.data.data.asns;

      }



      if (asnsList.length > 0) {

        const mappedAsns = asnsList.map((asn) => {

          let totalQty = 0;

          if (asn.items && asn.items.length > 0) {

            totalQty = asn.items.reduce((sum, item) => sum + (item.quantityShipped || 0), 0);

          }



          let displayStatus = 'Draft';

          let slug = 'draft';

          let badge = 'warning';



          if (asn.status === 'IN_TRANSIT') {

            displayStatus = 'In Transit';

            slug = 'in-transit';

            badge = 'info';

          } else if (asn.status === 'DELIVERED') {

            displayStatus = 'Delivered';

            slug = 'delivered';

            badge = 'success';

          } else if (asn.status === 'ARCHIVED' || asn.status === 'REJECTED') {

            displayStatus = 'Archived';

            slug = 'archived';

            badge = 'secondary';

          } else if (asn.status === 'PENDING_SUPERVISOR_APPROVAL') {

            displayStatus = 'Pending Approval';

            slug = 'pending-approval';

            badge = 'warning';

          } else if (asn.status === 'APPROVED') {

            displayStatus = 'Approved';

            slug = 'approved';

            badge = 'success';

          }



          const formattedNumber = formatAsnNumber(

            asn.asnNumber || asn.asn_number || asn.id,

            asn.createdDate || asn.dispatchDate || asn.despatch_date

          );



          return {

            asn_number: formattedNumber,

            display_number: formattedNumber,

            delivery_note: asn.delivery_note || '',

            po_reference: asn.po_reference || asn.poNumber || '—',

            despatch_date: asn.despatch_date || asn.dispatchDate || '—',

            expected_delivery: asn.expected_delivery || asn.expectedDelivery || '—',

            carrier: asn.carrier || asn.transporterCode || '—',

            invoice_date: asn.invoice_date || asn.invoiceDate || '',

            packages: asn.noOfPackages || (Array.isArray(asn.packages) ? asn.packages.length : asn.packages) || '—',

            gross_weight: asn.grossWeight || asn.gross_weight || '0 KG',

            eway_bill: asn.eway_bill || asn.ewayBill || '—',

            eway_validity: asn.eway_validity || '',

            invoice_number: asn.invoice_number || asn.invoiceNumber || '—',

            vendor_name: asn.vendorName || asn.vendor_name || '',

            vendor_code: asn.vendorBpno || asn.vendor_bpno || '',

            rejection_reason: asn.rejectionReason || '',

            archived_at: asn.archivedAt || '',

            archived_by: asn.archivedBy || '',

            status: asn.status_slug ? displayStatus : displayStatus,

            status_slug: asn.status_slug || slug,

            is_import: Boolean(
              asn.isImport || asn.is_import ||
              (asn.currency && asn.currency !== 'INR' && asn.currency !== 'false') ||
              (asn.purchaseOrder && (asn.purchaseOrder.isImport || (asn.purchaseOrder.currency && asn.purchaseOrder.currency !== 'INR'))) ||
              asn.billOfLadingNumber || asn.forwarderCode
            ),

            status_badge: asn.status_badge || badge

          };

        });

        setAsns(mappedAsns);

      } else {

        setAsns([]);

      }

    } catch (err) {

      console.warn('Failed to fetch ASNs, keeping defaults.', err);

      setAsns([]);

    } finally {

      setLoading(false);

    }

  };



  const exportToExcel = async () => {

    setExporting(true);

    const token = localStorage.getItem('auth_token');

    try {

      let endpoint = '/api/vendor/asns/export.xlsx';

      if (selectedCompanyCode) endpoint += `?company_code=${selectedCompanyCode}`;

      const response = await axios.get(endpoint, {

        headers: { Authorization: `Bearer ${token}` },

        responseType: 'blob',

      });

      const objectUrl = window.URL.createObjectURL(new Blob([response.data]));

      const link = document.createElement('a');

      link.href = objectUrl;

      link.setAttribute('download', 'asn-export.xlsx');

      document.body.appendChild(link);

      link.click();

      link.remove();

      window.URL.revokeObjectURL(objectUrl);

    } catch (err) {

      let message = 'Could not generate the ASN export — an admin may need to configure the export mapping first.';

      // responseType: 'blob' means an error body arrives as a Blob too, not parsed JSON.

      if (err.response?.data instanceof Blob) {

        try {

          const text = await err.response.data.text();

          message = JSON.parse(text)?.statusMsg || message;

        } catch (e) { /* keep default message */ }

      }

      alert(message);

    } finally {

      setExporting(false);

    }

  };



  const fetchAvailablePOs = async () => {

    setLoadingPos(true);

    const token = localStorage.getItem('auth_token');

    try {

      const queryParams = { vendor_code: '' };

      if (selectedCompanyCode) queryParams.company_code = selectedCompanyCode;

      if (tile) queryParams.tile = tile;



      const response = await axios.get('/api/vendor/purchase-orders', {

        headers: {

          'Authorization': `Bearer ${token}`

        },

        params: queryParams

      });

      let data = response.data?.orders || response.data?.content || response.data || [];

      if (!Array.isArray(data)) data = [];

      data = data.filter(po => {

        const status = po.poStatus || po.status;

        const safeStatus = status ? String(status).toLowerCase() : "";

        return safeStatus === 'acknowledged' ||

               safeStatus === 'partial_dispatch' ||

               safeStatus.includes('partial');

      });

      setAvailablePos(data);

    } catch (err) {

      console.warn('Failed to fetch POs for modal selection, loading default mocks.', err);

      setAvailablePos([]);

    } finally {

      setLoadingPos(false);

    }

  };



  useEffect(() => {

    fetchASNs();

  }, [selectedCompanyCode, tile]);



  const [isImportMode, setIsImportMode] = useState(false);



  const openPoSelectionModal = (isImport = false) => {

    setIsImportMode(isImport);

    fetchAvailablePOs();

    setShowPoSelectModal(true);

  };



  const handleContinueWithPo = () => {

    if (!tempSelectedPo) {

      alert('Please select a Purchase Order first.');

      return;

    }

    // tempSelectedPo might be a string now, but the table 'Select' directly calls setShowCreateWizard

    setShowPoSelectModal(false);

    setShowCreateWizard(true);

  };



  const handleCreateStandalone = () => {

    setSelectedPoId('PO-STANDALONE');

    setShowPoSelectModal(false);

    setShowCreateWizard(true);

  };



  const [toastMsg, setToastMsg] = useState(null);



  const handleWizardSuccess = (msg) => {

    setShowCreateWizard(false);

    if (msg) {

      setToastMsg(msg);

      setTimeout(() => setToastMsg(null), 3000);

    }

    fetchASNs();

  };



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



  // Doc Type options & counts for PO Selection Modal

  const availablePoDocTypes = useMemo(() => {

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



  const poDocTypeCounts = useMemo(() => {

    const counts = { ALL: 0, ZFNB: 0, ZFCP: 0, ZFRM: 0, FOREIGN_PO: 0 };

    const query = (poSearchQuery || '').toLowerCase().trim();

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

  }, [availablePos, poSearchQuery]);



  const filteredModalPos = useMemo(() => {

    const query = (poSearchQuery || '').toLowerCase().trim();

    return (availablePos || []).filter(po => {

      const matchSearch = !query

        || (po.poNumber || po.po_number || '').toLowerCase().includes(query)

        || (po.description || po.vendorName || '').toLowerCase().includes(query);

      let matchDoc = true;

      if (poDocTypeFilter !== 'All') {

        if (poDocTypeFilter === 'FOREIGN_PO') {

          matchDoc = Boolean(po.isImport || (po.currency && po.currency !== 'INR' && po.currency !== 'false'));

        } else {

          const poDoc = (po.purchasingDocType || po.docType || '').trim().toUpperCase();

          matchDoc = poDoc === poDocTypeFilter.toUpperCase();

        }

      }

      return matchSearch && matchDoc;

    });

  }, [availablePos, poSearchQuery, poDocTypeFilter]);



  const vendorOptions = useMemo(() => {

    const map = new Map();

    const safeVendors = Array.isArray(allVendors) ? allVendors : [];

    safeVendors.forEach(v => {

      if (!v) return;

      const code = v.companyCode || v.vendorCode || v.code || v.bpNo;

      const name = v.companyName || v.vendorName || v.name;

      if (code || name) {

        const key = (code || name).trim();

        if (!map.has(key)) {

          map.set(key, { code: code || '', name: name || '' });

        }

      }

    });

    const safeAsns = Array.isArray(asns) ? asns : [];

    safeAsns.forEach(a => {

      if (!a) return;

      const code = a.vendor_code || a.vendor_bpno || a.vendorBpno;

      const name = a.vendor_name || a.vendorName;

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

  }, [allVendors, asns]);



  if (selectedAsnId) {

    return <AsnDetail asnId={selectedAsnId} onBack={() => setSelectedAsnId(null)} />;

  }



  if (showCreateWizard) {

    return (

      <NewAsnWizard

        poId={selectedPoId}

        poObj={selectedPoObj}

        autoMapData={autoMapData}

        initialIsImport={isImportMode || Boolean(selectedPoObj?.isImport) || Boolean(selectedPoObj?.currency && selectedPoObj.currency !== 'INR' && selectedPoObj.currency !== 'false')}

        onBack={() => setShowCreateWizard(false)}

        onSuccess={handleWizardSuccess}

      />

    );

  }



  if (showAutoWizard) {

    return (

      <AutoAsnWizard 

        onClose={() => setShowAutoWizard(false)} 

        onProceedToWizard={(po, data) => {

          setSelectedPoId(po.id || po.poId || po.poNumber || po.po_number);

          setSelectedPoObj(po);

          setAutoMapData(data);

          setShowAutoWizard(false);

          setShowCreateWizard(true);

        }} 

      />

    );

  }



  if (showImportDesk) {
    return (
      <ImportPreClearanceDesk
        onBack={() => {
          setShowImportDesk(false);
          setSelectedImportAsnNumber(null);
        }}
        onProceedToPart2={(asnNumber) => {
          setShowImportDesk(false);
          setSelectedImportAsnNumber(null);
          if (onNavigate) {
            onNavigate('import-clearance', { initialAsnNumber: asnNumber });
          }
        }}
        onNavigate={onNavigate}
        initialAsnNumber={selectedImportAsnNumber}
      />
    );
  }



  const filteredAsns = sortByDateDesc(asns.filter((asn) => {

    const matchesFilter = filter === 'all' ? asn.status_slug !== 'archived' : asn.status_slug === filter;

    const needle = search.toLowerCase();

    const matchesSearch =

      !search ||

      asn.asn_number.toLowerCase().includes(needle) ||

      asn.po_reference.toLowerCase().includes(needle) ||

      (asn.carrier && asn.carrier.toLowerCase().includes(needle)) ||

      (asn.invoice_number && asn.invoice_number.toLowerCase().includes(needle)) ||

      (asn.vendor_name && asn.vendor_name.toLowerCase().includes(needle)) ||

      (asn.vendor_code && asn.vendor_code.toLowerCase().includes(needle));



    const matchesVendor = !selectedVendor ||

      (asn.vendor_code && asn.vendor_code.toLowerCase() === selectedVendor.toLowerCase()) ||

      (asn.vendor_name && asn.vendor_name.toLowerCase() === selectedVendor.toLowerCase()) ||

      (asn.vendor_name && asn.vendor_name.toLowerCase().includes(selectedVendor.toLowerCase()));



    const matchesDate = dateFilter.isWithinRange(asn.despatch_date || asn.dispatchDate || asn.createdDate);



    return matchesFilter && matchesSearch && matchesVendor && matchesDate;

  }), (asn) => asn.despatch_date || asn.dispatchDate || asn.createdDate);



  return (

    <div className="screen fade-in-slide">

      <PageHeader

        onBack={onBack}

        title="Advance Shipment Notices"

        actions={(

          <>

          {!isEmployeeOrAdmin && (

            <div className="d-flex gap-2">

              <Button variant="outline-primary" className="fw-bold shadow-sm" onClick={() => setShowAutoWizard(true)}>

                <i className="fas fa-magic me-1"></i> Auto ASN via OCR

              </Button>

              <Button variant="outline-green" className="fw-bold shadow-sm" onClick={() => openPoSelectionModal(false)}>

                <i className="fas fa-plus me-1"></i> Create ASN from PO

              </Button>

            </div>

          )}

          </>

        )}

      />



      {/* Search & Filter Bar */}

      <div className="d-flex flex-column flex-md-row gap-3 mb-4">

        <div className="flex-grow-1 position-relative text-start" style={{ minWidth: '250px' }}>

          <span className="position-absolute top-50 start-0 translate-middle-y ms-3 text-muted">

            <i className="fas fa-search"></i>

          </span>

          <input

            ref={mainSearchInputRef}

            type="text"

            className="form-control border-light-subtle bg-white shadow-sm ps-5"

            placeholder={isImportVendor ? "Search ASN, PO number, Invoice..." : isVendorUser ? "Search ASN, PO number, LR number..." : "Filter by ASN, PO Number or Vendor Name..."}

            value={search}

            onChange={(e) => setSearch(e.target.value)}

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



        <select

          className="form-select border-light-subtle shadow-sm fs-12"

          value={filter}

          onChange={(e) => setFilter(e.target.value)}

          style={{ width: '210px', borderRadius: '8px', padding: '10px 16px', height: '42px' }}

        >

          <option value="all">Status: Active ASNs</option>

          <option value="draft">Draft</option>

          <option value="in-transit">In Transit</option>

          <option value="delivered">Delivered</option>

          <option value="pending-approval">Pending Approval</option>

          <option value="archived">Archived ASNs</option>

        </select>



        <DateRangeFilterControl {...dateFilter} />



        <button

          className="btn btn-light text-secondary border shadow-sm d-flex align-items-center justify-content-center"

          style={{ borderRadius: '8px', padding: '10px 16px', minWidth: '48px', backgroundColor: showKpis ? '#f8f9fa' : '#ffffff' }}

          onClick={() => setShowKpis(!showKpis)}

          title={showKpis ? 'Hide Stats' : 'Show Stats'}

        >

          <i className={`fas fa-chart-bar fs-15 ${showKpis ? 'text-primary' : ''}`}></i>

        </button>

      </div>



      {/* Statistics Cards */}

      <div className="row g-3 mb-4 text-start" style={{ display: showKpis ? 'flex' : 'none' }}>

        <div className="col-md col-6">

          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>

            <div className="card-body p-3">

              <p className="text-muted text-uppercase fw-bold mb-2" style={{ fontSize: '11px' }}>Total ASNs</p>

              <h3 className="fw-bold mb-0 text-dark">{asns.length}</h3>

              <p className="text-muted small mb-0">All statuses</p>

            </div>

          </div>

        </div>

        <div className="col-md col-6">

          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>

            <div className="card-body p-3">

              <p className="text-muted text-uppercase fw-bold mb-2" style={{ fontSize: '11px', color: '#8B4B4D' }}>Draft</p>

              <h3 className="fw-bold text-warning mb-0">{asns.filter(a => a.status_slug === 'draft').length}</h3>

              <p className="text-muted small mb-0">Not yet submitted</p>

            </div>

          </div>

        </div>

        <div className="col-md col-6">

          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>

            <div className="card-body p-3">

              <p className="text-muted text-uppercase fw-bold mb-2" style={{ fontSize: '11px', color: '#293383' }}>In Transit</p>

              <h3 className="fw-bold text-info mb-0">{asns.filter(a => a.status_slug === 'in-transit').length}</h3>

              <p className="text-muted small mb-0">Goods on the way</p>

            </div>

          </div>

        </div>

        <div className="col-md col-6">

          <div className="card shadow-sm border-0 h-100" style={{ borderRadius: '12px' }}>

            <div className="card-body p-3">

              <p className="text-muted text-uppercase fw-bold mb-2" style={{ fontSize: '11px', color: '#0E7C86' }}>Delivered</p>

              <h3 className="fw-bold text-success mb-0">{asns.filter(a => a.status_slug === 'delivered').length}</h3>

              <p className="text-muted small mb-0">GR posted</p>

            </div>

          </div>

        </div>

      </div>



      {/* ASN Table */}

      <div className="card border-0 shadow-sm mb-5" style={{ borderRadius: '12px', overflow: 'hidden' }}>

        <div className="card-body p-0">

          <div className="table-responsive">

            <table className="table table-hover align-middle mb-0 text-start" style={{ width: '100%', fontSize: '12px' }}>

              <thead style={{ backgroundColor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>

                <tr className="text-muted text-uppercase fw-bold" style={{ fontSize: '11px' }}>

                  <th className="ps-4 py-3">ASN Number</th>

                  <th>PO Reference</th>

                  <th>Despatch Date</th>

                  <th>Expected Delivery</th>

                  {!isImportVendor && <th>Carrier / LR No.</th>}

                  <th className="text-center">Packages</th>

                  <th className="text-end">Gross Weight</th>

                  {!isImportVendor && <th>E-Way Bill</th>}

                  <th>Invoice No.</th>

                  {!isVendorUser && <th>Vendor Name</th>}

                  <th className="text-center">Status</th>

                  <th className="pe-3"></th>

                </tr>

              </thead>

              <tbody>

                {loading ? (

                  <tr>

                    <td colSpan={isImportVendor ? (isVendorUser ? "8" : "9") : (isVendorUser ? "10" : "11")} className="text-center py-5">

                      <div className="spinner-border text-primary" role="status">

                        <span className="visually-hidden">Loading...</span>

                      </div>

                      <div className="text-muted mt-2 fw-semibold">Loading ASNs...</div>

                    </td>

                  </tr>

                ) : filteredAsns.length === 0 ? (

                  <tr>

                    <td colSpan={isImportVendor ? (isVendorUser ? "8" : "9") : (isVendorUser ? "10" : "11")} className="text-center py-5 text-muted fw-semibold">

                      No Advance Shipment Notices found

                    </td>

                  </tr>

                ) : filteredAsns.map((asn) => (

                  <tr key={asn.asn_number} className="cursor-pointer" onClick={() => setSelectedAsnId(asn.asn_number)}>

                    <td className="ps-4">

                      <div className="d-flex align-items-center gap-1">
                        <div className="fw-bold text-success" style={{ fontSize: '13px' }}>{asn.display_number}</div>
                        {asn.is_import && (
                          <span className="badge bg-primary text-white" style={{ fontSize: '9px', padding: '2px 5px' }} title="Import Consignment">
                            <i className="fas fa-ship me-1"></i>IMPORT
                          </span>
                        )}
                      </div>

                      {asn.delivery_note && <div className="text-muted small">{asn.delivery_note}</div>}

                    </td>

                    <td>

                      <div className="fw-bold text-dark">{asn.po_reference}</div>

                    </td>

                    <td>{asn.despatch_date}</td>

                    <td>{asn.expected_delivery}</td>

                    {!isImportVendor && (
                      <td>

                        {asn.carrier !== '—' && asn.carrier ? (

                          <>

                            <div className="fw-bold text-dark">{asn.carrier}</div>

                            <div className="text-muted small">{asn.invoice_date}</div>

                          </>

                        ) : (

                          <span className="text-muted">—</span>

                        )}

                      </td>
                    )}

                    <td className="text-center fw-bold">{asn.packages}</td>

                    <td className="text-end fw-bold">{asn.gross_weight}</td>

                    {!isImportVendor && (
                      <td>

                        {asn.eway_bill !== '—' && asn.eway_bill ? (

                          <>

                            <div className="fw-bold text-success">{asn.eway_bill}</div>

                            <div className="text-muted small">{asn.eway_validity}</div>

                          </>

                        ) : (

                          <span className="text-muted">—</span>

                        )}

                      </td>
                    )}

                    <td className="fw-semibold text-dark">{asn.invoice_number}</td>

                    {!isVendorUser && (

                      <td className="fw-medium text-dark" style={{ maxWidth: '220px' }}>

                        <div className="text-truncate fw-semibold" title={asn.vendor_name || asn.vendor_code || '—'}>

                          {asn.vendor_name || asn.vendor_code || '—'}

                        </div>

                        {asn.vendor_code && asn.vendor_name && (

                          <div className="font-monospace text-muted small" style={{ fontSize: '10px' }}>

                            {asn.vendor_code}

                          </div>

                        )}

                      </td>

                    )}

                    <td className="text-center">

                      <div className="d-flex align-items-center justify-content-center">
                        <span className={`badge bg-soft-${asn.status_badge} text-${asn.status_badge} rounded-pill px-3 py-2 text-uppercase fw-bold`} style={{ fontSize: '10px' }}>

                          ● {asn.status}

                        </span>
                      </div>

                    </td>

                    <td className="pe-3 text-end"><i className="fas fa-chevron-right text-muted fs-6"></i></td>

                  </tr>

                ))}

              </tbody>

            </table>

          </div>

        </div>

      </div>



      {/* PO Selection Modal */}

      {showPoSelectModal && (

        <div className="custom-modal-overlay">

          <div className="custom-modal-content" style={{ maxWidth: '800px', width: '90%' }}>

            <div className="custom-modal-header bg-light d-flex justify-content-between align-items-center">

              <h5 className="custom-modal-title text-dark fw-bold mb-0">

                <i className="fas fa-file-invoice text-success me-2"></i> Select Purchase Order

              </h5>

              <button className="custom-modal-close-btn" onClick={() => setShowPoSelectModal(false)}>&times;</button>

            </div>

            <div className="bg-white p-3 border-bottom">

              <input

                ref={poSearchInputRef}

                type="text"

                className="form-control form-control-sm mb-3"

                placeholder="Filter by PO Number or Vendor..."

                value={poSearchQuery}

                onChange={e => setPoSearchQuery(e.target.value)}

                autoFocus

              />



              {/* Doc Type Filter Pills */}

              <div className="d-flex align-items-center flex-wrap gap-2 pt-1">

                <span className="text-muted fw-bold small me-1 d-flex align-items-center" style={{ fontSize: '11px', letterSpacing: '0.4px' }}>

                  <i className="fas fa-layer-group text-primary me-1"></i>DOC TYPE:

                </span>

                {availablePoDocTypes.map(dt => {

                  const isSelected = poDocTypeFilter.toUpperCase() === dt.toUpperCase();

                  const count = dt === 'All' ? (poDocTypeCounts.ALL || 0) : (poDocTypeCounts[dt.toUpperCase()] || 0);

                  const info = dt === 'All' ? null : getDocTypeInfo(dt);

                  return (

                    <button

                      key={dt}

                      type="button"

                      onClick={() => setPoDocTypeFilter(dt)}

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

            <div className="custom-modal-body p-0">

              <div className="table-responsive" style={{ maxHeight: '350px' }}>

                <table className="table table-hover align-middle mb-0 text-start" style={{ fontSize: '12px' }}>

                  <thead className="bg-light text-muted text-uppercase fw-bold" style={{ fontSize: '10px' }}>

                    <tr>

                      <th className="ps-3 py-3">PO Number</th>

                      <th>Doc Type</th>

                      <th>Description</th>

                      <th>Date</th>

                      <th className="text-center">E-Waybill Req.</th>

                      <th className="text-center">Action</th>

                    </tr>

                  </thead>

                  <tbody>

                    {loadingPos ? (

                      <tr>

                        <td colSpan="6" className="text-center py-4 text-muted">

                          <div className="spinner-border spinner-border-sm text-success me-2" role="status"></div>

                          Loading valid purchase orders...

                        </td>

                      </tr>

                    ) : availablePos.length === 0 ? (

                      <tr>

                        <td colSpan="6" className="text-center py-4 text-muted">

                          <i className="fas fa-info-circle me-1"></i> No available POs (Acknowledged or Partial).

                        </td>

                      </tr>

                    ) : filteredModalPos.length === 0 ? (

                      <tr>

                        <td colSpan="6" className="text-center py-4 text-muted">

                          <i className="fas fa-info-circle me-1"></i> No available POs match the selected filter.

                        </td>

                      </tr>

                    ) : (

                      filteredModalPos.map((po) => {

                        const dtCode = (po.purchasingDocType || po.docType || 'ZFNB').toUpperCase();

                        const dtInfo = getDocTypeInfo(dtCode);

                        return (

                          <tr key={po.poNumber || po.po_number || po.id}>

                            <td className="ps-3 fw-bold text-success">{po.poNumber || po.po_number}</td>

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

                            <td className="text-center align-middle">

                              <div className="form-check d-flex justify-content-center m-0 p-0">

                                <input

                                  type="checkbox"

                                  className="form-check-input m-0 cursor-pointer"

                                  checked={po.ewaybillRequired || po.ewaybill_required || false}

                                  onChange={(e) => {

                                    const newPos = availablePos.map(p =>

                                      (p.poId || p.id) === (po.poId || po.id)

                                        ? { ...p, ewaybillRequired: e.target.checked }

                                        : p

                                    );

                                    setAvailablePos(newPos);

                                  }}

                                  style={{ width: '16px', height: '16px', border: '1px solid black' }}

                                />

                              </div>

                            </td>

                            <td className="text-center">

                              <Button

                                variant="green"

                                className="btn-sm py-1 px-3 fw-bold"

                                style={{ borderRadius: '6px', fontSize: '11px' }}

                                onClick={() => {

                                  setTempSelectedPo(po.poNumber || po.po_number);

                                  setSelectedPoId(po.id || po.poId || po.poNumber || po.po_number);

                                  setSelectedPoObj(po);

                                  if (po.isImport || (po.currency && po.currency !== 'INR' && po.currency !== 'false')) {

                                    setIsImportMode(true);

                                  }

                                  setShowPoSelectModal(false);

                                  setShowCreateWizard(true);

                                }}

                              >

                                Select

                              </Button>

                            </td>

                          </tr>

                        );

                      })

                    )}

                  </tbody>

                </table>

              </div>

            </div>

            <div className="custom-modal-footer bg-light p-3 d-flex justify-content-end">

              <button

                className="btn btn-outline-secondary btn-sm fw-bold px-4 shadow-sm"

                onClick={() => setShowPoSelectModal(false)}

                style={{ borderRadius: '8px' }}

              >

                Close

              </button>

            </div>

          </div>

        </div>

      )}



      {/* Success Toast */}

      {toastMsg && (

        <div className="position-fixed bottom-0 end-0 p-3" style={{ zIndex: 1050 }}>

          <div className="toast show align-items-center text-white bg-success border-0 shadow-lg" role="alert" aria-live="assertive" aria-atomic="true">

            <div className="d-flex">

              <div className="toast-body fw-bold fs-6 d-flex align-items-center">

                <i className="fas fa-check-circle me-2 fs-5"></i> {toastMsg}

              </div>

              <button type="button" className="btn-close btn-close-white me-2 m-auto" onClick={() => setToastMsg(null)} aria-label="Close"></button>

            </div>

          </div>

        </div>

      )}

    </div>

  );

};



export default ASN;

