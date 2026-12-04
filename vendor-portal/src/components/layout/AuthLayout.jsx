import React from 'react';
import AuthSidebar from './AuthSidebar';
import './Auth.css';

const AuthLayout = ({ children, screen, onToggleScreen, onLogout }) => {
  return (
    <div className="auth-page">
      {/* Left panel: Master Data Onboarding Portal Overview */}
      <AuthSidebar />

      {/* Right panel: Sign in & Auth area */}
      <main className="auth-panel">
        <div className="auth-panel-top-nav">
          {screen === 'signup' && onToggleScreen && (
            <button
              type="button"
              className="btn-become-supplier"
              onClick={() => onToggleScreen('login')}
            >
              <i className="fas fa-sign-in-alt" style={{ color: 'var(--teal)' }}></i>
              <span>Sign In</span>
            </button>
          )}
          {screen === 'dashboard' && onLogout && (
            <button
              type="button"
              className="btn-become-supplier"
              onClick={onLogout}
            >
              <i className="fas fa-sign-out-alt"></i>
              <span>Logout</span>
            </button>
          )}
        </div>

        {/* Auth Box Container */}
        <div className="auth-card-container">
          {children}
        </div>

        {/* Bottom Support Link */}
        <div className="auth-panel-footer">
          Need support? <a href="mailto:support@aequm.com">Contact Procurement Support</a>
        </div>
      </main>
    </div>
  );
};

export default AuthLayout;
