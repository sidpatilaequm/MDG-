import React, { useEffect, useState } from 'react';
import axios from 'axios';
import PageHeader from '../common/PageHeader';
import DynamicCatalog from './DynamicCatalog';
import MaterialHierarchies from './MaterialHierarchies';
import { HierarchyStep, PackingStep } from './MaterialSteps';
import { downloadFile } from '../../utils/portalApi';

// ============================================================================
// Roles & Personas (Simplified with clear, plain-English titles)
// ============================================================================
const PERSONAS = [
  { id: 'MDM', name: 'Master Data Management (MDM)', role: 'Master Data Lead', defaultView: 'basic' },
  { id: 'CAT', name: 'Catalog & Content Team (CAT)', role: 'Product Content & Images', defaultView: 'content' },
  { id: 'PUR', name: 'Purchasing & Sourcing Team (PUR)', role: 'Sourcing & Vendors', defaultView: 'purchasing' },
  { id: 'SAL', name: 'Sales & Commercial Team (SAL)', role: 'Pricing & Channels', defaultView: 'sales' },
  { id: 'PLN', name: 'Plant & Planning Team (PLN)', role: 'Manufacturing & Planning', defaultView: 'plant' },
  { id: 'WH', name: 'Warehouse & Logistics Team (WH)', role: 'Storage & Bins', defaultView: 'warehouse' },
  { id: 'FIN', name: 'Finance & Costing Team (FIN)', role: 'Costing & Valuation', defaultView: 'finance' },
  { id: 'TAX', name: 'Tax & Compliance Team (TAX)', role: 'HSN & GST Compliance', defaultView: 'tax' },
  { id: 'GOV', name: 'Governance Approver (GOV)', role: 'Governance Approver', defaultView: 'all' },
];

const VIEW_DEFS = [
  { id: 'basic', label: '1. Basic Info', sub: 'Name, Brand, Weight, Dimensions', team: 'MDM', sap: 'MARA' },
  { id: 'hierarchy', label: '2. Hierarchies', sub: 'Product category, brand, usage', team: 'MDM', sap: 'KLAH / AUSP' },
  { id: 'content', label: '3. Images & Details', sub: 'Title, Bullets, Photos, Metrology', team: 'CAT', sap: 'PIM' },
  { id: 'purchasing', label: '4. Supplier & Purchase', sub: 'Vendor, Cost, Lead Times', team: 'PUR', sap: 'MARC / EINA' },
  { id: 'sales', label: '5. Sales & Pricing', sub: 'MRP, Dealer Price, Channels', team: 'SAL', sap: 'MVKE / KONP' },
  { id: 'plant', label: '6. Plant & Planning', sub: 'Plant, In-house/Bought, Stock', team: 'PLN', sap: 'MARC' },
  { id: 'warehouse', label: '7. Warehouse & Bins', sub: 'Storage Location, Pallets, Rack', team: 'WH', sap: 'MLGN' },
  { id: 'packing', label: '8. Packing', sub: 'Box, carton and pallet', team: 'WH', sap: 'MARM / PACKPO' },
  { id: 'finance', label: '9. Cost & Accounting', sub: 'Standard Price, Valuation', team: 'FIN', sap: 'MBEW' },
  { id: 'tax', label: '10. Tax & GST', sub: '8-Digit HSN, GST Slab', team: 'TAX', sap: 'MLAN' },
];

export default function MaterialModule({ onBack }) {
  // Primary tab view: 'materials' | 'characteristics' | 'catalogs' | 'streams' | 'overview' | 'governance'
  const [materialTab, setMaterialTab] = useState('materials');

  // Navigation: 'list', 'studio', 'channels'
  const [mode, setMode] = useState('list');
  const [selectedMatnr, setSelectedMatnr] = useState(null);
  const [activeViewTab, setActiveViewTab] = useState('basic');

  // Active Acting Role
  const [currentPersona, setCurrentPersona] = useState(PERSONAS[0]);

  // List & Filter States
  const [skus, setSkus] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [kindFilter, setKindFilter] = useState('All');
  const [showKpis, setShowKpis] = useState(true);

  // Detailed SKU Data
  const [skuDetail, setSkuDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [metadata, setMetadata] = useState(null);

  // Form State
  const [viewFormData, setViewFormData] = useState({});
  const [saveLoading, setSaveLoading] = useState(false);
  const [alertMsg, setAlertMsg] = useState(null);

  // Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newSkuKind, setNewSkuKind] = useState('single');
  const [newSkuCat, setNewSkuCat] = useState('PCSSINNR');

  const [showQueryModal, setShowQueryModal] = useState(false);
  const [queryNote, setQueryNote] = useState('');

  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectedViews, setRejectedViews] = useState([]);
  const [rejectNote, setRejectNote] = useState('');

  const [showChangeModal, setShowChangeModal] = useState(false);
  const [changeNote, setChangeNote] = useState('');

  // Channels overview
  const [channelsOverview, setChannelsOverview] = useState([]);
  const [feedModalData, setFeedModalData] = useState(null);

  useEffect(() => {
    fetchSkus();
    fetchMetadata();
  }, [statusFilter, kindFilter]);

  const fetchSkus = async () => {
    setLoading(true);
    try {
      const res = await axios.get('/api/skus', {
        params: { status: statusFilter, kind: kindFilter, search }
      });
      setSkus(res.data.skus || []);
    } catch (err) {
      console.error('Error fetching materials:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMetadata = async () => {
    try {
      const res = await axios.get('/api/skus/metadata/taxonomy');
      setMetadata(res.data);
    } catch (err) {
      console.error('Error fetching metadata:', err);
    }
  };

  const openSkuStudio = async (matnr) => {
    setSelectedMatnr(matnr);
    setDetailLoading(true);
    setMode('studio');
    setActiveViewTab('basic');
    setAlertMsg(null);
    try {
      const res = await axios.get(`/api/skus/${matnr}`);
      setSkuDetail(res.data);
      setViewFormData(res.data.views.basic || {});
    } catch (err) {
      console.error('Error loading product details:', err);
    } finally {
      setDetailLoading(false);
    }
  };

  const refreshSkuDetail = async (matnr) => {
    try {
      const res = await axios.get(`/api/skus/${matnr}`);
      setSkuDetail(res.data);
      if (res.data.views[activeViewTab]) {
        setViewFormData(res.data.views[activeViewTab]);
      }
      fetchSkus();
    } catch (err) {
      console.error(err);
    }
  };

  const switchViewTab = (vid) => {
    setActiveViewTab(vid);
    setAlertMsg(null);
    if (skuDetail && skuDetail.views[vid]) {
      setViewFormData(skuDetail.views[vid]);
    } else {
      setViewFormData({});
    }
  };

  // Actions
  const handleSaveView = async () => {
    if (!selectedMatnr) return;
    setSaveLoading(true);
    setAlertMsg(null);
    try {
      await axios.put(`/api/skus/${selectedMatnr}/views/${activeViewTab}`, {
        data: viewFormData,
        user_name: currentPersona.name
      });
      setAlertMsg({ type: 'success', text: `Saved changes to this section successfully.` });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      const msg = err.response?.data?.detail || err.message;
      setAlertMsg({ type: 'danger', text: typeof msg === 'string' ? msg : JSON.stringify(msg) });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleSubmitBasic = async () => {
    setSaveLoading(true);
    setAlertMsg(null);
    try {
      await axios.put(`/api/skus/${selectedMatnr}/views/basic`, {
        data: viewFormData,
        user_name: currentPersona.name
      });
      const res = await axios.post(`/api/skus/${selectedMatnr}/submit-basic`);
      setAlertMsg({ type: 'success', text: 'Basic details submitted! All department teams have now been notified to fill their sections.' });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      const detail = err.response?.data?.detail;
      const errList = detail?.errors || [err.message];
      setAlertMsg({ type: 'danger', text: `Please fix the following before submitting:\n• ${errList.join('\n• ')}` });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleCompleteView = async (vid) => {
    setSaveLoading(true);
    setAlertMsg(null);
    try {
      if (activeViewTab === vid) {
        await axios.put(`/api/skus/${selectedMatnr}/views/${vid}`, {
          data: viewFormData,
          user_name: currentPersona.name
        });
      }
      const res = await axios.post(`/api/skus/${selectedMatnr}/views/${vid}/complete`);
      setAlertMsg({ type: 'success', text: `Section marked as complete! Current product status: ${res.data.sku_status}` });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      const detail = err.response?.data?.detail;
      const errList = detail?.errors || [err.message];
      setAlertMsg({ type: 'danger', text: `Cannot mark complete yet:\n• ${errList.join('\n• ')}` });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleSubmitWorkflow = async (vid) => {
    setSaveLoading(true);
    setAlertMsg(null);
    try {
      if (activeViewTab === vid) {
        await axios.put(`/api/skus/${selectedMatnr}/views/${vid}`, {
          data: viewFormData,
          user_name: currentPersona.name
        });
      }
      const res = await axios.post(`/api/skus/${selectedMatnr}/views/${vid}/submit-workflow`, {
        data: viewFormData,
        user_name: currentPersona.name
      });
      setAlertMsg({ type: 'warning', text: `🚀 Request submitted to Workflow Engine (Request #${res.data.request_id})! Step is now In Approval.` });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      const detail = err.response?.data?.detail;
      const errList = detail?.errors || [err.message];
      setAlertMsg({ type: 'danger', text: `Cannot submit for approval yet:\n• ${errList.join('\n• ')}` });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleApproveWorkflow = async (vid) => {
    setSaveLoading(true);
    setAlertMsg(null);
    try {
      const res = await axios.post(`/api/skus/${selectedMatnr}/views/${vid}/approve-workflow`, {
        user_name: currentPersona.name,
        comment: `Approved step ${vid} by ${currentPersona.name}`
      });
      const nextView = res.data.next_view;
      setAlertMsg({ 
        type: 'success', 
        text: `✅ Step approved in Workflow Engine! Step marked Done.${nextView ? ` Next step "${nextView.view_name}" is now unlocked and eligible.` : ' All steps are complete! Ready for Governance Final Release.'}` 
      });
      refreshSkuDetail(selectedMatnr);
      if (nextView) {
        switchViewTab(nextView.view_id);
      }
    } catch (err) {
      setAlertMsg({ type: 'danger', text: `Approval failed: ${err.message}` });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleRejectWorkflow = async (vid) => {
    const reason = prompt('Please enter the reason for rejecting this step:');
    if (!reason) return;
    setSaveLoading(true);
    setAlertMsg(null);
    try {
      await axios.post(`/api/skus/${selectedMatnr}/views/${vid}/reject-workflow`, {
        user_name: currentPersona.name,
        comment: reason
      });
      setAlertMsg({ type: 'danger', text: `❌ Step rejected. The team has been notified to revise the data.` });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      setAlertMsg({ type: 'danger', text: `Rejection failed: ${err.message}` });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleApprove = async () => {
    setSaveLoading(true);
    try {
      await axios.post(`/api/skus/${selectedMatnr}/approve`);
      setAlertMsg({ type: 'success', text: 'Product officially Approved and released for SAP Export and Sales Channels!' });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      setAlertMsg({ type: 'danger', text: err.message });
    } finally {
      setSaveLoading(false);
    }
  };

  const handleRejectSubmit = async () => {
    if (rejectedViews.length === 0) {
      alert('Please check at least one section that needs changes.');
      return;
    }
    setSaveLoading(true);
    try {
      await axios.post(`/api/skus/${selectedMatnr}/reject`, {
        rejected_views: rejectedViews,
        notes: rejectNote,
        approver: currentPersona.name
      });
      setShowRejectModal(false);
      setRejectNote('');
      setRejectedViews([]);
      setAlertMsg({ type: 'warning', text: 'Product returned to teams for corrections.' });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaveLoading(false);
    }
  };

  const handleRaiseQuery = async () => {
    if (!queryNote) return;
    setSaveLoading(true);
    try {
      await axios.post(`/api/skus/${selectedMatnr}/views/${activeViewTab}/query`, {
        notes: queryNote,
        raised_by: currentPersona.name
      });
      setShowQueryModal(false);
      setQueryNote('');
      setAlertMsg({ type: 'warning', text: 'Query sent to Master Data team for review.' });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaveLoading(false);
    }
  };

  const handleResolveQuery = async () => {
    setSaveLoading(true);
    try {
      await axios.post(`/api/skus/${selectedMatnr}/resolve-query`, {
        notes: 'Basic details updated and confirmed by Master Data team',
        raised_by: currentPersona.name
      });
      setAlertMsg({ type: 'success', text: 'Query marked as resolved.' });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaveLoading(false);
    }
  };

  const handleRequestChange = async () => {
    if (!changeNote) return;
    setSaveLoading(true);
    try {
      await axios.post(`/api/skus/${selectedMatnr}/views/${activeViewTab}/request-change`, {
        notes: changeNote,
        requested_by: currentPersona.name
      });
      setShowChangeModal(false);
      setChangeNote('');
      setAlertMsg({ type: 'info', text: 'Change request opened. Section is reopened for editing.' });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      alert(err.message);
    } finally {
      setSaveLoading(false);
    }
  };

  const handleCreateSkuSubmit = async () => {
    try {
      const res = await axios.post('/api/skus', {
        kind: newSkuKind,
        category_id: newSkuCat,
        created_by: currentPersona.name
      });
      setShowCreateModal(false);
      fetchSkus();
      openSkuStudio(res.data.matnr);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleGenerateEan = async (targetField) => {
    try {
      const res = await axios.post('/api/skus/generate-ean');
      setViewFormData(prev => ({ ...prev, [targetField]: res.data.ean }));
    } catch (err) {
      console.error(err);
    }
  };

  const handleGenerateVariants = async () => {
    try {
      await axios.post(`/api/skus/${selectedMatnr}/generate-variants`, {
        attribute_values: {
          capacity: ['3 L', '5 L', '7.5 L'],
          color: ['Black']
        }
      });
      setAlertMsg({ type: 'success', text: 'Variants created automatically with barcodes!' });
      refreshSkuDetail(selectedMatnr);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDownloadSapLoadFile = () => {
    downloadFile('/api/skus/export/sap-load-file', 'sap_material_load.csv');
  };

  const openChannelsTab = async () => {
    setMode('channels');
    try {
      const res = await axios.get('/api/skus/channels/overview');
      setChannelsOverview(res.data.channels || []);
    } catch (err) {
      console.error(err);
    }
  };

  const handleGenerateFeed = async (cid) => {
    try {
      const res = await axios.post(`/api/skus/channels/${cid}/generate-feed`);
      setFeedModalData(res.data);
      openChannelsTab();
    } catch (err) {
      alert(err.message);
    }
  };

  // Friendly status labels & badges
  const getStatusBadge = (st) => {
    switch (st) {
      case 'Approved': return 'bg-success text-white';
      case 'Pending approval': return 'bg-warning text-dark';
      case 'In review':
      case 'In enrichment': return 'bg-primary text-white';
      case 'Basic draft': return 'bg-secondary text-white';
      case 'Done': return 'bg-success text-white';
      case 'In Approval': return 'bg-warning text-dark border border-warning';
      case 'In progress': return 'bg-info text-dark';
      case 'To do': return 'bg-light text-dark border';
      case 'Query': return 'bg-danger text-white';
      case 'Rejected': return 'bg-danger text-white';
      case 'Returned': return 'bg-danger text-white';
      default: return 'bg-light text-muted border';
    }
  };

  const getStatusFriendlyName = (st) => {
    switch (st) {
      case 'Basic draft': return 'Draft';
      case 'In review':
      case 'In enrichment': return 'In Team Review';
      case 'Pending approval': return 'Pending Final Approval';
      case 'Approved': return 'Approved & Live';
      case 'In Approval': return 'In Approval';
      default: return st;
    }
  };

  // KPI Counts
  const totalCount = skus.length;
  const draftCount = skus.filter(s => s.status === 'Basic draft').length;
  const inReviewCount = skus.filter(s => s.status === 'In enrichment' || s.status === 'In review').length;
  const pendingCount = skus.filter(s => s.status === 'Pending approval').length;
  const approvedCount = skus.filter(s => s.status === 'Approved').length;

  // ==========================================================================
  // VIEW: MAIN LIST SCREEN
  // ==========================================================================
  if (mode === 'list') {
    return (
      <div className="container-fluid py-2 px-3">
        {/* Standard PageHeader with prominent BackButton */}
        <PageHeader
          title="Material Module"
          subtitle="Manage master materials, product variants, characteristics, catalogs, and sales streams."
          onBack={onBack}
          backLabel="Back"
          actions={
            materialTab === 'materials' ? (
              <div className="d-flex flex-wrap align-items-center gap-2">
                {/* Role Switcher Pill */}
                <div className="d-flex align-items-center bg-white px-2 py-1 rounded border shadow-sm">
                  <span className="small text-muted me-1" style={{ fontSize: '11px' }}>
                    <i className="fas fa-user-circle text-primary"></i> Role:
                  </span>
                  <select
                    className="form-select form-select-sm border-0 bg-transparent fw-semibold py-0 ps-1"
                    style={{ width: '235px', fontSize: '11.5px', cursor: 'pointer' }}
                    value={currentPersona.id}
                    onChange={e => setCurrentPersona(PERSONAS.find(p => p.id === e.target.value))}
                  >
                    {PERSONAS.map(p => (
                      <option key={p.id} value={p.id} style={{ fontSize: '12px' }}>{p.name}</option>
                    ))}
                  </select>
                </div>

                <button className="btn btn-outline-secondary btn-sm" onClick={openChannelsTab}>
                  <i className="fas fa-satellite-dish me-1"></i> Sales Channels
                </button>
                <button className="btn btn-outline-secondary btn-sm" onClick={() => setMode('hierarchies')}>
                  <i className="fas fa-sitemap me-1"></i> Hierarchies
                </button>
                <button className="btn btn-outline-primary btn-sm" onClick={handleDownloadSapLoadFile} title="Download CSV formatted for SAP Migration / LSMW">
                  <i className="fas fa-download me-1"></i> Export SAP File
                </button>
                <button className="btn btn-primary btn-sm px-3 shadow-sm fw-medium" onClick={() => setShowCreateModal(true)}>
                  <i className="fas fa-plus me-1"></i> New Material
                </button>
              </div>
            ) : null
          }
        />

        {/* Dynamic Catalog Tabs and Views */}
        <DynamicCatalog
          activeTab={materialTab}
          onTabChange={setMaterialTab}
          materialsCount={totalCount}
          materialsContent={
            <div>
              {/* 4 Simple KPI Cards (Hideable) */}
              {showKpis && (
          <div className="row g-3 mb-3">
            <div className="col-6 col-md-3">
              <div className="card shadow-sm border-0 rounded-3 p-3 bg-white">
                <div className="small text-muted text-uppercase fw-bold" style={{ fontSize: '11px' }}>All Products</div>
                <div className="d-flex justify-content-between align-items-baseline mt-1">
                  <h3 className="fw-bold mb-0 text-dark">{totalCount}</h3>
                  <span className="badge bg-light text-muted border">Total Registered</span>
                </div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="card shadow-sm border-0 rounded-3 p-3 bg-white">
                <div className="small text-muted text-uppercase fw-bold" style={{ fontSize: '11px' }}>In Draft</div>
                <div className="d-flex justify-content-between align-items-baseline mt-1">
                  <h3 className="fw-bold mb-0 text-secondary">{draftCount}</h3>
                  <span className="badge bg-light text-secondary border">Needs Initial Info</span>
                </div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="card shadow-sm border-0 rounded-3 p-3 bg-white">
                <div className="small text-muted text-uppercase fw-bold" style={{ fontSize: '11px' }}>In Team Review</div>
                <div className="d-flex justify-content-between align-items-baseline mt-1">
                  <h3 className="fw-bold mb-0 text-primary">{inReviewCount}</h3>
                  <span className="badge bg-primary-subtle text-primary border">Filling {VIEW_DEFS.length} Steps</span>
                </div>
              </div>
            </div>
            <div className="col-6 col-md-3">
              <div className="card shadow-sm border-0 rounded-3 p-3 bg-white">
                <div className="small text-muted text-uppercase fw-bold" style={{ fontSize: '11px' }}>Approved & Live</div>
                <div className="d-flex justify-content-between align-items-baseline mt-1">
                  <h3 className="fw-bold mb-0 text-success">{approvedCount}</h3>
                  <span className="badge bg-success-subtle text-success border">Ready in SAP</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Filters & Search Row */}
        <div className="card shadow-sm border-0 mb-3 rounded-3">
          <div className="card-body py-2 px-3">
            <div className="row g-2 align-items-center">
              <div className="col-md-5">
                <div className="input-group input-group-sm">
                  <span className="input-group-text bg-white"><i className="fas fa-search text-muted"></i></span>
                  <input
                    type="text"
                    className="form-control"
                    placeholder="Search by product name, code, brand, or barcode..."
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && fetchSkus()}
                  />
                  <button className="btn btn-outline-secondary" onClick={fetchSkus}>Search</button>
                </div>
              </div>

              <div className="col-md-7 d-flex justify-content-md-end gap-2 align-items-center">
                {/* Status Dropdown */}
                <select
                  className="form-select form-select-sm"
                  style={{ width: '175px' }}
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                >
                  <option value="All">Status: All</option>
                  <option value="Basic draft">Status: Draft</option>
                  <option value="In enrichment">Status: In Review</option>
                  <option value="Pending approval">Status: Pending Approval</option>
                  <option value="Approved">Status: Approved</option>
                </select>

                {/* Type Dropdown */}
                <select
                  className="form-select form-select-sm"
                  style={{ width: '135px' }}
                  value={kindFilter}
                  onChange={e => setKindFilter(e.target.value)}
                >
                  <option value="All">Type: All</option>
                  <option value="single">Single Item</option>
                  <option value="generic">Has Variants</option>
                </select>

                {/* Hide / Show Stats Button */}
                <button
                  className="btn btn-light text-secondary border shadow-sm d-flex align-items-center justify-content-center"
                  style={{ borderRadius: '6px', backgroundColor: showKpis ? '#f8f9fa' : '#ffffff', minWidth: '38px', height: '31px' }}
                  onClick={() => setShowKpis(!showKpis)}
                  title={showKpis ? 'Hide Stats' : 'Show Stats'}
                >
                  <i className={`fas fa-chart-bar ${showKpis ? 'text-primary' : 'text-muted'}`}></i>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Main Clean Table */}
        <div className="card shadow-sm border-0 rounded-3">
          <div className="table-responsive">
            <table className="table table-hover align-middle mb-0">
              <thead className="table-light small text-uppercase text-muted">
                <tr>
                  <th style={{ width: '130px' }}>Material Code</th>
                  <th>Product Name & Brand</th>
                  <th>Category</th>
                  <th>Type</th>
                  <th>Barcode (EAN-13)</th>
                  <th style={{ width: '160px' }}>Review Progress</th>
                  <th style={{ width: '130px' }}>Status</th>
                  <th className="text-end" style={{ width: '110px' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan="8" className="text-center py-5">
                      <div className="spinner-border spinner-border-sm text-primary me-2"></div>
                      Loading materials...
                    </td>
                  </tr>
                ) : skus.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="text-center py-5 text-muted">
                      <i className="fas fa-box-open fa-3x mb-3 d-block text-secondary"></i>
                      No materials found matching this filter.
                    </td>
                  </tr>
                ) : (
                  skus.map(item => (
                    <tr key={item.matnr} style={{ cursor: 'pointer' }} onClick={() => openSkuStudio(item.matnr)}>
                      <td>
                        <span className="font-monospace fw-bold text-primary">{item.matnr}</span>
                        {item.mtart && (
                          <div className="small text-muted" style={{ fontSize: '10px' }}>
                            {item.mtart === 'FERT' ? 'Finished Good' : 'Trading Good'}
                          </div>
                        )}
                      </td>
                      <td>
                        <div className="fw-semibold text-dark">{item.maktx || '—'}</div>
                        <div className="small text-muted">
                          {item.brand && <span className="badge bg-light text-dark border me-1">{item.brand}</span>}
                        </div>
                      </td>
                      <td>
                        <div className="small fw-medium text-dark">{item.category_name || 'Cookware'}</div>
                        <div className="text-muted" style={{ fontSize: '11px' }}>Group: {item.matkl || '—'}</div>
                      </td>
                      <td>
                        {item.kind === 'generic' ? (
                          <span className="badge bg-purple-subtle text-primary border" style={{ backgroundColor: '#F0EDFC' }}>
                            <i className="fas fa-layer-group me-1"></i> {item.variant_count || 3} Variants
                          </span>
                        ) : (
                          <span className="badge bg-light text-muted border">
                            <i className="fas fa-cube me-1"></i> Single Item
                          </span>
                        )}
                      </td>
                      <td>
                        <span className="font-monospace small">
                          {item.ean11 ? (
                            <span className="text-success"><i className="fas fa-barcode me-1"></i>{item.ean11}</span>
                          ) : item.kind === 'generic' ? (
                            <span className="text-muted small">Per-Variant Barcodes</span>
                          ) : (
                            <span className="text-danger small"><i className="fas fa-exclamation-triangle me-1"></i>Needs Barcode</span>
                          )}
                        </span>
                      </td>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <div className="progress flex-grow-1" style={{ height: '7px' }}>
                            <div
                              className={`progress-bar ${item.views_done === item.views_total ? 'bg-success' : 'bg-primary'}`}
                              style={{ width: `${(item.views_done / (item.views_total || 1)) * 100}%` }}
                            ></div>
                          </div>
                          <span className="small fw-semibold text-muted">{item.views_done}/{item.views_total} Done</span>
                        </div>
                      </td>
                      <td>
                        <span className={`badge rounded-pill ${getStatusBadge(item.status)}`}>
                          {getStatusFriendlyName(item.status)}
                        </span>
                      </td>
                      <td className="text-end">
                        <button
                          className="btn btn-outline-primary btn-sm px-3"
                          onClick={(e) => { e.stopPropagation(); openSkuStudio(item.matnr); }}
                        >
                          View / Edit <i className="fas fa-chevron-right ms-1"></i>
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
    }
  />

        {/* Simple Create SKU Modal */}
        {showCreateModal && (
          <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
            <div className="modal-dialog modal-dialog-centered">
              <div className="modal-content border-0 shadow">
                <div className="modal-header">
                  <h5 className="modal-title fw-bold">Add New Material</h5>
                  <button className="btn-close" onClick={() => setShowCreateModal(false)}></button>
                </div>
                <div className="modal-body">
                  <label className="form-label small fw-bold">Does this product come in multiple sizes or colors?</label>
                  <div className="row g-2 mb-3">
                    <div className="col-6">
                      <div
                        className={`card h-100 p-3 text-center border-2 ${newSkuKind === 'single' ? 'border-primary bg-light' : 'border-light'}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setNewSkuKind('single')}
                      >
                        <i className="fas fa-cube fa-2x text-primary mb-2"></i>
                        <div className="fw-bold">Single Product</div>
                        <div className="small text-muted">1 distinct product with its own barcode & price</div>
                      </div>
                    </div>
                    <div className="col-6">
                      <div
                        className={`card h-100 p-3 text-center border-2 ${newSkuKind === 'generic' ? 'border-primary bg-light' : 'border-light'}`}
                        style={{ cursor: 'pointer' }}
                        onClick={() => setNewSkuKind('generic')}
                      >
                        <i className="fas fa-layer-group fa-2x text-primary mb-2"></i>
                        <div className="fw-bold">Product with Variants</div>
                        <div className="small text-muted">Multiple sizes (e.g. 3L, 5L) or colors under one item</div>
                      </div>
                    </div>
                  </div>

                  <div className="mb-2">
                    <label className="form-label small fw-bold">Category</label>
                    <select
                      className="form-select"
                      value={newSkuCat}
                      onChange={e => setNewSkuCat(e.target.value)}
                    >
                      {metadata?.categories?.filter(c => c.level === 3).map(c => (
                        <option key={c.id} value={c.id}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="modal-footer">
                  <button className="btn btn-light" onClick={() => setShowCreateModal(false)}>Cancel</button>
                  <button className="btn btn-primary" onClick={handleCreateSkuSubmit}>
                    Create & Open Editor <i className="fas fa-arrow-right ms-1"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'hierarchies') return <MaterialHierarchies onBack={() => setMode('list')} />;

  // ==========================================================================
  // VIEW: CHANNELS OVERVIEW
  // ==========================================================================
  if (mode === 'channels') {
    return (
      <div className="container-fluid py-2 px-3">
        <PageHeader
          title="Sales Channels & Product Feeds"
          subtitle="Publish approved materials to Amazon, Flipkart, D2C, and B2B portals."
          onBack={() => setMode('list')}
          backLabel="Back"
        />

        <div className="row g-3">
          {channelsOverview.map(ch => (
            <div key={ch.id} className="col-md-6 col-lg-3">
              <div className="card h-100 shadow-sm border-0 rounded-3">
                <div className="card-body">
                  <div className="d-flex justify-content-between align-items-center mb-2">
                    <h5 className="fw-bold mb-0">{ch.name}</h5>
                    <span className="badge bg-success">Connected</span>
                  </div>
                  <div className="small text-muted mb-2">
                    <b>Pricing Formula:</b> {ch.pricing_rule}
                  </div>
                  <div className="small text-muted mb-3">
                    <b>Approved Materials Ready:</b> <span className="badge bg-primary rounded-pill">{ch.allocated_skus}</span>
                  </div>

                  <button
                    className="btn btn-outline-primary btn-sm w-100"
                    onClick={() => handleGenerateFeed(ch.id)}
                  >
                    <i className="fas fa-sync-alt me-1"></i> Generate Feed File
                  </button>

                  {ch.latest_feed && (
                    <div className="mt-3 pt-2 border-top small text-muted">
                      <div>Last generated: {new Date(ch.latest_feed.generated_at).toLocaleTimeString()}</div>
                      <div>Contains {ch.latest_feed.sku_count} products</div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {feedModalData && (
          <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
            <div className="modal-dialog modal-lg modal-dialog-centered">
              <div className="modal-content border-0 shadow">
                <div className="modal-header">
                  <h5 className="modal-title fw-bold">Live Feed: {feedModalData.feed_name}</h5>
                  <button className="btn-close" onClick={() => setFeedModalData(null)}></button>
                </div>
                <div className="modal-body">
                  <p className="small text-muted">Products in feed: <b>{feedModalData.sku_count}</b></p>
                  <pre className="bg-light p-3 rounded font-monospace small" style={{ maxHeight: '300px', overflowY: 'auto' }}>
                    {feedModalData.csv}
                  </pre>
                </div>
                <div className="modal-footer">
                  <a
                    className="btn btn-success btn-sm"
                    href={`data:text/csv;charset=utf-8,${encodeURIComponent(feedModalData.csv)}`}
                    download={feedModalData.feed_name}
                  >
                    <i className="fas fa-download me-1"></i> Download CSV File
                  </a>
                  <button className="btn btn-secondary btn-sm" onClick={() => setFeedModalData(null)}>Close</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ==========================================================================
  // VIEW: PRODUCT DETAIL & STEPS
  // ==========================================================================
  const currentViewDef = VIEW_DEFS.find(v => v.id === activeViewTab);
  const currentViewStatus = skuDetail?.view_statuses?.find(vs => vs.view_id === activeViewTab);
  const isApprover = currentPersona.id === 'GOV';
  const isMDM = currentPersona.id === 'MDM';
  const skuStatus = skuDetail?.sku?.status || 'Basic draft';

  return (
    <div className="container-fluid py-2 px-3">
      {/* Top Header with prominent Back button returning to list */}
      <PageHeader
        title={`${skuDetail?.sku?.matnr || ''} — ${skuDetail?.views?.basic?.maktx || 'New Material'}`}
        subtitle={`Category: ${skuDetail?.category?.name || 'Cookware'} · Product Type: ${skuDetail?.sku?.kind === 'generic' ? 'Has Variants' : 'Single Item'}`}
        onBack={() => setMode('list')}
        backLabel="Back"
        actions={
          <div className="d-flex align-items-center bg-white px-2 py-1 rounded border shadow-sm">
            <span className="small text-muted me-1" style={{ fontSize: '11px' }}>
              <i className="fas fa-user-circle text-primary"></i> Role:
            </span>
            <select
              className="form-select form-select-sm border-0 bg-transparent fw-semibold py-0 ps-1"
              style={{ width: '235px', fontSize: '11.5px', cursor: 'pointer' }}
              value={currentPersona.id}
              onChange={e => {
                const p = PERSONAS.find(x => x.id === e.target.value);
                if (p) {
                  setCurrentPersona(p);
                  if (p.defaultView && p.defaultView !== 'all') {
                    switchViewTab(p.defaultView);
                  }
                }
              }}
            >
              {PERSONAS.map(p => (
                <option key={p.id} value={p.id} style={{ fontSize: '12px' }}>{p.name}</option>
              ))}
            </select>
          </div>
        }
      />

      {/* Clean Workflow Action Bar */}
      <div className="card shadow-sm border-0 mb-3 rounded-3" style={{ borderLeft: '4px solid #0d6efd' }}>
        <div className="card-body py-2 px-3 d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div className="d-flex align-items-center gap-3">
            <span className="fw-bold small text-dark">
              Status: <span className={`badge ${getStatusBadge(skuStatus)}`}>{getStatusFriendlyName(skuStatus)}</span>
            </span>
            <span className="small text-muted">
              {skuStatus === 'Basic draft' && '📌 Step 1: Master Data Management (MDM) in progress. Complete Basic Info and submit for approval.'}
              {(skuStatus === 'In review' || skuStatus === 'In enrichment') && '📌 Multi-department review in progress. Complete eligible steps sequentially to progress through every step.'}
              {skuStatus === 'Pending approval' && !isApprover && '📌 All steps are complete! Switch Role (top-right) to "Governance Approver (GOV)" to approve.'}
              {skuStatus === 'Pending approval' && isApprover && '📌 Ready for final approval: review all sections and click "Final Release (SAP & Channels)".'}
              {skuStatus === 'Approved' && '✅ Approved & Live: ready for SAP Migration Export and Sales Channel Feeds.'}
            </span>
          </div>

          <div className="d-flex align-items-center gap-2">
            {/* When step is locked waiting for previous step */}
            {currentViewStatus?.status === 'Not started' && (
              <span className="badge bg-secondary-subtle text-secondary border px-2 py-1 small">
                <i className="fas fa-lock me-1"></i> Locked (Waiting for previous step approval)
              </span>
            )}

            {/* When current section is in workflow approval */}
            {currentViewStatus?.status === 'In Approval' && (
              <>
                <span className="badge bg-warning text-dark border border-warning px-2 py-1 small">
                  <i className="fas fa-clock me-1"></i> In Approval {currentViewStatus?.request_id ? `(Req #${currentViewStatus.request_id})` : ''}
                </span>
                <button className="btn btn-success btn-sm px-3 shadow-sm fw-medium" onClick={() => handleApproveWorkflow(activeViewTab)} disabled={saveLoading} title="Approve this workflow step">
                  <i className="fas fa-check-circle me-1"></i> Approve Step
                </button>
                <button className="btn btn-outline-danger btn-sm px-2" onClick={() => handleRejectWorkflow(activeViewTab)} disabled={saveLoading} title="Reject this workflow step">
                  <i className="fas fa-times-circle me-1"></i> Reject Step
                </button>
              </>
            )}

            {/* When section is eligible to be submitted (To do, In progress, or Rejected) */}
            {['To do', 'In progress', 'Rejected'].includes(currentViewStatus?.status) && (
              <>
                <button className="btn btn-primary btn-sm px-3 shadow-sm fw-medium" onClick={() => (activeViewTab === 'basic' && skuStatus === 'Basic draft' ? handleSubmitBasic() : handleSubmitWorkflow(activeViewTab))} disabled={saveLoading}>
                  <i className="fas fa-paper-plane me-1"></i> Submit for Approval
                </button>
                <button className="btn btn-outline-success btn-sm px-2" onClick={() => handleCompleteView(activeViewTab)} disabled={saveLoading} title="Directly complete without workflow">
                  <i className="fas fa-check me-1"></i> Quick Done
                </button>
              </>
            )}

            {/* Section is Done */}
            {currentViewStatus?.status === 'Done' && (
              <span className="badge bg-success-subtle text-success border border-success px-3 py-1 fw-semibold">
                <i className="fas fa-check-circle me-1"></i> Step Approved & Done
              </span>
            )}

            {currentViewStatus?.status === 'Query' && isMDM && (
              <button className="btn btn-danger btn-sm px-3" onClick={handleResolveQuery}>
                <i className="fas fa-check me-1"></i> Resolve Query
              </button>
            )}

            {currentViewStatus?.status === 'To do' && currentViewStatus?.status !== 'Query' && (
              <button className="btn btn-outline-secondary btn-sm" onClick={() => setShowQueryModal(true)} title="Ask a question about this section">
                <i className="fas fa-question-circle me-1"></i> Ask Query
              </button>
            )}

            {skuStatus === 'Pending approval' && isApprover && (
              <>
                <button className="btn btn-success btn-sm px-3 shadow-sm fw-semibold" onClick={handleApprove} disabled={saveLoading}>
                  <i className="fas fa-check-double me-1"></i> Final Release (SAP & Channels)
                </button>
                <button className="btn btn-outline-danger btn-sm px-3" onClick={() => setShowRejectModal(true)}>
                  <i className="fas fa-undo me-1"></i> Request Changes
                </button>
              </>
            )}

            {skuStatus === 'Approved' && (
              <button className="btn btn-outline-warning btn-sm" onClick={() => setShowChangeModal(true)}>
                <i className="fas fa-edit me-1"></i> Request Changes on Section
              </button>
            )}
          </div>
        </div>
      </div>

      {alertMsg && (
        <div className={`alert alert-${alertMsg.type} alert-dismissible fade show shadow-sm py-2`} role="alert">
          <pre className="mb-0 font-monospace small" style={{ whiteSpace: 'pre-wrap' }}>{alertMsg.text}</pre>
          <button type="button" className="btn-close" onClick={() => setAlertMsg(null)}></button>
        </div>
      )}

      {/* Step tabs */}
      <ul className="nav nav-pills mb-3 border-bottom pb-2 gap-1 flex-wrap">
        {VIEW_DEFS.map(v => {
          const vs = skuDetail?.view_statuses?.find(s => s.view_id === v.id);
          const st = vs?.status || 'Not started';
          const isLocked = st === 'Not started';
          return (
            <li className="nav-item" key={v.id}>
              <button
                className={`nav-link btn-sm d-flex align-items-center gap-2 ${activeViewTab === v.id ? 'active' : 'bg-light text-dark border'}`}
                onClick={() => switchViewTab(v.id)}
              >
                <span>{v.label}</span>
                <span className={`badge rounded-pill ${getStatusBadge(st)}`} style={{ fontSize: '9px' }}>
                  {isLocked ? '🔒 Locked' : st}
                </span>
              </button>
            </li>
          );
        })}
        <li className="nav-item ms-auto">
          <button
            className={`nav-link btn-sm ${activeViewTab === 'channels' ? 'active' : 'bg-light text-dark border'}`}
            onClick={() => setActiveViewTab('channels')}
          >
            <i className="fas fa-satellite-dish me-1"></i> Sales Channels ({skuDetail?.channel_allocations?.length || 0})
          </button>
        </li>
        <li className="nav-item">
          <button
            className={`nav-link btn-sm ${activeViewTab === 'history' ? 'active' : 'bg-light text-dark border'}`}
            onClick={() => setActiveViewTab('history')}
          >
            <i className="fas fa-history me-1"></i> History Log
          </button>
        </li>
      </ul>

      {/* View Card Content */}
      <div className="card shadow-sm border-0 rounded-3 mb-4">
        <div className="card-header bg-white py-3 border-bottom d-flex justify-content-between align-items-center">
          <div>
            <div className="d-flex align-items-center gap-2">
              <h5 className="fw-bold mb-0 text-dark">{currentViewDef?.label || activeViewTab}</h5>
              <span className={`badge ${getStatusBadge(currentViewStatus?.status || 'Not started')}`} style={{ fontSize: '11px' }}>
                {currentViewStatus?.status || 'Not started'}
                {currentViewStatus?.request_id ? ` · Req #${currentViewStatus.request_id}` : ''}
              </span>
              {currentViewStatus?.workflow_id && (
                <span className="badge bg-light text-secondary border" style={{ fontSize: '11px' }}>
                  <i className="fas fa-sitemap me-1"></i> Workflow #{currentViewStatus.workflow_id}
                </span>
              )}
            </div>
            <span className="small text-muted">{currentViewDef?.sub} · Handled by: <b>{currentViewDef?.team} Team</b></span>
          </div>

          {activeViewTab !== 'channels' && activeViewTab !== 'history' && (
            <div className="d-flex align-items-center gap-2">
              {currentViewStatus?.status !== 'Done' && currentViewStatus?.status !== 'Not started' && (
                <button className="btn btn-outline-secondary btn-sm px-3" onClick={handleSaveView} disabled={saveLoading} title="Save draft values">
                  <i className="fas fa-save me-1"></i> Save Draft
                </button>
              )}
              {['To do', 'In progress', 'Rejected'].includes(currentViewStatus?.status) && (
                <button className="btn btn-primary btn-sm px-3 shadow-sm fw-medium" onClick={() => (activeViewTab === 'basic' && skuStatus === 'Basic draft' ? handleSubmitBasic() : handleSubmitWorkflow(activeViewTab))} disabled={saveLoading}>
                  <i className="fas fa-paper-plane me-1"></i> Submit for Approval
                </button>
              )}
              {currentViewStatus?.status === 'In Approval' && (
                <button className="btn btn-success btn-sm px-3 shadow-sm fw-medium" onClick={() => handleApproveWorkflow(activeViewTab)} disabled={saveLoading}>
                  <i className="fas fa-check-circle me-1"></i> Approve Step
                </button>
              )}
            </div>
          )}
        </div>

        <div className="card-body p-4">
          {detailLoading ? (
            <div className="text-center py-5">
              <div className="spinner-border spinner-border-sm text-primary me-2"></div>
              Loading section details...
            </div>
          ) : (
            <>
              {currentViewStatus?.status === 'Not started' && (
                <div className="alert alert-light border border-warning-subtle bg-warning-subtle text-dark d-flex align-items-center gap-2 mb-3 py-2 px-3 rounded-2">
                  <i className="fas fa-lock text-warning fs-5"></i>
                  <div>
                    <span className="fw-semibold">This step is locked.</span>
                    <span className="small text-muted ms-2">
                      The previous department step must be submitted and approved before this section becomes eligible for review.
                    </span>
                  </div>
                </div>
              )}
              {/* SECTION 1: BASIC INFO */}
              {activeViewTab === 'basic' && (
                <div className="row g-3">
                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Material Type</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.mtart || 'FERT'}
                      onChange={e => setViewFormData({ ...viewFormData, mtart: e.target.value })}
                    >
                      <option value="FERT">Finished Good (Made In-House)</option>
                      <option value="HAWA">Trading Good (Bought-In)</option>
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-bold d-flex justify-content-between">
                      <span>Product Description (Invoices & Labels) *</span>
                      <span className={`${(viewFormData.maktx?.length || 0) > 40 ? 'text-danger' : 'text-muted'}`}>
                        {viewFormData.maktx?.length || 0}/40 characters
                      </span>
                    </label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      maxLength={40}
                      value={viewFormData.maktx || ''}
                      onChange={e => setViewFormData({ ...viewFormData, maktx: e.target.value })}
                    />
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Brand *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.brand || ''}
                      onChange={e => setViewFormData({ ...viewFormData, brand: e.target.value })}
                    />
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Model / Style Code</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.mfrpn || ''}
                      onChange={e => setViewFormData({ ...viewFormData, mfrpn: e.target.value })}
                    />
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Old / Legacy Code</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.bismt || ''}
                      onChange={e => setViewFormData({ ...viewFormData, bismt: e.target.value })}
                    />
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Base Unit (UoM)</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.meins || 'EA'}
                      onChange={e => setViewFormData({ ...viewFormData, meins: e.target.value })}
                    >
                      <option value="EA">EA - Each</option>
                      <option value="PC">PC - Piece</option>
                      <option value="SET">SET - Set</option>
                    </select>
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Material Status</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.mstae || 'NP'}
                      onChange={e => setViewFormData({ ...viewFormData, mstae: e.target.value })}
                    >
                      <option value="NP">New Product (Setup)</option>
                      <option value="Active">Active (Ready)</option>
                      <option value="BP">Blocked for Purchasing</option>
                      <option value="BS">Blocked for Sales</option>
                      <option value="PO">Phase Out</option>
                    </select>
                  </div>

                  {/* Weights & Dimensions */}
                  <div className="col-12 mt-4">
                    <h6 className="fw-bold text-dark border-bottom pb-2">Weight & Packaging Dimensions</h6>
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Gross Weight (kg)</label>
                    <input
                      type="number"
                      step="0.001"
                      className="form-control form-control-sm"
                      value={viewFormData.brgew || ''}
                      onChange={e => setViewFormData({ ...viewFormData, brgew: e.target.value })}
                    />
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Net Weight (kg) &le; Gross</label>
                    <input
                      type="number"
                      step="0.001"
                      className="form-control form-control-sm"
                      value={viewFormData.ntgew || ''}
                      onChange={e => setViewFormData({ ...viewFormData, ntgew: e.target.value })}
                    />
                  </div>

                  <div className="col-md-2">
                    <label className="form-label small fw-bold">Length (cm)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="form-control form-control-sm"
                      value={viewFormData.laeng || ''}
                      onChange={e => setViewFormData({ ...viewFormData, laeng: e.target.value })}
                    />
                  </div>

                  <div className="col-md-2">
                    <label className="form-label small fw-bold">Width (cm)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="form-control form-control-sm"
                      value={viewFormData.breit || ''}
                      onChange={e => setViewFormData({ ...viewFormData, breit: e.target.value })}
                    />
                  </div>

                  <div className="col-md-2">
                    <label className="form-label small fw-bold">Height (cm)</label>
                    <input
                      type="number"
                      step="0.1"
                      className="form-control form-control-sm"
                      value={viewFormData.hoehe || ''}
                      onChange={e => setViewFormData({ ...viewFormData, hoehe: e.target.value })}
                    />
                  </div>

                  {/* Barcode & Variants */}
                  <div className="col-12 mt-4">
                    <h6 className="fw-bold text-dark border-bottom pb-2">
                      {skuDetail?.sku?.kind === 'generic' ? 'Product Variants' : 'Barcode (EAN-13 / GTIN)'}
                    </h6>
                  </div>

                  {skuDetail?.sku?.kind === 'single' ? (
                    <div className="col-md-6">
                      <label className="form-label small fw-bold">EAN-13 Barcode</label>
                      <div className="input-group input-group-sm">
                        <input
                          type="text"
                          className="form-control font-monospace"
                          value={viewFormData.ean11 || ''}
                          onChange={e => setViewFormData({ ...viewFormData, ean11: e.target.value })}
                        />
                        <button className="btn btn-outline-primary" onClick={() => handleGenerateEan('ean11')}>
                          Generate Barcode
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="col-12">
                      <div className="d-flex justify-content-between align-items-center mb-2">
                        <span className="small text-muted">
                          Generated size & color variants with their individual barcodes and prices:
                        </span>
                        <button className="btn btn-outline-primary btn-sm" onClick={handleGenerateVariants}>
                          <i className="fas fa-magic me-1"></i> Auto-Generate Variants
                        </button>
                      </div>

                      <table className="table table-sm table-bordered align-middle">
                        <thead className="table-light small">
                          <tr>
                            <th>Variant Code</th>
                            <th>Variant Name</th>
                            <th>Attributes</th>
                            <th>Barcode (EAN-13)</th>
                            <th>MRP (₹)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {skuDetail?.variants?.map(v => (
                            <tr key={v.id}>
                              <td className="font-monospace fw-bold">{v.variant_matnr}</td>
                              <td>{v.variant_title}</td>
                              <td><span className="badge bg-light text-dark border">{v.attributes_json}</span></td>
                              <td className="font-monospace">{v.ean || 'Missing'}</td>
                              <td>₹{v.mrp || '0.00'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeViewTab === 'hierarchy' && <HierarchyStep data={viewFormData} onChange={setViewFormData} disabled={['Done', 'Not started'].includes(currentViewStatus?.status)} />}
              {activeViewTab === 'packing' && <PackingStep data={viewFormData} onChange={setViewFormData} disabled={['Done', 'Not started'].includes(currentViewStatus?.status)} baseUnit={skuDetail?.views?.basic?.meins} />}

              {/* SECTION 2: IMAGES & DETAILS */}
              {activeViewTab === 'content' && (
                <div className="row g-3">
                  <div className="col-md-12">
                    <label className="form-label small fw-bold">Channel Title (Max 200)</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.c_title || ''}
                      onChange={e => setViewFormData({ ...viewFormData, c_title: e.target.value })}
                    />
                  </div>

                  <div className="col-md-12">
                    <label className="form-label small fw-bold">Short Summary (Max 250)</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.c_short || ''}
                      onChange={e => setViewFormData({ ...viewFormData, c_short: e.target.value })}
                    />
                  </div>

                  <div className="col-md-12">
                    <label className="form-label small fw-bold">Full Product Description</label>
                    <textarea
                      rows={3}
                      className="form-control form-control-sm font-monospace"
                      value={viewFormData.c_long || ''}
                      onChange={e => setViewFormData({ ...viewFormData, c_long: e.target.value })}
                    ></textarea>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-bold">Net Quantity (e.g. 1 N or 1 Set) *</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.c_netqty || ''}
                      onChange={e => setViewFormData({ ...viewFormData, c_netqty: e.target.value })}
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-bold">Manufacturer / Legal Address</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.c_mfr || ''}
                      onChange={e => setViewFormData({ ...viewFormData, c_mfr: e.target.value })}
                    />
                  </div>

                  <div className="col-md-12">
                    <label className="form-label small fw-bold">Key Feature Bullets (1 per line, Min 3 required) *</label>
                    <textarea
                      rows={4}
                      className="form-control form-control-sm"
                      placeholder="Durable 5-layer non-stick granite coating&#10;Ergonomic heat-resistant soft-touch handle&#10;Induction and gas stove compatible"
                      value={(() => {
                        const b = viewFormData.bullets;
                        if (Array.isArray(b)) return b.join('\n');
                        if (typeof b === 'string') {
                          if (b.trim().startsWith('[') && b.trim().endsWith(']')) {
                            try {
                              const parsed = JSON.parse(b);
                              if (Array.isArray(parsed)) return parsed.join('\n');
                            } catch (_) {}
                          }
                          return b;
                        }
                        return '';
                      })()}
                      onChange={e => setViewFormData({ ...viewFormData, bullets: e.target.value })}
                    ></textarea>
                    <div className="form-text text-muted" style={{ fontSize: '11px' }}>
                      Enter each bullet point on a separate line. The system automatically packages them for Amazon, Flipkart, and catalog exports.
                    </div>
                  </div>
                </div>
              )}

              {/* SECTION 3: PURCHASING */}
              {activeViewTab === 'purchasing' && (
                <div className="row g-3">
                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Purchasing Group</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.ekgrp || 'P01'}
                      onChange={e => setViewFormData({ ...viewFormData, ekgrp: e.target.value })}
                    >
                      <option value="P01">P01 - Cookware</option>
                      <option value="P02">P02 - Appliances</option>
                      <option value="P03">P03 - Gas Stoves</option>
                    </select>
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Order Packaging Unit</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.bstme || 'CAR'}
                      onChange={e => setViewFormData({ ...viewFormData, bstme: e.target.value })}
                    >
                      <option value="CAR">CAR - Carton</option>
                      <option value="PAL">PAL - Pallet</option>
                      <option value="EA">EA - Each</option>
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-bold">Preferred Supplier / Vendor</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.lifnr || ''}
                      onChange={e => setViewFormData({ ...viewFormData, lifnr: e.target.value })}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Net Purchase Cost (₹) &le; Dealer Price</label>
                    <input
                      type="number"
                      step="0.01"
                      className="form-control form-control-sm"
                      value={viewFormData.netpr || ''}
                      onChange={e => setViewFormData({ ...viewFormData, netpr: e.target.value })}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Delivery Lead Time (Days)</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={viewFormData.plifz || 7}
                      onChange={e => setViewFormData({ ...viewFormData, plifz: e.target.value })}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Country of Origin</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.herkl || 'IN'}
                      onChange={e => setViewFormData({ ...viewFormData, herkl: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* SECTION 4: SALES & PRICING */}
              {activeViewTab === 'sales' && (
                <div className="row g-3">
                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Sales Org</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.vkorg || '1000'}
                      onChange={e => setViewFormData({ ...viewFormData, vkorg: e.target.value })}
                    >
                      <option value="1000">1000 - Domestic</option>
                      <option value="2000">2000 - Export</option>
                    </select>
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Delivering Plant</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.dwerk || '1100'}
                      onChange={e => setViewFormData({ ...viewFormData, dwerk: e.target.value })}
                    >
                      <option value="1100">1100 - South Plant</option>
                      <option value="1200">1200 - North DC</option>
                    </select>
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Maximum Retail Price (MRP) (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="form-control form-control-sm"
                      value={viewFormData.mrp || ''}
                      onChange={e => setViewFormData({ ...viewFormData, mrp: e.target.value })}
                    />
                  </div>

                  <div className="col-md-3">
                    <label className="form-label small fw-bold">Dealer Price (₹) &le; MRP</label>
                    <input
                      type="number"
                      step="0.01"
                      className="form-control form-control-sm"
                      value={viewFormData.dlp || ''}
                      onChange={e => setViewFormData({ ...viewFormData, dlp: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* SECTION 5: PLANT & PLANNING */}
              {activeViewTab === 'plant' && (
                <div className="row g-3">
                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Plant</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.werks || '1100'}
                      onChange={e => setViewFormData({ ...viewFormData, werks: e.target.value })}
                    >
                      <option value="1100">1100 - Main Plant</option>
                      <option value="1200">1200 - North DC</option>
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Procurement Type</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.beskz || 'E'}
                      onChange={e => setViewFormData({ ...viewFormData, beskz: e.target.value })}
                    >
                      <option value="E">E - In-house Manufactured</option>
                      <option value="F">F - External Bought-in</option>
                      <option value="X">X - Both (Hybrid)</option>
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">MRP Planning Type</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.dismm || 'PD'}
                      onChange={e => setViewFormData({ ...viewFormData, dismm: e.target.value })}
                    >
                      <option value="PD">PD - Standard MRP</option>
                      <option value="VB">VB - Reorder Point</option>
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-bold">Profit Centre</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.prctr || 'PC_COOKWARE'}
                      onChange={e => setViewFormData({ ...viewFormData, prctr: e.target.value })}
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-bold">Safety Stock Buffer</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={viewFormData.eisbe || 10}
                      onChange={e => setViewFormData({ ...viewFormData, eisbe: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* SECTION 6: WAREHOUSE & BINS */}
              {activeViewTab === 'warehouse' && (
                <div className="row g-3">
                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Storage Location</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.lgfsb || 'FG01'}
                      onChange={e => setViewFormData({ ...viewFormData, lgfsb: e.target.value })}
                    >
                      <option value="FG01">FG01 - Finished Goods</option>
                      <option value="TR01">TR01 - Trading Goods</option>
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Warehouse Number</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      value={viewFormData.lgnum || 'W01'}
                      onChange={e => setViewFormData({ ...viewFormData, lgnum: e.target.value })}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Fixed Pick Bin Coordinate</label>
                    <input
                      type="text"
                      className="form-control form-control-sm"
                      placeholder="e.g. A-12-04-B"
                      value={viewFormData.lgpla || ''}
                      onChange={e => setViewFormData({ ...viewFormData, lgpla: e.target.value })}
                    />
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-bold">Pallet Storage Type</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.lety1 || 'E1'}
                      onChange={e => setViewFormData({ ...viewFormData, lety1: e.target.value })}
                    >
                      <option value="E1">E1 - Euro Pallet (1200x800)</option>
                      <option value="P1">P1 - Industrial Pallet</option>
                      <option value="CT">CT - Carton</option>
                    </select>
                  </div>

                  <div className="col-md-6">
                    <label className="form-label small fw-bold">Items per Pallet</label>
                    <input
                      type="number"
                      className="form-control form-control-sm"
                      value={viewFormData.lhmg1 || 24}
                      onChange={e => setViewFormData({ ...viewFormData, lhmg1: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* SECTION 7: COSTING & FINANCE */}
              {activeViewTab === 'finance' && (
                <div className="row g-3">
                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Valuation Class</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.bklas || '7920'}
                      onChange={e => setViewFormData({ ...viewFormData, bklas: e.target.value })}
                    >
                      <option value="7920">7920 - Finished Goods</option>
                      <option value="3100">3100 - Trading Goods</option>
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Price Control</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.vprsv || 'S'}
                      onChange={e => setViewFormData({ ...viewFormData, vprsv: e.target.value })}
                    >
                      <option value="S">S - Standard Price (BOM Rollup)</option>
                      <option value="V">V - Moving Average</option>
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Standard Cost Price (₹)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="form-control form-control-sm"
                      value={viewFormData.stprs || ''}
                      onChange={e => setViewFormData({ ...viewFormData, stprs: e.target.value })}
                    />
                  </div>
                </div>
              )}

              {/* SECTION 8: TAX & GST */}
              {activeViewTab === 'tax' && (
                <div className="row g-3">
                  <div className="col-md-4">
                    <label className="form-label small fw-bold">HSN Code (Exactly 8 Digits) *</label>
                    <input
                      type="text"
                      maxLength={8}
                      className="form-control form-control-sm font-monospace"
                      value={viewFormData.steuc || ''}
                      onChange={e => setViewFormData({ ...viewFormData, steuc: e.target.value })}
                    />
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">GST Tax Rate Slab</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.gst || '18%'}
                      onChange={e => setViewFormData({ ...viewFormData, gst: e.target.value })}
                    >
                      <option value="0%">0% - Exempt</option>
                      <option value="5%">5% - Concessional</option>
                      <option value="18%">18% - Standard Cookware & Appliances</option>
                      <option value="40%">40% - Luxury / Surcharge</option>
                    </select>
                  </div>

                  <div className="col-md-4">
                    <label className="form-label small fw-bold">Tax Classification</label>
                    <select
                      className="form-select form-select-sm"
                      value={viewFormData.taxm1 || '1'}
                      onChange={e => setViewFormData({ ...viewFormData, taxm1: e.target.value })}
                    >
                      <option value="1">1 - Taxable</option>
                      <option value="0">0 - Non-Taxable / Exempt</option>
                    </select>
                  </div>
                </div>
              )}

              {/* SALES CHANNELS TAB */}
              {activeViewTab === 'channels' && (
                <div>
                  <h6 className="fw-bold mb-3">Sales Channel Status & Prerequisites</h6>
                  <table className="table table-sm table-hover align-middle">
                    <thead className="table-light small">
                      <tr>
                        <th>Channel Name</th>
                        <th>Pricing Rule</th>
                        <th>Readiness Status</th>
                        <th>Listing Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {skuDetail?.channel_allocations?.map(ca => (
                        <tr key={ca.id}>
                          <td className="fw-semibold">{ca.channel_name}</td>
                          <td>{ca.pricing_rule}</td>
                          <td>
                            <span className="badge bg-success me-1">Title Ready</span>
                            <span className="badge bg-success me-1">3+ Bullets</span>
                            <span className="badge bg-success me-1">Barcode OK</span>
                            <span className="badge bg-success">HSN 8-digit</span>
                          </td>
                          <td>
                            <span className="badge bg-success">Ready for Feed</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* AUDIT LOG TAB */}
              {activeViewTab === 'history' && (
                <div>
                  <h6 className="fw-bold mb-3">Material History & Approvals</h6>
                  <div className="timeline">
                    {skuDetail?.history?.map((h, i) => (
                      <div key={h.id || i} className="d-flex mb-3 pb-3 border-bottom">
                        <div className="me-3">
                          <span className="badge bg-light text-primary border p-2">
                            <i className="fas fa-check-circle"></i>
                          </span>
                        </div>
                        <div>
                          <div className="fw-bold text-dark">{h.action}</div>
                          <div className="small text-muted mb-1">
                            By <b>{h.performed_by}</b> · {new Date(h.timestamp).toLocaleString()}
                          </div>
                          {h.notes && <div className="small text-secondary bg-light p-2 rounded">{h.notes}</div>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* Query Modal */}
      {showQueryModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header">
                <h5 className="modal-title fw-bold">Send a Question to Master Data Team</h5>
                <button className="btn-close" onClick={() => setShowQueryModal(false)}></button>
              </div>
              <div className="modal-body">
                <p className="small text-muted">Explain what needs clarification on the basic details:</p>
                <textarea
                  className="form-control"
                  rows={3}
                  value={queryNote}
                  onChange={e => setQueryNote(e.target.value)}
                  placeholder="e.g. Please verify length and width..."
                ></textarea>
              </div>
              <div className="modal-footer">
                <button className="btn btn-light" onClick={() => setShowQueryModal(false)}>Cancel</button>
                <button className="btn btn-danger" onClick={handleRaiseQuery}>Send Question</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reject Modal */}
      {showRejectModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header">
                <h5 className="modal-title fw-bold">Request Corrections</h5>
                <button className="btn-close" onClick={() => setShowRejectModal(false)}></button>
              </div>
              <div className="modal-body">
                <label className="form-label small fw-bold">Select sections needing changes:</label>
                <div className="row g-2 mb-3">
                  {VIEW_DEFS.map(v => (
                    <div key={v.id} className="col-6">
                      <div className="form-check">
                        <input
                          type="checkbox"
                          className="form-check-input"
                          id={`rej-${v.id}`}
                          checked={rejectedViews.includes(v.id)}
                          onChange={e => {
                            if (e.target.checked) setRejectedViews([...rejectedViews, v.id]);
                            else setRejectedViews(rejectedViews.filter(x => x !== v.id));
                          }}
                        />
                        <label className="form-check-label small" htmlFor={`rej-${v.id}`}>{v.label}</label>
                      </div>
                    </div>
                  ))}
                </div>

                <label className="form-label small fw-bold">Instructions for teams:</label>
                <textarea
                  className="form-control"
                  rows={3}
                  value={rejectNote}
                  onChange={e => setRejectNote(e.target.value)}
                  placeholder="Explain what needs to be changed..."
                ></textarea>
              </div>
              <div className="modal-footer">
                <button className="btn btn-light" onClick={() => setShowRejectModal(false)}>Cancel</button>
                <button className="btn btn-danger" onClick={handleRejectSubmit}>Send Back to Teams</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Request Change Modal */}
      {showChangeModal && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow">
              <div className="modal-header">
                <h5 className="modal-title fw-bold">Request Change: {currentViewDef?.label}</h5>
                <button className="btn-close" onClick={() => setShowChangeModal(false)}></button>
              </div>
              <div className="modal-body">
                <p className="small text-muted">
                  Opening a change request will move this product back to <b>In Review</b> until re-approved.
                </p>
                <textarea
                  className="form-control"
                  rows={3}
                  value={changeNote}
                  onChange={e => setChangeNote(e.target.value)}
                  placeholder="Reason for change..."
                ></textarea>
              </div>
              <div className="modal-footer">
                <button className="btn btn-light" onClick={() => setShowChangeModal(false)}>Cancel</button>
                <button className="btn btn-warning" onClick={handleRequestChange}>Open Change Request</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
