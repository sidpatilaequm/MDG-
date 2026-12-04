import React, { useState } from 'react';
import axios from 'axios';
import { authHeaders } from './serviceEntryShared';
import { getUnlock, setUnlock } from './unmask';

/**
 * A field the backend sends masked by default (PAN, bank account, contact phone/email) -- the
 * real value only ever reaches the browser after this component calls /api/security/reveal with
 * a verified OTP unlock token, and never any other way. entity/id/field identify exactly what to
 * reveal; they're checked server-side against a fixed whitelist (SensitiveFieldService), so this
 * can't be used to pull any other field just by changing the props.
 */
const Masked = ({ entity, id, field, value, mono }) => {
  const [revealed, setRevealed] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showOtp, setShowOtp] = useState(false);
  const [step, setStep] = useState('request'); // 'request' | 'enter'
  const [code, setCode] = useState('');
  const [error, setError] = useState('');

  const doReveal = async (token) => {
    setBusy(true);
    setError('');
    try {
      const res = await axios.get('/api/security/reveal', { ...authHeaders(), params: { entity, id, field, unlockToken: token } });
      setRevealed(res.data.value);
      setShowOtp(false);
    } catch (err) {
      // The unlock token this field tried was missing/expired -- fall back to asking for a code.
      setError(err?.response?.data?.error || 'Could not reveal this value.');
      setStep('request');
      setShowOtp(true);
    } finally {
      setBusy(false);
    }
  };

  const onEyeClick = () => {
    if (revealed != null) { setRevealed(null); return; }
    const unlock = getUnlock();
    if (unlock) { doReveal(unlock.token); return; }
    setError('');
    setStep('request');
    setShowOtp(true);
  };

  const requestCode = async () => {
    setBusy(true);
    setError('');
    try {
      await axios.post('/api/security/otp/request', null, authHeaders());
      setStep('enter');
    } catch (err) {
      setError(err?.response?.data?.error || 'Could not send a code.');
    } finally {
      setBusy(false);
    }
  };

  const verifyCode = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await axios.post('/api/security/otp/verify', null, { ...authHeaders(), params: { code } });
      setUnlock(res.data.unlockToken, res.data.expiresAt);
      setCode('');
      await doReveal(res.data.unlockToken);
    } catch (err) {
      setError(err?.response?.data?.error || 'That code is not right.');
      setBusy(false);
    }
  };

  if (!value) return <span className="text-muted">—</span>;

  return (
    <span className="d-inline-flex align-items-center gap-2">
      <span className={mono ? 'font-monospace' : ''}>{revealed != null ? revealed : value}</span>
      <button
        type="button"
        className="btn btn-link btn-sm p-0 text-muted"
        style={{ fontSize: 12, lineHeight: 1 }}
        onClick={onEyeClick}
        disabled={busy}
        title={revealed != null ? 'Hide' : 'View the real value'}
      >
        <i className={`fas ${busy ? 'fa-spinner fa-spin' : revealed != null ? 'fa-eye-slash' : 'fa-eye'}`} />
      </button>

      {showOtp && (
        <div
          className="position-fixed top-0 start-0 w-100 h-100 d-flex align-items-center justify-content-center"
          style={{ background: 'rgba(0,0,0,0.45)', zIndex: 2000 }}
          onClick={() => setShowOtp(false)}
        >
          <div className="bg-white rounded-3 p-4 shadow-lg" style={{ width: 340 }} onClick={(e) => e.stopPropagation()}>
            <h3 className="h6 mb-1">Verify it's you</h3>
            {step === 'request' ? (
              <>
                <p className="small text-muted mb-3">We'll email a code to your own login address to show this value.</p>
                {error && <div className="alert alert-danger py-2 small mb-2">{error}</div>}
                <button className="btn btn-primary btn-sm w-100" onClick={requestCode} disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
              </>
            ) : (
              <>
                <p className="small text-muted mb-2">Enter the 6-digit code we just emailed you.</p>
                <input
                  className="form-control form-control-sm mb-2" maxLength={6} inputMode="numeric" autoFocus
                  value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} placeholder="123456"
                />
                {error && <div className="alert alert-danger py-2 small mb-2">{error}</div>}
                <div className="d-flex gap-2">
                  <button className="btn btn-primary btn-sm flex-grow-1" onClick={verifyCode} disabled={busy || code.length !== 6}>{busy ? 'Checking…' : 'Verify'}</button>
                  <button className="btn btn-outline-secondary btn-sm" onClick={requestCode} disabled={busy}>Resend</button>
                </div>
              </>
            )}
            <button className="btn btn-link btn-sm mt-2 p-0 text-muted" onClick={() => setShowOtp(false)}>Cancel</button>
          </div>
        </div>
      )}
    </span>
  );
};

export default Masked;
