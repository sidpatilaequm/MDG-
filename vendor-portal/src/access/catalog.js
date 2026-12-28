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
    { key: 'bom', label: 'Bill of Materials', desc: 'Bills of materials and component structures', actions: [VIEW] },
    {
      key: 'admin-workflows', label: 'Work Flow Approval', desc: 'Pending workflow requests',
      actions: [VIEW, { key: 'decide', label: 'Approve / Reject' }],
    },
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
