import React from 'react';

const AuthSidebar = () => {
  const currentYear = new Date().getFullYear();

  return (
    <section className="intro-panel" aria-labelledby="intro-title">
      <div>
        {/* Brand Header */}
        <div className="brand-header">
          <div className="brand-logo-container">
            <img
              src="/aequm-logo.png"
              alt="AEQUM Logo"
              className="brand-logo-img"
            />
          </div>
          <div className="brand-title-wrap">
            Aequm India Private Limited
            <small>Master Data Onboarding Portal</small>
          </div>
        </div>

        {/* Hero Title & Subtitle */}
        <h1 id="intro-title">
          One place to onboard <span style={{ color: '#F2A65A' }}>suppliers, customers, materials and BOMs</span>
        </h1>
        <p className="lead-text">
          Submit, review and approve master data in a single workflow. Approved records are created directly in SAP, with a full audit trail.
        </p>

        {/* 4 Feature Modules (2x2 Grid) */}
        <ul className="modules-grid">
          <li>
            <div className="module-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" stroke="#F2A65A">
                <path d="M3 21h18" />
                <path d="M5 21V8l7-5 7 5v13" />
                <path d="M9 21v-6h6v6" />
              </svg>
            </div>
            <div>
              <h3>Supplier onboarding</h3>
              <p>Registration, GST and PAN, bank details and documents, with approval before creation.</p>
            </div>
          </li>

          <li>
            <div className="module-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" stroke="#F2A65A">
                <circle cx="9" cy="8" r="4" />
                <path d="M2 21c0-4 3-6 7-6s7 2 7 6" />
                <path d="M17 11l2 2 4-4" />
              </svg>
            </div>
            <div>
              <h3>Customer onboarding</h3>
              <p>Customer master with credit limits, tax details and sales area set-up.</p>
            </div>
          </li>

          <li>
            <div className="module-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" stroke="#F2A65A">
                <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
                <path d="M3 8l9 5 9-5" />
                <path d="M12 13v8" />
              </svg>
            </div>
            <div>
              <h3>Material master</h3>
              <p>New materials with descriptions, UoM, HSN codes and plant views, checked for duplicates.</p>
            </div>
          </li>

          <li>
            <div className="module-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" stroke="#F2A65A">
                <rect x="9" y="2" width="6" height="5" rx="1" />
                <rect x="2" y="17" width="6" height="5" rx="1" />
                <rect x="16" y="17" width="6" height="5" rx="1" />
                <path d="M12 7v5M5 17v-3h14v3" />
              </svg>
            </div>
            <div>
              <h3>Bill of materials</h3>
              <p>Create and change BOMs with component lists, quantities and engineering approval.</p>
            </div>
          </li>
        </ul>
      </div>

      {/* Footer */}
      <footer className="intro-footer">
        &copy; {currentYear} Aequm India Private Limited. For authorised users only.
      </footer>
    </section>
  );
};

export default AuthSidebar;
