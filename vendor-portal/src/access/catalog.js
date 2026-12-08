// The screens and actions a dynamic access role can switch on or off, per primary account type.
// A role stores just the allowed "<screen>.<action>" keys; this file is the only place that says
// what those keys mean. UI-only for now: the frontend hides what a role doesn't allow, nothing on
// the backend checks it.
//
// `screen` keys equal the tab ids DashboardLayout switches on, so a role's "<screen>.view" is
// exactly what decides whether that tab can be opened at all. `routes` lists extra tab ids that
// belong to a screen (e.g. Quote Comparison is part of Quotation). Every screen has a `view`
// action; the role editor keeps the rest switched off whenever `view` is.

const VIEW = { key: 'view', label: 'View' };

export const ACCESS_CATALOG = {
  EMPLOYEE: [
    {
      key: 'vendorList', label: 'Vendor List', desc: 'Vendor profiles and onboarding review',
      actions: [
        VIEW,
        { key: 'documents', label: 'View documents (KYC audit)' },
        { key: 'edit', label: 'Edit vendor account' },
        { key: 'deactivate', label: 'Deactivate vendor' },
        { key: 'types', label: 'Set vendor types' },
      ],
    },
    { key: 'customer', label: 'Customer Master', desc: 'Customer applications and customer requests', actions: [VIEW] },
    { key: 'material', label: 'Material List', desc: 'Materials and their specifications', actions: [VIEW] },
    {
      key: 'indent', label: 'Indent', desc: 'Create and track indents',
      actions: [VIEW, { key: 'upload', label: 'Upload indent' }, { key: 'download-po', label: 'Download PO' }],
    },
    {
      key: 'pr', label: 'Purchase Requisition', desc: 'Purchase requisition requests',
      actions: [VIEW, { key: 'create', label: 'Create PR' }],
    },
    {
      key: 'rfq', label: 'Request for Quotation', desc: 'Active RFQs and vendor bids',
      actions: [VIEW, { key: 'create', label: 'Create RFQ / invite vendors' }],
    },
    {
      key: 'quotation', label: 'Quotation', desc: 'Vendor quotations and comparison', routes: ['quote-comparison'],
      actions: [
        VIEW,
        { key: 'compare', label: 'Compare quotes' },
        { key: 'award', label: 'Award quotation' },
        { key: 'create-po', label: 'Generate PO from awarded quotation' },
      ],
    },
    { key: 'po', label: 'Purchase Orders', desc: 'Track and analyse purchase orders', actions: [VIEW] },
    { key: 'asn', label: 'ASN', desc: 'Advance Shipping Notices', routes: ['import-clearance', 'pre-clearance'], actions: [VIEW] },
    {
      key: 'service-entry', label: 'Service Entry Sheets', desc: "Vendors' service entry sheets for service POs",
      actions: [VIEW, { key: 'approve', label: 'Approve / Reject' }],
    },
    {
      key: 'gate-entry', label: 'Gate Entry', desc: 'Security gate check-ins and logs',
      actions: [
        VIEW,
        { key: 'scan', label: 'Scan QR' },
        { key: 'verify', label: 'Check documents and package count' },
        { key: 'decide', label: 'Allow / Hold / Turn away' },
        { key: 'print', label: 'Print gate pass' },
      ],
    },
    {
      key: 'material-inward', label: 'Material Inward', desc: 'Verify and receive material against gate entries',
      actions: [VIEW, { key: 'verify', label: 'Verify and receive' }],
    },
    { key: 'stock', label: 'Stock', desc: 'Store inventory and stock levels', actions: [VIEW] },
    { key: 'invoice', label: 'Invoice', desc: 'Pending and completed invoices', actions: [VIEW] },
    { key: 'vendor-payment', label: 'Vendor Payment', desc: 'Vendor payments', actions: [VIEW] },
    { key: 'vendor-returns', label: 'Vendor Returns', desc: 'Purchase returns and debit notes', actions: [VIEW] },
    {
      key: 'admin-workflows', label: 'Work Flow Approval', desc: 'Pending workflow requests',
      actions: [VIEW, { key: 'decide', label: 'Approve / Reject' }],
    },
    { key: 'dashboards', label: 'Dashboards', desc: 'Reports published for the team', actions: [VIEW] },
  ],
  ADMINISTRATOR: [],
  VENDOR: [],
};

export const PRIMARY_TYPES = [
  { key: 'EMPLOYEE', label: 'Employee', available: true },
  { key: 'ADMINISTRATOR', label: 'Administrator', available: false },
  { key: 'VENDOR', label: 'Vendor', available: false },
];

export const permKey = (screen, action) => `${screen}.${action}`;

// A role can also be limited to some companies. That is kept in the same permissions list as
// "company.<code>" keys (e.g. "company.2000"), so it needs no schema change, and older roles, which
// have none, keep meaning "all companies". Screens are never called "company", so the two can't clash.
export const COMPANY_PREFIX = 'company.';
export const companyKey = (code) => `${COMPANY_PREFIX}${code}`;
export const splitPermissions = (keys = []) => ({
  perms: keys.filter((k) => !k.startsWith(COMPANY_PREFIX)),
  companies: keys.filter((k) => k.startsWith(COMPANY_PREFIX)).map((k) => k.slice(COMPANY_PREFIX.length)),
});

// tab id -> screen key, for the route guard (a screen owns its own key plus any `routes`).
export const TAB_TO_SCREEN = {};
Object.values(ACCESS_CATALOG).flat().forEach((s) => {
  TAB_TO_SCREEN[s.key] = s.key;
  (s.routes || []).forEach((r) => { TAB_TO_SCREEN[r] = s.key; });
});
