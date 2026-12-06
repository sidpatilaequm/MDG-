import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import AdminVendors from './AdminVendors';
import AdminInvitations from './AdminInvitations';
import AdminUsers from './AdminUsers';
import AdminAuditLog from './AdminAuditLog';
import AdminMasterData from './AdminMasterData';
import AdminEnterpriseStructure from './AdminEnterpriseStructure';
import AdminDocumentTypes from './AdminDocumentTypes';
import PurchaseOrder from './PurchaseOrder';
import AdminWorkflows from './AdminWorkflows';
import AdminAnalytics from './AdminAnalytics';
import AdminReports from './AdminReports';
import AdminLabelDesigner from './AdminLabelDesigner';
import AdminEmailTemplates from './AdminEmailTemplates';
import AdminReportSchedules from './AdminReportSchedules';
import AdminExcelMappings from './AdminExcelMappings';
import PlatformCredentialsPanel from '../common/PlatformCredentialsPanel';
import AdminOrgConfig from './AdminOrgConfig';
import AdminDirectorySync from './AdminDirectorySync';
import AdminGoogleDirectorySync from './AdminGoogleDirectorySync';
import Questionnaire from './Questionnaire';
import BudgetApp from './BudgetApp';
import AdminRoles from './AdminRoles';
import AdminOpsDashboard from './AdminOpsDashboard';
import AdminSupportDesk from './AdminSupportDesk';
import AdminEmployeeTickets from './AdminEmployeeTickets';
import EmployeeDashboards from './EmployeeDashboards';
import AdminFieldMasking from './AdminFieldMasking';
import CustomerMaster from './CustomerMaster';
import MaterialModule from './MaterialModule';
import BillOfMaterials from './BillOfMaterials';
import TransportMaster from './TransportMaster';
import './admin-launcher.css';
import PageHeader from '../common/PageHeader';

/* ============================================================
   NexD Support Portal — admin.

   Chrome (top nav, hero, tile grid, breadcrumb) now matches the same
   employee-portal look used everywhere else in this app (Header.jsx +
   DashboardHome.jsx's card grid): white top bar with the Ankit logo,
   and icon-circle Bootstrap cards with a colored "View Details"-style
   pill button, instead of the old bespoke dark-rail mockup chrome.

   Every leaf either mounts a real, working screen already built in
   this app, or shows an honest "reserved — not defined yet" stub (no
   fake data, no simulated connect/save flows) when nothing real backs
   it. See MENU below for exactly which is which.
   ============================================================ */

const TAGS = {
  active: 't-good', released: 't-good', open: 't-good', approved: 't-good', posted: 't-good',
  paid: 't-good', received: 't-good', cleared: 't-good', connected: 't-good', enabled: 't-good',
  pending: 't-warn', draft: 't-warn', locked: 't-warn', on_hold: 't-warn', partial: 't-warn',
  submitted: 't-warn', overdue: 't-warn',
  blacklisted: 't-bad', obsolete: 't-bad', rejected: 't-bad', disputed: 't-bad', blocked: 't-bad',
  closed: 't-off', cancelled: 't-off', inactive: 't-off', 'not connected': 't-off', disabled: 't-off',
};
const Tag = ({ v }) => <span className={`tag ${TAGS[String(v).toLowerCase()] || 't-off'}`}>{String(v).replace(/_/g, ' ')}</span>;

/* ---------------- menu ----------------
   `real`: a function returning the JSX for that leaf's actual screen.
   `stub`: true when nothing real backs it yet — renders the mockup's
   own reserved-page design instead of fabricating a working screen.
   `icon`/`color`: FontAwesome icon suffix + Bootstrap color keyword,
   same vocabulary DashboardHome.jsx's employee card grid uses — kept
   in sync with it by name where the two overlap (Vendor List, Material
   List, Purchase Requisition, ...) so the same concept always gets the
   same icon/color everywhere in the app.
------------------------------------------------- */
const MENU = {
  vendors: {
    name: 'Vendors', eyebrow: '01', icon: 'fa-users', color: 'success',
    desc: 'Suppliers, payment terms and contacts.',
    ownChrome: true,
    real: (onBack) => <AdminVendors onBack={onBack} />,
  },
  customers: {
    name: 'Customer', eyebrow: '02', icon: 'fa-id-card', color: 'primary',
    desc: 'Customer Master Requests (CMR) — SAP BP Roles FLCU00 & FLCU01 with document verification, qualification and approval.',
    ownChrome: true,
    real: (onBack) => <CustomerMaster onBack={onBack} />,
  },
  materials: {
    name: 'Materials ', eyebrow: '03', icon: 'fa-box', color: 'primary',
    desc: 'Materials, descriptions, UoM, HSN codes, hierarchies, packing and step-by-step team approval.',
    ownChrome: true,
    real: (onBack) => <MaterialModule onBack={onBack} />,
  },
  transport: {
    name: 'Transport', eyebrow: '04', icon: 'fa-truck', color: 'success',
    desc: 'Transporters and their portal logins, freight rate approval, PIN codes and sales areas.',
    ownChrome: true,
    real: (onBack) => <TransportMaster onBack={onBack} />,
  },
  bom: {
    name: 'Bill of Materials', eyebrow: '04', icon: 'fa-cube', color: 'primary',
    desc: 'Manage and extract Bill of Materials from engineering drawings.',
    ownChrome: true,
    real: (onBack) => <BillOfMaterials onBack={onBack} />,
  },
  enterpriseStructure: {
    name: 'Enterprise Structure', eyebrow: '04', icon: 'fa-industry', color: 'success',
    desc: 'Company, plant and purchasing organisation/group master data, plus the department/project/activity hierarchy.',
    ownChrome: true,
    real: (onBack) => <AdminEnterpriseStructure onBack={onBack} />,
  },
  settings: {
    name: 'System Settings', eyebrow: '05', icon: 'fa-cog', color: 'secondary',
    desc: 'How the portal identifies your company, who can sign in, and what it sends out.',
    children: {
      enterpriseStructure: {
        name: 'Enterprise Structure', icon: 'fa-industry', color: 'success',
        desc: 'Company, plant and purchasing organisation/group master data, plus the department/project/activity hierarchy.',
        ownChrome: true,
        real: (onBack) => <AdminEnterpriseStructure onBack={onBack} />,
      },
      analytics: {
        name: 'Analytics', icon: 'fa-chart-line', color: 'info',
        desc: 'Reports published in Report Designer, and vendors\' own SAP exports.',
        ownChrome: true,
        real: (onBack) => <AdminReports onBack={onBack} />,
      },
      opsDashboard: { name: 'Operations Dashboard', icon: 'fa-heartbeat', color: 'danger', desc: 'Is everything working, is anything stuck, and what needs attention — in plain words.', ownChrome: true, real: (onBack) => <AdminOpsDashboard onBack={onBack} /> },
      supportDesk: { name: 'Support Desk (Admin)', icon: 'fa-headset', color: 'warning', desc: 'Assign employees to groups, set managers, and see every ticket raised so far.', ownChrome: true, real: (onBack) => <AdminSupportDesk onBack={onBack} /> },
      employeeTickets: { name: 'Employee Tickets', icon: 'fa-life-ring', color: 'warning', desc: 'Open-ended issues employees have raised directly to the admins — reply or close them here.', ownChrome: true, real: (onBack) => <AdminEmployeeTickets onBack={onBack} /> },
      fieldMasking: { name: 'Sensitive Field Masking', icon: 'fa-user-shield', color: 'danger', desc: 'Which fields (PAN, bank account, contact phone/email) show masked by default, and the OTP needed to reveal one.', ownChrome: true, real: (onBack) => <AdminFieldMasking onBack={onBack} /> },
      users: { name: 'User Accounts', icon: 'fa-user-cog', color: 'primary', desc: 'People who can sign in, and their role.', ownChrome: true, real: (onBack) => <AdminUsers onBack={onBack} /> },
      roles: { name: 'Roles & Access', icon: 'fa-user-shield', color: 'primary', desc: 'Choose which screens and actions each kind of employee can see.', ownChrome: true, real: (onBack) => <AdminRoles onBack={onBack} /> },
      auditLog: {
        name: 'Audit Log', icon: 'fa-clipboard-list', color: 'secondary', desc: 'Who changed what on employee and admin accounts.',
        real: () => <AdminAuditLog />
      },
      directory: {
        name: 'Directory (SSO)', icon: 'fa-address-book', color: 'info', desc: 'Microsoft and Google sign-in are live for staff with an existing account.',
        real: () => (
          <>
            <PlatformCredentialsPanel group={['azure', 'google']} />
            <div className="mt-3">
              <AdminDirectorySync />
            </div>
            <div className="mt-3">
              <AdminGoogleDirectorySync />
            </div>
          </>
        )
      },
      workflows: {
        name: 'Workflow Templates', icon: 'fa-project-diagram', color: 'primary', desc: 'Approval routes for requisitions, orders and invoices.',
        ownChrome: true, real: (onBack, subTab, onNavigate) => <AdminWorkflows subTab={subTab} onNavigate={onNavigate} onBack={onBack} />
      },
      orgConfig: { name: 'Organisation Configuration', icon: 'fa-sliders-h', color: 'primary', desc: 'Turn entire procurement stages on or off for every vendor and employee.', ownChrome: true, real: (onBack) => <AdminOrgConfig onBack={onBack} /> },
      emails: { name: 'Email Templates', icon: 'fa-envelope', color: 'warning', desc: 'Messages the portal sends to vendors and staff.', real: () => <AdminEmailTemplates /> },
      reportSchedules: { name: 'Report Schedules', icon: 'fa-clock', color: 'info', desc: 'Send an analytics report to specified people on a recurring basis.', real: () => <AdminReportSchedules /> },
      excelMappings: { name: 'FolderIt Sync', icon: 'fa-file-excel', color: 'success', desc: 'FolderIt credentials, Purchase Order auto-sync, and which column of each SAP report excel (payments, returns, credit notes, invoices, stock) feeds which real table column.', real: () => <AdminExcelMappings /> },
      questionnaires: { name: 'Questionnaires', icon: 'fa-list-alt', color: 'info', desc: 'Forms vendors fill in at onboarding and audit.', ownChrome: true, real: (onBack) => <Questionnaire onBack={onBack} /> },
      reportDesigner: {
        name: 'Report Designer', icon: 'fa-chart-pie', color: 'success', desc: 'Build custom reports against the live database — bind boxes to tables, add formulas, publish role-scoped links.',
        real: () => <AdminAnalytics />,
      },
      labelDesigner: {
        name: 'Label Designer', icon: 'fa-tag', color: 'primary', desc: 'Design barcode/shipping labels. Formats designed here are what ASN and other features render real labels from.',
        real: () => <AdminLabelDesigner />,
      },
      microvista: {
        name: 'Microvista', icon: 'fa-shield-alt', color: 'success', desc: 'The credentials Microvista KYC verification actually uses — view and change them here.',
        real: () => <PlatformCredentialsPanel group="microvista" />,
      },
    },
  },
  analytics: {
    name: 'Analytics', eyebrow: '04', icon: 'fa-chart-line', color: 'info',
    desc: 'Reports published in Report Designer, and vendors\' own SAP exports.',
    children: {
      reports: {
        name: 'Report Designer', icon: 'fa-chart-line', color: 'info', desc: 'The reports published to admins in Report Designer.',
        ownChrome: true, real: (onBack) => <AdminReports onBack={onBack} />
      },
      employeeDashboards: {
        name: 'Employee Dashboards', icon: 'fa-chart-bar', color: 'secondary', desc: 'The same reports published to employees in Report Designer — what staff see, from the admin side.',
        ownChrome: true, real: (onBack) => <EmployeeDashboards onBack={onBack} />
      },
    },
  },
};

const NAV = [
  ['vendors', 'Vendors'],
  ['customers', 'Customer Master'],
  ['materials', 'Material List'],
  ['transport', 'Transport'],
  ['bom', 'Bill of Materials'],
  ['settings', 'System Settings'],
];

/* ---------------- small pieces ---------------- */

/* Icon-circle Bootstrap card, matching DashboardHome.jsx's employee dashboard cards exactly —
   same rounded-circle icon avatar, bold title, muted description, colored outline pill button. */
function Tile({ go, name, desc, stub, big, onOpen, href, icon = 'fa-circle', color = 'secondary' }) {
  const body = (
    <div className={`card h-100 shadow-sm border-0 ${stub ? 'border-top border-3 border-warning-subtle' : ''}`} style={{ borderRadius: 12 }}>
      <div className="card-body text-center p-4 d-flex flex-column align-items-center">
        <div className={`rounded-circle bg-light d-flex align-items-center justify-content-center mb-3 text-${color}`} style={{ width: big ? 68 : 60, height: big ? 68 : 60 }}>
          <i className={`fas ${icon} ${big ? 'fs-3' : 'fs-4'}`}></i>
        </div>
        {big ? <h4 className="fw-bold mb-2 text-dark">{name}</h4> : <h5 className="fw-bold mb-2 text-dark">{name}</h5>}
        <p className="text-muted small mb-4">{desc}</p>
        {href ? (
          <span className={`btn btn-outline-${color} w-100 mt-auto rounded-pill fw-medium`} style={{ fontSize: 14 }}>
            Open <i className="fas fa-external-link-alt ms-1" style={{ fontSize: 11 }}></i>
          </span>
        ) : (
          <button
            className={`btn btn-outline-${color} w-100 mt-auto rounded-pill fw-medium`}
            style={{ fontSize: 14 }}
            onClick={() => onOpen(go)}
          >
            {stub ? 'View' : 'Open'} <i className="fas fa-arrow-right ms-1"></i>
          </button>
        )}
      </div>
    </div>
  );
  if (href) {
    return <a href={href} target="_blank" rel="noopener noreferrer" className="text-decoration-none d-block h-100">{body}</a>;
  }
  return body;
}

function Crumbs({ trail, onOpen }) {
  if (trail.length < 2) return null;
  return (
    <nav aria-label="breadcrumb" className="mb-2">
      <ol className="breadcrumb mb-0" style={{ fontSize: 13 }}>
        {trail.map((c, i) => (
          <li
            key={c.go ?? c.name}
            className={`breadcrumb-item ${i === trail.length - 1 ? 'active text-dark fw-semibold' : ''}`}
            aria-current={i === trail.length - 1 ? 'page' : undefined}
          >
            {i === trail.length - 1 ? (
              c.name
            ) : (
              <button type="button" className="btn btn-link btn-sm p-0 text-success text-decoration-none align-baseline" onClick={() => onOpen(c.go)}>
                {c.name}
              </button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/* The mockup's own honest "reserved — not defined yet" page for anything with no real screen. */
function StubPage({ node, path }) {
  return (
    <div className="cfg">
      <section className="card">
        <h2 className="card-head">Not defined yet</h2>
        <div className="card-body">
          <p style={{ fontSize: 13.5, margin: '0 0 18px', maxWidth: '70ch' }}>
            This page is reserved. The route and breadcrumb exist so the screen can be dropped in without
            touching navigation. What is missing is the backend behind it.
          </p>
          <div className="form-grid" style={{ display: 'grid', gap: 15, gridTemplateColumns: 'repeat(auto-fit,minmax(230px,1fr))' }}>
            <div className="stub-route"><span className="code" style={{ color: 'var(--muted)' }}>Route</span><div>{path}</div></div>
            {node.table && <div className="stub-route"><span className="code" style={{ color: 'var(--muted)' }}>Would need</span><div>{node.table}</div></div>}
            {node.endpoint && <div className="stub-route"><span className="code" style={{ color: 'var(--muted)' }}>API endpoint</span><div>{node.endpoint}</div></div>}
          </div>
        </div>
      </section>
    </div>
  );
}

function IntegrationHub({ node, path, onOpen }) {
  const kids = Object.entries(node.children);
  return (
    <div className="cfg">
      <div className="card" style={{ display: 'flex', gap: 16, alignItems: 'flex-start', padding: '18px 20px', marginBottom: 22 }}>
        <div style={{ minWidth: 0 }}>
          <h3 style={{ fontSize: 14.5 }}>{node.name}</h3>
          <p style={{ fontSize: 12.5, color: 'var(--muted)', margin: '5px 0 0', maxWidth: '66ch' }}>{node.blurb}</p>
        </div>
      </div>
      <div className="eyebrow-row"><h2>Configuration pages</h2></div>
      <div className="row g-3">
        {kids.map(([key, p]) => (
          <div key={key} className="col-12 col-sm-6 col-lg-4">
            <Tile go={`${path}:${key}`} name={p.name} desc={p.desc} icon={p.icon} color={p.color} stub onOpen={onOpen} />
          </div>
        ))}
      </div>
    </div>
  );
}

// PlatformCredentialsPanel (CredentialGroupCard/GROUP_META included) now lives in
// ../common/PlatformCredentialsPanel — shared with AdminExcelMappings' "FolderIt" tab
// (credentials + sync settings merged into one screen, since they're both "how we talk to
// FolderIt" from an admin's point of view).

/* ============================================================
   Main component
   ============================================================ */
// AdminLauncher has its own internal screen (the "path" below) separate from DashboardLayout's
// activeTab -- DashboardLayout only knows "you're somewhere in the admin launcher", not which
// tile. Persisted the same way (sessionStorage, cleared on logout) so a refresh lands back on
// the actual admin screen (e.g. Enterprise Structure) instead of the launcher's home tiles.
const ADMIN_PATH_KEY = 'aequm_admin_path';
const ADMIN_WF_SUBTAB_KEY = 'aequm_admin_wf_subtab';

export default function AdminLauncher() {
  const { currentUser, logout, switchToEmployeeView } = useAuth();
  const navigate = useNavigate();
  // Lands back here after the Azure AD admin-consent redirect (a full external round trip, so
  // this component remounts fresh) — jump straight back to Directory (SSO) instead of the home
  // tiles, so AdminDirectorySync's own effect can read+clear the ?azure_directory= param and
  // show the outcome. Takes priority over a restored path, since it's an explicit external landing.
  const [path, setPath] = useState(() => {
    if (new URLSearchParams(window.location.search).has('azure_directory')) return 'settings:directory';
    try { return sessionStorage.getItem(ADMIN_PATH_KEY) || ''; } catch { return ''; }
  });
  useEffect(() => {
    try {
      if (path) sessionStorage.setItem(ADMIN_PATH_KEY, path);
      else sessionStorage.removeItem(ADMIN_PATH_KEY);
    } catch { /* sessionStorage unavailable -- just lose restore-on-refresh */ }
  }, [path]);
  // AdminWorkflows manages its own sub-tabs (Dashboard/Workflows/Requests/Groups/Analytics/...)
  // via a subTab prop + an onNavigate callback it calls on every internal tab click — this has
  // to be real state here, not a no-op, or clicking any tab inside it does nothing.
  const [wfSubTab, setWfSubTab] = useState(() => {
    try { return sessionStorage.getItem(ADMIN_WF_SUBTAB_KEY) || 'wf_dashboard'; } catch { return 'wf_dashboard'; }
  });
  useEffect(() => {
    try { sessionStorage.setItem(ADMIN_WF_SUBTAB_KEY, wfSubTab); } catch { /* ignore */ }
  }, [wfSubTab]);

  const goTo = (p) => {
    setPath(p);
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape' && path) {
        e.preventDefault();
        const parts = path.split(':');
        goTo(parts.slice(0, -1).join(':'));
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  const user = currentUser || JSON.parse(localStorage.getItem('user_data') || '{}');
  const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || 'Admin';
  const initials = displayName.split(/\s+/).map((s) => s[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || 'AD';

  const parts = path ? path.split(':') : [];
  const top = parts[0];

  /* resolve current node + breadcrumb trail */
  let node = null;
  const trail = [{ name: 'Admin portal', go: '' }];
  if (top && MENU[top]) {
    node = MENU[top];
    trail.push({ name: node.name, go: top });
    let cursor = node;
    for (let i = 1; i < parts.length; i++) {
      const key = parts[i];
      const kids = cursor.children;
      if (!kids || !kids[key]) { node = null; break; }
      cursor = kids[key];
      node = cursor;
      trail.push({ name: cursor.name, go: parts.slice(0, i + 1).join(':') });
    }
  }

  let content;
  const onBack = () => goTo(parts.slice(0, -1).join(':'));

  if (!path) {
    /* home — 4 big tiles */
    content = (
      <>
        <PageHeader title="Admin portal" />
        <div className="row g-4">
          {NAV.map(([key]) => {
            const n = MENU[key];
            return (
              <div key={key} className="col-12 col-md-6 col-lg-4">
                <Tile go={key} big name={n.name} desc={n.desc} icon={n.icon} color={n.color} onOpen={goTo} />
              </div>
            );
          })}
        </div>
      </>
    );
  } else if (!node) {
    content = <p className="text-muted">Nothing here.</p>;
  } else if (node.real) {
    content = (
      <>
        <Crumbs trail={trail} onOpen={goTo} />
        {!node.ownChrome && <PageHeader onBack={onBack} title={node.name} subtitle={node.desc} />}
        <div className={node.ownChrome ? 'own-chrome' : 'real-screen'}>{node.real(onBack, wfSubTab, setWfSubTab)}</div>
      </>
    );
  } else if (node.stub) {
    content = (
      <>
        <Crumbs trail={trail} onOpen={goTo} />
        <PageHeader onBack={onBack} title={node.name} subtitle={node.desc} />
        <StubPage node={node} path={'#' + path} />
      </>
    );
  } else if (node.hub) {
    content = (
      <>
        <Crumbs trail={trail} onOpen={goTo} />
        <PageHeader onBack={onBack} title={node.name} subtitle={node.desc} />
        <IntegrationHub node={node} path={path} onOpen={goTo} />
      </>
    );
  } else if (node.children) {
    /* section landing — tile grid of children */
    const kids = Object.entries(node.children);
    content = (
      <>
        <Crumbs trail={trail} onOpen={goTo} />
        <PageHeader onBack={onBack} title={node.name} subtitle={node.desc} />
        <div className="row g-4">
          {kids.map(([key, c]) => (
            <div key={key} className="col-12 col-sm-6 col-lg-3">
              <Tile
                go={path ? `${path}:${key}` : key}
                name={c.name}
                desc={c.desc}
                icon={c.icon}
                color={c.color}
                stub={!!(c.stub || c.hub)}
                href={c.href}
                onOpen={goTo}
              />
            </div>
          ))}
        </div>
      </>
    );
  }

  return (
    <div className="nexdadmin">
      <nav className="navbar navbar-expand-lg navbar-light bg-white border-bottom sticky-top px-4 py-2" style={{ height: 70, zIndex: 1000 }}>
        <div className="container-fluid d-flex justify-content-between align-items-center">
          <button type="button" className="btn p-0 border-0 bg-transparent d-flex align-items-center" onClick={() => goTo('')}>
            <img src="/aequm-logo.png" alt="Aequm India Private Limited" style={{ height: 36, width: 'auto' }} />
          </button>
          <div className="d-flex align-items-center gap-3">
            <span className="d-none d-md-inline text-muted fw-semibold" style={{ fontSize: 13 }}>Admin Portal</span>
            <div className="d-flex align-items-center gap-2">
              <div
                className="rounded-circle d-flex align-items-center justify-content-center text-white fw-bold"
                style={{ width: 34, height: 34, background: 'var(--oxide)', fontSize: 13 }}
              >
                {initials}
              </div>
              <span className="fw-semibold text-muted d-none d-sm-inline" style={{ fontSize: 14 }}>{displayName}</span>
            </div>
            <button type="button" className="btn btn-outline-secondary btn-sm" onClick={logout}>Sign out</button>
          </div>
        </div>
      </nav>
      <main className="container-fluid py-4" style={{ maxWidth: 1400 }}>
        {content}
      </main>
    </div>
  );
}
