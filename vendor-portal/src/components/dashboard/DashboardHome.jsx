import React, { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { useAccess } from '../../access/useAccess';
import './DashboardHome.css';

const DashboardHome = ({ isAdmin, onNavigate }) => {
  const { currentUser, logout, selectedCompanyCode, orgConfig } = useAuth();
  const access = useAccess();
  const role = String(currentUser?.role || '').toUpperCase();
  const resolvedIsAdmin = isAdmin || role === 'SUPER_ADMIN' || role === 'ADMIN';

  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const [vendorCode, setVendorCode] = useState('');
  const [vendorName, setVendorName] = useState('');
  const [workflowRequests, setWorkflowRequests] = useState([]);
  const [dashboardTiles, setDashboardTiles] = useState(null); // null = not loaded yet
  const [dashboardTilesLoadError, setDashboardTilesLoadError] = useState(false);
  const [employeeCards, setEmployeeCards] = useState(null); // null = not loaded yet
  const [employeeCardsLoadError, setEmployeeCardsLoadError] = useState(false);

  useEffect(() => {
    if (!resolvedIsAdmin) {
      try {
        const userStr = localStorage.getItem('user_data');
        if (userStr) {
          const user = JSON.parse(userStr);
          let companyId = user.company_id || user.companyId || user.vendor_id || user.vendorId || user.id;

          if (user.email === 'markjhon@gmail.com' && !companyId) {
            companyId = 1381;
          }

          if (companyId) {
            axios.get(`/api/vendors/${companyId}`)
              .then(res => {
                if (res.data) {
                  setVendorName(res.data.name);
                  setVendorCode(res.data.bp_no);
                }
              })
              .catch(err => console.error("Error fetching vendor in dashboard:", err));
          }
        }
      } catch (e) { }
    }
  }, [resolvedIsAdmin]);

  // Which "Procure to pay" tiles this vendor is allowed to see — resolved entirely server-side
  // (see SupplierRegistrationService.getMyDashboardTiles) from the approver's per-company document
  // type picks, so this is a small, purpose-built fetch instead of pulling the whole my-profile
  // payload (documents, attachments, questionnaire, change requests) just to derive 4 booleans.
  // Only the actual vendor tile-grid view below needs this — the employee "cards" branch never
  // renders it.
  const isVendorTileGridRole = !resolvedIsAdmin
    && role !== 'EMPLOYEE' && role !== 'PURCHASE_DEPT' && role !== 'SUBMITTER' && role !== 'APPROVER';
  useEffect(() => {
    if (!isVendorTileGridRole) return;
    let cancelled = false;
    // A failed request is not the same thing as "confirmed nothing recorded" — treating it that
    // way was the real bug behind tiles flashing wrong at login: a transient failure right after
    // sign-in (token not propagated yet, a network blip) landed on the "show everything" fallback
    // with no way back except a full page reload. Retry first; only fall back once retries are
    // truly exhausted.
    const fetchDashboardTiles = (attemptsLeft = 3) => {
      setDashboardTilesLoadError(false);
      const token = localStorage.getItem('auth_token');
      if (!token) {
        // Called from visibilitychange before the token exists yet (shouldn't normally happen
        // for this role, but don't let it silently claim "nothing recorded").
        if (attemptsLeft > 0) setTimeout(() => fetchDashboardTiles(attemptsLeft - 1), 500);
        return;
      }
      axios.get('/api/supplier-registration/my-dashboard-tiles', {
        headers: { Authorization: `Bearer ${token}` },
        params: { companyCode: selectedCompanyCode },
      })
        .then((res) => {
          if (cancelled) return;
          setDashboardTiles(new Set(res.data?.tiles || []));
        })
        .catch(() => {
          if (cancelled) return;
          if (attemptsLeft > 0) {
            setTimeout(() => fetchDashboardTiles(attemptsLeft - 1), 600);
          } else {
            // Genuinely out of retries — this is NOT the same as "confirmed nothing recorded", so
            // don't silently fall back to showing everything. Surface it and let the vendor retry.
            setDashboardTilesLoadError(true);
          }
        });
    };
    fetchDashboardTiles();
    // An approver can grant/change this vendor's document types at any time — this component
    // fetches once on mount, so a tab left open from before that happened would otherwise show
    // stale tiles until a manual reload. Re-check whenever the tab regains focus instead.
    const onVisible = () => { if (document.visibilityState === 'visible') fetchDashboardTiles(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isVendorTileGridRole, selectedCompanyCode]);

  // Which employee dashboard cards are visible — resolved server-side from live Organisation
  // Configuration (GET /api/employee-dashboard-cards), fetched fresh on every mount rather than
  // read off AuthContext's orgConfig. AuthContext fetches orgConfig once and never revalidates
  // across a logout/login in the same tab, so it can go stale between sessions — an admin turning
  // a stage off, then someone logging out and into an employee account without a full page
  // reload, still saw the old cards until a manual refresh. Same fetch-with-retry +
  // revalidate-on-focus shape as the vendor tile fetch above, for the same reason.
  const isEmployeeCardRole = !resolvedIsAdmin
    && (role === 'EMPLOYEE' || role === 'PURCHASE_DEPT' || role === 'SUBMITTER' || role === 'APPROVER');
  useEffect(() => {
    if (!isEmployeeCardRole) return;
    let cancelled = false;
    const fetchEmployeeCards = (attemptsLeft = 3) => {
      setEmployeeCardsLoadError(false);
      axios.get('/api/public/employee-dashboard-cards')
        .then((res) => {
          if (cancelled) return;
          setEmployeeCards(new Set(res.data?.cards || []));
        })
        .catch(() => {
          if (cancelled) return;
          if (attemptsLeft > 0) {
            setTimeout(() => fetchEmployeeCards(attemptsLeft - 1), 600);
          } else {
            setEmployeeCardsLoadError(true);
          }
        });
    };
    fetchEmployeeCards();
    const onVisible = () => { if (document.visibilityState === 'visible') fetchEmployeeCards(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isEmployeeCardRole]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (!resolvedIsAdmin && (role === 'EMPLOYEE' || role === 'PURCHASE_DEPT' || role === 'SUBMITTER' || role === 'APPROVER')) {
      const fetchWorkflowRequests = async () => {
        try {
          const userStr = localStorage.getItem('user_data');
          let userId = 1;
          if (userStr) userId = JSON.parse(userStr).id || 1;
          
          const response = await axios.get(`/api/requests/?user_id=${userId}`, { timeout: 3000 });
          setWorkflowRequests(Array.isArray(response.data) ? response.data : []);
        } catch (error) {
          // Gracefully fallback to empty requests if workflow service is unavailable
          setWorkflowRequests([]);
        }
      };
      fetchWorkflowRequests();
    }
  }, [resolvedIsAdmin, role]);

  // tile (optional): which business-type tile this link was clicked from ('products' / 'services' /
  // 'subcontracting' / 'scheduling'). The PO screen uses it to show only that tile's POs — a vendor
  // approved for more than one business type otherwise sees the exact same unfiltered PO list no
  // matter which tile's "Purchase Orders" link they clicked.
  const handleNavigation = (e, path, tile) => {
    e.preventDefault();
    e.stopPropagation();
    if (onNavigate) {
      onNavigate(path, tile ? { tile } : {});
    }
  };

  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  if (resolvedIsAdmin) {
    return (
      <div className="fade-in-slide container-fluid py-5 bg-light bg-opacity-50" style={{ minHeight: '100%' }}>
        <div className="card shadow-sm border-0 mx-auto" style={{ maxWidth: '800px', borderRadius: '12px' }}>
          <div className="card-body p-4 text-center">
            <h3 className="fw-bold mb-4 text-dark">
              Administrative Operations Dashboard
            </h3>

            <div className="border border-light-subtle rounded overflow-hidden shadow-sm">
              <div className="p-3 d-flex align-items-center justify-content-center gap-2" style={{ backgroundColor: '#EEF0FB', color: '#293383' }}>
                <i className="fas fa-user-shield fs-5"></i>
                <span className="fw-bold">
                  System Administrator Profile
                </span>
              </div>

              <div className="p-4 bg-white">
                <div className="row py-2.5 border-bottom text-start">
                  <div className="col-4 fw-bold text-dark">Primary Name:</div>
                  <div className="col-8 text-muted">
                    {currentUser?.firstName || currentUser?.lastName
                      ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim()
                      : 'System Administrator'}
                  </div>
                </div>
                <div className="row py-2.5 border-bottom text-start">
                  <div className="col-4 fw-bold text-dark">Work Email:</div>
                  <div className="col-8 text-muted font-monospace">
                    {currentUser?.email || 'admin@aequm.com'}
                  </div>
                </div>
                <div className="row py-2.5 border-bottom text-start">
                  <div className="col-4 fw-bold text-dark">Contact Number:</div>
                  <div className="col-8 text-muted">
                    {currentUser?.phoneNumber || currentUser?.phone || '+91 99999 88888'}
                  </div>
                </div>
                <div className="row py-2.5 text-start">
                  <div className="col-4 fw-bold text-dark">Assigned Role:</div>
                  <div className="col-8">
                    <span className="badge bg-danger-subtle text-danger px-2.5 py-1 rounded fw-bold" style={{ fontSize: '11px' }}>
                      {role || 'ADMIN'}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Employee Portal Dashboard UI (Old Grid Layout)
  if (role === 'EMPLOYEE' || role === 'PURCHASE_DEPT' || role === 'SUBMITTER' || role === 'APPROVER') {
    const ALL_CARDS = [
      { title: "Vendor List", desc: "View and manage vendor profiles", icon: "fa-users", colorClass: "success", route: "vendorList" },
      { title: "Customer Master", desc: "Customer applications and customer requests", icon: "fa-handshake", colorClass: "info", route: "customer" },
      { title: "Material List", desc: "View all materials and their specifications", icon: "fa-box", colorClass: "primary", route: "material" },
      { title: "Indent", desc: "Create and track indents", icon: "fa-clipboard-list", colorClass: "info", route: "indent" },
      { title: "Purchase Requisition", desc: "Track all purchase requisition requests", icon: "fa-file-alt", colorClass: "primary", route: "pr" },
      { title: "Request for Quotation", desc: "View active RFQs and invite bids", icon: "fa-file-signature", colorClass: "warning", route: "rfq" },
      { title: "Quotation", desc: "View and compare vendor quotations", icon: "fa-comments-dollar", colorClass: "warning", route: "quotation" },
      { title: "Purchase Orders", desc: "Track and analyze all purchase orders", icon: "fa-shopping-cart", colorClass: "success", route: "po" },
      { title: "ASN", desc: "View Advance Shipping Notices", icon: "fa-truck", colorClass: "warning", route: "asn" },
      { title: "Pre-Clearance", desc: "Verify transport details, documents & forwarder clearance (Step 1)", icon: "fa-file-invoice", colorClass: "info", route: "pre-clearance" },
      { title: "Import Clearance", desc: "Customs clearance milestones (BOE, duty, OOC & port dispatch)", icon: "fa-ship", colorClass: "primary", route: "import-clearance" },
      { title: "Gate Entry", desc: "Monitor security gate check-ins and logs", icon: "fa-door-open", colorClass: "info", route: "gate-entry" },
      { title: "Supervisor Approvals", desc: "Review and approve held gate entries and consignments", icon: "fa-user-shield", colorClass: "warning", route: "supervisor-approvals" },
      { title: "Material Inward", desc: "Verify and receive incoming material against gate entries", icon: "fa-box-open", colorClass: "success", route: "material-inward" },
      { title: "Stock", desc: "Manage store inventory and stock levels", icon: "fa-cubes", colorClass: "success", route: "stock" },
      { title: "Vendor Stock", desc: "Vendors' own reported stock-on-hand, imported from SAP", icon: "fa-warehouse", colorClass: "info", route: "vendor-stock-import" },
      { title: "Vendor Payment", desc: "Track vendor payments", icon: "fa-wallet", colorClass: "secondary", route: "vendor-payment" },
      { title: "Vendor Payments", desc: "SAP-reported payment runs, imported from SAP", icon: "fa-money-check-alt", colorClass: "info", route: "vendor-payments-import" },
      { title: "Vendor Returns", desc: "Manage purchase returns and debit notes", icon: "fa-undo", colorClass: "danger", route: "vendor-returns" },
      { title: "Vendor Returns (SAP)", desc: "Vendors' own returns, imported from SAP", icon: "fa-undo-alt", colorClass: "info", route: "vendor-returns-import" },
      { title: "Credit Notes", desc: "Vendor-issued credit notes, imported from SAP", icon: "fa-file-invoice", colorClass: "info", route: "credit-notes-import" },
      { title: "Work Flow Approval", desc: "View and manage pending workflow requests", icon: "fa-check-circle", colorClass: "primary", route: "admin-workflows" },
      { title: "Dashboards", desc: "Reports published for everyone in your team", icon: "fa-chart-pie", colorClass: "info", route: "dashboards" },
      { title: "Support Desk", desc: "Work tickets vendors have raised", icon: "fa-headset", colorClass: "danger", route: "support-desk" },
      { title: "Raise a Ticket", desc: "Tell the admins about an issue, with pictures or documents if it helps", icon: "fa-life-ring", colorClass: "warning", route: "employee-tickets" },
      { title: "Delegated to Me", desc: "Employee tickets an admin has delegated to you or your group", icon: "fa-user-check", colorClass: "info", route: "employee-tickets-assigned" },
    ];

    return (
      <div className="container-fluid py-4 bg-light bg-opacity-50 min-vh-100 fade-in-slide">
        <div className="row g-4">
          {employeeCardsLoadError ? (
            <div className="col-12 d-flex flex-column align-items-center gap-2 text-muted text-center py-5">
              <span>Couldn't load which cards you're approved to see.</span>
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => window.location.reload()}>Retry</button>
            </div>
          ) : employeeCards === null ? (
            [0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <div key={i} className="col-12 col-sm-6 col-md-4 col-lg-3">
                <div className="card h-100 shadow-sm border-0 placeholder-glow" style={{ borderRadius: '12px' }}>
                  <div className="card-body text-center p-4 d-flex flex-column align-items-center">
                    <div className="rounded-circle bg-light placeholder mb-3" style={{ width: '60px', height: '60px' }}></div>
                    <span className="placeholder col-8 mb-2" style={{ height: '20px', borderRadius: '4px' }}></span>
                    <span className="placeholder col-10 mb-4" style={{ height: '14px', borderRadius: '4px' }}></span>
                    <span className="placeholder col-12 mt-auto" style={{ height: '38px', borderRadius: '50px' }}></span>
                  </div>
                </div>
              </div>
            ))
          ) : (
            ALL_CARDS.filter((card) => (card.route === 'customer' || employeeCards.has(card.route) || ((card.route === 'pre-clearance' || card.route === 'import-clearance') && employeeCards.has('asn'))) && access.canSeeTab(card.route)).map((card, idx) => (
              <div key={idx} className="col-12 col-sm-6 col-md-4 col-lg-3">
                <div className="card h-100 shadow-sm border-0" style={{ borderRadius: '12px' }}>
                  <div className="card-body text-center p-4 d-flex flex-column align-items-center">
                    <div className={`rounded-circle bg-light d-flex align-items-center justify-content-center mb-3 text-${card.colorClass}`} style={{ width: '60px', height: '60px' }}>
                      <i className={`fas ${card.icon} fs-4`}></i>
                    </div>
                    <h5 className="fw-bold mb-2 text-dark">{card.title}</h5>
                    <p className="text-muted small mb-4">{card.desc}</p>
                    <button
                      className={`btn btn-outline-${card.colorClass} w-100 mt-auto rounded-pill fw-medium`}
                      onClick={(e) => handleNavigation(e, card.route)}
                      style={{ fontSize: '14px' }}
                    >
                      View Details <i className="fas fa-arrow-right ms-1"></i>
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    );
  }

  // dashboardTiles is null until /api/supplier-registration/my-dashboard-tiles resolves — showing
  // "all 4" during that brief window (as if nothing were ever recorded) is exactly as wrong as
  // showing none, it's just a different flash of incorrect content before the real answer arrives
  // a moment later. Render the skeleton below instead while this is null.
  const visibleTiles = dashboardTiles || new Set();

  // Vendor Portal Dashboard UI
  return (
    <div className="supplier-portal-home">
      <div className="wrap">


        {/* greeting */}
        <div className="hello">
          <div>
            <h1>{vendorName || currentUser?.firstName || 'Vendor'}</h1>
          </div>
        </div>

        <div className="tile-grid">

          {dashboardTilesLoadError ? (
            <div className="tile" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 120 }}>
              <div className="d-flex flex-column align-items-center gap-2 text-muted text-center">
                <span>Couldn't load what you're approved for. Nothing shown below reflects your real access yet.</span>
                <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => window.location.reload()}>Retry</button>
              </div>
            </div>
          ) : dashboardTiles === null && (
            <>
              {[0, 1].map((i) => (
                <div className="tile tile-skeleton" key={i} aria-hidden="true">
                  <div className="thead">
                    <div className="skel skel-ico" />
                    <div style={{ flex: 1 }}>
                      <div className="skel skel-line" style={{ width: '55%', marginBottom: 8 }} />
                      <div className="skel skel-line" style={{ width: '35%', height: 9 }} />
                    </div>
                  </div>
                  <div className="chain">
                    {[0, 1, 2, 3, 4, 5].map((n) => <div className="skel skel-node" key={n} />)}
                  </div>
                </div>
              ))}
            </>
          )}

          {/* Procure to pay: Products */}
          {visibleTiles.has('products') && (
          <div className="tile" onClick={(e) => handleNavigation(e, 'pr', 'products')}>
            <div className="thead">
              <div className="ico i-blue">
                <svg viewBox="0 0 24 24"><path d="M3.6 8 12 4l8.4 4v8L12 20l-8.4-4z" /><path d="M3.6 8 12 12l8.4-4" /><path d="M12 12v8" /><path d="M7.8 6 16.2 10" /></svg>
              </div>
              <div><div className="tname">Procure to pay</div><div className="tkind">Products · material PO</div></div>
            </div>

            <div className="chain">
              {orgConfig?.prToPoEnabled !== false && (<span className="node" onClick={(e) => handleNavigation(e, 'pr-approval-report')}><i className="ni c-violet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 3.4h8L18 6.9v13.7H6.4z" /><path d="M14.4 3.4v3.5h3.6" /><path d="M9.2 11h5.6M9.2 14.2h5.6M9.2 17.4h3.2" /></svg></i><span className="nl">Quotation Acknowledgement</span></span>)}
              {orgConfig?.prToPoEnabled !== false && (<span className="node" onClick={(e) => handleNavigation(e, 'quotation')}><i className="ni c-amber"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 5.2h16.8v9.8h-8.2L7.6 18.8v-3.8H3.6z" /><path d="M12 7.4v5.4" /><path d="M13.7 8.7a1.7 1.7 0 0 0-3.1.5c0 1.6 3 .9 3 2.4a1.7 1.7 0 0 1-3.1.5" /></svg></i><span className="nl">Quotation</span></span>)}
              <span className="node" onClick={(e) => handleNavigation(e, 'po', 'products')}><i className="ni c-teal"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.8" cy="19" r="1.5" /><circle cx="17.4" cy="19" r="1.5" /><path d="M2.6 4h2.7l2.5 11.4h10.6l1.9-7.8H7.3" /></svg></i><span className="nl">Purchase Orders</span></span>
              <span className="node" onClick={(e) => handleNavigation(e, 'asn', 'products')}><i className="ni c-orange"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 7.2h9.6v8.6H2.8z" /><path d="M12.4 10.2h3.7l2.6 2.9v2.7h-6.3z" /><circle cx="6.6" cy="17.8" r="1.7" /><circle cx="16.4" cy="17.8" r="1.7" /></svg></i><span className="nl">ASN</span></span>
              {orgConfig?.gateEntryShowToVendorEnabled !== false && (<span className="node" onClick={(e) => handleNavigation(e, 'gate-entry')}><i className="ni c-blue"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20.6V7.4h7.4v13.2" /><path d="M11.4 12.4h8.6v8.2h-8.6" /><path d="M7 10.6h1.4M7 14.2h1.4" /><path d="M14.4 16.4h3.8M16.6 14.6l1.8 1.8-1.8 1.8" /></svg></i><span className="nl">Gate Entry</span></span>)}
            </div>
          </div>
          )}

          {/* Procure to pay: Services */}
          {visibleTiles.has('services') && (
          <div className="tile" onClick={(e) => handleNavigation(e, 'pr', 'services')}>
            <div className="thead">
              <div className="ico i-pine">
                <svg viewBox="0 0 24 24"><path d="M15.2 3.4a5.2 5.2 0 0 0-4.4 7.9l-7 7a2.1 2.1 0 0 0 3 3l7-7a5.2 5.2 0 0 0 6.6-6.7l-3 3-2.9-.7-.7-2.9 3-3a5.2 5.2 0 0 0-1.6-.6Z" /></svg>
              </div>
              <div><div className="tname">Procure to pay</div><div className="tkind">Services · service PO</div></div>
            </div>
            <div className="chain">
              {orgConfig?.prToPoEnabled !== false && (<span className="node" onClick={(e) => handleNavigation(e, 'pr-approval-report')}><i className="ni c-violet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 3.4h8L18 6.9v13.7H6.4z" /><path d="M14.4 3.4v3.5h3.6" /><path d="M9.2 11h5.6M9.2 14.2h5.6M9.2 17.4h3.2" /></svg></i><span className="nl">Quotation Acknowledgement</span></span>)}
              {orgConfig?.prToPoEnabled !== false && (<span className="node" onClick={(e) => handleNavigation(e, 'quotation')}><i className="ni c-amber"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.6 5.2h16.8v9.8h-8.2L7.6 18.8v-3.8H3.6z" /><path d="M12 7.4v5.4" /><path d="M13.7 8.7a1.7 1.7 0 0 0-3.1.5c0 1.6 3 .9 3 2.4a1.7 1.7 0 0 1-3.1.5" /></svg></i><span className="nl">Quotation</span></span>)}
              <span className="node" onClick={(e) => handleNavigation(e, 'po', 'services')}><i className="ni c-teal"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.8" cy="19" r="1.5" /><circle cx="17.4" cy="19" r="1.5" /><path d="M2.6 4h2.7l2.5 11.4h10.6l1.9-7.8H7.3" /></svg></i><span className="nl">Purchase Orders</span></span>
              <span className="node" onClick={(e) => handleNavigation(e, 'service-entry')}><i className="ni c-violet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.4h12v17.2H6z" /><path d="M9 8.4h6M9 12h6M9 15.6h3.4" /></svg></i><span className="nl">Service Entry Sheet</span></span>
              <span className="node" onClick={(e) => handleNavigation(e, 'service-acceptance')}><i className="ni c-green"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.2" /><path d="M8.4 12.2l2.6 2.6 4.8-4.8" /></svg></i><span className="nl">Acceptance</span></span>
            </div>
          </div>
          )}

          {/* Procure to pay: Subcontracting */}
          {visibleTiles.has('subcontracting') && (
          <div className="tile" onClick={(e) => handleNavigation(e, 'po', 'subcontracting')}>
            <div className="thead">
              <div className="ico i-amber">
                <svg viewBox="0 0 24 24"><path d="M3.6 8h11.6" /><path d="M12.4 5.2 15.2 8l-2.8 2.8" /><path d="M20.4 16H8.8" /><path d="M11.6 13.2 8.8 16l2.8 2.8" /></svg>
              </div>
              <div><div className="tname">Procure to pay</div><div className="tkind">Subcontracting · job work</div></div>
            </div>
            <div className="chain">
              <span className="node" onClick={(e) => handleNavigation(e, 'po', 'subcontracting')}><i className="ni c-teal"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9.8" cy="19" r="1.5" /><circle cx="17.4" cy="19" r="1.5" /><path d="M2.6 4h2.7l2.5 11.4h10.6l1.9-7.8H7.3" /></svg></i><span className="nl">Purchase Orders</span></span>
              <span className="node" onClick={(e) => handleNavigation(e, 'asn', 'subcontracting')}><i className="ni c-amber"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 8.6 8 6l4.6 2.6v5.2L8 16.4l-4.6-2.6z" /><path d="M15.6 12h5.2" /><path d="M18.4 9.4 21 12l-2.6 2.6" /></svg></i><span className="nl">Components Issued</span></span>
              <span className="node" onClick={(e) => handleNavigation(e, 'asn', 'subcontracting')}><i className="ni c-orange"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 7.2h9.6v8.6H2.8z" /><path d="M12.4 10.2h3.7l2.6 2.9v2.7h-6.3z" /><circle cx="6.6" cy="17.8" r="1.7" /><circle cx="16.4" cy="17.8" r="1.7" /></svg></i><span className="nl">ASN</span></span>
              {orgConfig?.gateEntryShowToVendorEnabled !== false && (<span className="node" onClick={(e) => handleNavigation(e, 'gate-entry')}><i className="ni c-blue"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20.6V7.4h7.4v13.2" /><path d="M11.4 12.4h8.6v8.2h-8.6" /><path d="M7 10.6h1.4M7 14.2h1.4" /><path d="M14.4 16.4h3.8M16.6 14.6l1.8 1.8-1.8 1.8" /></svg></i><span className="nl">Gate Entry</span></span>)}
            </div>
          </div>
          )}

          {/* Procure to pay: Scheduling agreement */}
          {visibleTiles.has('scheduling') && (
          <div className="tile" onClick={(e) => handleNavigation(e, 'po', 'scheduling')}>
            <div className="thead">
              <div className="ico i-violet">
                <svg viewBox="0 0 24 24"><path d="M4 5.6h16v14.2H4V5.6Z" /><path d="M4 10h16" /><path d="M8.2 3.4v4.2M15.8 3.4v4.2" /><path d="M7.6 13.4h2.2M7.6 16.6h2.2M13.4 13.4h3.4M13.4 16.6h3.4" /></svg>
              </div>
              <div><div className="tname">Procure to pay</div><div className="tkind">Scheduling agreement · releases</div></div>
            </div>
            <div className="chain">
              <span className="node" onClick={(e) => handleNavigation(e, 'po', 'scheduling')}><i className="ni c-violet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.6 6h14.8v14.4H4.6z" /><path d="M4.6 10h14.8" /><path d="M8.6 3.6v4M15.4 3.6v4" /><path d="M8.6 15.6h6" /><path d="M12.6 13.4l2.2 2.2-2.2 2.2" /></svg></i><span className="nl">Schedule Release</span></span>
              <span className="node" onClick={(e) => handleNavigation(e, 'asn', 'scheduling')}><i className="ni c-orange"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2.8 7.2h9.6v8.6H2.8z" /><path d="M12.4 10.2h3.7l2.6 2.9v2.7h-6.3z" /><circle cx="6.6" cy="17.8" r="1.7" /><circle cx="16.4" cy="17.8" r="1.7" /></svg></i><span className="nl">ASN</span></span>
              {orgConfig?.gateEntryShowToVendorEnabled !== false && (<span className="node" onClick={(e) => handleNavigation(e, 'gate-entry')}><i className="ni c-blue"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20.6V7.4h7.4v13.2" /><path d="M11.4 12.4h8.6v8.2h-8.6" /><path d="M7 10.6h1.4M7 14.2h1.4" /><path d="M14.4 16.4h3.8M16.6 14.6l1.8 1.8-1.8 1.8" /></svg></i><span className="nl">Gate Entry</span></span>)}
            </div>
          </div>
          )}

          {/* Stock/Vendor Invoices/Vendor Payment/Vendor Returns/Credit Notes/Material List/GST
              Reconciliation/TDS Reconciliation tiles hidden here per explicit request -- frontend
              only, nothing backend removed, the routes and pages behind them still work fine if
              linked to directly. */}

          <div className="tile small" onClick={(e) => handleNavigation(e, 'analytics')}>
            <div className="thead">
              <div className="ico i-blue">
                <svg viewBox="0 0 24 24"><path d="M4.6 20.4V9.4M12 20.4V4.5M19.4 20.4v-7.2" /><path d="M3 20.4h18" /></svg>
              </div>
              <div><div className="tname">Reports</div><div className="tkind">Reports published to you</div></div>
            </div>
          </div>

          <div className="tile small" onClick={(e) => handleNavigation(e, 'support')}>
            <div className="thead">
              <div className="ico i-pine">
                <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="3.6" /><path d="M5.1 5.1 9 9M19 5.1 15 9M5.1 19 9 15M19 19 15 15" /></svg>
              </div>
              <div><div className="tname">Support</div><div className="tkind">Raise and track a ticket</div></div>
            </div>
            {/* <div className="tdesc">Raise a ticket for anything that needs our team, and follow it until it is fixed.</div> */}
          </div>

        </div>
      </div>
    </div>
  );
};

export default DashboardHome;
