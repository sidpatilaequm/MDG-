import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { useAuth } from '../../context/AuthContext';
import { useNavigate } from 'react-router-dom';

const Header = ({ onNavigate }) => {
  const navigate = useNavigate();
  // companiesList (real SAP company codes, not the vendor's own profile) is fetched once by
  // AuthContext on session restore and shared here, rather than each component fetching its own
  // copy.
  const { currentUser, logout, selectedCompanyCode, updateSelectedCompanyCode, companiesList, myCompanyCodes, switchToAdminView } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [vendorCode, setVendorCode] = useState('');
  const [vendorName, setVendorName] = useState('');

  useEffect(() => {
    try {
      const userStr = localStorage.getItem('user_data');
      if (userStr) {
        const user = JSON.parse(userStr);
        const companyId = user.company_id || user.companyId || user.vendor_id || user.vendorId || user.id;

        if (companyId) {
          axios.get(`/api/vendors/${companyId}`)
            .then(res => {
              if (res.data) {
                setVendorName(res.data.name);
                setVendorCode(res.data.bp_no);
              }
            })
            .catch(err => console.error("Error fetching vendor in header:", err));
        }
      }
    } catch (e) {}
  }, []);

  return (
    <nav className="navbar navbar-expand-lg navbar-light bg-white border-bottom sticky-top px-4 py-2" style={{ height: '70px', zIndex: 1000 }}>
      <div className="container-fluid d-flex justify-content-between align-items-center">
        {/* Brand logo */}
        <div 
          className="d-flex align-items-center" 
          onClick={() => navigate(currentUser?.role?.toUpperCase() === 'ADMIN' ? '/admin/dashboard' : '/vendor/dashboard')}
          style={{ cursor: 'pointer' }}
        >
          <img src="/aequm-logo.png" alt="Aequm India Private Limited" style={{ height: 36, width: 'auto' }} />
        </div>

        {/* Right side profile info */}
        <div className="d-flex align-items-center gap-3">
          {vendorCode && (
            <div className="d-none d-md-flex align-items-center bg-light rounded-pill px-3 py-1 me-2 border">
              <i className="fas fa-building text-success me-2" style={{ fontSize: '12px' }}></i>
              <span className="fw-semibold text-dark" style={{ fontSize: '13px' }}>
                {vendorCode} - {vendorName}
              </span>
            </div>
          )}

          {/* Company Code Dropdown - Only for Vendors */}
          {currentUser?.role?.toUpperCase() === 'VENDOR' && (() => {
            // Restrict the switcher to the vendor's own companies (myCompanyCodes, from
            // /api/supplier-registration/my-company-codes) — companiesList is every company in
            // the system, and picking one the vendor has no relationship to used to land on the
            // "nothing decided yet" fallback that shows every dashboard tile as if approved for
            // it. Falls back to the full list only while myCompanyCodes hasn't loaded yet (null)
            // or is genuinely empty (a vendor with no company link at all, predating this), so the
            // switcher is never left with zero options.
            const options = myCompanyCodes && myCompanyCodes.length > 0
              ? (companiesList || []).filter((comp) => myCompanyCodes.includes(comp.companyCode))
              : (companiesList || []);
            return (
              <div className="me-2">
                <select
                  className="form-select form-select-sm"
                  value={selectedCompanyCode || '1000'}
                  onChange={(e) => updateSelectedCompanyCode(e.target.value)}
                  style={{ minWidth: '150px', fontSize: '13px' }}
                >
                  {options.map((comp) => (
                    <option key={comp.companyCode} value={comp.companyCode}>{comp.companyCode} - {comp.companyName}</option>
                  ))}
                </select>
              </div>
            );
          })()}
          <div className="position-relative">
            <button 
              className="btn btn-link text-decoration-none text-dark d-flex align-items-center gap-2 border-0 p-0 shadow-none"
              onClick={() => setDropdownOpen(!dropdownOpen)}
            >
              <img 
                src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=100&auto=format&fit=crop" 
                alt="Profile" 
                className="rounded-circle border" 
                style={{ width: '36px', height: '36px', objectFit: 'cover' }}
              />
              <span className="fw-semibold text-muted d-none d-sm-inline" style={{ fontSize: '14px' }}>
                {currentUser?.email || ''}
              </span>
              <i className="fas fa-chevron-down text-muted" style={{ fontSize: '11px' }}></i>
            </button>

            {dropdownOpen && (
              <div 
                className="position-absolute end-0 mt-2 bg-white border-0 rounded-3 shadow py-2"
                style={{ minWidth: '180px', zIndex: 1001, animation: 'fadeIn 0.15s ease-out' }}
              >
                <div className="px-3 pb-2 mb-2 border-bottom border-light">
                  <span className="d-block fw-semibold text-dark" style={{ fontSize: '13px' }}>
                    {[currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ') || currentUser?.email?.split('@')[0] || ''}
                  </span>
                  <span className="d-block text-muted" style={{ fontSize: '11px' }}>
                    {currentUser?.email || ''}
                  </span>
                </div>
                <button 
                  onClick={() => {
                    if (onNavigate) {
                      // Employees have their own read-only profile; vendors keep theirs and admins keep
                      // the compliance dashboard, both behind 'vendor-data'.
                      const employeeRole = ['EMPLOYEE', 'PURCHASE_DEPT', 'SUBMITTER', 'APPROVER'].includes(String(currentUser?.role || '').toUpperCase());
                      onNavigate(employeeRole ? 'my-profile' : 'vendor-data');
                      setDropdownOpen(false);
                    }
                  }} 
                  className="dropdown-item d-flex align-items-center gap-2 px-3 py-2 text-dark"
                  style={{ fontSize: '13px', transition: 'background-color 0.15s' }}
                >
                  <i className="fas fa-user-circle text-muted" style={{ fontSize: '14px' }}></i> My profile
                </button>
                {currentUser?.realAdminRole && (
                  <button
                    onClick={() => {
                      navigate(switchToAdminView());
                      setDropdownOpen(false);
                    }}
                    className="dropdown-item d-flex align-items-center gap-2 px-3 py-2 text-dark"
                    style={{ fontSize: '13px', transition: 'background-color 0.15s' }}
                  >
                    <i className="fas fa-user-shield text-muted" style={{ fontSize: '14px' }}></i> Admin Dashboard
                  </button>
                )}
                <button
                  onClick={logout}
                  className="dropdown-item text-danger d-flex align-items-center gap-2 px-3 py-2 mt-1"
                  style={{ fontSize: '13px', transition: 'background-color 0.15s' }}
                >
                  <i className="fas fa-sign-out-alt text-danger" style={{ fontSize: '14px' }}></i> Sign out
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Header;
