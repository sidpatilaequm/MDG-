import React, { useState, useEffect } from 'react';
import Header from './Header';
import Sidebar from './Sidebar';
import DashboardHome from './DashboardHome';
import PurchaseRequisition from './PurchaseRequisition';
import Quotation from './Quotation';
import PurchaseOrder from './PurchaseOrder';
import ASN from './ASN';
import ImportPreClearanceDesk from './ImportPreClearanceDesk';
import ImportClearanceDesk from './ImportClearanceDesk';
import Reports from './Reports';
import MaterialModule from './MaterialModule';
import CustomerMaster from './CustomerMaster';
import BillOfMaterials from './BillOfMaterials';
import AdminVendors from './AdminVendors';
import OnboardingComplianceDashboard from './OnboardingComplianceDashboard';
import VendorMyProfile from './VendorMyProfile';
import EmployeeMyProfile from './EmployeeMyProfile';
import PrApprovalReport from './PrApprovalReport';
import QuotationCycleReport from './QuotationCycleReport';
import AdminWorkflows from './AdminWorkflows';
import PurchaseOrderReport from './PurchaseOrderReport';
import MaterialReport from './MaterialReport';
import QuoteComparison from './QuoteComparison';
import IndentDashboard from './IndentDashboard';
import CreditNotesReport from './CreditNotesReport';
import MaterialStockReport from './MaterialStockReport';
import VendorStockImportReport from './VendorStockImportReport';
import VendorReturnsReport from './VendorReturnsReport';
import VendorPaymentReport from './VendorPaymentReport';
import VendorPaymentsImportReport from './VendorPaymentsImportReport';
import VendorReturnsImportReport from './VendorReturnsImportReport';
import CreditNotesImportReport from './CreditNotesImportReport';
import VendorInvoicesImportReport from './VendorInvoicesImportReport';
import GateEntry from './GateEntry';
import VendorGateStatus from './VendorGateStatus';
import MaterialInward from './MaterialInward';
import EmployeeDashboards from './EmployeeDashboards';
import VendorAnalytics from './VendorAnalytics';
import ServiceEntrySheets from './ServiceEntrySheets';
import ServiceEntryApprovals from './ServiceEntryApprovals';
import SupervisorApprovals from './SupervisorApprovals';
import ServiceAcceptance from './ServiceAcceptance';
import VendorSupport from './VendorSupport';
import SupportDesk from './SupportDesk';
import EmployeeTickets from './EmployeeTickets';
import EmployeeAssignedTickets from './EmployeeAssignedTickets';
import { useAccess } from '../../access/useAccess';
import { useAuth } from '../../context/AuthContext';

// Which screen (and its nav params, e.g. { tile: 'services' }) the person was on -- kept in
// sessionStorage so a refresh lands back where they were instead of bouncing to the dashboard.
// sessionStorage (not localStorage) on purpose: it clears when the tab/window closes, so a
// genuinely fresh visit still starts at the dashboard; only a reload of the same open tab is
// restored. Cleared on logout (see AuthContext.logout) so the next sign-in doesn't inherit it.
const NAV_STORAGE_KEY = 'aequm_active_nav';

const readStoredNav = () => {
  try {
    const raw = sessionStorage.getItem(NAV_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed.tab === 'string' ? parsed : null;
  } catch {
    return null;
  }
};

const writeStoredNav = (tab, props) => {
  try {
    sessionStorage.setItem(NAV_STORAGE_KEY, JSON.stringify({ tab, props }));
  } catch {
    // sessionStorage unavailable (private browsing, quota) -- just lose the restore-on-refresh
    // behavior rather than breaking navigation.
  }
};

// The only screens employees have here; the purchasing, gate, stock, payment and ticket screens are not part of this portal.
const EMPLOYEE_TABS = new Set(['dashboard', 'customer', 'vendorList', 'material', 'bom', 'admin-workflows', 'my-profile']);

const DashboardLayout = () => {
  const getInitialTab = () => readStoredNav()?.tab || 'dashboard';
  const getInitialTabProps = () => readStoredNav()?.props || {};

  const [activeTab, setActiveTab] = useState(getInitialTab());
  const [tabProps, setTabProps] = useState(getInitialTabProps());
  const access = useAccess();
  const { currentUser } = useAuth();
  const isEmployee = ['EMPLOYEE', 'PURCHASE_DEPT'].includes(String(currentUser?.role || '').toUpperCase());
  const tabAllowed = access.canSeeTab(activeTab) && (!isEmployee || EMPLOYEE_TABS.has(activeTab));

  // Persists on every change to activeTab/tabProps, not just through navigate() below -- most of
  // this screen's own "back to dashboard" handlers call setActiveTab('dashboard') directly, and
  // those need to persist too (otherwise refreshing right after going "back" would restore the
  // screen you just left instead of the dashboard).
  useEffect(() => {
    writeStoredNav(activeTab, tabProps);
  }, [activeTab, tabProps]);

  // A tab the person's access role doesn't include (opened via a stale in-app link, or the role
  // being edited while they were on it) drops back to the dashboard rather than staying open.
  useEffect(() => {
    if (!tabAllowed) setActiveTab('dashboard');
  }, [tabAllowed]);
  const navigate = (tabId, props = {}) => {
    setActiveTab(tabId);
    setTabProps(props);
  };
  
  const getRoleFromStorage = () => {
    try {
      const userStr = localStorage.getItem('user_data');
      if (userStr) return JSON.parse(userStr).role?.toUpperCase() || '';
    } catch (e) {}
    return '';
  };

  // Roles that use the full-screen card dashboard (no sidebar)
  const NO_SIDEBAR_ROLES = new Set(['VENDOR', 'VENDOR_ADMIN', 'EMPLOYEE', 'PURCHASE_DEPT']);

  const getInitialCollapse = () => NO_SIDEBAR_ROLES.has(getRoleFromStorage());

  const [isCollapsed, setIsCollapsed] = useState(getInitialCollapse());

  const renderContent = () => {
    if (!tabAllowed) return <DashboardHome onNavigate={navigate} />;
    switch (activeTab) {
      case 'dashboard':
        return <DashboardHome onNavigate={navigate} />;
      case 'pr':
        return <PurchaseRequisition mode="pr" onBack={() => setActiveTab('dashboard')} tile={tabProps.tile} />;
      case 'rfq':
        return <PurchaseRequisition mode="rfq" onBack={() => setActiveTab('dashboard')} tile={tabProps.tile} />;
      case 'quotation':
        return <Quotation onBack={() => navigate('dashboard')} onNavigate={navigate} />;
      case 'po':
        // tabProps.tile: which dashboard tile this was opened from ('products'/'services'/…), so
        // a vendor approved for more than one business type sees only that tile's POs. Undefined
        // when opened from the sidebar's own unfiltered "Purchase Orders" link.
        return <PurchaseOrder onBack={() => setActiveTab('dashboard')} tile={tabProps.tile} />;
      case 'asn':
        return <ASN onBack={() => setActiveTab('dashboard')} tile={tabProps.tile} onNavigate={navigate} />;
      case 'pre-clearance':
        return <ImportPreClearanceDesk onBack={() => setActiveTab('dashboard')} onNavigate={navigate} initialAsnNumber={tabProps.initialAsnNumber} />;
      case 'import-clearance':
      case 'import-desk':
        return <ImportClearanceDesk onBack={() => setActiveTab('dashboard')} onNavigate={navigate} initialAsnNumber={tabProps.initialAsnNumber} />;
      case 'material':
        return <MaterialModule onBack={() => setActiveTab('dashboard')} />;
      case 'customer':
        return <CustomerMaster onBack={() => setActiveTab('dashboard')} />;
      case 'bom':
        return <BillOfMaterials onBack={() => setActiveTab('dashboard')} />;
      case 'my-profile':
        return <EmployeeMyProfile onBack={() => setActiveTab('dashboard')} />;
      case 'vendorList':
        return <AdminVendors onBack={() => setActiveTab('dashboard')} />;
      case 'reports':
        return <Reports onNavigate={navigate} />;
      case 'vendor-data': {
        const role = getRoleFromStorage();
        if (role === 'VENDOR' || role === 'VENDOR_ADMIN') {
          return <VendorMyProfile onBack={() => setActiveTab('dashboard')} />;
        }
        return <OnboardingComplianceDashboard onBack={() => setActiveTab('dashboard')} />;
      }
      case 'admin-workflows':
        return <AdminWorkflows subTab="wf_dashboard" onNavigate={setActiveTab} />;
      case 'pr-approval-report':
        return <PrApprovalReport onBack={() => setActiveTab('dashboard')} />;
      case 'quotation-cycle-report':
        return <QuotationCycleReport onBack={() => setActiveTab('dashboard')} />;
      case 'purchase-order-report':
        return <PurchaseOrderReport onBack={() => setActiveTab('dashboard')} />;
      case 'material-report':
        return <MaterialReport onBack={() => setActiveTab('dashboard')} />;
      case 'quote-comparison':
        return <QuoteComparison onBack={() => navigate('quotation')} initialPrNumber={tabProps.initialPrNumber} />;
      case 'indent':
        return <IndentDashboard onBack={() => setActiveTab('dashboard')} />;
      case 'credit-note':
        return <CreditNotesReport onBack={() => setActiveTab('dashboard')} />;
      case 'stock':
        return <MaterialStockReport onBack={() => setActiveTab('dashboard')} />;
      case 'vendor-stock-import':
        return <VendorStockImportReport onBack={() => setActiveTab('dashboard')} />;
      case 'vendor-payments-import':
        return <VendorPaymentsImportReport onBack={() => setActiveTab('dashboard')} />;
      case 'vendor-returns-import':
        return <VendorReturnsImportReport onBack={() => setActiveTab('dashboard')} />;
      case 'credit-notes-import':
        return <CreditNotesImportReport onBack={() => setActiveTab('dashboard')} />;
      case 'vendor-invoices-import':
        return <VendorInvoicesImportReport onBack={() => setActiveTab('dashboard')} />;
      case 'vendor-returns':
        return <VendorReturnsReport onBack={() => setActiveTab('dashboard')} />;
      case 'vendor-payment':
        return <VendorPaymentReport onBack={() => setActiveTab('dashboard')} />;
      case 'gate-entry':
        const userRole = getRoleFromStorage();
        if (userRole === 'VENDOR' || userRole === 'VENDOR_ADMIN') {
          return <VendorGateStatus onBack={() => setActiveTab('dashboard')} />;
        }
        return <GateEntry onBack={() => setActiveTab('dashboard')} onNavigate={navigate} initialAsnNumber={tabProps.initialAsnNumber} />;
      case 'supervisor-approvals':
        return <SupervisorApprovals onBack={() => setActiveTab('dashboard')} />;
      case 'material-inward':
        return <MaterialInward onBack={() => setActiveTab('dashboard')} />;
      case 'service-entry': {
        const r = getRoleFromStorage();
        if (r === 'VENDOR' || r === 'VENDOR_ADMIN') {
          return <ServiceEntrySheets onBack={() => setActiveTab('dashboard')} />;
        }
        return <ServiceEntryApprovals onBack={() => setActiveTab('dashboard')} />;
      }
      case 'service-acceptance':
        return <ServiceAcceptance onBack={() => setActiveTab('dashboard')} />;
      case 'support':
        return <VendorSupport onBack={() => setActiveTab('dashboard')} />;
      case 'support-desk':
        return <SupportDesk onBack={() => setActiveTab('dashboard')} />;
      case 'employee-tickets':
        return <EmployeeTickets onBack={() => setActiveTab('dashboard')} />;
      case 'employee-tickets-assigned':
        return <EmployeeAssignedTickets onBack={() => setActiveTab('dashboard')} />;
      case 'dashboards': {
        const role = getRoleFromStorage();
        if (role !== 'EMPLOYEE' && role !== 'PURCHASE_DEPT') {
          return <DashboardHome onNavigate={navigate} />;
        }
        return <EmployeeDashboards onBack={() => setActiveTab('dashboard')} />;
      }
      case 'analytics': {
        const role = getRoleFromStorage();
        if (role !== 'VENDOR' && role !== 'VENDOR_ADMIN') {
          return <DashboardHome onNavigate={navigate} />;
        }
        return <VendorAnalytics onBack={() => setActiveTab('dashboard')} />;
      }
      default:
        return <DashboardHome />;
    }
  };

  const hideSidebar = NO_SIDEBAR_ROLES.has(getRoleFromStorage());


  return (
    <div className="min-vh-100 d-flex flex-column bg-light">
      <Header onNavigate={navigate} />
      <div className="d-flex flex-grow-1">
        {/* onTabChange={navigate}, not setActiveTab directly — that would leave a stale tabProps.tile
            (e.g. from the Products tile's "Purchase Orders" link) applied to the sidebar's own
            unfiltered "Purchase Orders" link. */}
        {!hideSidebar && (
          <Sidebar
            activeTab={activeTab}
            onTabChange={navigate}
            isCollapsed={isCollapsed}
            toggleCollapse={() => setIsCollapsed(!isCollapsed)}
          />
        )}
        <main className="flex-grow-1 p-0 overflow-auto" style={{ height: 'calc(100vh - 70px)' }}>
          {renderContent()}
        </main>
      </div>
    </div>
  );
};

export default DashboardLayout;
