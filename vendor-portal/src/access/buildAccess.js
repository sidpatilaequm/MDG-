import { TAB_TO_SCREEN, permKey, splitPermissions } from './catalog';

// Turns the session's roleAccess (a list of "<screen>.<action>" keys, or null) into can()/
// canSeeTab() checks. Only EMPLOYEE accounts are restricted for now; anyone with no role assigned
// (roleAccess null) sees everything they always did. A role with an empty list sees nothing.
export function buildAccess(user) {
  const isEmployee = String(user?.role || '').toUpperCase() === 'EMPLOYEE';
  const list = user?.roleAccess;
  const restricted = isEmployee && Array.isArray(list);
  const allowed = new Set(restricted ? list : []);
  // No company ticked on the role means all companies, same as having no role.
  const companies = splitPermissions(restricted ? list : []).companies;
  const companyRestricted = restricted && companies.length > 0;

  return {
    restricted,
    companyRestricted,
    companies,
    roleName: user?.roleName || null,
    can: (screen, action = 'view') => !restricted || allowed.has(permKey(screen, action)),
    canSeeTab: (tabId) => {
      const screen = TAB_TO_SCREEN[tabId];
      return !restricted || !screen || allowed.has(permKey(screen, 'view'));
    },
    // A record with no company on it can't be attributed to another company, so it stays visible.
    companyAllowed: (code) => !companyRestricted || code == null || String(code).trim() === '' || companies.includes(String(code)),
    // Narrows a company list (e.g. a dropdown's options) to the role's companies.
    allowedCompanies: (all) => (companyRestricted ? (all || []).filter((c) => companies.includes(String(c.companyCode))) : (all || [])),
  };
}
