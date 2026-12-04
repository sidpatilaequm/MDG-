import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';

// Reason codes for SSO redirect failures
const SSO_ERROR_MESSAGES = {
  not_configured: 'Sign-in isn’t set up yet — ask an admin to add it under System Settings.',
  cancelled: 'Sign-in was cancelled.',
  exchange_failed: 'Could not complete sign-in — try again.',
  no_account: 'No account here matches that sign-in — ask an admin to add you first.',
  account_disabled: 'This account has been deactivated.',
  missing_token: 'Sign-in did not complete — try again.',
  session_failed: 'Could not complete sign-in — try again.',
};

const LoginForm = ({ onLoginSuccess }) => {
  const navigate = useNavigate();
  const { login, loading, showAlert } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState(null);

  useEffect(() => {
    const reason = new URLSearchParams(window.location.search).get('sso_error');
    if (reason) {
      const msg = SSO_ERROR_MESSAGES[reason] || 'Sign-in did not complete.';
      setLocalError(msg);
      showAlert(msg, 'danger');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLocalError(null);
    if (!email || !password) {
      setLocalError('Please enter both your work email and password.');
      return;
    }
    const result = await login(email, password);
    if (result.success) {
      if (onLoginSuccess) {
        onLoginSuccess(result.redirectUrl);
      } else {
        navigate(result.redirectUrl || '/dashboard');
      }
    } else {
      setLocalError(result.error || 'Invalid email or password. Please verify your credentials.');
    }
  };

  return (
    <div className="auth-box">
      <p className="auth-eyebrow">WELCOME</p>
      <h2 className="auth-title">Sign in or register</h2>
      <p className="auth-subtitle">
        Enter your credentials or use your organisation account.
      </p>

      {localError && (
        <div className="alert alert-danger py-2 px-3 mb-3 small d-flex align-items-center gap-2 rounded-2" role="alert">
          <i className="fas fa-exclamation-circle text-danger"></i>
          <span>{localError}</span>
        </div>
      )}

      {/* Username / Password Form */}
      <form onSubmit={handleSubmit} autoComplete="on">
        <div className="login-form-group">
          <label htmlFor="login-email">Work email</label>
          <div className="login-input-wrap">
            <input
              id="login-email"
              type="email"
              className="login-input"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />
          </div>
        </div>

        <div className="login-form-group">
          <label htmlFor="login-password">Password</label>
          <div className="login-input-wrap">
            <input
              id="login-password"
              type={showPassword ? 'text' : 'password'}
              className="login-input"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button
              type="button"
              className="login-pwd-toggle"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              tabIndex="-1"
            >
              <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
            </button>
          </div>
        </div>

        <div className="login-row-options">
          <label htmlFor="keep-signed-in">
            <input
              type="checkbox"
              id="keep-signed-in"
              checked={keepSignedIn}
              onChange={(e) => setKeepSignedIn(e.target.checked)}
            />
            <span>Keep me signed in</span>
          </label>
        </div>

        <button
          type="submit"
          className="btn-signin-primary"
          disabled={loading}
        >
          {loading ? (
            <>
              <span className="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
              Signing in...
            </>
          ) : (
            'Sign in'
          )}
        </button>
      </form>

      {/* Clean Divider */}
      <div className="login-divider">
        <span>or continue with</span>
      </div>

      {/* SSO Buttons */}
      <div className="sso-group" role="group" aria-label="Sign-in with SSO options">
        <a
          href="/api/auth/google/authorize"
          className="btn-sso-link"
          id="btn-google"
        >
          <span className="sso-provider-badge google" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/>
            </svg>
          </span>
          <span className="sso-label">
            Continue with Google
            <small>Google Workspace account</small>
          </span>
          <span className="sso-arrow" aria-hidden="true">&rarr;</span>
        </a>

        <a
          href="/api/auth/microsoft/authorize"
          className="btn-sso-link"
          id="btn-microsoft"
        >
          <span className="sso-provider-badge microsoft" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 21 21" aria-hidden="true">
              <rect x="1" y="1" width="9" height="9" fill="#F25022"/>
              <rect x="11" y="1" width="9" height="9" fill="#7FBA00"/>
              <rect x="1" y="11" width="9" height="9" fill="#00A4EF"/>
              <rect x="11" y="11" width="9" height="9" fill="#FFB900"/>
            </svg>
          </span>
          <span className="sso-label">
            Continue with Microsoft
            <small>Microsoft Entra ID (Azure AD) account</small>
          </span>
          <span className="sso-arrow" aria-hidden="true">&rarr;</span>
        </a>
      </div>

      {/* Security notice */}
      <div className="security-notice-box">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 2l8 4v6c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6l8-4z" />
        </svg>
        <span>
          Sign-in is protected with enterprise security. Your credentials and session are strictly secured.
        </span>
      </div>

      {/* Legal & Help */}
      <p className="auth-legal-text">
        By continuing you agree to the <a href="#terms">Terms of Use</a> and <a href="#privacy">Privacy Policy</a>.<br />
        Need access? Contact <a href="mailto:support@aequm.com">support@aequm.com</a>
      </p>
    </div>
  );
};

export default LoginForm;
